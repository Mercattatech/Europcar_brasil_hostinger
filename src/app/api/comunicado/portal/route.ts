import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  canUserUploadToCio,
  CIO_COOKIE_NAME,
  createCioSession,
  destroyCioSession,
  getCurrentCioUser,
} from '@/lib/cio/cioAuth';
import {
  auditCio,
  cleanSearchQuery,
  classifyReport,
  ensureCioSchema,
  getCioReport,
  getCioSettings,
  lastCioSync,
  nowIso,
  orderedGroups,
  reportGroupNames,
  resolveAudience,
  saveCioSetting,
  searchCioReports,
  setReportGroups,
  slugifyCio,
  validateRegex,
  visibleAreasForUser,
  visibleGroupIds,
  wouldCycle,
} from '@/lib/cio/cioDb';
import { contentHash, htmlToText, sanitizeHtml } from '@/lib/cio/cioSanitize';
import {
  exchangeZohoAuthCode,
  MAX_INGEST_ATTEMPTS,
  retryCioErrorMessage,
  runCioIngestOnce,
  saveManualCioUpload,
} from '@/lib/cio/cioZohoAndIngest';

export const dynamic = 'force-dynamic';

function getTodayRangeUtc(): { start: string; end: string; todayDate: string } {
  const now = new Date();
  // Calcula meia-noite em America/Sao_Paulo (UTC-3)
  const brtTime = new Date(now.getTime() - 3 * 3600 * 1000);
  const yyyy = brtTime.getUTCFullYear();
  const mm = String(brtTime.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(brtTime.getUTCDate()).padStart(2, '0');
  const todayDate = `${yyyy}-${mm}-${dd}`;
  const startUtc = new Date(`${todayDate}T03:00:00Z`);
  const endUtc = new Date(startUtc.getTime() + 86400 * 1000);
  return {
    start: startUtc.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    end: endUtc.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    todayDate,
  };
}

export async function GET(req: Request) {
  try {
    await ensureCioSchema();
    const { searchParams } = new URL(req.url);
    const view = searchParams.get('view') || 'inicio';

    const auth = await getCurrentCioUser();
    const settings = await getCioSettings();

    if (!auth) {
      return NextResponse.json({
        authenticated: false,
        zohoLoginConfigured: Boolean(settings.zoho_login_client_id && settings.zoho_login_client_secret),
        allowedDomain: settings.allowed_domain,
      });
    }

    const { user, csrf } = auth;
    const [areas, sync, podeEnviar] = await Promise.all([
      visibleAreasForUser(user),
      lastCioSync(),
      canUserUploadToCio(user),
    ]);

    const basePayload = {
      authenticated: true,
      user,
      csrf,
      areas,
      sync,
      pode_enviar: podeEnviar,
    };

    // ── 1. Início ──────────────────────────────────────────────────────────────
    if (view === 'inicio') {
      const { start, end } = getTodayRangeUtc();
      const ultimosRes = await searchCioReports(user, { por_pagina: 10, pagina: 1 });
      const hojeRes = await searchCioReports(user, {
        de: start.slice(0, 10),
        ate: end.slice(0, 10),
        por_pagina: 50,
      });
      const alertasRes = await searchCioReports(user, {
        prioridade: 'alta',
        de: start.slice(0, 10),
        por_pagina: 5,
      });
      return NextResponse.json({
        ...basePayload,
        ultimos: ultimosRes.rows,
        hoje: hojeRes.total,
        alertas: alertasRes.rows,
      });
    }

    // ── 2. Hoje ────────────────────────────────────────────────────────────────
    if (view === 'hoje') {
      const { todayDate } = getTodayRangeUtc();
      const hojeRes = await searchCioReports(user, {
        de: todayDate,
        ate: todayDate,
        por_pagina: 50,
      });
      return NextResponse.json({
        ...basePayload,
        rows: hojeRes.rows,
        total: hojeRes.total,
      });
    }

    // ── 3. Áreas ───────────────────────────────────────────────────────────────
    if (view === 'areas') {
      return NextResponse.json(basePayload);
    }

    // ── 4. Busca / Histórico / Área ────────────────────────────────────────────
    if (view === 'busca' || view === 'historico') {
      const q = searchParams.get('q') || '';
      const area = searchParams.get('area') || '';
      const prioridade = searchParams.get('prioridade') || '';
      const de = searchParams.get('de') || '';
      const ate = searchParams.get('ate') || '';
      const status = searchParams.get('status') || '';
      const ordem = searchParams.get('ordem') || 'data';
      const pagina = Math.max(1, parseInt(searchParams.get('pagina') || '1', 10) || 1);

      const res = await searchCioReports(user, {
        q,
        area,
        prioridade,
        de,
        ate,
        status,
        ordem,
        pagina,
      });
      if (q) {
        await auditCio('busca', user.id, '', '', `${q.length} caracteres, ${res.total} resultados`);
      }
      return NextResponse.json({
        ...basePayload,
        rows: res.rows,
        total: res.total,
        params: { q, area, prioridade, de, ate, status, ordem, pagina },
      });
    }

    // ── 5. Pastas de Pesquisa ──────────────────────────────────────────────────
    if (view === 'pastas') {
      const folderRows = await prisma.$queryRawUnsafe<Array<any>>(
        `SELECT * FROM cio_search_folders WHERE active = 1 ORDER BY position, name`,
      );
      const pastas = await Promise.all(
        folderRows.map(async (f) => {
          const sr = await searchCioReports(user, {
            q: f.q,
            area: f.area_slug,
            prioridade: f.priority,
            qualquer: Number(f.match_any) === 1,
            por_pagina: 1,
          });
          return {
            id: Number(f.id),
            name: f.name,
            q: f.q,
            area_slug: f.area_slug,
            priority: f.priority,
            match_any: Number(f.match_any) === 1,
            total: sr.total,
          };
        }),
      );
      return NextResponse.json({
        ...basePayload,
        pastas,
      });
    }

    if (view === 'pasta_detail') {
      const folderId = parseInt(searchParams.get('id') || '0', 10);
      const fRows = await prisma.$queryRawUnsafe<Array<any>>(
        `SELECT * FROM cio_search_folders WHERE id = $1 AND active = 1`,
        folderId,
      );
      if (!fRows[0]) {
        return NextResponse.json({ error: 'Pasta não encontrada' }, { status: 404 });
      }
      const f = fRows[0];
      const pagina = Math.max(1, parseInt(searchParams.get('pagina') || '1', 10) || 1);
      const sr = await searchCioReports(user, {
        q: f.q,
        area: f.area_slug,
        prioridade: f.priority,
        qualquer: Number(f.match_any) === 1,
        pagina,
      });
      return NextResponse.json({
        ...basePayload,
        pasta: { id: Number(f.id), name: f.name, q: f.q },
        rows: sr.rows,
        total: sr.total,
      });
    }

    // ── 6. Detalhe do Relatório ────────────────────────────────────────────────
    if (view === 'detalhe') {
      const reportId = parseInt(searchParams.get('id') || '0', 10);
      const r = await getCioReport(user, reportId);
      if (!r) {
        return NextResponse.json({ error: 'Relatório não encontrado' }, { status: 404 });
      }
      await auditCio('leitura', user.id, String(reportId));

      const [anexos, versoes, grupos] = await Promise.all([
        prisma.$queryRawUnsafe<Array<any>>(
          `SELECT id, filename, size, supported FROM cio_attachments WHERE report_id = $1`,
          reportId,
        ),
        prisma.$queryRawUnsafe<Array<any>>(
          `SELECT version, created_at FROM cio_report_versions WHERE report_id = $1 ORDER BY version DESC`,
          reportId,
        ),
        reportGroupNames(reportId),
      ]);

      let adminExtra = {};
      if (user.is_admin) {
        const [allGroups, allAreas, curGrps] = await Promise.all([
          orderedGroups(true),
          prisma.$queryRawUnsafe<Array<any>>(`SELECT * FROM cio_areas WHERE active = 1 ORDER BY name`),
          prisma.$queryRawUnsafe<Array<{ group_id: number }>>(
            `SELECT group_id FROM cio_report_groups WHERE report_id = $1`,
            reportId,
          ),
        ]);
        adminExtra = {
          all_groups: allGroups,
          all_areas: allAreas.map((a) => ({ id: Number(a.id), slug: a.slug, name: a.name })),
          grupos_atuais: curGrps.map((g) => Number(g.group_id)),
        };
      }

      return NextResponse.json({
        ...basePayload,
        report: {
          id: Number(r.id),
          subject: r.subject,
          sender: r.sender,
          received_at: r.received_at,
          area_id: r.area_id != null ? Number(r.area_id) : null,
          area_name: r.area_name,
          priority: r.priority,
          status: r.status,
          status_reason: r.status_reason,
          version: Number(r.version),
          source: r.source,
          file_mime: r.file_mime,
          description: r.description,
          recipients: r.recipients,
          download_allowed: Number(r.download_allowed) === 1,
          has_original: Boolean(r.file_data_base64 || r.original_path),
          sender_verified: Number(r.sender_verified) === 1,
        },
        anexos: anexos.map((a) => ({
          id: Number(a.id),
          filename: a.filename,
          size: Number(a.size),
          supported: Number(a.supported) === 1,
        })),
        versoes: versoes.map((v) => ({ version: Number(v.version), created_at: v.created_at })),
        grupos,
        ...adminExtra,
      });
    }

    // ── 7. Metadados para Envio Manual ─────────────────────────────────────────
    if (view === 'enviar_meta') {
      if (!podeEnviar) {
        return NextResponse.json({ error: 'Sem permissão para envio' }, { status: 403 });
      }
      const allAreas = await prisma.$queryRawUnsafe<Array<any>>(
        `SELECT id, name FROM cio_areas WHERE active = 1 ORDER BY name`,
      );
      const allGrps = await orderedGroups(true);
      let uploadGrps = allGrps;
      if (!user.is_admin) {
        const allowed = new Set(await visibleGroupIds(user.group_id));
        const parentIds = new Set(allGrps.map((g) => g.parent_id).filter(Boolean));
        uploadGrps = allGrps.filter(
          (g) => allowed.has(g.id) && g.kind !== 'todos' && !parentIds.has(g.id),
        );
      }
      const { todayDate } = getTodayRangeUtc();
      return NextResponse.json({
        ...basePayload,
        destinos: allAreas.map((a) => ({ id: Number(a.id), name: a.name })),
        grupos: uploadGrps,
        hoje: todayDate,
        limite_mb: Number(settings.max_attachment_mb) || 25,
      });
    }

    // ── 8. Telas de Administração (Exclusivas para user.is_admin) ──────────────
    if (view.startsWith('admin_')) {
      if (!user.is_admin) {
        return NextResponse.json({ error: 'Não autorizado' }, { status: 404 });
      }

      if (view === 'admin_index') {
        const statsRows = await prisma.$queryRawUnsafe<Array<{ status: string; cnt: bigint | number }>>(
          `SELECT status, count(*) AS cnt FROM cio_reports GROUP BY status`,
        );
        const stats: Record<string, number> = {
          publicado: 0,
          quarentena: 0,
          despublicado: 0,
          erro: 0,
        };
        for (const sr of statsRows) stats[sr.status] = Number(sr.cnt);

        const [runs, erros, knownUsers, filaRaw, allAreas, allGroups, sourcesRows] = await Promise.all([
          prisma.$queryRawUnsafe<Array<any>>(`SELECT * FROM cio_ingest_runs ORDER BY id DESC LIMIT 10`),
          prisma.$queryRawUnsafe<Array<any>>(
            `SELECT * FROM cio_ingest_errors WHERE resolved = 0 ORDER BY id DESC LIMIT 50`,
          ),
          prisma.$queryRawUnsafe<Array<{ email: string }>>(`SELECT email FROM cio_users WHERE active = 1`),
          prisma.$queryRawUnsafe<Array<any>>(
            `SELECT r.id, r.subject, r.sender, r.received_at, r.status_reason, r.area_id, r.recipients, r.sender_verified,
                    a.name AS area_name
             FROM cio_reports r LEFT JOIN cio_areas a ON a.id = r.area_id
             WHERE r.status = 'quarentena'
             ORDER BY r.received_at DESC LIMIT 100`,
          ),
          prisma.$queryRawUnsafe<Array<any>>(`SELECT * FROM cio_areas WHERE active = 1 ORDER BY name`),
          orderedGroups(true),
          prisma.$queryRawUnsafe<Array<{ email: string }>>(`SELECT email FROM cio_mail_sources`),
        ]);

        const knownSet = new Set(knownUsers.map((u) => u.email.toLowerCase()));
        const monitoredSet = new Set(sourcesRows.map((s) => s.email.toLowerCase()));

        const fila = await Promise.all(
          filaRaw.map(async (r) => {
            const rec = String(r.recipients || '')
              .split(',')
              .map((x) => x.trim().toLowerCase())
              .filter((x) => x && !monitoredSet.has(x));
            const sugGrps = await prisma.$queryRawUnsafe<Array<{ group_id: number }>>(
              `SELECT group_id FROM cio_report_groups WHERE report_id = $1`,
              Number(r.id),
            );
            return {
              id: Number(r.id),
              subject: r.subject,
              sender: r.sender,
              received_at: r.received_at,
              status_reason: r.status_reason,
              area_id: r.area_id != null ? Number(r.area_id) : null,
              area_name: r.area_name,
              sender_verified: Number(r.sender_verified) === 1,
              reconhecidos: rec.filter((x) => knownSet.has(x)),
              ignorados: rec.filter((x) => !knownSet.has(x)),
              grupos_sugeridos: sugGrps.map((g) => Number(g.group_id)),
            };
          }),
        );

        return NextResponse.json({
          ...basePayload,
          stats,
          runs: runs.map((r) => ({
            ...r,
            id: Number(r.id),
            fetched: Number(r.fetched),
            new: Number(r.new),
            versions: Number(r.versions),
            duplicates: Number(r.duplicates),
            skipped: Number(r.skipped),
            errors: Number(r.errors),
            ok: Number(r.ok) === 1,
          })),
          erros: erros.map((e) => ({
            ...e,
            id: Number(e.id),
            attempts: Number(e.attempts),
          })),
          fila,
          max_tentativas: MAX_INGEST_ATTEMPTS,
          all_areas: allAreas.map((a) => ({ id: Number(a.id), name: a.name, slug: a.slug })),
          all_groups: allGroups,
          versao: '0.9.2',
        });
      }

      if (view === 'admin_fontes') {
        const fontes = await prisma.$queryRawUnsafe<Array<any>>(
          `SELECT * FROM cio_mail_sources ORDER BY active DESC, email`,
        );
        return NextResponse.json({
          ...basePayload,
          fontes: fontes.map((f) => ({
            id: Number(f.id),
            email: f.email,
            require_prefix: Number(f.require_prefix) === 1,
            active: Number(f.active) === 1,
            note: f.note,
            created_at: f.created_at,
          })),
          prefixo: settings.subject_prefix,
          contas: settings.mail_account_ids,
        });
      }

      if (view === 'admin_regras') {
        const [rules, allGroups, allAreas] = await Promise.all([
          prisma.$queryRawUnsafe<Array<any>>(
            `SELECT r.*, a.name AS area_name FROM cio_classification_rules r LEFT JOIN cio_areas a ON a.id = r.area_id ORDER BY r.position, r.id`,
          ),
          orderedGroups(true),
          prisma.$queryRawUnsafe<Array<any>>(`SELECT * FROM cio_areas ORDER BY name`),
        ]);
        return NextResponse.json({
          ...basePayload,
          rules: rules.map((r) => ({
            id: Number(r.id),
            position: Number(r.position),
            name: r.name,
            sender_pattern: r.sender_pattern,
            subject_regex: r.subject_regex,
            area_id: r.area_id != null ? Number(r.area_id) : 0,
            area_name: r.area_name,
            priority: r.priority,
            group_id: r.group_id != null ? Number(r.group_id) : 0,
            audience_mode: r.audience_mode || 'destinatarios',
            action: r.action,
            active: Number(r.active) === 1,
          })),
          all_groups: allGroups,
          all_areas: allAreas.map((a) => ({ id: Number(a.id), name: a.name, slug: a.slug })),
        });
      }

      if (view === 'admin_areas') {
        const rows = await prisma.$queryRawUnsafe<Array<any>>(
          `SELECT a.*, (SELECT count(*) FROM cio_reports r WHERE r.area_id = a.id) AS total
           FROM cio_areas a ORDER BY a.active DESC, a.name`,
        );
        return NextResponse.json({
          ...basePayload,
          lista: rows.map((a) => ({
            id: Number(a.id),
            slug: a.slug,
            name: a.name,
            active: Number(a.active) === 1,
            total: Number(a.total),
          })),
        });
      }

      if (view === 'admin_pastas') {
        const [rows, allAreas] = await Promise.all([
          prisma.$queryRawUnsafe<Array<any>>(
            `SELECT * FROM cio_search_folders ORDER BY active DESC, position, name`,
          ),
          prisma.$queryRawUnsafe<Array<any>>(`SELECT slug, name FROM cio_areas WHERE active = 1 ORDER BY name`),
        ]);
        return NextResponse.json({
          ...basePayload,
          lista: rows.map((f) => ({
            id: Number(f.id),
            name: f.name,
            q: f.q,
            area_slug: f.area_slug,
            priority: f.priority,
            position: Number(f.position),
            active: Number(f.active) === 1,
            match_any: Number(f.match_any) === 1,
          })),
          all_areas: allAreas,
        });
      }

      if (view === 'admin_grupos') {
        const [allGroups, countsRows, visRows] = await Promise.all([
          orderedGroups(false),
          prisma.$queryRawUnsafe<Array<any>>(
            `SELECT g.id,
               (SELECT count(*) FROM cio_users u WHERE u.group_id = g.id AND u.active = 1) AS pessoas,
               (SELECT count(*) FROM cio_report_groups rg WHERE rg.group_id = g.id) AS relatorios
             FROM cio_groups g`,
          ),
          prisma.$queryRawUnsafe<Array<{ viewer_group_id: number; content_group_id: number }>>(
            `SELECT viewer_group_id, content_group_id FROM cio_group_visibility`,
          ),
        ]);
        const countsMap: Record<number, { pessoas: number; relatorios: number }> = {};
        for (const c of countsRows) {
          countsMap[Number(c.id)] = { pessoas: Number(c.pessoas), relatorios: Number(c.relatorios) };
        }
        const seesMap: Record<number, number[]> = {};
        for (const v of visRows) {
          const vid = Number(v.viewer_group_id);
          if (!seesMap[vid]) seesMap[vid] = [];
          seesMap[vid].push(Number(v.content_group_id));
        }
        return NextResponse.json({
          ...basePayload,
          lista: allGroups.map((g) => ({
            ...g,
            pessoas: countsMap[g.id]?.pessoas || 0,
            relatorios: countsMap[g.id]?.relatorios || 0,
          })),
          sees: seesMap,
        });
      }

      if (view === 'admin_usuarios') {
        const [allGroups, usersRows] = await Promise.all([
          orderedGroups(false),
          prisma.$queryRawUnsafe<Array<any>>(`SELECT * FROM cio_users ORDER BY email`),
        ]);
        const pathById: Record<number, string> = {};
        for (const g of allGroups) pathById[g.id] = g.caminho;
        return NextResponse.json({
          ...basePayload,
          users: usersRows.map((u) => ({
            id: Number(u.id),
            email: u.email,
            name: u.name,
            role: u.role,
            active: Number(u.active) === 1,
            group_id: u.group_id != null ? Number(u.group_id) : null,
            group_name: u.group_id != null ? pathById[Number(u.group_id)] || '' : '',
            last_login_at: u.last_login_at,
          })),
          all_groups: allGroups.filter((g) => g.active === 1 && g.kind !== 'todos'),
        });
      }

      if (view === 'admin_auditoria') {
        const rows = await prisma.$queryRawUnsafe<Array<any>>(
          `SELECT l.*, u.email FROM cio_audit_log l LEFT JOIN cio_users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 300`,
        );
        return NextResponse.json({
          ...basePayload,
          rows: rows.map((r) => ({
            id: Number(r.id),
            at: r.at,
            email: r.email || 'sistema',
            action: r.action,
            target: r.target,
            details: r.details,
          })),
        });
      }

      if (view === 'admin_zoho') {
        return NextResponse.json({
          ...basePayload,
          zohoConfig: {
            allowed_domain: settings.allowed_domain,
            subject_prefix: settings.subject_prefix,
            mail_account_ids: settings.mail_account_ids,
            workdrive_root_folder_id: settings.workdrive_root_folder_id,
            zoho_ingest_client_id: settings.zoho_ingest_client_id,
            has_ingest_secret: Boolean(settings.zoho_ingest_client_secret),
            has_ingest_refresh_token: Boolean(settings.zoho_ingest_refresh_token),
            zoho_login_client_id: settings.zoho_login_client_id,
            has_login_secret: Boolean(settings.zoho_login_client_secret),
            ingest_enabled: settings.ingest_enabled === 'true',
            require_dmarc: settings.require_dmarc !== 'false',
            max_attachment_mb: settings.max_attachment_mb,
            admin_alert_email: settings.admin_alert_email,
          },
        });
      }
    }

    return NextResponse.json({ error: 'Visualização inválida' }, { status: 400 });
  } catch (err: any) {
    console.error('[CIO Portal GET]', err);
    return NextResponse.json({ error: err?.message || 'Erro interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureCioSchema();
    const contentType = req.headers.get('content-type') || '';

    // ── Caso 1: Upload Manual multipart/form-data ─────────────────────────────
    if (contentType.includes('multipart/form-data')) {
      const auth = await getCurrentCioUser();
      if (!auth) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
      const canUp = await canUserUploadToCio(auth.user);
      if (!canUp) return NextResponse.json({ error: 'Sem permissão para envio' }, { status: 403 });

      const form = await req.formData();
      const titulo = String(form.get('titulo') || '').trim();
      const descricao = String(form.get('descricao') || '').trim();
      const areaId = parseInt(String(form.get('area_id') || '0'), 10);
      const priority = String(form.get('priority') || 'normal') as 'baixa' | 'normal' | 'alta';
      const dataRef = String(form.get('data') || '').trim();
      const groupIds = form
        .getAll('grupos')
        .map((v) => parseInt(String(v), 10))
        .filter((n) => !isNaN(n) && n > 0);
      const file = form.get('arquivo') as File | null;

      if (!titulo || titulo.length > 300) {
        return NextResponse.json({ error: 'Informe um título (até 300 caracteres).' }, { status: 400 });
      }
      if (!areaId) {
        return NextResponse.json({ error: 'Escolha a área (assunto) do arquivo.' }, { status: 400 });
      }
      if (groupIds.length === 0) {
        return NextResponse.json({ error: 'Escolha ao menos um grupo que poderá ver o arquivo.' }, { status: 400 });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataRef)) {
        return NextResponse.json({ error: 'Data de referência inválida.' }, { status: 400 });
      }
      if (!file) {
        return NextResponse.json({ error: 'Selecione um arquivo PDF, JPG ou PNG.' }, { status: 400 });
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const reportId = await saveManualCioUpload({
        uploaderEmail: auth.user.email,
        title: titulo,
        description: descricao,
        areaId,
        priority: ['baixa', 'normal', 'alta'].includes(priority) ? priority : 'normal',
        groupIds,
        referenceDate: dataRef,
        fileBuffer: buf,
      });

      await auditCio('envio_manual', auth.user.id, String(reportId), '', `${buf.length} bytes`);
      return NextResponse.json({ ok: true, reportId });
    }

    // ── Caso 2: Ações JSON ────────────────────────────────────────────────────
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    // Login por e-mail corporativo autorizado (verifica se o e-mail está ativo em cio_users)
    if (action === 'login_email') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!email) {
        return NextResponse.json({ error: 'Informe seu e-mail corporativo.' }, { status: 400 });
      }
      const uRows = await prisma.$queryRawUnsafe<Array<any>>(
        `SELECT * FROM cio_users WHERE email = $1 AND active = 1`,
        email,
      );
      if (!uRows[0]) {
        await auditCio('login_negado', null, email, '', 'e-mail fora da lista de autorizados');
        return NextResponse.json(
          { error: 'Seu acesso ainda não foi liberado na Central de Inteligência. Fale com o administrador.' },
          { status: 403 },
        );
      }
      const { token } = await createCioSession(Number(uRows[0].id));
      await auditCio('login', Number(uRows[0].id), email);
      const resp = NextResponse.json({ ok: true });
      resp.cookies.set(CIO_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 86400,
      });
      return resp;
    }

    if (action === 'logout') {
      const auth = await getCurrentCioUser();
      if (auth) {
        await auditCio('logout', auth.user.id);
      }
      const cookieHeader = req.headers.get('cookie') || '';
      const match = cookieHeader.match(new RegExp(`${CIO_COOKIE_NAME}=([^;]+)`));
      if (match?.[1]) {
        await destroyCioSession(match[1]);
      }
      const resp = NextResponse.json({ ok: true });
      resp.cookies.delete(CIO_COOKIE_NAME);
      return resp;
    }

    // Todas as demais ações exigem usuário autenticado
    const auth = await getCurrentCioUser();
    if (!auth) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }
    const { user } = auth;

    // Publicação direta de Comunicado / Relatório em texto/HTML pelo portal
    if (action === 'create_comunicado') {
      const canUp = await canUserUploadToCio(user);
      if (!canUp) return NextResponse.json({ error: 'Sem permissão para publicar' }, { status: 403 });

      const title = String(body.title || '').trim();
      const htmlContent = String(body.content || '').trim();
      const areaId = Number(body.area_id || 0);
      const priority = ['baixa', 'normal', 'alta'].includes(body.priority) ? body.priority : 'normal';
      const groupIds: number[] = Array.isArray(body.group_ids)
        ? body.group_ids.map((n: any) => Number(n)).filter((n: number) => n > 0)
        : [];

      if (!title || !htmlContent || !areaId || groupIds.length === 0) {
        return NextResponse.json(
          { error: 'Preencha o título, área, grupos de acesso e o conteúdo do comunicado.' },
          { status: 400 },
        );
      }

      const formattedHtml = /<[a-z][\s\S]*>/i.test(htmlContent)
        ? htmlContent
        : htmlContent
            .split(/\n+/)
            .map((p) => `<p>${p}</p>`)
            .join('');
      const sanitized = sanitizeHtml(formattedHtml);
      const textPlain = `${title}\n\n${htmlToText(sanitized)}`;
      const digest = contentHash(sanitized);

      const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
        `INSERT INTO cio_reports(
           zoho_message_id, account_id, folder_id, sender, subject, received_at, area_id,
           priority, confidentiality, status, status_reason, content_sha256, version,
           body_html_sanitized, text_plain, original_path, file_data_base64, source, sender_verified
         ) VALUES ($1,'manual','',$2,$3,$4,$5,$6,'interno','publicado',$7,$8,1,$9,$10,$11,$12,'email',1)
         RETURNING id`,
        `comunicado-${Date.now()}`,
        user.email,
        title.slice(0, 300),
        nowIso(),
        areaId,
        priority,
        `publicado no portal por ${user.email}`,
        digest,
        sanitized,
        textPlain,
        `comunicado-${Date.now()}.html`,
        Buffer.from(sanitized, 'utf8').toString('base64'),
      );
      const reportId = Number(inserted[0].id);
      await setReportGroups(reportId, groupIds);
      await auditCio('comunicado_criado', user.id, String(reportId), '', title.slice(0, 100));
      return NextResponse.json({ ok: true, reportId });
    }

    // ── Ações Administrativas ─────────────────────────────────────────────────
    if (!user.is_admin) {
      return NextResponse.json({ error: 'Apenas administradores podem realizar esta ação.' }, { status: 403 });
    }

    if (action === 'admin_report_action') {
      const reportId = Number(body.report_id || 0);
      const acao = String(body.acao || '');
      const areaId = Number(body.area_id || 0) || null;
      const groupIds: number[] = Array.isArray(body.group_ids)
        ? body.group_ids.map((n: any) => Number(n)).filter((n: number) => n > 0)
        : [];
      const confirmarRemetente = Boolean(body.confirmar_remetente);

      const rows = await prisma.$queryRawUnsafe<Array<any>>(
        `SELECT * FROM cio_reports WHERE id = $1`,
        reportId,
      );
      if (!rows[0]) return NextResponse.json({ error: 'Relatório não encontrado' }, { status: 404 });
      const r = rows[0];

      if (acao === 'publicar') {
        if (Number(r.sender_verified) !== 1 && !confirmarRemetente) {
          return NextResponse.json(
            { error: 'Remetente não autenticado: marque a confirmação antes de publicar.' },
            { status: 400 },
          );
        }
        if (groupIds.length === 0) {
          return NextResponse.json(
            { error: 'Escolha ao menos um grupo antes de publicar.' },
            { status: 400 },
          );
        }
        await prisma.$executeRawUnsafe(
          `UPDATE cio_reports SET status = 'publicado', area_id = $1, status_reason = 'publicado manualmente', updated_at = $2 WHERE id = $3`,
          areaId || r.area_id,
          nowIso(),
          reportId,
        );
        await setReportGroups(reportId, groupIds);
      } else if (acao === 'despublicar' || acao === 'quarentena') {
        await prisma.$executeRawUnsafe(
          `UPDATE cio_reports SET status = $1, status_reason = $2, updated_at = $3 WHERE id = $4`,
          acao === 'despublicar' ? 'despublicado' : 'quarentena',
          `${acao} manual`,
          nowIso(),
          reportId,
        );
      } else {
        return NextResponse.json({ error: 'Ação inválida' }, { status: 400 });
      }

      await auditCio(`admin_${acao}`, user.id, String(reportId));
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_save_rule') {
      const ruleId = Number(body.rule_id || 0);
      const name = String(body.name || '').trim().slice(0, 100);
      const position = Number(body.position || 100);
      const senderPattern = String(body.sender_pattern || '').trim();
      const subjectRegex = String(body.subject_regex || '').trim();
      const areaId = Number(body.area_id || 0) || null;
      const priority = ['baixa', 'normal', 'alta'].includes(body.priority) ? body.priority : 'normal';
      const groupId = Number(body.group_id || 0) || null;
      const audienceMode = body.audience_mode === 'fixo' ? 'fixo' : 'destinatarios';
      const ruleAction = body.rule_action === 'publicar' ? 'publicar' : 'quarentena';
      const active = body.active ? 1 : 0;

      for (const pat of [senderPattern, subjectRegex]) {
        const err = validateRegex(pat);
        if (err) return NextResponse.json({ error: err }, { status: 400 });
      }

      if (ruleId > 0) {
        await prisma.$executeRawUnsafe(
          `UPDATE cio_classification_rules
           SET position = $1, name = $2, sender_pattern = $3, subject_regex = $4, area_id = $5,
               priority = $6, group_id = $7, audience_mode = $8, action = $9, active = $10
           WHERE id = $11`,
          position,
          name,
          senderPattern,
          subjectRegex,
          areaId,
          priority,
          groupId,
          audienceMode,
          ruleAction,
          active,
          ruleId,
        );
      } else {
        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_classification_rules(position, name, sender_pattern, subject_regex, area_id, priority, group_id, audience_mode, action, active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          position,
          name,
          senderPattern,
          subjectRegex,
          areaId,
          priority,
          groupId,
          audienceMode,
          ruleAction,
          active,
        );
      }

      await auditCio('regra_alterada', user.id, String(ruleId || 'nova'), '', name);
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_reclassify') {
      const qRows = await prisma.$queryRawUnsafe<Array<any>>(
        `SELECT id, sender, subject, folder_id, recipients FROM cio_reports WHERE status = 'quarentena' AND source = 'email' AND sender_verified = 1`,
      );
      const srcRows = await prisma.$queryRawUnsafe<Array<{ email: string }>>(`SELECT email FROM cio_mail_sources`);
      const monitored = new Set(srcRows.map((s) => s.email.toLowerCase()));
      let publishedCount = 0;

      for (const r of qRows) {
        const c = await classifyReport(r.sender, r.subject, r.folder_id);
        const rec = String(r.recipients || '')
          .split(',')
          .filter(Boolean);
        const aud = await resolveAudience(
          c.group_id,
          c.audience_mode,
          rec,
          new Set([...monitored, String(r.sender).toLowerCase()]),
        );
        const nextStatus = c.status === 'publicado' && aud.group_ids.length > 0 && !aud.broader ? 'publicado' : 'quarentena';
        await prisma.$executeRawUnsafe(
          `UPDATE cio_reports SET area_id = $1, priority = $2, status = $3, status_reason = $4, rule_id = $5, updated_at = $6 WHERE id = $7`,
          c.area_id,
          c.priority,
          nextStatus,
          `${c.reason}; público: ${aud.reason}`,
          c.rule_id,
          nowIso(),
          Number(r.id),
        );
        await setReportGroups(Number(r.id), aud.group_ids);
        if (nextStatus === 'publicado') publishedCount += 1;
      }

      await auditCio('reclassificar', user.id, '', '', `${publishedCount} publicados`);
      return NextResponse.json({ ok: true, publishedCount });
    }

    if (action === 'admin_save_source') {
      const sourceId = Number(body.source_id || 0);
      const email = String(body.email || '').trim().toLowerCase();
      const note = String(body.note || '').trim().slice(0, 200);
      const reqPrefix = body.require_prefix ? 1 : 0;
      const active = body.active ? 1 : 0;

      if (sourceId > 0) {
        await prisma.$executeRawUnsafe(
          `UPDATE cio_mail_sources SET require_prefix = $1, active = $2, note = $3 WHERE id = $4`,
          reqPrefix,
          active,
          note,
          sourceId,
        );
        await auditCio('fonte_alterada', user.id, String(sourceId), '', `ativa=${active} prefixo=${reqPrefix}`);
      } else {
        if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) {
          return NextResponse.json({ error: 'E-mail inválido.' }, { status: 400 });
        }
        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_mail_sources(email, require_prefix, active, note) VALUES ($1, $2, $3, $4)
           ON CONFLICT (email) DO UPDATE SET require_prefix = EXCLUDED.require_prefix, active = EXCLUDED.active, note = EXCLUDED.note`,
          email,
          reqPrefix,
          active,
          note,
        );
        await auditCio('fonte_alterada', user.id, email, '', `ativa=${active} prefixo=${reqPrefix}`);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_save_area') {
      const areaId = Number(body.area_id || 0);
      const name = String(body.name || '').trim().slice(0, 60);
      const active = body.active ? 1 : 0;
      if (!name) return NextResponse.json({ error: 'Informe o nome da área.' }, { status: 400 });

      if (areaId > 0) {
        await prisma.$executeRawUnsafe(
          `UPDATE cio_areas SET name = $1, active = $2 WHERE id = $3`,
          name,
          active,
          areaId,
        );
      } else {
        const slug = slugifyCio(name);
        if (!slug) return NextResponse.json({ error: 'Nome de área inválido.' }, { status: 400 });
        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_areas(slug, name, active) VALUES ($1, $2, $3)`,
          slug,
          name,
          active,
        );
      }
      await auditCio('area_alterada', user.id, name, '', `ativa=${active}`);
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_save_folder') {
      const folderId = Number(body.folder_id || 0);
      const name = String(body.name || '').trim().slice(0, 80);
      const q = cleanSearchQuery(body.q);
      const areaSlug = String(body.area_slug || '').slice(0, 40);
      const priority = ['baixa', 'normal', 'alta'].includes(body.priority) ? body.priority : '';
      const position = Number(body.position || 100);
      const active = body.active ? 1 : 0;
      const matchAny = body.match_any ? 1 : 0;

      if (!name) return NextResponse.json({ error: 'Informe o nome da pasta.' }, { status: 400 });

      if (folderId > 0) {
        await prisma.$executeRawUnsafe(
          `UPDATE cio_search_folders SET name = $1, q = $2, area_slug = $3, priority = $4, position = $5, active = $6, match_any = $7 WHERE id = $8`,
          name,
          q,
          areaSlug,
          priority,
          position,
          active,
          matchAny,
          folderId,
        );
      } else {
        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_search_folders(name, q, area_slug, priority, position, active, match_any)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          name,
          q,
          areaSlug,
          priority,
          position,
          active,
          matchAny,
        );
      }
      await auditCio('pasta_alterada', user.id, name);
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_save_group') {
      let gid = Number(body.group_id || 0);
      const name = String(body.name || '').trim().slice(0, 60);
      const kind = body.kind === 'franqueado' ? 'franqueado' : 'interno';
      const parentId = Number(body.parent_id || 0) || null;
      const position = Number(body.position || 100);
      const canUpload = body.can_upload ? 1 : 0;
      const active = body.active ? 1 : 0;
      const sees: number[] = Array.isArray(body.sees)
        ? body.sees.map((n: any) => Number(n)).filter((n: number) => n > 0)
        : [];

      if (!name) return NextResponse.json({ error: 'Informe o nome do grupo.' }, { status: 400 });
      if (gid && parentId && (await wouldCycle(gid, parentId))) {
        return NextResponse.json(
          { error: 'Grupo pai inválido: um grupo não pode ficar dentro de si mesmo nem de um subgrupo seu.' },
          { status: 400 },
        );
      }

      if (gid > 0) {
        await prisma.$executeRawUnsafe(
          `UPDATE cio_groups SET name = $1, kind = $2, can_upload = $3, position = $4, active = $5, parent_id = $6 WHERE id = $7 AND kind <> 'todos'`,
          name,
          kind,
          canUpload,
          position,
          active,
          parentId,
          gid,
        );
      } else {
        const slug = slugifyCio(name);
        const ins = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
          `INSERT INTO cio_groups(slug, name, kind, can_upload, position, active, parent_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          slug,
          name,
          kind,
          canUpload,
          position,
          active,
          parentId,
        );
        gid = Number(ins[0].id);
      }

      await prisma.$executeRawUnsafe(`DELETE FROM cio_group_visibility WHERE viewer_group_id = $1`, gid);
      await prisma.$executeRawUnsafe(
        `INSERT INTO cio_group_visibility(viewer_group_id, content_group_id) VALUES ($1, $1) ON CONFLICT DO NOTHING`,
        gid,
      );
      for (const otherId of sees) {
        if (otherId !== gid) {
          await prisma.$executeRawUnsafe(
            `INSERT INTO cio_group_visibility(viewer_group_id, content_group_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            gid,
            otherId,
          );
        }
      }

      await auditCio('grupo_alterado', user.id, String(gid), '', name);
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_save_user') {
      const email = String(body.email || '').trim().toLowerCase();
      const name = String(body.name || '').trim().slice(0, 100);
      const role = body.is_admin ? 'admin' : 'operacional';
      const groupId = Number(body.group_id || 0) || null;
      const active = body.active ? 1 : 0;

      if (!email || !email.includes('@')) {
        return NextResponse.json({ error: 'Informe um e-mail válido.' }, { status: 400 });
      }

      const curRows = await prisma.$queryRawUnsafe<Array<any>>(
        `SELECT role, active FROM cio_users WHERE email = $1`,
        email,
      );
      if (curRows[0] && curRows[0].role === 'admin' && Number(curRows[0].active) === 1 && (role !== 'admin' || !active)) {
        const others = await prisma.$queryRawUnsafe<Array<{ cnt: bigint | number }>>(
          `SELECT count(*) AS cnt FROM cio_users WHERE role = 'admin' AND active = 1 AND email <> $1`,
          email,
        );
        if (Number(others[0]?.cnt || 0) === 0) {
          return NextResponse.json(
            { error: 'Não é possível remover o último administrador ativo. Cadastre outro antes.' },
            { status: 400 },
          );
        }
      }

      await prisma.$executeRawUnsafe(
        `INSERT INTO cio_users(email, name, role, active, group_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, active = EXCLUDED.active, group_id = EXCLUDED.group_id`,
        email,
        name,
        role,
        active,
        groupId,
      );

      if (!active) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM cio_sessions WHERE user_id IN (SELECT id FROM cio_users WHERE email = $1)`,
          email,
        );
      }

      await auditCio('usuario_alterado', user.id, email, '', `admin=${role === 'admin'} grupo=${groupId} ativo=${active}`);
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_save_zoho') {
      const fields: Array<[string, string | undefined]> = [
        ['allowed_domain', body.allowed_domain],
        ['subject_prefix', body.subject_prefix],
        ['mail_account_ids', body.mail_account_ids],
        ['workdrive_root_folder_id', body.workdrive_root_folder_id],
        ['zoho_ingest_client_id', body.zoho_ingest_client_id],
        ['zoho_login_client_id', body.zoho_login_client_id],
        ['ingest_enabled', body.ingest_enabled ? 'true' : 'false'],
        ['require_dmarc', body.require_dmarc ? 'true' : 'false'],
        ['max_attachment_mb', String(body.max_attachment_mb || '25')],
        ['admin_alert_email', body.admin_alert_email],
      ];
      for (const [k, v] of fields) {
        if (v !== undefined) await saveCioSetting(k, String(v).trim());
      }
      if (body.zoho_ingest_client_secret && !String(body.zoho_ingest_client_secret).includes('••••')) {
        await saveCioSetting('zoho_ingest_client_secret', String(body.zoho_ingest_client_secret).trim());
      }
      if (body.zoho_ingest_refresh_token && !String(body.zoho_ingest_refresh_token).includes('••••')) {
        await saveCioSetting('zoho_ingest_refresh_token', String(body.zoho_ingest_refresh_token).trim());
      }
      if (body.zoho_login_client_secret && !String(body.zoho_login_client_secret).includes('••••')) {
        await saveCioSetting('zoho_login_client_secret', String(body.zoho_login_client_secret).trim());
      }
      await auditCio('zoho_config_alterada', user.id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_exchange_zoho_code') {
      const code = String(body.code || '').trim();
      if (!code) return NextResponse.json({ error: 'Informe o código gerado no Zoho API Console.' }, { status: 400 });
      const res = await exchangeZohoAuthCode(code);
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
      await auditCio('zoho_token_gerado', user.id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'admin_run_ingest') {
      await auditCio('ingestao_manual', user.id);
      const res = await runCioIngestOnce({ mode: 'manual' });
      return NextResponse.json({ ok: true, result: res });
    }

    if (action === 'admin_retry_error') {
      const errorId = Number(body.error_id || 0);
      const ok = await retryCioErrorMessage(errorId);
      if (!ok) return NextResponse.json({ error: 'Erro não encontrado' }, { status: 404 });
      await auditCio('erro_tentar_de_novo', user.id, String(errorId));
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Ação desconhecida' }, { status: 400 });
  } catch (err: any) {
    console.error('[CIO Portal POST]', err);
    return NextResponse.json({ error: err?.message || 'Erro interno' }, { status: 500 });
  }
}

/**
 * Central de Inteligência Operacional (CIO) — Banco de Dados, RBAC, Grupos Hierárquicos,
 * Regras de Classificação e Busca em Português.
 *
 * Port 1:1 de `cio/db.py`, `cio/schema_postgres.sql`, `cio/groups.py`, `cio/classify.py`
 * e `cio/access.py` do repositório https://github.com/lfmiguel1-ops/cio-portal,
 * integrado nativamente ao PostgreSQL do portal Europcar Brasil (`cio_*`).
 */
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { contentHash, htmlToText, sanitizeHtml } from './cioSanitize';

export interface CioUser {
  id: number;
  email: string;
  name: string;
  role: 'operacional' | 'gestor' | 'admin';
  active: number;
  group_id: number | null;
  visible_groups: number[];
  is_admin: boolean;
}

export interface CioGroup {
  id: number;
  slug: string;
  name: string;
  kind: 'todos' | 'interno' | 'franqueado';
  can_upload: number;
  position: number;
  active: number;
  parent_id: number | null;
  nivel: number;
  caminho: string;
  pessoas?: number;
  relatorios?: number;
}

export interface CioClassification {
  area_id: number | null;
  priority: 'baixa' | 'normal' | 'alta';
  confidentiality: 'interno' | 'interno-gestores' | 'restrito';
  status: 'publicado' | 'quarentena';
  rule_id: number | null;
  reason: string;
  group_id: number | null;
  audience_mode: 'destinatarios' | 'fixo';
}

export interface CioAudience {
  group_ids: number[];
  reason: string;
  broader: boolean;
  unknown: string[];
}

export interface CioSearchParams {
  q?: string;
  area?: string;
  prioridade?: string;
  de?: string;
  ate?: string;
  status?: string;
  ordem?: string;
  qualquer?: boolean;
  pagina?: number;
  por_pagina?: number;
}

export const nowIso = (): string => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

const DEFAULT_AREAS: Array<[string, string]> = [
  ['atendimento', 'Atendimento'],
  ['comercial', 'Comercial'],
  ['operacao', 'Operação'],
  ['financeiro', 'Financeiro'],
  ['tecnologia', 'Tecnologia'],
  ['comunicados', 'Comunicados'],
];

const DEFAULT_GROUPS: Array<[string, string, string, number, number]> = [
  ['todos', 'Todos', 'todos', 0, 0],
  ['diretoria', 'Diretoria', 'interno', 1, 10],
  ['gestores', 'Gestores', 'interno', 1, 20],
  ['financeiro', 'Financeiro', 'interno', 1, 25],
  ['geral', 'Geral', 'interno', 0, 30],
  ['franqueados', 'Franqueados', 'franqueado', 0, 40],
];

const DEFAULT_VISIBILITY: Record<string, string[]> = {
  diretoria: ['gestores', 'financeiro', 'geral', 'franqueados'],
  gestores: ['geral'],
  financeiro: ['geral'],
};

const INITIAL_RULES: Array<[number, number, string, string, string, string, string, string, string]> = [
  [1, 10, 'Relatório de reservas', '^callcenter@europcar\\.com\\.br$', 'Relatório de reservas', 'comercial', 'normal', 'interno-gestores', 'gestores'],
  [2, 20, 'Zoho Desk – Resumo diário', '', 'Zoho Desk\\s*[–-]\\s*Resumo diário', 'atendimento', 'normal', 'interno', 'geral'],
  [3, 30, 'Atendimento – alertas', '^callcenter@europcar\\.com\\.br$', '\\[Atendimento Europcar\\]', 'atendimento', 'alta', 'interno', 'geral'],
  [4, 40, 'Diagnóstico de tickets', '^callcenter@europcar\\.com\\.br$', '\\[Diagnóstico Europcar\\]', 'atendimento', 'normal', 'interno-gestores', 'gestores'],
  [5, 50, 'Agente COMPLETO INTEGRAL', '^callcenter@europcar\\.com\\.br$', 'COMPLETO INTEGRAL', 'atendimento', 'alta', 'interno-gestores', 'gestores'],
];

let schemaReadyPromise: Promise<void> | null = null;

export function slugifyCio(name: string): string {
  const base = String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return base
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .join('-')
    .slice(0, 40);
}

/**
 * Cria (de forma idempotente) todas as tabelas `cio_*` no PostgreSQL e popula áreas,
 * grupos de acesso, regras iniciais, fontes de e-mail e usuários administradores.
 */
export async function ensureCioSchema(): Promise<void> {
  if (schemaReadyPromise) return schemaReadyPromise;
  schemaReadyPromise = (async () => {
    try {
      const statements = [
        `CREATE TABLE IF NOT EXISTS cio_schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS cio_areas (
          id SERIAL PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          active INTEGER NOT NULL DEFAULT 1
        )`,
        `CREATE TABLE IF NOT EXISTS cio_groups (
          id SERIAL PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'interno' CHECK (kind IN ('todos','interno','franqueado')),
          can_upload INTEGER NOT NULL DEFAULT 0,
          position INTEGER NOT NULL DEFAULT 100,
          active INTEGER NOT NULL DEFAULT 1,
          parent_id INTEGER
        )`,
        `CREATE TABLE IF NOT EXISTS cio_group_visibility (
          viewer_group_id INTEGER NOT NULL REFERENCES cio_groups(id) ON DELETE CASCADE,
          content_group_id INTEGER NOT NULL REFERENCES cio_groups(id) ON DELETE CASCADE,
          PRIMARY KEY (viewer_group_id, content_group_id)
        )`,
        `CREATE TABLE IF NOT EXISTS cio_users (
          id SERIAL PRIMARY KEY,
          email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
          name TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL CHECK (role IN ('operacional','gestor','admin')),
          active INTEGER NOT NULL DEFAULT 1,
          group_id INTEGER,
          created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          last_login_at TEXT
        )`,
        `CREATE TABLE IF NOT EXISTS cio_reports (
          id SERIAL PRIMARY KEY,
          zoho_message_id TEXT NOT NULL,
          account_id TEXT NOT NULL,
          folder_id TEXT NOT NULL DEFAULT '',
          sender TEXT NOT NULL,
          subject TEXT NOT NULL,
          received_at TEXT NOT NULL,
          area_id INTEGER REFERENCES cio_areas(id),
          priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('baixa','normal','alta')),
          confidentiality TEXT NOT NULL DEFAULT 'restrito' CHECK (confidentiality IN ('interno','interno-gestores','restrito')),
          status TEXT NOT NULL DEFAULT 'quarentena' CHECK (status IN ('publicado','quarentena','despublicado','erro')),
          status_reason TEXT NOT NULL DEFAULT '',
          rule_id INTEGER,
          content_sha256 TEXT NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          body_html_sanitized TEXT NOT NULL DEFAULT '',
          text_plain TEXT NOT NULL DEFAULT '',
          original_path TEXT NOT NULL DEFAULT '',
          file_data_base64 TEXT NOT NULL DEFAULT '',
          workdrive_html_id TEXT NOT NULL DEFAULT '',
          workdrive_eml_id TEXT NOT NULL DEFAULT '',
          download_allowed INTEGER NOT NULL DEFAULT 1,
          source TEXT NOT NULL DEFAULT 'email',
          file_path TEXT NOT NULL DEFAULT '',
          file_mime TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          recipients TEXT NOT NULL DEFAULT '',
          attachments_pending INTEGER NOT NULL DEFAULT 0,
          sender_verified INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          updated_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          UNIQUE (account_id, zoho_message_id)
        )`,
        `CREATE INDEX IF NOT EXISTS ix_cio_reports_received ON cio_reports(received_at DESC)`,
        `CREATE INDEX IF NOT EXISTS ix_cio_reports_status_area ON cio_reports(status, area_id)`,
        `CREATE INDEX IF NOT EXISTS ix_cio_reports_twin ON cio_reports(account_id, content_sha256)`,
        `CREATE TABLE IF NOT EXISTS cio_report_groups (
          report_id INTEGER NOT NULL REFERENCES cio_reports(id) ON DELETE CASCADE,
          group_id INTEGER NOT NULL REFERENCES cio_groups(id) ON DELETE CASCADE,
          PRIMARY KEY (report_id, group_id)
        )`,
        `CREATE INDEX IF NOT EXISTS ix_cio_report_groups_group ON cio_report_groups(group_id)`,
        `CREATE TABLE IF NOT EXISTS cio_report_versions (
          report_id INTEGER NOT NULL REFERENCES cio_reports(id) ON DELETE CASCADE,
          version INTEGER NOT NULL,
          content_sha256 TEXT NOT NULL,
          original_path TEXT NOT NULL DEFAULT '',
          workdrive_html_id TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          PRIMARY KEY (report_id, version)
        )`,
        `CREATE TABLE IF NOT EXISTS cio_attachments (
          id SERIAL PRIMARY KEY,
          report_id INTEGER NOT NULL REFERENCES cio_reports(id) ON DELETE CASCADE,
          filename TEXT NOT NULL,
          mime TEXT NOT NULL DEFAULT 'application/octet-stream',
          size BIGINT NOT NULL DEFAULT 0,
          sha256 TEXT NOT NULL DEFAULT '',
          local_path TEXT NOT NULL DEFAULT '',
          file_data_base64 TEXT NOT NULL DEFAULT '',
          workdrive_id TEXT NOT NULL DEFAULT '',
          text_extracted TEXT NOT NULL DEFAULT '',
          supported INTEGER NOT NULL DEFAULT 0
        )`,
        `CREATE TABLE IF NOT EXISTS cio_classification_rules (
          id SERIAL PRIMARY KEY,
          position INTEGER NOT NULL DEFAULT 100,
          name TEXT NOT NULL,
          sender_pattern TEXT NOT NULL DEFAULT '',
          subject_regex TEXT NOT NULL DEFAULT '',
          folder_id TEXT NOT NULL DEFAULT '',
          area_id INTEGER REFERENCES cio_areas(id),
          priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('baixa','normal','alta')),
          confidentiality TEXT NOT NULL DEFAULT 'restrito' CHECK (confidentiality IN ('interno','interno-gestores','restrito')),
          group_id INTEGER,
          audience_mode TEXT NOT NULL DEFAULT 'destinatarios',
          action TEXT NOT NULL DEFAULT 'quarentena' CHECK (action IN ('publicar','quarentena')),
          active INTEGER NOT NULL DEFAULT 1
        )`,
        `CREATE TABLE IF NOT EXISTS cio_mail_sources (
          id SERIAL PRIMARY KEY,
          email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
          require_prefix INTEGER NOT NULL DEFAULT 1,
          active INTEGER NOT NULL DEFAULT 1,
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        )`,
        `CREATE TABLE IF NOT EXISTS cio_search_folders (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          q TEXT NOT NULL DEFAULT '',
          area_slug TEXT NOT NULL DEFAULT '',
          priority TEXT NOT NULL DEFAULT '',
          position INTEGER NOT NULL DEFAULT 100,
          active INTEGER NOT NULL DEFAULT 1,
          match_any INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        )`,
        `CREATE TABLE IF NOT EXISTS cio_ingest_state (
          account_id TEXT PRIMARY KEY,
          checkpoint_ms BIGINT NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT ''
        )`,
        `CREATE TABLE IF NOT EXISTS cio_ingest_runs (
          id SERIAL PRIMARY KEY,
          started_at TEXT NOT NULL,
          finished_at TEXT,
          mode TEXT NOT NULL DEFAULT 'normal',
          fetched INTEGER NOT NULL DEFAULT 0,
          new INTEGER NOT NULL DEFAULT 0,
          versions INTEGER NOT NULL DEFAULT 0,
          duplicates INTEGER NOT NULL DEFAULT 0,
          skipped INTEGER NOT NULL DEFAULT 0,
          errors INTEGER NOT NULL DEFAULT 0,
          ok INTEGER NOT NULL DEFAULT 0,
          note TEXT NOT NULL DEFAULT ''
        )`,
        `CREATE TABLE IF NOT EXISTS cio_ingest_errors (
          id SERIAL PRIMARY KEY,
          run_id INTEGER REFERENCES cio_ingest_runs(id),
          account_id TEXT NOT NULL DEFAULT '',
          message_id TEXT NOT NULL DEFAULT '',
          stage TEXT NOT NULL,
          error TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 1,
          resolved INTEGER NOT NULL DEFAULT 0,
          folder_id TEXT NOT NULL DEFAULT '',
          received_ms BIGINT NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        )`,
        `CREATE TABLE IF NOT EXISTS cio_message_aliases (
          account_id TEXT NOT NULL,
          message_id TEXT NOT NULL,
          report_id INTEGER NOT NULL REFERENCES cio_reports(id) ON DELETE CASCADE,
          PRIMARY KEY (account_id, message_id)
        )`,
        `CREATE TABLE IF NOT EXISTS cio_workdrive_folders (
          path TEXT PRIMARY KEY,
          folder_id TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS cio_sessions (
          id_hash TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES cio_users(id) ON DELETE CASCADE,
          csrf_token TEXT NOT NULL,
          created_at DOUBLE PRECISION NOT NULL,
          last_seen_at DOUBLE PRECISION NOT NULL,
          expires_at DOUBLE PRECISION NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS cio_audit_log (
          id SERIAL PRIMARY KEY,
          at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          user_id INTEGER,
          action TEXT NOT NULL,
          target TEXT NOT NULL DEFAULT '',
          ip_hash TEXT NOT NULL DEFAULT '',
          details TEXT NOT NULL DEFAULT ''
        )`,
        `CREATE INDEX IF NOT EXISTS ix_cio_audit_at ON cio_audit_log(at DESC)`,
        `CREATE TABLE IF NOT EXISTS cio_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )`,
      ];

      for (const stmt of statements) {
        await prisma.$executeRawUnsafe(stmt);
      }

      // 1. Seed Áreas
      for (const [slug, name] of DEFAULT_AREAS) {
        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_areas(slug, name, active) VALUES ($1, $2, 1) ON CONFLICT (slug) DO NOTHING`,
          slug,
          name,
        );
      }

      // 2. Seed Grupos
      for (const [slug, name, kind, canUp, pos] of DEFAULT_GROUPS) {
        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_groups(slug, name, kind, can_upload, position, active) VALUES ($1, $2, $3, $4, $5, 1) ON CONFLICT (slug) DO NOTHING`,
          slug,
          name,
          kind,
          canUp,
          pos,
        );
      }

      const groupRows = await prisma.$queryRawUnsafe<Array<{ id: number; slug: string }>>(
        `SELECT id, slug FROM cio_groups`,
      );
      const groupIdBySlug: Record<string, number> = {};
      for (const g of groupRows) {
        groupIdBySlug[g.slug] = Number(g.id);
        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_group_visibility(viewer_group_id, content_group_id) VALUES ($1, $1) ON CONFLICT DO NOTHING`,
          Number(g.id),
        );
      }

      const mig3 = await prisma.$queryRawUnsafe<Array<{ version: number }>>(
        `SELECT version FROM cio_schema_migrations WHERE version = 3`,
      );
      if (mig3.length === 0) {
        for (const [viewerSlug, contentSlugs] of Object.entries(DEFAULT_VISIBILITY)) {
          const vId = groupIdBySlug[viewerSlug];
          if (!vId) continue;
          for (const cSlug of contentSlugs) {
            const cId = groupIdBySlug[cSlug];
            if (cId) {
              await prisma.$executeRawUnsafe(
                `INSERT INTO cio_group_visibility(viewer_group_id, content_group_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                vId,
                cId,
              );
            }
          }
        }
      }

      // 3. Seed Regras Iniciais
      const areaRows = await prisma.$queryRawUnsafe<Array<{ id: number; slug: string }>>(
        `SELECT id, slug FROM cio_areas`,
      );
      const areaIdBySlug: Record<string, number> = {};
      for (const a of areaRows) areaIdBySlug[a.slug] = Number(a.id);

      const existingRulesCount = await prisma.$queryRawUnsafe<Array<{ cnt: bigint | number }>>(
        `SELECT count(*) AS cnt FROM cio_classification_rules`,
      );
      if (Number(existingRulesCount[0]?.cnt || 0) === 0) {
        for (const [id, pos, name, senderPat, subjReg, areaSlug, prio, conf, grpSlug] of INITIAL_RULES) {
          const areaId = areaIdBySlug[areaSlug] || null;
          const grpId = groupIdBySlug[grpSlug] || null;
          await prisma.$executeRawUnsafe(
            `INSERT INTO cio_classification_rules(id, position, name, sender_pattern, subject_regex, area_id, priority, confidentiality, group_id, audience_mode, action, active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'destinatarios', 'publicar', 1) ON CONFLICT (id) DO NOTHING`,
            id,
            pos,
            name,
            senderPat,
            subjReg,
            areaId,
            prio,
            conf,
            grpId,
          );
        }
        await prisma.$executeRawUnsafe(
          `SELECT setval(pg_get_serial_sequence('cio_classification_rules','id'), GREATEST((SELECT COALESCE(max(id), 1) FROM cio_classification_rules), 1))`,
        );
      }

      // 4. Seed Fontes Iniciais (Zoho Mail)
      const existingSources = await prisma.$queryRawUnsafe<Array<{ cnt: bigint | number }>>(
        `SELECT count(*) AS cnt FROM cio_mail_sources`,
      );
      if (Number(existingSources[0]?.cnt || 0) === 0) {
        for (const email of ['callcenter@europcar.com.br', 'luis.miguel@europcar.com.br']) {
          await prisma.$executeRawUnsafe(
            `INSERT INTO cio_mail_sources(email, require_prefix, active, note) VALUES ($1, 1, 1, 'fonte inicial') ON CONFLICT (email) DO NOTHING`,
            email,
          );
        }
      }

      // 5. Seed Administradores iniciais (a partir da tabela User do site + emails corporativos)
      const siteAdmins = await prisma.user.findMany({
        where: { role: { in: ['ADMIN', 'VENDEDOR_ADMIN'] }, status: 'ACTIVE' },
        select: { email: true, name: true },
      });
      const defaultAdminEmails = [
        { email: 'luis.miguel@europcar.com.br', name: 'Luis Miguel' },
        { email: 'luiz.lang@europcar.com.br', name: 'Luiz Lang' },
        { email: 'callcenter@europcar.com.br', name: 'Call Center Europcar' },
        ...siteAdmins
          .filter((u) => u.email)
          .map((u) => ({ email: String(u.email).toLowerCase().trim(), name: u.name || 'Administrador' })),
      ];
      for (const adm of defaultAdminEmails) {
        if (!adm.email) continue;
        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_users(email, name, role, active, group_id) VALUES ($1, $2, 'admin', 1, $3) ON CONFLICT (email) DO NOTHING`,
          adm.email.toLowerCase(),
          adm.name.slice(0, 100),
          groupIdBySlug['diretoria'] || null,
        );
      }

      // 6. Seed Comunicado de Boas-Vindas caso o catálogo esteja vazio
      const reportsCount = await prisma.$queryRawUnsafe<Array<{ cnt: bigint | number }>>(
        `SELECT count(*) AS cnt FROM cio_reports`,
      );
      if (Number(reportsCount[0]?.cnt || 0) === 0 && areaIdBySlug['comunicados'] && groupIdBySlug['todos']) {
        const welcomeHtml = sanitizeHtml(`
          <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1a1a1a;">
            <h2 style="color:#0B6B3A;margin-top:0;">Central de Inteligência Operacional — Europcar Brasil</h2>
            <p>Bem-vindo à <strong>Central de Inteligência Operacional</strong> em <code>europcar.com.br/comunicado</code>.</p>
            <p>Este portal cataloga, sanitiza e indexa os relatórios operacionais diários enviados ao Zoho Mail, além de comunicados e documentos PDF/imagens enviados pela equipe autorizada.</p>
            <ul>
              <li><strong>Pesquisa Inteligente:</strong> busque por palavras ou <code>"frase exata"</code> com filtro por área, prioridade e período.</li>
              <li><strong>Controle de Acesso por Grupos:</strong> cada relatório é exibido apenas aos grupos autorizados (Diretoria, Gestores, Financeiro, Geral, Franqueados e subgrupos).</li>
              <li><strong>Ingestão Automática Zoho Mail &amp; WorkDrive:</strong> sincronização a cada 10 minutos com verificação DMARC e fila de revisão (quarentena).</li>
            </ul>
          </div>
        `);
        const welcomeText = htmlToText(welcomeHtml);
        const sha = contentHash(welcomeHtml);
        const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
          `INSERT INTO cio_reports(zoho_message_id, account_id, folder_id, sender, subject, received_at, area_id, priority, confidentiality, status, status_reason, content_sha256, version, body_html_sanitized, text_plain, source, sender_verified)
           VALUES ('welcome-cio-001', 'manual', '', 'callcenter@europcar.com.br', '🔵 Comunicados e Relatórios — Central de Inteligência Operacional Ativa', $1, $2, 'normal', 'interno', 'publicado', 'comunicado inicial do sistema', $3, 1, $4, $5, 'email', 1)
           ON CONFLICT (account_id, zoho_message_id) DO NOTHING RETURNING id`,
          nowIso(),
          areaIdBySlug['comunicados'],
          sha,
          welcomeHtml,
          welcomeText,
        );
        if (inserted[0]?.id) {
          await prisma.$executeRawUnsafe(
            `INSERT INTO cio_report_groups(report_id, group_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            Number(inserted[0].id),
            groupIdBySlug['todos'],
          );
        }
      }

      await prisma.$executeRawUnsafe(
        `INSERT INTO cio_schema_migrations(version, applied_at) VALUES (3, $1) ON CONFLICT (version) DO NOTHING`,
        nowIso(),
      );
    } catch (err) {
      schemaReadyPromise = null;
      throw err;
    }
  })();
  return schemaReadyPromise;
}

// ─── Auditoria ─────────────────────────────────────────────────────────────────

export async function auditCio(
  action: string,
  userId: number | null = null,
  target = '',
  ip = '',
  details = '',
): Promise<void> {
  try {
    await ensureCioSchema();
    const ipHash = ip ? crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16) : '';
    await prisma.$executeRawUnsafe(
      `INSERT INTO cio_audit_log(at, user_id, action, target, ip_hash, details) VALUES ($1, $2, $3, $4, $5, $6)`,
      nowIso(),
      userId,
      action,
      String(target || ''),
      ipHash,
      String(details || '').slice(0, 500),
    );
  } catch (e) {
    console.warn('[CIO Audit] Falha ao gravar auditoria:', e);
  }
}

// ─── Configurações (Zoho Mail / WorkDrive / Ingestão) ──────────────────────────

export interface CioConfigMap {
  allowed_domain: string;
  subject_prefix: string;
  mail_account_ids: string;
  workdrive_root_folder_id: string;
  zoho_ingest_client_id: string;
  zoho_ingest_client_secret: string;
  zoho_ingest_refresh_token: string;
  zoho_login_client_id: string;
  zoho_login_client_secret: string;
  ingest_enabled: string;
  require_dmarc: string;
  max_attachment_mb: string;
  admin_alert_email: string;
}

export async function getCioSettings(): Promise<CioConfigMap> {
  await ensureCioSchema();
  const rows = await prisma.$queryRawUnsafe<Array<{ key: string; value: string }>>(
    `SELECT key, value FROM cio_settings`,
  );
  const dbMap: Record<string, string> = {};
  for (const r of rows) dbMap[r.key] = r.value;

  return {
    allowed_domain: dbMap.allowed_domain || process.env.CIO_ALLOWED_DOMAIN || 'europcar.com.br',
    subject_prefix: dbMap.subject_prefix || process.env.INGEST_SUBJECT_PREFIX || '🔵',
    mail_account_ids: dbMap.mail_account_ids || process.env.ZOHO_MAIL_ACCOUNT_IDS || '3063450000000008002',
    workdrive_root_folder_id:
      dbMap.workdrive_root_folder_id ||
      process.env.ZOHO_WORKDRIVE_ROOT_FOLDER_ID ||
      'wm4c6d2b17b41899e4746afe91dc51f8c301c',
    zoho_ingest_client_id: dbMap.zoho_ingest_client_id || process.env.ZOHO_INGEST_CLIENT_ID || '',
    zoho_ingest_client_secret: dbMap.zoho_ingest_client_secret || process.env.ZOHO_INGEST_CLIENT_SECRET || '',
    zoho_ingest_refresh_token: dbMap.zoho_ingest_refresh_token || process.env.ZOHO_INGEST_REFRESH_TOKEN || '',
    zoho_login_client_id: dbMap.zoho_login_client_id || process.env.ZOHO_LOGIN_CLIENT_ID || '',
    zoho_login_client_secret: dbMap.zoho_login_client_secret || process.env.ZOHO_LOGIN_CLIENT_SECRET || '',
    ingest_enabled: dbMap.ingest_enabled || process.env.INGEST_ENABLED || 'false',
    require_dmarc: dbMap.require_dmarc || process.env.REQUIRE_DMARC || 'true',
    max_attachment_mb: dbMap.max_attachment_mb || process.env.MAX_ATTACHMENT_MB || '25',
    admin_alert_email: dbMap.admin_alert_email || process.env.ADMIN_ALERT_EMAIL || 'luis.miguel@europcar.com.br',
  };
}

export async function saveCioSetting(key: string, value: string): Promise<void> {
  await ensureCioSchema();
  await prisma.$executeRawUnsafe(
    `INSERT INTO cio_settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    key,
    value,
  );
}

// ─── Árvore de Grupos de Acesso (cio/groups.py) ────────────────────────────────

async function loadGroupsTree() {
  await ensureCioSchema();
  const rows = await prisma.$queryRawUnsafe<Array<any>>(`SELECT * FROM cio_groups`);
  const groups: Record<number, any> = {};
  const children: Record<number, number[]> = {};
  for (const r of rows) {
    const id = Number(r.id);
    const parentId = r.parent_id != null ? Number(r.parent_id) : null;
    groups[id] = {
      id,
      slug: r.slug,
      name: r.name,
      kind: r.kind,
      can_upload: Number(r.can_upload),
      position: Number(r.position),
      active: Number(r.active),
      parent_id: parentId,
    };
    if (parentId) {
      if (!children[parentId]) children[parentId] = [];
      children[parentId].push(id);
    }
  }
  return { groups, children };
}

function ancestorsOf(groups: Record<number, any>, gid: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  let cur = groups[gid]?.parent_id;
  while (cur && !seen.has(cur) && groups[cur]) {
    out.push(cur);
    seen.add(cur);
    cur = groups[cur].parent_id;
  }
  return out;
}

function descendantsOf(children: Record<number, number[]>, gid: number): number[] {
  const out: number[] = [];
  const stack = [...(children[gid] || [])];
  while (stack.length > 0) {
    const c = stack.pop()!;
    if (!out.includes(c)) {
      out.push(c);
      stack.push(...(children[c] || []));
    }
  }
  return out;
}

function fullGroupName(groups: Record<number, any>, gid: number): string {
  const anc = ancestorsOf(groups, gid).reverse().map((a) => groups[a].name);
  return [...anc, groups[gid].name].join(' › ');
}

export async function visibleGroupIds(groupId: number | null): Promise<number[]> {
  const { groups, children } = await loadGroupsTree();
  const active = new Set<number>(
    Object.values(groups)
      .filter((g: any) => g.active === 1)
      .map((g: any) => g.id),
  );
  const result = new Set<number>(
    Object.values(groups)
      .filter((g: any) => g.kind === 'todos' && g.active === 1)
      .map((g: any) => g.id),
  );

  if (groupId && active.has(groupId)) {
    result.add(groupId);
    for (const d of descendantsOf(children, groupId)) result.add(d);
    for (const a of ancestorsOf(groups, groupId)) result.add(a);

    const visRows = await prisma.$queryRawUnsafe<Array<{ content_group_id: number }>>(
      `SELECT content_group_id FROM cio_group_visibility WHERE viewer_group_id = $1`,
      groupId,
    );
    for (const r of visRows) {
      const cid = Number(r.content_group_id);
      result.add(cid);
      for (const d of descendantsOf(children, cid)) result.add(d);
    }
  }

  return [...result].filter((id) => active.has(id)).sort((a, b) => a - b);
}

export async function orderedGroups(activeOnly = true): Promise<CioGroup[]> {
  const { groups, children } = await loadGroupsTree();
  const roots = Object.values(groups)
    .filter((g: any) => !g.parent_id || !groups[g.parent_id])
    .sort((a: any, b: any) => a.position - b.position || String(a.name).localeCompare(String(b.name)));

  const out: CioGroup[] = [];
  const walk = (g: any, level: number) => {
    if (activeOnly && !g.active) return;
    out.push({
      ...g,
      nivel: level,
      caminho: fullGroupName(groups, g.id),
    });
    const childIds = [...(children[g.id] || [])].sort(
      (c1, c2) =>
        groups[c1].position - groups[c2].position ||
        String(groups[c1].name).localeCompare(String(groups[c2].name)),
    );
    for (const cid of childIds) walk(groups[cid], level + 1);
  };

  for (const r of roots) walk(r, 0);
  return out;
}

export async function wouldCycle(gid: number, newParent: number | null): Promise<boolean> {
  if (!newParent) return false;
  if (newParent === gid) return true;
  const { children } = await loadGroupsTree();
  return descendantsOf(children, gid).includes(newParent);
}

export async function setReportGroups(reportId: number, groupIds: number[]): Promise<void> {
  await prisma.$executeRawUnsafe(`DELETE FROM cio_report_groups WHERE report_id = $1`, reportId);
  for (const gid of groupIds) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO cio_report_groups(report_id, group_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      reportId,
      gid,
    );
  }
}

export async function reportGroupNames(reportId: number): Promise<string[]> {
  const rows = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
    `SELECT g.name FROM cio_report_groups rg JOIN cio_groups g ON g.id = rg.group_id WHERE rg.report_id = $1 ORDER BY g.position, g.name`,
    reportId,
  );
  return rows.map((r) => r.name);
}

export async function resolveAudience(
  ruleGroupId: number | null,
  audienceMode: string,
  recipients: string[],
  exclude: Set<string>,
): Promise<CioAudience> {
  const emails = recipients.map((e) => e.toLowerCase().trim()).filter((e) => e && !exclude.has(e));
  let known = new Set<string>();
  let foundGroups = new Set<number>();

  if (emails.length > 0) {
    const placeholders = emails.map((_, i) => `$${i + 1}`).join(',');
    const uRows = await prisma.$queryRawUnsafe<Array<{ email: string; group_id: number | null }>>(
      `SELECT u.email, u.group_id FROM cio_users u LEFT JOIN cio_groups g ON g.id = u.group_id
       WHERE u.active = 1 AND u.email IN (${placeholders})`,
      ...emails,
    );
    for (const u of uRows) {
      known.add(u.email);
      if (u.group_id) foundGroups.add(Number(u.group_id));
    }
  }

  const unknown = emails.filter((e) => !known.has(e));

  if (ruleGroupId && audienceMode === 'fixo') {
    return { group_ids: [ruleGroupId], reason: 'público fixo da regra', broader: false, unknown };
  }

  if (foundGroups.size > 0) {
    const sortedFound = [...foundGroups].sort((a, b) => a - b);
    let broader = false;
    if (ruleGroupId) {
      // Verifica se algum grupo fora da visibilidade padrão foi incluído
      if (!sortedFound.every((g) => g === ruleGroupId)) {
        broader = true;
      }
    }
    const reason =
      'grupos dos destinatários' + (broader ? ' — mais amplo que o público previsto pela regra' : '');
    return { group_ids: sortedFound, reason, broader, unknown };
  }

  if (ruleGroupId) {
    return {
      group_ids: [ruleGroupId],
      reason: 'público padrão da regra (nenhum destinatário cadastrado)',
      broader: false,
      unknown,
    };
  }

  return { group_ids: [], reason: 'sem público definido', broader: false, unknown };
}

// ─── Classificação Determinística por Regras (cio/classify.py) ─────────────────

function matchRegex(pattern: string, value: string): boolean {
  if (!pattern) return true;
  try {
    return new RegExp(pattern, 'i').test(value || '');
  } catch {
    return false;
  }
}

export function validateRegex(pattern: string): string | null {
  if (!pattern) return null;
  if (pattern.length > 300) return 'Expressão muito longa (máx. 300 caracteres).';
  try {
    new RegExp(pattern, 'i');
    return null;
  } catch (e: any) {
    return `Expressão inválida: ${e?.message || 'erro de sintaxe'}`;
  }
}

export async function classifyReport(
  sender: string,
  subject: string,
  folderId = '',
): Promise<CioClassification> {
  await ensureCioSchema();
  const rules = await prisma.$queryRawUnsafe<Array<any>>(
    `SELECT * FROM cio_classification_rules WHERE active = 1 ORDER BY position, id`,
  );

  for (const r of rules) {
    if (r.folder_id && r.folder_id !== folderId) continue;
    if (matchRegex(r.sender_pattern, sender) && matchRegex(r.subject_regex, subject)) {
      const areaId = r.area_id != null ? Number(r.area_id) : null;
      const status: 'publicado' | 'quarentena' =
        r.action === 'publicar' && areaId ? 'publicado' : 'quarentena';
      let reason = `regra #${r.id} ${r.name}`;
      if (status === 'quarentena') {
        reason += r.action === 'quarentena' ? ' (ação: quarentena)' : ' (sem área definida)';
      }
      return {
        area_id: areaId,
        priority: r.priority || 'normal',
        confidentiality: r.confidentiality || 'restrito',
        status,
        rule_id: Number(r.id),
        reason,
        group_id: r.group_id != null ? Number(r.group_id) : null,
        audience_mode: r.audience_mode === 'fixo' ? 'fixo' : 'destinatarios',
      };
    }
  }

  return {
    area_id: null,
    priority: 'normal',
    confidentiality: 'restrito',
    status: 'quarentena',
    rule_id: null,
    reason: 'nenhuma regra correspondente',
    group_id: null,
    audience_mode: 'destinatarios',
  };
}

// ─── Controle de Acesso (RBAC) e Busca em Português (cio/access.py) ────────────

export function cleanSearchQuery(q?: string): string {
  return String(q || '')
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .slice(0, 200)
    .trim();
}

function buildSnippet(textPlain: string, terms: string[]): string {
  const txt = String(textPlain || '').replace(/\s+/g, ' ').trim();
  if (!txt) return '';
  if (terms.length === 0) return txt.slice(0, 180) + (txt.length > 180 ? ' …' : '');

  const normTxt = txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let firstIdx = -1;
  for (const t of terms) {
    const nt = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!nt) continue;
    const idx = normTxt.indexOf(nt);
    if (idx >= 0 && (firstIdx === -1 || idx < firstIdx)) {
      firstIdx = idx;
    }
  }

  const start = firstIdx > 50 ? firstIdx - 45 : 0;
  let excerpt = (start > 0 ? '… ' : '') + txt.slice(start, start + 210) + (start + 210 < txt.length ? ' …' : '');

  // Destaca termos com marcadores \u0002 e \u0003 (convertidos pela UI em <mark>)
  for (const t of terms) {
    const cleanT = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (cleanT.length >= 2) {
      excerpt = excerpt.replace(new RegExp(`(${cleanT})`, 'gi'), '\u0002$1\u0003');
    }
  }
  return excerpt;
}

export async function visibleAreasForUser(user: CioUser): Promise<Array<{ id: number; slug: string; name: string; total: number }>> {
  await ensureCioSchema();
  if (user.is_admin) {
    const rows = await prisma.$queryRawUnsafe<Array<any>>(
      `SELECT a.id, a.slug, a.name,
        (SELECT count(*) FROM cio_reports r WHERE r.area_id = a.id) AS total
       FROM cio_areas a WHERE a.active = 1 ORDER BY a.name`,
    );
    return rows.map((r) => ({ id: Number(r.id), slug: r.slug, name: r.name, total: Number(r.total) }));
  }

  const gids = user.visible_groups.length > 0 ? user.visible_groups : [-1];
  const gList = gids.map((n) => Number(n)).join(',');
  const rows = await prisma.$queryRawUnsafe<Array<any>>(
    `SELECT a.id, a.slug, a.name,
      (SELECT count(*) FROM cio_reports r
       WHERE r.area_id = a.id AND r.status = 'publicado'
         AND EXISTS (SELECT 1 FROM cio_report_groups rg WHERE rg.report_id = r.id AND rg.group_id IN (${gList}))
      ) AS total
     FROM cio_areas a WHERE a.active = 1 ORDER BY a.name`,
  );
  return rows
    .map((r) => ({ id: Number(r.id), slug: r.slug, name: r.name, total: Number(r.total) }))
    .filter((r) => r.total > 0);
}

export async function getCioReport(user: CioUser, reportId: number): Promise<any | null> {
  await ensureCioSchema();
  if (user.is_admin) {
    const rows = await prisma.$queryRawUnsafe<Array<any>>(
      `SELECT r.*, a.name AS area_name, a.slug AS area_slug
       FROM cio_reports r LEFT JOIN cio_areas a ON a.id = r.area_id
       WHERE r.id = $1`,
      reportId,
    );
    return rows[0] || null;
  }

  const gids = user.visible_groups.length > 0 ? user.visible_groups : [-1];
  const gList = gids.map((n) => Number(n)).join(',');
  const rows = await prisma.$queryRawUnsafe<Array<any>>(
    `SELECT r.*, a.name AS area_name, a.slug AS area_slug
     FROM cio_reports r LEFT JOIN cio_areas a ON a.id = r.area_id
     WHERE r.id = $1
       AND r.status = 'publicado'
       AND (r.area_id IS NULL OR r.area_id IN (SELECT id FROM cio_areas WHERE active = 1))
       AND EXISTS (SELECT 1 FROM cio_report_groups rg WHERE rg.report_id = r.id AND rg.group_id IN (${gList}))`,
    reportId,
  );
  return rows[0] || null;
}

export async function searchCioReports(
  user: CioUser,
  p: CioSearchParams,
): Promise<{ rows: any[]; total: number }> {
  await ensureCioSchema();
  const whereParts: string[] = [];
  const params: any[] = [];

  if (user.is_admin) {
    whereParts.push('1=1');
  } else {
    const gids = user.visible_groups.length > 0 ? user.visible_groups : [-1];
    const gList = gids.map((n) => Number(n)).join(',');
    whereParts.push(
      `r.status = 'publicado' AND (r.area_id IS NULL OR r.area_id IN (SELECT id FROM cio_areas WHERE active = 1)) AND EXISTS (SELECT 1 FROM cio_report_groups rg WHERE rg.report_id = r.id AND rg.group_id IN (${gList}))`,
    );
  }

  const q = cleanSearchQuery(p.q);
  const terms: string[] = [];
  if (q) {
    const tokenRe = /"([^"]+)"|(\S+)/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(q)) !== null) {
      const tok = (m[1] || m[2] || '').trim();
      if (tok && tok.toLowerCase() !== 'or' && tok.toLowerCase() !== 'and') {
        terms.push(tok);
      }
    }
    if (terms.length > 0) {
      const termConds: string[] = [];
      for (const term of terms.slice(0, 10)) {
        params.push(`%${term}%`);
        const idx = params.length;
        termConds.push(`(r.subject ILIKE $${idx} OR r.text_plain ILIKE $${idx} OR r.sender ILIKE $${idx})`);
      }
      whereParts.push(`(${termConds.join(p.qualquer ? ' OR ' : ' AND ')})`);
    }
  }

  if (p.area) {
    params.push(p.area);
    whereParts.push(`a.slug = $${params.length}`);
  }
  if (p.prioridade && ['baixa', 'normal', 'alta'].includes(p.prioridade)) {
    params.push(p.prioridade);
    whereParts.push(`r.priority = $${params.length}`);
  }
  if (p.de && /^\d{4}-\d{2}-\d{2}$/.test(p.de)) {
    params.push(`${p.de}T00:00:00Z`);
    whereParts.push(`r.received_at >= $${params.length}`);
  }
  if (p.ate && /^\d{4}-\d{2}-\d{2}$/.test(p.ate)) {
    params.push(`${p.ate}T23:59:59Z`);
    whereParts.push(`r.received_at <= $${params.length}`);
  }
  if (user.is_admin && p.status && ['publicado', 'quarentena', 'despublicado', 'erro'].includes(p.status)) {
    params.push(p.status);
    whereParts.push(`r.status = $${params.length}`);
  }

  const sqlWhere = whereParts.join(' AND ');
  const orderSql = p.ordem === 'data_asc' ? 'r.received_at ASC, r.id ASC' : 'r.received_at DESC, r.id DESC';

  const countRows = await prisma.$queryRawUnsafe<Array<{ cnt: bigint | number }>>(
    `SELECT count(*) AS cnt FROM cio_reports r LEFT JOIN cio_areas a ON a.id = r.area_id WHERE ${sqlWhere}`,
    ...params,
  );
  const total = Number(countRows[0]?.cnt || 0);

  const per = Math.max(1, Math.min(p.por_pagina || 20, 50));
  const page = Math.max(1, p.pagina || 1);
  const offset = (page - 1) * per;

  const rows = await prisma.$queryRawUnsafe<Array<any>>(
    `SELECT r.id, r.subject, r.sender, r.received_at, r.priority, r.confidentiality, r.status, r.source, r.file_mime,
            r.text_plain, a.name AS area_name, a.slug AS area_slug
     FROM cio_reports r LEFT JOIN cio_areas a ON a.id = r.area_id
     WHERE ${sqlWhere}
     ORDER BY ${orderSql}
     LIMIT ${per} OFFSET ${offset}`,
    ...params,
  );

  const formattedRows = rows.map((r) => ({
    id: Number(r.id),
    subject: r.subject,
    sender: r.sender,
    received_at: r.received_at,
    priority: r.priority,
    confidentiality: r.confidentiality,
    status: r.status,
    source: r.source,
    file_mime: r.file_mime,
    area_name: r.area_name,
    area_slug: r.area_slug,
    trecho: terms.length > 0 ? buildSnippet(r.text_plain, terms) : '',
  }));

  return { rows: formattedRows, total };
}

export async function lastCioSync(): Promise<{ ultima_ok: string | null; falhando: boolean }> {
  await ensureCioSchema();
  const lastOk = await prisma.$queryRawUnsafe<Array<{ finished_at: string }>>(
    `SELECT finished_at FROM cio_ingest_runs WHERE ok = 1 AND finished_at IS NOT NULL ORDER BY id DESC LIMIT 1`,
  );
  const lastThree = await prisma.$queryRawUnsafe<Array<{ ok: number }>>(
    `SELECT ok FROM cio_ingest_runs WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 3`,
  );
  const falhando = lastThree.length === 3 && lastThree.every((r) => Number(r.ok) === 0);
  return {
    ultima_ok: lastOk[0]?.finished_at || null,
    falhando,
  };
}

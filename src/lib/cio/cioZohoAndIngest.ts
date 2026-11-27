/**
 * Central de Inteligência Operacional (CIO) — Cliente Zoho Mail & WorkDrive,
 * Verificação DMARC, Ingestão Idempotente e Upload Manual de PDF/JPG/PNG.
 *
 * Port 1:1 de `cio/zoho.py`, `cio/mailauth.py`, `cio/ingest.py` e `cio/upload.py`
 * do projeto https://github.com/lfmiguel1-ops/cio-portal.
 */
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import {
  auditCio,
  classifyReport,
  ensureCioSchema,
  getCioSettings,
  nowIso,
  resolveAudience,
  saveCioSetting,
  setReportGroups,
  type CioConfigMap,
} from './cioDb';
import { contentHash, htmlToText, safeFilename, sanitizeHtml } from './cioSanitize';

const ZOHO_ACCOUNTS_URL = 'https://accounts.zoho.com';
const ZOHO_MAIL_API = 'https://mail.zoho.com/api';
const ZOHO_WORKDRIVE_API = 'https://www.zohoapis.com/workdrive/api/v1';

const EXCLUDED_FOLDER_TYPES = new Set(['Sent', 'Drafts', 'Spam', 'Trash', 'Outbox', 'Templates']);
const OVERLAP_MS = 60 * 60 * 1000;
const TWIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_INGEST_ATTEMPTS = 5;

export interface ZohoMailMessage {
  account_id: string;
  message_id: string;
  folder_id: string;
  sender: string;
  subject: string;
  received_ms: number;
  received_iso: string;
  has_attachment: boolean;
  recipients: string[];
}

export interface ZohoMailAttachment {
  attachment_id: string;
  name: string;
  size: number;
}

export interface CioIngestResult {
  run_id: number | null;
  fetched: number;
  new: number;
  versions: number;
  duplicates: number;
  skipped: number;
  errors: number;
  planned?: any[];
}

// ─── Parse de destinatários e Verificação DMARC (cio/mailauth.py) ─────────────

const EMAIL_IN_TEXT_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;

export function parseRecipients(...fields: Array<string | undefined | null>): string[] {
  const seen: string[] = [];
  for (const f of fields) {
    const cleaned = String(f || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const matches = cleaned.match(EMAIL_IN_TEXT_RE) || [];
    for (const raw of matches) {
      const e = raw.toLowerCase();
      if (!seen.includes(e)) seen.push(e);
    }
  }
  return seen;
}

export function checkDmarc(rawHeaders: string, senderEmail: string): { ok: boolean; detail: string } {
  if (!rawHeaders) return { ok: false, detail: 'cabeçalho Authentication-Results ausente' };
  const domain = (senderEmail.split('@')[1] || '').toLowerCase();
  const lines = rawHeaders.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/);
  const authLines = lines.filter((l) => /^authentication-results:/i.test(l));
  if (authLines.length === 0) return { ok: false, detail: 'sem Authentication-Results' };

  for (const line of authLines) {
    const hasDmarcPass = /\bdmarc\s*=\s*pass\b/i.test(line);
    const hasSpfOrDkimPass = /\b(spf|dkim)\s*=\s*pass\b/i.test(line);
    if (hasDmarcPass || (hasSpfOrDkimPass && (!domain || line.toLowerCase().includes(domain)))) {
      return { ok: true, detail: 'dmarc=pass' };
    }
  }
  return { ok: false, detail: 'dmarc não confirmado' };
}

// ─── Troca de Authorization Code Zoho por Refresh Token (zoho-token) ──────────

export async function exchangeZohoAuthCode(code: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = await getCioSettings();
  if (!cfg.zoho_ingest_client_id || !cfg.zoho_ingest_client_secret) {
    return { ok: false, error: 'Preencha primeiro o Client ID e o Client Secret de ingestão Zoho.' };
  }
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: cfg.zoho_ingest_client_id,
    client_secret: cfg.zoho_ingest_client_secret,
    code: code.trim(),
  });
  const res = await fetch(`${ZOHO_ACCOUNTS_URL}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.refresh_token) {
    return {
      ok: false,
      error: `Falha ao gerar refresh_token na Zoho (HTTP ${res.status}: ${body.error || 'verifique se o código expirou'}).`,
    };
  }
  await saveCioSetting('zoho_ingest_refresh_token', String(body.refresh_token));
  return { ok: true };
}

// ─── Cliente Zoho Mail & WorkDrive ────────────────────────────────────────────

let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

async function getZohoAccessToken(cfg: CioConfigMap, force = false): Promise<string> {
  if (!force && cachedAccessToken && Date.now() < cachedTokenExpiresAt - 120_000) {
    return cachedAccessToken;
  }
  if (!cfg.zoho_ingest_client_id || !cfg.zoho_ingest_client_secret || !cfg.zoho_ingest_refresh_token) {
    throw new Error('Credenciais Zoho de ingestão (Client ID, Client Secret ou Refresh Token) não configuradas.');
  }
  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: cfg.zoho_ingest_client_id,
    client_secret: cfg.zoho_ingest_client_secret,
    refresh_token: cfg.zoho_ingest_refresh_token,
  });
  const res = await fetch(`${ZOHO_ACCOUNTS_URL}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`Falha ao renovar token Zoho (HTTP ${res.status}: ${body.error || 'erro'}).`);
  }
  cachedAccessToken = String(body.access_token);
  cachedTokenExpiresAt = Date.now() + Number(body.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

async function zohoRequest(cfg: CioConfigMap, url: string, init: RequestInit = {}): Promise<Response> {
  let token = await getZohoAccessToken(cfg, false);
  let res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Zoho-oauthtoken ${token}`,
    },
  });
  if (res.status === 401) {
    token = await getZohoAccessToken(cfg, true);
    res = await fetch(url, {
      ...init,
      headers: {
        ...(init.headers || {}),
        Authorization: `Zoho-oauthtoken ${token}`,
      },
    });
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} em ${new URL(url).pathname}`);
  }
  return res;
}

async function getExcludedFolderIds(cfg: CioConfigMap, accountId: string): Promise<Set<string>> {
  const res = await zohoRequest(cfg, `${ZOHO_MAIL_API}/accounts/${accountId}/folders`);
  const body = await res.json().catch(() => ({}));
  const list = Array.isArray(body?.data) ? body.data : [];
  const out = new Set<string>();
  for (const f of list) {
    if (EXCLUDED_FOLDER_TYPES.has(String(f?.folderType || ''))) {
      out.add(String(f.folderId));
    }
  }
  return out;
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function formatZohoSinceDate(ms: number): string {
  const d = new Date(Math.max(ms, 0));
  const day = String(d.getUTCDate()).padStart(2, '0');
  const mon = MONTHS_EN[d.getUTCMonth()];
  const yr = d.getUTCFullYear();
  return `${day}-${mon}-${yr}`;
}

async function searchZohoMessages(
  cfg: CioConfigMap,
  accountId: string,
  sender: string,
  sinceMs: number,
): Promise<ZohoMailMessage[]> {
  const sinceStr = formatZohoSinceDate(sinceMs);
  const out: ZohoMailMessage[] = [];
  let start = 1;
  const limit = 25;

  while (true) {
    const searchKey = `sender:${sender}::fromDate:${sinceStr}`;
    const url = `${ZOHO_MAIL_API}/accounts/${accountId}/messages/search?searchKey=${encodeURIComponent(
      searchKey,
    )}&start=${start}&limit=${limit}&includeto=false`;
    const res = await zohoRequest(cfg, url);
    const body = await res.json().catch(() => ({}));
    const items = Array.isArray(body?.data) ? body.data : [];

    for (const m of items) {
      const received = Number(m?.receivedTime || 0);
      if (received < sinceMs) continue;
      out.push({
        account_id: accountId,
        message_id: String(m.messageId),
        folder_id: String(m.folderId || ''),
        sender: String(m.fromAddress || '').toLowerCase(),
        subject: String(m.subject || ''),
        received_ms: received,
        received_iso: new Date(received).toISOString().replace(/\.\d{3}Z$/, 'Z'),
        has_attachment: String(m.hasAttachment || '0') === '1',
        recipients: parseRecipients(m.toAddress, m.ccAddress),
      });
    }

    if (items.length < limit || start > 500) break;
    start += limit;
  }

  return out;
}

async function getZohoMessageContent(cfg: CioConfigMap, msg: ZohoMailMessage): Promise<string> {
  const url = `${ZOHO_MAIL_API}/accounts/${msg.account_id}/folders/${msg.folder_id}/messages/${msg.message_id}/content?includeBlockContent=true`;
  const res = await zohoRequest(cfg, url);
  const body = await res.json().catch(() => ({}));
  return String(body?.data?.content || '');
}

async function getZohoMessageHeader(cfg: CioConfigMap, msg: ZohoMailMessage): Promise<string> {
  const url = `${ZOHO_MAIL_API}/accounts/${msg.account_id}/folders/${msg.folder_id}/messages/${msg.message_id}/header?raw=true`;
  const res = await zohoRequest(cfg, url);
  const body = await res.json().catch(() => ({}));
  return String(body?.data?.headerContent || '');
}

async function listZohoAttachments(cfg: CioConfigMap, msg: ZohoMailMessage): Promise<ZohoMailAttachment[]> {
  const url = `${ZOHO_MAIL_API}/accounts/${msg.account_id}/folders/${msg.folder_id}/messages/${msg.message_id}/attachmentinfo`;
  const res = await zohoRequest(cfg, url);
  const body = await res.json().catch(() => ({}));
  const list = Array.isArray(body?.data?.attachments) ? body.data.attachments : [];
  return list.map((a: any) => ({
    attachment_id: String(a.attachmentId),
    name: String(a.attachmentName || 'anexo'),
    size: Number(a.attachmentSize || 0),
  }));
}

async function getZohoAttachmentBytes(
  cfg: CioConfigMap,
  msg: ZohoMailMessage,
  att: ZohoMailAttachment,
): Promise<Buffer> {
  const url = `${ZOHO_MAIL_API}/accounts/${msg.account_id}/folders/${msg.folder_id}/messages/${msg.message_id}/attachments/${att.attachment_id}`;
  const res = await zohoRequest(cfg, url);
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

// ─── Ciclo de Ingestão Zoho Mail -> Catálogo PostgreSQL (cio/ingest.py) ────────

export async function runCioIngestOnce(options: {
  mode?: 'normal' | 'manual';
  dryRun?: boolean;
  batchLimit?: number;
  sinceMs?: number;
} = {}): Promise<CioIngestResult> {
  await ensureCioSchema();
  const cfg = await getCioSettings();
  const mode = options.mode || 'normal';
  const dryRun = Boolean(options.dryRun);
  const batchLimit = options.batchLimit || 100;
  const maxBytes = (Number(cfg.max_attachment_mb) || 25) * 1024 * 1024;

  const result: CioIngestResult = {
    run_id: null,
    fetched: 0,
    new: 0,
    versions: 0,
    duplicates: 0,
    skipped: 0,
    errors: 0,
    planned: dryRun ? [] : undefined,
  };

  if (!dryRun) {
    const runRow = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `INSERT INTO cio_ingest_runs(started_at, mode) VALUES ($1, $2) RETURNING id`,
      nowIso(),
      mode,
    );
    result.run_id = Number(runRow[0].id);
  }

  const sourceRows = await prisma.$queryRawUnsafe<Array<{ email: string; require_prefix: number }>>(
    `SELECT email, require_prefix FROM cio_mail_sources WHERE active = 1`,
  );
  const sources = new Map<string, boolean>();
  for (const s of sourceRows) {
    sources.set(String(s.email).toLowerCase(), Number(s.require_prefix) === 1);
  }

  const accountIds = cfg.mail_account_ids
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

  const recordError = async (accountId: string, messageId: string, stage: string, errorMsg: string, msg?: ZohoMailMessage) => {
    if (!result.run_id) return;
    const prev = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `SELECT id FROM cio_ingest_errors WHERE message_id = $1 AND stage = $2 AND resolved = 0 AND account_id = $3`,
      messageId,
      stage,
      accountId,
    );
    if (prev[0] && messageId) {
      await prisma.$executeRawUnsafe(
        `UPDATE cio_ingest_errors SET attempts = attempts + 1, error = $1, run_id = $2 WHERE id = $3`,
        errorMsg.slice(0, 1000),
        result.run_id,
        Number(prev[0].id),
      );
    } else {
      await prisma.$executeRawUnsafe(
        `INSERT INTO cio_ingest_errors(run_id, account_id, message_id, stage, error, folder_id, received_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        result.run_id,
        accountId,
        messageId,
        stage,
        errorMsg.slice(0, 1000),
        msg?.folder_id || '',
        msg?.received_ms || 0,
      );
    }
  };

  for (const accountId of accountIds) {
    const stRows = await prisma.$queryRawUnsafe<Array<{ checkpoint_ms: bigint | number }>>(
      `SELECT checkpoint_ms FROM cio_ingest_state WHERE account_id = $1`,
      accountId,
    );
    const checkpoint = Number(stRows[0]?.checkpoint_ms || 0);
    const startMs = options.sinceMs != null ? options.sinceMs : Math.max(checkpoint - OVERLAP_MS, 0);

    const msgsMap = new Map<string, ZohoMailMessage>();
    let excluded = new Set<string>();
    try {
      excluded = await getExcludedFolderIds(cfg, accountId);
      for (const sender of sources.keys()) {
        const list = await searchZohoMessages(cfg, accountId, sender, startMs);
        for (const m of list) msgsMap.set(m.message_id, m);
      }
    } catch (err: any) {
      result.errors += 1;
      await recordError(accountId, '', 'busca', err?.message || 'Erro ao consultar Zoho Mail');
      continue;
    }

    const ordered = [...msgsMap.values()].sort((a, b) => a.received_ms - b.received_ms);
    result.fetched += ordered.length;
    let newCheckpoint = checkpoint;
    let blocked = false;
    let processed = 0;

    for (const m of ordered) {
      const reqPrefix = sources.get(m.sender.toLowerCase());
      const eligible =
        reqPrefix !== undefined && (!reqPrefix || m.subject.trimStart().startsWith(cfg.subject_prefix));

      if (excluded.has(m.folder_id) || !eligible) {
        result.skipped += 1;
        if (!blocked) newCheckpoint = Math.max(newCheckpoint, m.received_ms);
        continue;
      }
      if (processed >= batchLimit) break;

      // Verifica se a mensagem está isolada por excesso de falhas
      const isolatedRows = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
        `SELECT id FROM cio_ingest_errors WHERE account_id = $1 AND message_id = $2 AND resolved = 0 AND stage = 'processamento' AND attempts >= $3`,
        accountId,
        m.message_id,
        MAX_INGEST_ATTEMPTS,
      );
      if (isolatedRows.length > 0) {
        result.skipped += 1;
        if (!blocked) newCheckpoint = Math.max(newCheckpoint, m.received_ms);
        continue;
      }

      try {
        // Já conhecida?
        const knownRows = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
          `SELECT id FROM cio_reports WHERE account_id = $1 AND zoho_message_id = $2
           UNION SELECT report_id AS id FROM cio_message_aliases WHERE account_id = $1 AND message_id = $2`,
          m.account_id,
          m.message_id,
        );
        if (knownRows.length > 0) {
          result.duplicates += 1;
          if (!blocked) newCheckpoint = Math.max(newCheckpoint, m.received_ms);
          continue;
        }

        const htmlRaw = (await getZohoMessageContent(cfg, m)).replace(/\x00/g, '');
        const digest = contentHash(htmlRaw);
        const recipients = [...new Set(m.recipients.map((r) => r.toLowerCase().trim()).filter(Boolean))];
        const clf = await classifyReport(m.sender, m.subject, m.folder_id);

        // Verifica cópia gêmea (twin) na janela de 15 minutos
        const twinRows = await prisma.$queryRawUnsafe<Array<any>>(
          `SELECT id, received_at, recipients, status FROM cio_reports WHERE account_id = $1 AND content_sha256 = $2 AND subject = $3`,
          m.account_id,
          digest,
          m.subject,
        );
        const twin = twinRows.find(
          (t) => Math.abs(new Date(t.received_at).getTime() - m.received_ms) <= TWIN_WINDOW_MS,
        );

        const excludeSet = new Set<string>([...sources.keys(), m.sender.toLowerCase()]);

        if (twin) {
          const merged = [...new Set([...String(twin.recipients || '').split(','), ...recipients].filter(Boolean))];
          const aud = await resolveAudience(clf.group_id, clf.audience_mode, merged, excludeSet);
          if (!dryRun) {
            const oldGrps = await prisma.$queryRawUnsafe<Array<{ group_id: number }>>(
              `SELECT group_id FROM cio_report_groups WHERE report_id = $1`,
              Number(twin.id),
            );
            const mergedGrps = [...new Set([...oldGrps.map((g) => Number(g.group_id)), ...aud.group_ids])];
            await setReportGroups(Number(twin.id), mergedGrps);
            const nextStatus = twin.status === 'publicado' && aud.broader ? 'quarentena' : twin.status;
            await prisma.$executeRawUnsafe(
              `UPDATE cio_reports SET recipients = $1, status = $2, updated_at = $3 WHERE id = $4`,
              merged.join(','),
              nextStatus,
              nowIso(),
              Number(twin.id),
            );
            await prisma.$executeRawUnsafe(
              `INSERT INTO cio_message_aliases(account_id, message_id, report_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
              m.account_id,
              m.message_id,
              Number(twin.id),
            );
          }
          result.duplicates += 1;
          processed += 1;
          if (!blocked) newCheckpoint = Math.max(newCheckpoint, m.received_ms);
          continue;
        }

        const aud = await resolveAudience(clf.group_id, clf.audience_mode, recipients, excludeSet);
        let authOk = true;
        let authDetail = 'verificação desativada';
        if (cfg.require_dmarc !== 'false') {
          const rawHdr = await getZohoMessageHeader(cfg, m);
          const dm = checkDmarc(rawHdr, m.sender);
          authOk = dm.ok;
          authDetail = dm.detail;
        }

        let status = clf.status;
        let reason = `${clf.reason}; público: ${aud.reason}`;
        if (status === 'publicado' && aud.group_ids.length === 0) status = 'quarentena';
        if (status === 'publicado' && aud.broader) status = 'quarentena';
        if (status === 'publicado' && !authOk) {
          status = 'quarentena';
          reason = `${reason}; remetente não autenticado (${authDetail})`;
        }
        if (aud.unknown.length > 0) {
          reason += `; ${aud.unknown.length} destinatário(s) não cadastrado(s)`;
        }

        if (dryRun) {
          result.planned?.push({
            message_id: m.message_id,
            subject: m.subject,
            received: m.received_iso,
            status,
            reason,
          });
          processed += 1;
          continue;
        }

        const sanitized = sanitizeHtml(htmlRaw);
        const textPlain = htmlToText(htmlRaw);
        const rawBase64 = Buffer.from(htmlRaw, 'utf8').toString('base64');

        const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
          `INSERT INTO cio_reports(
             zoho_message_id, account_id, folder_id, sender, subject, received_at, area_id,
             priority, confidentiality, status, status_reason, rule_id, content_sha256, version,
             body_html_sanitized, text_plain, original_path, file_data_base64, recipients,
             attachments_pending, sender_verified
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,1,$14,$15,$16,$17,$18,$19,$20)
           RETURNING id`,
          m.message_id,
          m.account_id,
          m.folder_id,
          m.sender,
          m.subject,
          m.received_iso,
          clf.area_id,
          clf.priority,
          clf.confidentiality,
          status,
          reason,
          clf.rule_id,
          digest,
          sanitized,
          textPlain,
          `email-${m.message_id}.html`,
          rawBase64,
          recipients.join(','),
          m.has_attachment ? 1 : 0,
          authOk ? 1 : 0,
        );
        const reportId = Number(inserted[0].id);

        await prisma.$executeRawUnsafe(
          `INSERT INTO cio_report_versions(report_id, version, content_sha256, original_path)
           VALUES ($1, 1, $2, $3) ON CONFLICT DO NOTHING`,
          reportId,
          digest,
          `email-${m.message_id}.html`,
        );
        await setReportGroups(reportId, aud.group_ids);
        result.new += 1;
        processed += 1;

        if (m.has_attachment) {
          try {
            const atts = await listZohoAttachments(cfg, m);
            let extraText = '';
            for (const att of atts) {
              const fname = safeFilename(att.name);
              if (att.size > maxBytes) {
                await prisma.$executeRawUnsafe(
                  `INSERT INTO cio_attachments(report_id, filename, size, supported) VALUES ($1, $2, $3, 0)`,
                  reportId,
                  fname,
                  att.size,
                );
                continue;
              }
              const bytes = await getZohoAttachmentBytes(cfg, m, att);
              const sha = crypto.createHash('sha256').update(bytes).digest('hex');
              const ext = fname.slice(fname.lastIndexOf('.')).toLowerCase();
              let extracted = '';
              let supported = 0;
              if (ext === '.txt' || ext === '.csv') {
                extracted = bytes.toString('utf8').replace(/\x00/g, '').slice(0, 200_000);
                supported = 1;
              } else if (ext === '.html' || ext === '.htm') {
                extracted = htmlToText(bytes.toString('utf8')).slice(0, 200_000);
                supported = 1;
              }
              await prisma.$executeRawUnsafe(
                `INSERT INTO cio_attachments(report_id, filename, size, sha256, local_path, file_data_base64, text_extracted, supported)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                reportId,
                fname,
                bytes.length,
                sha,
                fname,
                bytes.toString('base64'),
                extracted,
                supported,
              );
              if (extracted) {
                extraText += `\n\n[Anexo: ${fname}]\n${extracted}`;
              }
            }
            if (extraText) {
              await prisma.$executeRawUnsafe(
                `UPDATE cio_reports SET text_plain = text_plain || $1, attachments_pending = 0 WHERE id = $2`,
                extraText,
                reportId,
              );
            } else {
              await prisma.$executeRawUnsafe(
                `UPDATE cio_reports SET attachments_pending = 0 WHERE id = $1`,
                reportId,
              );
            }
          } catch (attErr: any) {
            result.errors += 1;
            await recordError(accountId, m.message_id, 'anexos', attErr?.message || 'Erro ao baixar anexo', m);
          }
        }
      } catch (procErr: any) {
        result.errors += 1;
        blocked = true;
        await recordError(accountId, m.message_id, 'processamento', procErr?.message || 'Erro de processamento', m);
        continue;
      }

      if (!blocked) {
        newCheckpoint = Math.max(newCheckpoint, m.received_ms);
      }
    }

    if (!dryRun) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO cio_ingest_state(account_id, checkpoint_ms, updated_at) VALUES ($1, $2, $3)
         ON CONFLICT (account_id) DO UPDATE SET checkpoint_ms = EXCLUDED.checkpoint_ms, updated_at = EXCLUDED.updated_at`,
        accountId,
        newCheckpoint,
        nowIso(),
      );
    }
  }

  if (!dryRun && result.run_id) {
    await prisma.$executeRawUnsafe(
      `UPDATE cio_ingest_runs SET finished_at = $1, fetched = $2, new = $3, versions = $4, duplicates = $5, skipped = $6, errors = $7, ok = $8 WHERE id = $9`,
      nowIso(),
      result.fetched,
      result.new,
      result.versions,
      result.duplicates,
      result.skipped,
      result.errors,
      result.errors === 0 ? 1 : 0,
      result.run_id,
    );
    await prisma.$executeRawUnsafe(
      `UPDATE cio_ingest_errors SET resolved = 1 WHERE resolved = 0 AND stage = 'processamento' AND (
         message_id IN (SELECT zoho_message_id FROM cio_reports) OR
         message_id IN (SELECT message_id FROM cio_message_aliases)
       )`,
    );
    await auditCio(
      'ingest_run',
      null,
      String(result.run_id),
      '',
      `novos=${result.new} dup=${result.duplicates} erros=${result.errors}`,
    );
  }

  return result;
}

export async function retryCioErrorMessage(errorId: number): Promise<boolean> {
  await ensureCioSchema();
  const rows = await prisma.$queryRawUnsafe<Array<{ account_id: string; received_ms: bigint | number }>>(
    `SELECT account_id, received_ms FROM cio_ingest_errors WHERE id = $1 AND resolved = 0`,
    errorId,
  );
  if (!rows[0]) return false;
  const accId = rows[0].account_id;
  const recMs = Number(rows[0].received_ms || 0);
  await prisma.$executeRawUnsafe(`UPDATE cio_ingest_errors SET attempts = 0 WHERE id = $1`, errorId);
  if (recMs > 0) {
    await prisma.$executeRawUnsafe(
      `UPDATE cio_ingest_state SET checkpoint_ms = $1 WHERE account_id = $2 AND checkpoint_ms > $1`,
      recMs - 1,
      accId,
    );
  }
  return true;
}

// ─── Envio Manual de Arquivos PDF / JPG / PNG (cio/upload.py) ──────────────────

export function detectUploadedFileType(buf: Buffer): { ext: string; mime: string } {
  if (buf.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    return { ext: 'pdf', mime: 'application/pdf' };
  }
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  throw new Error('Formato não aceito. Envie um arquivo PDF, JPG ou PNG válido.');
}

export async function saveManualCioUpload(params: {
  uploaderEmail: string;
  title: string;
  description: string;
  areaId: number;
  priority: 'baixa' | 'normal' | 'alta';
  groupIds: number[];
  referenceDate: string; // YYYY-MM-DD
  fileBuffer: Buffer;
}): Promise<number> {
  await ensureCioSchema();
  const cfg = await getCioSettings();
  const maxBytes = (Number(cfg.max_attachment_mb) || 25) * 1024 * 1024;

  if (!params.fileBuffer || params.fileBuffer.length === 0) {
    throw new Error('Selecione um arquivo.');
  }
  if (params.groupIds.length === 0) {
    throw new Error('Escolha ao menos um grupo que poderá ver o arquivo.');
  }
  if (params.fileBuffer.length > maxBytes) {
    throw new Error(`Arquivo maior que o limite de ${cfg.max_attachment_mb || 25} MB.`);
  }

  const { ext, mime } = detectUploadedFileType(params.fileBuffer);
  const digest = crypto.createHash('sha256').update(params.fileBuffer).digest('hex');

  const dupRows = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
    `SELECT id FROM cio_reports WHERE source = 'manual' AND content_sha256 = $1`,
    digest,
  );
  if (dupRows.length > 0) {
    throw new Error('Este arquivo já foi enviado anteriormente.');
  }

  const refIso = `${params.referenceDate}T12:00:00Z`;
  const stem = `${params.referenceDate.replace(/-/g, '')}_${safeFilename(params.title, 60)}_${crypto
    .randomBytes(4)
    .toString('hex')}.${ext}`;
  const base64Data = params.fileBuffer.toString('base64');
  const textPlain = `${params.title}\n\n${params.description.trim()}`;

  const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
    `INSERT INTO cio_reports(
       zoho_message_id, account_id, folder_id, sender, subject, received_at, area_id,
       priority, confidentiality, status, status_reason, content_sha256, version,
       body_html_sanitized, text_plain, original_path, file_data_base64,
       source, file_path, file_mime, description, created_at, updated_at
     ) VALUES ($1,'manual','',$2,$3,$4,$5,$6,'interno','publicado',$7,$8,1,'',$9,$10,$11,'manual',$10,$12,$13,$14,$14)
     RETURNING id`,
    `manual-${crypto.randomUUID()}`,
    params.uploaderEmail.toLowerCase(),
    params.title.trim().slice(0, 300),
    refIso,
    params.areaId,
    params.priority,
    `envio manual por ${params.uploaderEmail.toLowerCase()}`,
    digest,
    textPlain,
    stem,
    base64Data,
    mime,
    params.description.trim().slice(0, 5000),
    nowIso(),
  );

  const reportId = Number(inserted[0].id);
  await setReportGroups(reportId, params.groupIds);
  return reportId;
}

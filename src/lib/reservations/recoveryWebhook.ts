import prisma from '@/lib/prisma';
import {
  buildRecoveryWebhookPayload,
  isValidWebhookUrl,
  mergeRecoveryConfig,
  MOVIMENTACOES_RECOVERY_CONFIG_KEY,
  type MovimentacoesRecoveryConfig,
  type RecoveryEventLike,
  type WebhookTriggerMode,
} from '@/lib/reservations/recoveryConfig';

const CACHE_TTL_MS = 15_000;
const WEBHOOK_TIMEOUT_MS = 8_000;

let cachedConfig: { data: MovimentacoesRecoveryConfig; expiresAt: number } | null = null;

export function invalidateRecoveryConfigCache(): void {
  cachedConfig = null;
}

export async function loadRecoveryConfig(forceRefresh = false): Promise<MovimentacoesRecoveryConfig> {
  if (!forceRefresh && cachedConfig && cachedConfig.expiresAt > Date.now()) {
    return cachedConfig.data;
  }
  try {
    const row = await prisma.contentBlock.findUnique({
      where: { key: MOVIMENTACOES_RECOVERY_CONFIG_KEY },
    });
    const config = mergeRecoveryConfig(row?.value_ptBR ?? null);
    cachedConfig = { data: config, expiresAt: Date.now() + CACHE_TTL_MS };
    return config;
  } catch (err: any) {
    console.warn('[recoveryWebhook] Falha ao carregar config, usando defaults:', err?.message);
    return mergeRecoveryConfig(null);
  }
}

export async function saveRecoveryConfig(rawConfig: any): Promise<MovimentacoesRecoveryConfig> {
  const normalized = mergeRecoveryConfig(rawConfig);
  if (normalized.webhookUrl && !isValidWebhookUrl(normalized.webhookUrl)) {
    throw new Error('URL do webhook inválida. Use http:// ou https://');
  }

  await prisma.contentBlock.upsert({
    where: { key: MOVIMENTACOES_RECOVERY_CONFIG_KEY },
    create: {
      key: MOVIMENTACOES_RECOVERY_CONFIG_KEY,
      value_ptBR: JSON.stringify(normalized),
    },
    update: {
      value_ptBR: JSON.stringify(normalized),
    },
  });

  invalidateRecoveryConfigCache();
  return normalized;
}

export interface DispatchWebhookResult {
  ok: boolean;
  status: number | null;
  statusText: string;
  responseSnippet: string;
  payload: ReturnType<typeof buildRecoveryWebhookPayload>;
}

export async function dispatchRecoveryWebhook(params: {
  event: RecoveryEventLike;
  config?: MovimentacoesRecoveryConfig;
  trigger: WebhookTriggerMode;
  overrideWebhookUrl?: string;
  overrideWebhookSecret?: string;
}): Promise<DispatchWebhookResult> {
  const config = params.config || (await loadRecoveryConfig());
  const url = (params.overrideWebhookUrl !== undefined ? params.overrideWebhookUrl : config.webhookUrl).trim();
  const secret = (params.overrideWebhookSecret !== undefined ? params.overrideWebhookSecret : config.webhookSecret).trim();
  const payload = buildRecoveryWebhookPayload(params.event, config, params.trigger);

  if (!isValidWebhookUrl(url)) {
    return {
      ok: false,
      status: null,
      statusText: 'Webhook URL não configurada ou inválida',
      responseSnippet: '',
      payload,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Europcar-Event': String(params.event.eventType || 'STATUS_ATUALIZADO'),
      'X-Europcar-Trigger': params.trigger,
    };
    if (secret) {
      headers['X-Webhook-Secret'] = secret;
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const text = await res.text().catch(() => '');
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText || (res.ok ? 'OK' : 'Erro HTTP'),
      responseSnippet: text.slice(0, 400),
      payload,
    };
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    return {
      ok: false,
      status: null,
      statusText: isTimeout ? 'Timeout (8s) ao chamar webhook n8n' : (err?.message || 'Erro de rede'),
      responseSnippet: '',
      payload,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Dispara o webhook automaticamente em eventos ao vivo (nunca em BACKFILL).
 * Totalmente isolado e non-blocking.
 */
export async function maybeDispatchLiveEventWebhook(event: RecoveryEventLike): Promise<void> {
  try {
    if (String(event.source || '').toUpperCase() === 'BACKFILL') return;

    const config = await loadRecoveryConfig();
    if (!config.webhookEnabled || !config.autoDispatchOnLiveEvents || !isValidWebhookUrl(config.webhookUrl)) {
      return;
    }

    const evType = String(event.eventType || '') as keyof MovimentacoesRecoveryConfig['templates'];
    const tpl = config.templates[evType];
    if (!tpl || !tpl.enabled) {
      return;
    }

    const result = await dispatchRecoveryWebhook({
      event,
      config,
      trigger: 'AUTO',
    });

    if (!result.ok) {
      console.warn(`[recoveryWebhook] Falha não-bloqueante no disparo AUTO (${event.eventType}): ${result.status ?? ''} ${result.statusText}`);
    }
  } catch (err: any) {
    console.warn('[recoveryWebhook] Erro inesperado não-bloqueante:', err?.message);
  }
}

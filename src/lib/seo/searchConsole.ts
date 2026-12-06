import prisma from '@/lib/prisma';

export interface SearchConsoleStatus {
  connected: boolean;
  unavailable: boolean;
  verifiedProperty: string;
  additionalProperties: string[];
  mode: 'n8n_proxy' | 'service_account' | 'unconfigured';
  reason?: string;
  lastSyncedAt?: string | null;
  latestSnapshot?: {
    clicks: number;
    impressions: number;
    ctr: number;
    avgPosition: number;
    periodDays: number;
    topQueries: any[];
    topPages: any[];
    byCountry: any[];
    byDevice: any[];
  } | null;
}

export async function getSearchConsoleStatus(): Promise<SearchConsoleStatus> {
  const hasN8nProxy = Boolean(process.env.GSC_N8N_PROXY_URL?.trim());
  const hasServiceAccount = Boolean(process.env.GSC_SERVICE_ACCOUNT_JSON?.trim());
  const mode = hasN8nProxy ? 'n8n_proxy' : hasServiceAccount ? 'service_account' : 'unconfigured';

  let latestSnapshot: any = null;
  try {
    latestSnapshot = await prisma.seoPerformanceSnapshot.findFirst({
      orderBy: { syncedAt: 'desc' },
    });
  } catch {
    latestSnapshot = null;
  }

  return {
    connected: mode !== 'unconfigured',
    unavailable: mode === 'unconfigured' && !latestSnapshot,
    verifiedProperty: 'https://europcar.com.br/',
    additionalProperties: ['https://www.europcar.com.br/', 'sc-domain:europcar.com.br'],
    mode,
    reason:
      mode === 'unconfigured'
        ? 'Credenciais GSC_N8N_PROXY_URL ou GSC_SERVICE_ACCOUNT_JSON não configuradas neste ambiente (dados reais do Search Console indisponíveis — exibindo vazio em vez de zeros fictícios).'
        : undefined,
    lastSyncedAt: latestSnapshot?.syncedAt?.toISOString() || null,
    latestSnapshot: latestSnapshot
      ? {
          clicks: latestSnapshot.clicks,
          impressions: latestSnapshot.impressions,
          ctr: latestSnapshot.ctr,
          avgPosition: latestSnapshot.avgPosition,
          periodDays: latestSnapshot.periodDays,
          topQueries: Array.isArray(latestSnapshot.topQueriesJson) ? latestSnapshot.topQueriesJson : [],
          topPages: Array.isArray(latestSnapshot.topPagesJson) ? latestSnapshot.topPagesJson : [],
          byCountry: Array.isArray(latestSnapshot.byCountryJson) ? latestSnapshot.byCountryJson : [],
          byDevice: Array.isArray(latestSnapshot.byDeviceJson) ? latestSnapshot.byDeviceJson : [],
        }
      : null,
  };
}

export async function syncSearchConsoleFromProxy(periodDays: number = 28): Promise<{
  synced: boolean;
  reason?: string;
}> {
  const proxyUrl = process.env.GSC_N8N_PROXY_URL?.trim();
  if (!proxyUrl) {
    return { synced: false, reason: 'GSC_N8N_PROXY_URL não configurada' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (process.env.GSC_N8N_PROXY_SECRET?.trim()) {
      headers['Authorization'] = `Bearer ${process.env.GSC_N8N_PROXY_SECRET.trim()}`;
    }

    const res = await fetch(`${proxyUrl}?periodDays=${periodDays}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      return { synced: false, reason: `HTTP ${res.status} ao consultar proxy Search Console` };
    }

    const data = await res.json();
    await prisma.seoPerformanceSnapshot.create({
      data: {
        propertyUrl: String(data.propertyUrl || 'https://europcar.com.br/'),
        periodDays,
        clicks: Number(data.clicks || 0),
        impressions: Number(data.impressions || 0),
        ctr: Number(data.ctr || 0),
        avgPosition: Number(data.avgPosition || 0),
        topQueriesJson: data.topQueries || [],
        topPagesJson: data.topPages || [],
        byCountryJson: data.byCountry || [],
        byDeviceJson: data.byDevice || [],
      },
    });
    return { synced: true };
  } catch (err: any) {
    return { synced: false, reason: err?.message || 'Erro de rede Search Console' };
  } finally {
    clearTimeout(timeout);
  }
}

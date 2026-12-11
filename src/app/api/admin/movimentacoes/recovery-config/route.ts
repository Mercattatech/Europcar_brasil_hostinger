import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/checkAdmin';
import {
  isValidWebhookUrl,
  mergeRecoveryConfig,
  RECOVERY_TEMPLATE_VARIABLES,
} from '@/lib/reservations/recoveryConfig';
import { loadRecoveryConfig, saveRecoveryConfig } from '@/lib/reservations/recoveryWebhook';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await loadRecoveryConfig(true);
    return NextResponse.json({
      config,
      variables: RECOVERY_TEMPLATE_VARIABLES,
    });
  } catch (error: any) {
    console.error('[recovery-config GET] Erro:', error);
    return NextResponse.json({ error: 'Erro ao carregar configuração de recuperação' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const candidate = body?.config ?? body;
    const normalized = mergeRecoveryConfig(candidate);

    if (normalized.webhookUrl && !isValidWebhookUrl(normalized.webhookUrl)) {
      return NextResponse.json(
        { error: 'URL do webhook inválida. Informe uma URL iniciando com http:// ou https://' },
        { status: 400 }
      );
    }

    if (normalized.webhookEnabled && !normalized.webhookUrl) {
      return NextResponse.json(
        { error: 'Informe a URL do webhook do n8n antes de ativar o webhook.' },
        { status: 400 }
      );
    }

    const saved = await saveRecoveryConfig(normalized);
    return NextResponse.json({ success: true, config: saved });
  } catch (error: any) {
    console.error('[recovery-config PUT] Erro:', error);
    return NextResponse.json({ error: error?.message || 'Erro ao salvar configuração' }, { status: 500 });
  }
}

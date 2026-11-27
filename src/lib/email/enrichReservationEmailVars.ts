/**
 * enrichReservationEmailVars
 *
 * Aplicado em sendTransactionalEmail para TODOS os e-mails de reserva (confirmação, sob
 * solicitação, confirmada, alterada, cancelamento) e no espelho da reserva do cliente (/reservas).
 *
 * Garante:
 *  1) Leitura do XML da reserva no XRS (fetchXrsSnapshot) e da configuração visual do painel (EMAIL_SUMMARY_CONFIG).
 *  2) Modelo Comercial do Veículo ({{MODELO_CARRO}} / {{CARRO}}), substituindo descrições técnicas genéricas
 *     em inglês ("STANDARD, 4 DOORS, AUTOMATIC, A/C") pelo modelo comercial real.
 *  3) Resumo de Caixa ({{RESUMO_CAIXA}}) e Franquias ({{LISTA_FRANQUIA}}) atualizados com todas as proteções
 *     e extras vindos do XML.
 *  4) Loja de retirada/devolução com NOME, ENDEREÇO e TELEFONE completos (XRS getStation, com cache).
 */
import prisma from '@/lib/prisma';
import { buildReservationEmailVars } from '@/lib/email/reservationEmailVars';
import { buildCashSummaryFromVars } from '@/lib/email/cashSummaryHtml';
import { isGenericCategoryDescription, resolveCarModelName } from '@/lib/email/carModelResolver';
import {
  normalizeEmailSummaryConfig,
  renderCustomInfoBlockHtml,
  renderCustomLinksHtml,
  type EmailSummaryConfig,
} from '@/lib/email/emailSummaryConfig';
import { fetchXrsSnapshot } from '@/lib/email/xrsReservationSnapshot';
import { buildStationEmailVars, extractStationCode } from '@/lib/europcar/stationInfo';

export const RESERVATION_TRIGGERS = new Set([
  'RESERVA_SUCESSO',
  'RESERVA_SOB_SOLICITACAO',
  'RESERVA_CONFIRMADA',
  'RESERVA_ALTERADA',
  'RESERVA_BALCAO',
  'CANCELAMENTO',
]);

const filled = (v: any) => typeof v === 'string' ? v.trim() !== '' : v != null;

export async function loadEmailSummaryConfigFromDb(): Promise<EmailSummaryConfig> {
  try {
    const cfgBlock = await prisma.contentBlock.findUnique({
      where: { key: 'EMAIL_SUMMARY_CONFIG' },
      select: { value_ptBR: true },
    });
    const parsed = cfgBlock?.value_ptBR ? JSON.parse(cfgBlock.value_ptBR) : null;
    return normalizeEmailSummaryConfig(parsed);
  } catch {
    return normalizeEmailSummaryConfig(null);
  }
}

export async function enrichReservationEmailVars(
  trigger: string,
  vars: Record<string, string>,
): Promise<Record<string, string>> {
  if (!RESERVATION_TRIGGERS.has(trigger)) return vars;
  const out: Record<string, string> = { ...vars };

  try {
    let booking: any = null;
    const emailCfg = await loadEmailSummaryConfigFromDb();

    // Injeta bloco informativo e links configurados no painel
    if (!filled(out.BLOCO_INFORMATIVO)) {
      out.BLOCO_INFORMATIVO = renderCustomInfoBlockHtml(emailCfg, true);
    }
    if (!filled(out.LINKS_UTEIS)) {
      out.LINKS_UTEIS = renderCustomLinksHtml(emailCfg);
    }

    // ── 1) Variáveis completas (XML + Resumo de Caixa + Franquias + Modelo Comercial) ──
    const resNumber = String(out.NUMERO_RESERVA || out.CODIGO_RESERVA || '').trim();
    if (resNumber) {
      const [reservation, xrsSnap] = await Promise.all([
        prisma.localReservation.findFirst({
          where: { OR: [{ resNumber }, { merchantOrderId: resNumber }] },
          select: { customerData: true, amountInCents: true },
        }),
        Promise.race([
          fetchXrsSnapshot(resNumber),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
        ]).catch(() => null),
      ]);

      if (reservation?.customerData) {
        const cd: any = typeof reservation.customerData === 'string'
          ? JSON.parse(reservation.customerData)
          : reservation.customerData;
        booking = cd?.booking || null;

        const carCode = String(
          out.CATEGORIA_CARRO ||
            booking?.car?.carCategoryCode ||
            booking?.car?.acrissCode ||
            booking?.carCategory ||
            xrsSnap?.raw?.$?.carCategory ||
            '',
        )
          .trim()
          .toUpperCase();

        let overrideFriendlyName: string | null = null;
        if (carCode) {
          try {
            const ov = await prisma.carCategoryOverride.findUnique({
              where: { carCode },
              select: { friendlyName: true },
            });
            overrideFriendlyName = ov?.friendlyName || null;
          } catch { /* ignora erro de lookup */ }
        }

        const { vars: full } = buildReservationEmailVars({
          customerData: cd,
          resNumber,
          amountInCents: reservation.amountInCents,
          paymentMethod: cd?.paymentMethod,
          xrs: xrsSnap,
          emailSummaryConfig: emailCfg,
          overrideFriendlyCarName: overrideFriendlyName,
        });

        // Preenche todas as variáveis ausentes e SEMPRE atualiza RESUMO_CAIXA, LISTA_FRANQUIA e XML_*
        const ALWAYS_REFRESH_KEYS = new Set([
          'RESUMO_CAIXA',
          'LISTA_FRANQUIA',
          'XML_FRANQUIA_RESUMO',
          'XML_FRANQUIA_COLISAO',
          'XML_FRANQUIA_ROUBO',
          'XML_PROTECOES_CONTRATADAS',
          'XML_PROTECOES_TEXTO',
          'XML_PROTECOES_DETALHADAS',
          'XML_EXTRAS_EQUIPAMENTOS',
          'XML_ITENS_OBRIGATORIOS',
          'XML_TAXAS_BALCAO',
          'XML_QUILOMETRAGEM',
          'ESPECIFICACOES_CARRO',
        ]);

        for (const [k, v] of Object.entries(full)) {
          if (ALWAYS_REFRESH_KEYS.has(k) && filled(v)) {
            out[k] = v;
          } else if (!filled(out[k]) && filled(v)) {
            out[k] = v;
          }
        }

        // Garante que {{CARRO}} / {{MODELO_CARRO}} exibam o modelo comercial do carro (nunca "STANDARD, 4 DOORS...")
        const resolvedModel = resolveCarModelName(booking?.car, booking, {
          xrsCarSample: xrsSnap?.carModel,
          overrideFriendlyName,
          acrissCode: carCode,
          fallback: out.CARRO,
        });
        if (resolvedModel && (!filled(out.CARRO) || isGenericCategoryDescription(out.CARRO))) {
          out.CARRO = resolvedModel;
        }
        if (resolvedModel && (!filled(out.MODELO_CARRO) || isGenericCategoryDescription(out.MODELO_CARRO))) {
          out.MODELO_CARRO = resolvedModel;
        }
      } else {
        // Caso de e-mail de teste (ex.: SAMPLE_DATA sem reserva no banco): ainda garante modelo comercial
        const carCode = String(out.CATEGORIA_CARRO || '').trim().toUpperCase();
        if (!filled(out.CARRO) || isGenericCategoryDescription(out.CARRO)) {
          const resolved = resolveCarModelName(null, null, { acrissCode: carCode, fallback: out.CARRO });
          if (resolved) out.CARRO = resolved;
        }
        if (!filled(out.MODELO_CARRO) || isGenericCategoryDescription(out.MODELO_CARRO)) {
          out.MODELO_CARRO = out.CARRO;
        }
      }
    }

    // ── 2) Nome + endereço das lojas (retirada e devolução) ──
    const needPickupAddr = !filled(out.ENDERECO_LOJA_RETIRADA);
    const needReturnAddr = !filled(out.ENDERECO_LOJA_DEVOLUCAO);
    const needPickupName = !filled(out.NOME_LOJA_RETIRADA);
    const needReturnName = !filled(out.NOME_LOJA_DEVOLUCAO);

    if (needPickupAddr || needReturnAddr || needPickupName || needReturnName) {
      const pickupCandidates = [
        out.CODIGO_LOJA_RETIRADA,
        booking?.pickupStation,
        out.LOCAL_RETIRADA,
      ];
      let pickupCode: string | null = null;
      for (const cand of pickupCandidates) {
        const ext = extractStationCode(cand);
        if (ext) { pickupCode = ext; break; }
      }

      const retCandidates = [
        out.CODIGO_LOJA_DEVOLUCAO,
        booking?.returnStation,
        out.LOCAL_DEVOLUCAO,
        pickupCode,
      ];
      let retCode: string | null = null;
      for (const cand of retCandidates) {
        const ext = extractStationCode(cand);
        if (ext) { retCode = ext; break; }
      }

      const fallbackPickupAddr = booking?.pickupStationAddress || booking?.pickupAddress || booking?.stationAddress || '';
      const fallbackReturnAddr = booking?.returnStationAddress || booking?.returnAddress || (retCode === pickupCode ? fallbackPickupAddr : '');
      const fallbackPickupName = booking?.pickupStationName || out.NOME_LOJA_RETIRADA || '';
      const fallbackReturnName = booking?.returnStationName || out.NOME_LOJA_DEVOLUCAO || (retCode === pickupCode ? fallbackPickupName : '');
      const fallbackPickupPhone = booking?.pickupStationPhone || '';
      const fallbackReturnPhone = booking?.returnStationPhone || (retCode === pickupCode ? fallbackPickupPhone : '');

      if (pickupCode) {
        const stationVars = await buildStationEmailVars(pickupCode, retCode, {
          pickupName: fallbackPickupName,
          returnName: fallbackReturnName,
          pickupAddress: fallbackPickupAddr,
          returnAddress: fallbackReturnAddr,
          pickupPhone: fallbackPickupPhone,
          returnPhone: fallbackReturnPhone,
        });

        for (const [k, v] of Object.entries(stationVars)) {
          if (!filled(out[k]) || (k.startsWith('ENDERECO_') && filled(v))) {
            out[k] = v;
          }
        }
      }
    }
  } catch (err: any) {
    console.warn(`[enrichReservationEmailVars] ${trigger}: falha ao enriquecer variáveis:`, err?.message);
    return { ...vars, ...out };
  }

  return out;
}

/**
 * Padrões das variáveis novas — o motor de template deixa {{VAR}} cru quando a chave não existe,
 * então isto roda SEMPRE (inclusive quando o enriquecimento falha ou estoura o tempo).
 */
export function withReservationVarDefaults(vars: Record<string, string>): Record<string, string> {
  const out = { ...vars };
  for (const suf of ['RETIRADA', 'DEVOLUCAO']) {
    const code = String(out[`CODIGO_LOJA_${suf}`] || out[`LOCAL_${suf}`] || (suf === 'DEVOLUCAO' ? out.CODIGO_LOJA_RETIRADA || out.LOCAL_RETIRADA : '') || '');
    if (!filled(out[`CODIGO_LOJA_${suf}`])) out[`CODIGO_LOJA_${suf}`] = code;
    if (!filled(out[`NOME_LOJA_${suf}`])) out[`NOME_LOJA_${suf}`] = code;
    if (!(`ENDERECO_LOJA_${suf}` in out)) out[`ENDERECO_LOJA_${suf}`] = '';
    if (!(`TELEFONE_LOJA_${suf}` in out)) out[`TELEFONE_LOJA_${suf}`] = '';
  }

  if (!filled(out.ENDERECO_LOJA_DEVOLUCAO) && filled(out.ENDERECO_LOJA_RETIRADA)) {
    const sameStation = !out.CODIGO_LOJA_DEVOLUCAO || out.CODIGO_LOJA_DEVOLUCAO === out.CODIGO_LOJA_RETIRADA;
    if (sameStation) {
      out.ENDERECO_LOJA_DEVOLUCAO = out.ENDERECO_LOJA_RETIRADA;
    }
  }

  if (isGenericCategoryDescription(out.CARRO)) {
    const resolved = resolveCarModelName(null, null, { acrissCode: out.CATEGORIA_CARRO, fallback: out.CARRO });
    if (resolved) out.CARRO = resolved;
  }
  if (!filled(out.MODELO_CARRO) || isGenericCategoryDescription(out.MODELO_CARRO)) {
    out.MODELO_CARRO = out.CARRO;
  }
  if (!filled(out.PRIMEIRO_NOME)) out.PRIMEIRO_NOME = out.NOME || '';
  if (!filled(out.NOME_CLIENTE)) out.NOME_CLIENTE = `${out.NOME || ''} ${out.SOBRENOME || ''}`.trim();
  if (!filled(out.EMAIL_CLIENTE)) out.EMAIL_CLIENTE = out.EMAIL || '';
  if (!filled(out.CODIGO_RESERVA)) out.CODIGO_RESERVA = out.NUMERO_RESERVA || '';
  if (!filled(out.MOEDA_LOCAL)) out.MOEDA_LOCAL = out.MOEDA || 'BRL';
  if (!filled(out.XML_QUILOMETRAGEM)) out.XML_QUILOMETRAGEM = out.QUILOMETRAGEM || '';
  if (!filled(out.XML_PROTECOES_CONTRATADAS)) out.XML_PROTECOES_CONTRATADAS = out.LISTA_PROTECOES || '';
  if (!filled(out.XML_EXTRAS_EQUIPAMENTOS)) out.XML_EXTRAS_EQUIPAMENTOS = out.LISTA_EXTRAS || '';
  if (!filled(out.XML_FRANQUIA_RESUMO)) out.XML_FRANQUIA_RESUMO = out.LISTA_FRANQUIA || '';
  if (!('ESPECIFICACOES_CARRO' in out)) out.ESPECIFICACOES_CARRO = '';
  if (!('BLOCO_INFORMATIVO' in out)) out.BLOCO_INFORMATIVO = '';
  if (!('LINKS_UTEIS' in out)) out.LINKS_UTEIS = '';
  if (!filled(out.PAGO_ONLINE_LABEL)) out.PAGO_ONLINE_LABEL = 'Pago online';
  if (!filled(out.RESUMO_CAIXA)) {
    try { out.RESUMO_CAIXA = buildCashSummaryFromVars(out); } catch { out.RESUMO_CAIXA = ''; }
  }
  return out;
}

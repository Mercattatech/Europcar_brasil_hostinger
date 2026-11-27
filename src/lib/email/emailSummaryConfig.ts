/**
 * Configuração Visual dos E-mails e do Comprovante/Espelho da Reserva
 * (editável em /painel/config-email)
 *
 * Permite ao administrador controlar 100% da exibição, textos, variáveis e
 * blocos informativos/links dos e-mails transacionais e do espelho da reserva
 * na área do cliente (/reservas), sem precisar programar ou editar HTML.
 */

export interface CustomInfoLink {
  label: string;
  url: string;
  asButton?: boolean;
}

export interface EmailSummaryConfig {
  version: 2;

  // ─── Card Principal do Topo (Foto 1) ─────────────────────────────────────────
  topCard: {
    showReservationNumber: boolean;
    showPickupReturn: boolean;
    showStationAddress: boolean;
    showStationPhone: boolean;
    /** Linha inferior esquerda do card do topo (riscada na Foto 1 — padrão: false) */
    showVehicle: boolean;
    /** Linha inferior direita do card do topo (riscada na Foto 1 — padrão: false) */
    showTotal: boolean;
  };

  // ─── Seção "Dados da reserva" (Foto 2) ───────────────────────────────────────
  reservationData: {
    enabled: boolean;
    title: string;
    showDriver: boolean;
    showReservationNumber: boolean;
    /** Riscado na Foto 2 — padrão: false */
    showPaymentMethod: boolean;
    /** Riscado na Foto 2 — padrão: false */
    showTotal: boolean;
  };

  // ─── Seção "Informações do aluguel" / Levantamento & Devolução duplicados (Foto 2) ─
  rentalInfoSection: {
    /** Riscado com X na Foto 2 por duplicar o card do topo — padrão: false */
    enabled: boolean;
  };

  // ─── Seção "Veículo" (Foto 2 — "MOD") ────────────────────────────────────────
  vehicleSection: {
    enabled: boolean;
    title: string;
    modelLabel: string;
    /** Exibe o modelo comercial ({{MODELO_CARRO}}, ex: "Alfa Romeo Giulia ou similar") */
    showCommercialModel: boolean;
    /** Exibe o código ACRISS ({{CATEGORIA_CARRO}}, ex: "SGAR") */
    showAcrissCode: boolean;
    /** Exibe portas, assentos, câmbio e ar-condicionado vindos do XML ({{ESPECIFICACOES_CARRO}}) */
    showSpecifications: boolean;
    /** Exibe a quilometragem incluída vinda do XML ({{XML_QUILOMETRAGEM}}) */
    showMileage: boolean;
  };

  // ─── Resumo de Caixa ({{RESUMO_CAIXA}} — Foto 3) ─────────────────────────────
  cashSummary: {
    sectionTitle: string;
    online: {
      enabled: boolean;
      title: string; // Padrão: "Pago on-line"
      showSubtotalBRL: boolean;
      showSubtotalLocal: boolean;
      showDailyRental: boolean;
      showZeroExcess: boolean;
      showBasicProtections: boolean;
      showAirportSurcharge: boolean;
      showOneWayCharge: boolean;
      showHighSeasonSurcharge: boolean;
      showLicensesAndFees: boolean;
      showOtherItems: boolean;
    };
    counter: {
      enabled: boolean;
      title: string; // Padrão: "A pagar no balcão"
      showSubtotalBRL: boolean;
      showSubtotalLocal: boolean;
      showItemsList: boolean;
      /** Exibe o valor de cada extra/taxa do XML ao lado do nome no balcão */
      showItemPrices: boolean;
      showNotice: boolean;
      /** Frase personalizada no rodapé do bloco A pagar no balcão (vazio = padrão automático) */
      customNoticeText: string;
    };
    total: {
      enabled: boolean;
      title: string; // Padrão: "Valor total"
      showBRL: boolean;
      showLocal: boolean;
    };
  };

  // ─── Seções de Texto e Regulamentos do E-mail (Foto 4) ───────────────────────
  sections: {
    // Bloco "Franquia, caução e cobranças"
    franchiseBlock: boolean;
    franchiseList: boolean; // Franquia das proteções contratadas
    /** Quando Franquia Zero está ativa, oculta franquias base de Colisão/Roubo (Foto 4 — padrão: true) */
    franchiseHideBaseWhenZero: boolean;
    /** Mostra "(≈ R$ ...)" ao lado da franquia em moeda estrangeira (Foto 4 — padrão: false) */
    franchiseShowBrlConversion: boolean;
    whatIsNotCovered: boolean; // O que a proteção não cobre
    depositNotice: boolean; // Caução (pré-autorização no cartão)
    otherChargesNotice: boolean; // Outras cobranças no balcão
    returnNotice: boolean; // Devolução e tolerância

    // Bloco Documentos
    documentAlert: boolean; // "Na retirada apresente este e-mail..."

    // Blocos numerados
    section01: boolean; // 01 Sua reserva - Informações importantes
    section02: boolean; // 02 Horário e comparecimento - Prazo para retirada
    section03: boolean; // 03 Checklist - Principais itens para retirada
    section04: boolean; // 04 Regras aplicáveis - Termos e condições

    // Suporte
    supportLink: boolean; // "Dúvidas? Acesse europcar.com.br/reservas..."
  };

  // ─── Textos Editáveis Sem Programação ────────────────────────────────────────
  customTexts: {
    bannerTitle: string;
    bannerSubtitle: string;
    greetingTitle: string;
    greetingIntro: string;
    franchiseBlockTitle: string;
    franchiseListTitle: string;
    whatIsNotCoveredTitle: string;
    whatIsNotCoveredBody: string;
    depositNoticeTitle: string;
    depositNoticeBody: string;
    otherChargesTitle: string;
    otherChargesBody: string;
    returnNoticeTitle: string;
    returnNoticeBody: string;
    documentAlertBody: string;
  };

  // ─── Bloco de Textos Informativos e Links Personalizados ─────────────────────
  customInfoBlock: {
    enabled: boolean;
    position: "above_cash_summary" | "below_cash_summary" | "below_franchise" | "footer";
    style: "green" | "amber" | "neutral";
    title: string;
    body: string;
    links: CustomInfoLink[];
  };
}

const escHtml = (s: string) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Configuração padrão já com todos os ajustes das 4 imagens aplicados */
export const DEFAULT_EMAIL_SUMMARY_CONFIG: EmailSummaryConfig = {
  version: 2,
  topCard: {
    showReservationNumber: true,
    showPickupReturn: true,
    showStationAddress: true,
    showStationPhone: true,
    showVehicle: false, // Riscado na Foto 1
    showTotal: false, // Riscado na Foto 1
  },
  reservationData: {
    enabled: true,
    title: "Dados da reserva",
    showDriver: true,
    showReservationNumber: true,
    showPaymentMethod: false, // Riscado na Foto 2
    showTotal: false, // Riscado na Foto 2
  },
  rentalInfoSection: {
    enabled: false, // Riscado com X na Foto 2 (duplicava Retirada/Devolução do topo)
  },
  vehicleSection: {
    enabled: true,
    title: "Veículo",
    modelLabel: "Modelo / Exemplo",
    showCommercialModel: true,
    showAcrissCode: true,
    showSpecifications: true,
    showMileage: true,
  },
  cashSummary: {
    sectionTitle: "Resumo de caixa",
    online: {
      enabled: true,
      title: "Pagar on-line",
      showSubtotalBRL: true,
      showSubtotalLocal: true,
      showDailyRental: true,
      showZeroExcess: true,
      showBasicProtections: true,
      showAirportSurcharge: true,
      showOneWayCharge: true,
      showHighSeasonSurcharge: true,
      showLicensesAndFees: true,
      showOtherItems: true,
    },
    counter: {
      enabled: true,
      title: "A pagar no balcão",
      showSubtotalBRL: true,
      showSubtotalLocal: true,
      showItemsList: true,
      showItemPrices: true,
      showNotice: true,
      customNoticeText: "",
    },
    total: {
      enabled: true,
      title: "Valor total",
      showBRL: true,
      showLocal: true,
    },
  },
  sections: {
    franchiseBlock: true,
    franchiseList: true,
    franchiseHideBaseWhenZero: true,
    franchiseShowBrlConversion: false,
    whatIsNotCovered: true,
    depositNotice: true,
    otherChargesNotice: true,
    returnNotice: true,
    documentAlert: true,
    section01: true,
    section02: true,
    section03: true,
    section04: true,
    supportLink: true,
  },
  customTexts: {
    bannerTitle: "✅ Sua reserva está confirmada!",
    bannerSubtitle:
      "Apresente este e-mail na estação de retirada junto com a CNH (Carteira Nacional de Habilitação) ou a PID (Permissão Internacional para Dirigir), quando necessária.",
    greetingTitle: "Olá, {{NOME}}!",
    greetingIntro:
      "Sua reserva na Europcar foi confirmada com sucesso. Confira todos os detalhes abaixo.",
    franchiseBlockTitle: "Franquia, caução e cobranças",
    franchiseListTitle: "Franquia das proteções contratadas",
    whatIsNotCoveredTitle: "O que a proteção não cobre",
    whatIsNotCoveredBody:
      "As exclusões variam conforme a proteção contratada e o país de retirada e constam no Contrato de Locação. Itens como vidros, faróis, pneus, chaves, interior, fundo e teto do veículo podem ter regras próprias ou ser excluídos — confirme com a estação, antes de assinar, o que a sua proteção cobre. Eventuais taxas administrativas ou de uso da cobertura em caso de dano também seguem o contrato do país de retirada.",
    depositNoticeTitle: "Caução (pré-autorização no cartão de crédito)",
    depositNoticeBody:
      "O valor da caução não é definido nem informado na reserva: ele é determinado pela estação no momento da retirada, conforme a categoria do veículo e as proteções contratadas, e fica bloqueado no limite do cartão de crédito do condutor principal. Após a devolução e a vistoria do veículo, o bloqueio é liberado; o prazo para o limite voltar a ficar disponível depende do banco emissor do cartão. Para saber o valor antes da viagem, consulte a estação de retirada ou a nossa Central de Atendimento.",
    otherChargesTitle: "Outras cobranças no balcão ou após a devolução",
    otherChargesBody:
      "Além dos valores informados neste e-mail, podem ser cobrados, conforme o uso e o contrato: combustível, pedágios e multas, diárias adicionais por atraso, serviços e acessórios opcionais contratados no balcão e danos não cobertos pela proteção.",
    returnNoticeTitle: "Devolução e tolerância",
    returnNoticeBody:
      "A devolução está prevista para {{DATA_DEVOLUCAO}} às {{HORARIO_DEVOLUCAO}}. Há uma tolerância de atraso na devolução de até 59 minutos em estações no Brasil e de até 29 minutos em estações no exterior; após esse período, pode ser cobrada uma diária adicional, conforme o contrato.",
    documentAlertBody:
      "Na retirada apresente este e-mail (reserva {{NUMERO_RESERVA}}), documento de identidade, carteira de habilitação válida e cartão de crédito em nome do condutor principal.",
  },
  customInfoBlock: {
    enabled: false,
    position: "below_cash_summary",
    style: "green",
    title: "Informações e Links Úteis",
    body: "",
    links: [],
  },
};

/**
 * Normaliza qualquer objeto salvo no ContentBlock, preenchendo campos ausentes
 * com os valores padrão para assegurar compatibilidade e segurança.
 */
export function normalizeEmailSummaryConfig(raw: any): EmailSummaryConfig {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_EMAIL_SUMMARY_CONFIG;
  }

  const def = DEFAULT_EMAIL_SUMMARY_CONFIG;
  const tc = raw.topCard || {};
  const rd = raw.reservationData || {};
  const ri = raw.rentalInfoSection || {};
  const vs = raw.vehicleSection || {};
  const cs = raw.cashSummary || {};
  const on = cs.online || {};
  const ct = cs.counter || {};
  const tot = cs.total || {};
  const sec = raw.sections || {};
  const txt = raw.customTexts || {};
  const cib = raw.customInfoBlock || {};

  const links: CustomInfoLink[] = Array.isArray(cib.links)
    ? cib.links
        .filter((l: any) => l && typeof l === "object" && (l.label || l.url))
        .map((l: any) => ({
          label: String(l.label || l.url || "").trim(),
          url: String(l.url || "").trim(),
          asButton: Boolean(l.asButton),
        }))
    : def.customInfoBlock.links;

  return {
    version: 2,
    topCard: {
      showReservationNumber: tc.showReservationNumber ?? def.topCard.showReservationNumber,
      showPickupReturn: tc.showPickupReturn ?? def.topCard.showPickupReturn,
      showStationAddress: tc.showStationAddress ?? def.topCard.showStationAddress,
      showStationPhone: tc.showStationPhone ?? def.topCard.showStationPhone,
      showVehicle: tc.showVehicle ?? def.topCard.showVehicle,
      showTotal: tc.showTotal ?? def.topCard.showTotal,
    },
    reservationData: {
      enabled: rd.enabled ?? def.reservationData.enabled,
      title: String(rd.title ?? def.reservationData.title).trim() || def.reservationData.title,
      showDriver: rd.showDriver ?? def.reservationData.showDriver,
      showReservationNumber: rd.showReservationNumber ?? def.reservationData.showReservationNumber,
      showPaymentMethod: rd.showPaymentMethod ?? def.reservationData.showPaymentMethod,
      showTotal: rd.showTotal ?? def.reservationData.showTotal,
    },
    rentalInfoSection: {
      enabled: ri.enabled ?? def.rentalInfoSection.enabled,
    },
    vehicleSection: {
      enabled: vs.enabled ?? def.vehicleSection.enabled,
      title: String(vs.title ?? def.vehicleSection.title).trim() || def.vehicleSection.title,
      modelLabel: String(vs.modelLabel ?? def.vehicleSection.modelLabel).trim() || def.vehicleSection.modelLabel,
      showCommercialModel: vs.showCommercialModel ?? def.vehicleSection.showCommercialModel,
      showAcrissCode: vs.showAcrissCode ?? def.vehicleSection.showAcrissCode,
      showSpecifications: vs.showSpecifications ?? def.vehicleSection.showSpecifications,
      showMileage: vs.showMileage ?? def.vehicleSection.showMileage,
    },
    cashSummary: {
      sectionTitle: String(cs.sectionTitle ?? def.cashSummary.sectionTitle).trim() || def.cashSummary.sectionTitle,
      online: {
        enabled: on.enabled ?? def.cashSummary.online.enabled,
        title: (on.title || def.cashSummary.online.title).trim(),
        showSubtotalBRL: on.showSubtotalBRL ?? def.cashSummary.online.showSubtotalBRL,
        showSubtotalLocal: on.showSubtotalLocal ?? def.cashSummary.online.showSubtotalLocal,
        showDailyRental: on.showDailyRental ?? def.cashSummary.online.showDailyRental,
        showZeroExcess: on.showZeroExcess ?? def.cashSummary.online.showZeroExcess,
        showBasicProtections: on.showBasicProtections ?? def.cashSummary.online.showBasicProtections,
        showAirportSurcharge: on.showAirportSurcharge ?? def.cashSummary.online.showAirportSurcharge,
        showOneWayCharge: on.showOneWayCharge ?? def.cashSummary.online.showOneWayCharge,
        showHighSeasonSurcharge: on.showHighSeasonSurcharge ?? def.cashSummary.online.showHighSeasonSurcharge,
        showLicensesAndFees: on.showLicensesAndFees ?? def.cashSummary.online.showLicensesAndFees,
        showOtherItems: on.showOtherItems ?? def.cashSummary.online.showOtherItems,
      },
      counter: {
        enabled: ct.enabled ?? def.cashSummary.counter.enabled,
        title: (ct.title || def.cashSummary.counter.title).trim(),
        showSubtotalBRL: ct.showSubtotalBRL ?? def.cashSummary.counter.showSubtotalBRL,
        showSubtotalLocal: ct.showSubtotalLocal ?? def.cashSummary.counter.showSubtotalLocal,
        showItemsList: ct.showItemsList ?? def.cashSummary.counter.showItemsList,
        showItemPrices: ct.showItemPrices ?? def.cashSummary.counter.showItemPrices,
        showNotice: ct.showNotice ?? def.cashSummary.counter.showNotice,
        customNoticeText: String(ct.customNoticeText ?? def.cashSummary.counter.customNoticeText).trim(),
      },
      total: {
        enabled: tot.enabled ?? def.cashSummary.total.enabled,
        title: (tot.title || def.cashSummary.total.title).trim(),
        showBRL: tot.showBRL ?? def.cashSummary.total.showBRL,
        showLocal: tot.showLocal ?? def.cashSummary.total.showLocal,
      },
    },
    sections: {
      franchiseBlock: sec.franchiseBlock ?? def.sections.franchiseBlock,
      franchiseList: sec.franchiseList ?? def.sections.franchiseList,
      franchiseHideBaseWhenZero: sec.franchiseHideBaseWhenZero ?? def.sections.franchiseHideBaseWhenZero,
      franchiseShowBrlConversion: sec.franchiseShowBrlConversion ?? def.sections.franchiseShowBrlConversion,
      whatIsNotCovered: sec.whatIsNotCovered ?? def.sections.whatIsNotCovered,
      depositNotice: sec.depositNotice ?? def.sections.depositNotice,
      otherChargesNotice: sec.otherChargesNotice ?? def.sections.otherChargesNotice,
      returnNotice: sec.returnNotice ?? def.sections.returnNotice,
      documentAlert: sec.documentAlert ?? def.sections.documentAlert,
      section01: sec.section01 ?? def.sections.section01,
      section02: sec.section02 ?? def.sections.section02,
      section03: sec.section03 ?? def.sections.section03,
      section04: sec.section04 ?? def.sections.section04,
      supportLink: sec.supportLink ?? def.sections.supportLink,
    },
    customTexts: {
      bannerTitle: String(txt.bannerTitle ?? def.customTexts.bannerTitle),
      bannerSubtitle: String(txt.bannerSubtitle ?? def.customTexts.bannerSubtitle),
      greetingTitle: String(txt.greetingTitle ?? def.customTexts.greetingTitle),
      greetingIntro: String(txt.greetingIntro ?? def.customTexts.greetingIntro),
      franchiseBlockTitle: String(txt.franchiseBlockTitle ?? def.customTexts.franchiseBlockTitle),
      franchiseListTitle: String(txt.franchiseListTitle ?? def.customTexts.franchiseListTitle),
      whatIsNotCoveredTitle: String(txt.whatIsNotCoveredTitle ?? def.customTexts.whatIsNotCoveredTitle),
      whatIsNotCoveredBody: String(txt.whatIsNotCoveredBody ?? def.customTexts.whatIsNotCoveredBody),
      depositNoticeTitle: String(txt.depositNoticeTitle ?? def.customTexts.depositNoticeTitle),
      depositNoticeBody: String(txt.depositNoticeBody ?? def.customTexts.depositNoticeBody),
      otherChargesTitle: String(txt.otherChargesTitle ?? def.customTexts.otherChargesTitle),
      otherChargesBody: String(txt.otherChargesBody ?? def.customTexts.otherChargesBody),
      returnNoticeTitle: String(txt.returnNoticeTitle ?? def.customTexts.returnNoticeTitle),
      returnNoticeBody: String(txt.returnNoticeBody ?? def.customTexts.returnNoticeBody),
      documentAlertBody: String(txt.documentAlertBody ?? def.customTexts.documentAlertBody),
    },
    customInfoBlock: {
      enabled: Boolean(cib.enabled ?? def.customInfoBlock.enabled),
      position:
        cib.position === "above_cash_summary" ||
        cib.position === "below_cash_summary" ||
        cib.position === "below_franchise" ||
        cib.position === "footer"
          ? cib.position
          : def.customInfoBlock.position,
      style:
        cib.style === "green" || cib.style === "amber" || cib.style === "neutral"
          ? cib.style
          : def.customInfoBlock.style,
      title: String(cib.title ?? def.customInfoBlock.title),
      body: String(cib.body ?? def.customInfoBlock.body),
      links,
    },
  };
}

/**
 * Renderiza apenas a lista de links/botões configurados pelo administrador ({{LINKS_UTEIS}}).
 */
export function renderCustomLinksHtml(cfg: EmailSummaryConfig): string {
  const validLinks = (cfg.customInfoBlock?.links || []).filter((l) => l.url && l.label);
  if (validLinks.length === 0) return "";

  return validLinks
    .map((l) => {
      const url = escHtml(l.url);
      const label = escHtml(l.label);
      if (l.asButton) {
        return `<a href="${url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:4px 8px 4px 0;padding:9px 16px;background-color:#008d36;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;text-decoration:none;border-radius:6px;">${label} &rarr;</a>`;
      }
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:4px 12px 4px 0;color:#008d36;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;text-decoration:underline;">&#x1F517; ${label}</a>`;
    })
    .join(" ");
}

/**
 * Renderiza o bloco informativo completo ({{BLOCO_INFORMATIVO}}) com título, texto e links.
 */
export function renderCustomInfoBlockHtml(cfg: EmailSummaryConfig, forceRender = false): string {
  const cib = cfg.customInfoBlock;
  if (!cib) return "";
  if (!forceRender && !cib.enabled) return "";

  const hasBody = Boolean(cib.body && cib.body.trim());
  const linksHtml = renderCustomLinksHtml(cfg);
  if (!hasBody && !linksHtml) return "";

  const palette =
    cib.style === "amber"
      ? { bg: "#fffbeb", border: "#fcd34d", title: "#92400e", text: "#451a03" }
      : cib.style === "neutral"
      ? { bg: "#f7f9f6", border: "#dfe4dd", title: "#1f2421", text: "#3d463f" }
      : { bg: "#f0faf2", border: "#a7dcc0", title: "#006b29", text: "#1f2421" };

  const bodyParagraphs = hasBody
    ? cib.body
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map(
          (line) =>
            `<p style="margin:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:${palette.text};">${escHtml(
              line
            )}</p>`
        )
        .join("")
    : "";

  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;margin:0;background-color:${palette.bg};border:1px solid ${palette.border};border-left:4px solid ${palette.title};border-radius:8px;">
  <tr>
    <td style="padding:16px 20px;font-family:Arial,Helvetica,sans-serif;">
      ${
        cib.title
          ? `<p style="margin:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:0.6px;font-weight:bold;text-transform:uppercase;color:${palette.title};">${escHtml(
              cib.title
            )}</p>`
          : ""
      }
      ${bodyParagraphs}
      ${linksHtml ? `<div style="margin-top:${hasBody ? "10px" : "0"};">${linksHtml}</div>` : ""}
    </td>
  </tr>
</table>`;
}

/**
 * Aplica todas as configurações visuais do administrador sobre o HTML do e-mail:
 * - Remove ou adapta células do card do topo (Foto 1)
 * - Remove ou adapta linhas de Dados da Reserva e Informações do Aluguel duplicadas (Foto 2)
 * - Ajusta a seção Veículo para exibir o Modelo Comercial, ACRISS, Especificações e Quilometragem (Foto 2 "MOD")
 * - Aplica títulos e textos personalizados de Franquia, Caução, Cobranças e Documentos (Foto 4)
 * - Injeta o Bloco Informativo e Links Personalizados na posição escolhida
 */
export function filterEmailHtmlByConfig(html: string, cfg: EmailSummaryConfig): string {
  if (!html) return html;
  let out = html;

  // ── 1. Card Principal do Topo (Foto 1) ─────────────────────────────────────
  if (!cfg.topCard.showReservationNumber) {
    out = out.replace(
      /(?:<!--\s*N[úu]mero reserva\s*-->\s*)?<tr>\s*<td[^>]*>\s*<p[^>]*>\s*(?:N[ÚU]MERO DA RESERVA|RESERVA CANCELADA)\s*<\/p>[\s\S]*?<\/td>\s*<\/tr>/gi,
      ""
    );
  }
  if (!cfg.topCard.showPickupReturn) {
    out = out.replace(
      /(?:<!--\s*Retirada\s*\|\s*Devolu[çc][ãa]o\s*-->\s*)?<tr>\s*<td[^>]*>\s*<p[^>]*>\s*RETIRADA\s*<\/p>[\s\S]*?<p[^>]*>\s*DEVOLU[ÇC][ÃA]O\s*<\/p>[\s\S]*?<\/td>\s*<\/tr>/gi,
      ""
    );
  } else {
    if (!cfg.topCard.showStationAddress) {
      out = out.replace(/\{\{#ENDERECO_LOJA_(?:RETIRADA|DEVOLUCAO)\}\}[\s\S]*?\{\{\/ENDERECO_LOJA_(?:RETIRADA|DEVOLUCAO)\}\}/gi, "");
    }
    if (!cfg.topCard.showStationPhone) {
      out = out.replace(/\{\{#TELEFONE_LOJA_(?:RETIRADA|DEVOLUCAO)\}\}[\s\S]*?\{\{\/TELEFONE_LOJA_(?:RETIRADA|DEVOLUCAO)\}\}/gi, "");
    }
  }

  // Linha inferior do card do topo: VEÍCULO | VALOR TOTAL (riscados com X na Foto 1)
  const topCardBottomRowRegex =
    /(?:<!--\s*Ve[íi]culo\s*\|\s*Valor\s*-->\s*)?<tr>\s*(<td[^>]*>\s*<p[^>]*>\s*VE[ÍI]CULO\s*<\/p>[\s\S]*?<\/td>)\s*(<td[^>]*>\s*<p[^>]*>\s*VALOR TOTAL\s*<\/p>[\s\S]*?<\/td>)\s*<\/tr>/gi;

  if (!cfg.topCard.showVehicle && !cfg.topCard.showTotal) {
    out = out.replace(topCardBottomRowRegex, "");
    // Caso de template de cancelamento onde só há a célula VEÍCULO em colspan="2"
    out = out.replace(
      /<tr>\s*<td[^>]*colspan="2"[^>]*>\s*<p[^>]*>\s*VE[ÍI]CULO\s*<\/p>[\s\S]*?<\/td>\s*<\/tr>/gi,
      ""
    );
  } else if (cfg.topCard.showVehicle && !cfg.topCard.showTotal) {
    out = out.replace(topCardBottomRowRegex, (_m, vehicleTd: string) => {
      const fullWidthTd = vehicleTd
        .replace(/width="50%"/gi, 'width="100%" colspan="2"')
        .replace(/width:50%;/gi, "width:100%;");
      return `<tr>${fullWidthTd}</tr>`;
    });
  } else if (!cfg.topCard.showVehicle && cfg.topCard.showTotal) {
    out = out.replace(topCardBottomRowRegex, (_m, _vehicleTd: string, totalTd: string) => {
      const fullWidthTd = totalTd
        .replace(/width="50%"/gi, 'width="100%" colspan="2"')
        .replace(/width:50%;/gi, "width:100%;");
      return `<tr>${fullWidthTd}</tr>`;
    });
  }

  // ── 2. Seção "DADOS DA RESERVA" (Foto 2) ───────────────────────────────────
  if (!cfg.reservationData.enabled) {
    out = out.replace(
      /(?:<!--\s*DADOS DA RESERVA\s*-->\s*)?<tr>\s*<td[^>]*class="px"[^>]*>\s*<p[^>]*>\s*Dados da reserva\s*<\/p>[\s\S]*?<\/table>\s*<\/td>\s*<\/tr>/gi,
      ""
    );
  } else {
    if (cfg.reservationData.title && cfg.reservationData.title !== "Dados da reserva") {
      out = out.replace(
        /(<p[^>]*>)\s*Dados da reserva\s*(<\/p>)/gi,
        `$1${escHtml(cfg.reservationData.title)}$2`
      );
    }
    if (!cfg.reservationData.showDriver) {
      out = out.replace(
        /<tr>\s*<td[^>]*>\s*Condutor principal\s*<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<\/tr>/gi,
        ""
      );
    }
    if (!cfg.reservationData.showReservationNumber) {
      out = out.replace(
        /<tr>\s*<td[^>]*>\s*N[úu]mero da reserva\s*<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<\/tr>/gi,
        ""
      );
    }
    if (!cfg.reservationData.showPaymentMethod) {
      out = out.replace(
        /<tr>\s*<td[^>]*>\s*Forma de pagamento\s*<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<\/tr>/gi,
        ""
      );
    }
    if (!cfg.reservationData.showTotal) {
      out = out.replace(
        /<tr>\s*<td[^>]*>\s*Valor total\s*<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<\/tr>/gi,
        ""
      );
    }
  }

  // ── 3. Seção "INFORMAÇÕES DO ALUGUEL" / Levantamento & Devolução duplicados (Foto 2) ──
  if (!cfg.rentalInfoSection.enabled) {
    out = out.replace(
      /(?:<!--\s*INFORMA[ÇC][ÕO]ES DO ALUGUEL\s*-->\s*)?<tr>\s*<td[^>]*class="px"[^>]*>\s*<p[^>]*>\s*Informa[çc][õo]es do aluguel\s*<\/p>[\s\S]*?LEVANTAMENTO[\s\S]*?<\/table>\s*<\/td>\s*<\/tr>/gi,
      ""
    );
  }

  // ── 4. Seção "VEÍCULO" (Foto 2 — "MOD") ────────────────────────────────────
  if (!cfg.vehicleSection.enabled) {
    out = out.replace(
      /(?:<!--\s*VE[ÍI]CULO\s*-->\s*)?<tr>\s*<td[^>]*class="px"[^>]*>\s*<p[^>]*>\s*Ve[íi]culo\s*<\/p>[\s\S]*?<\/table>\s*<\/td>\s*<\/tr>/gi,
      ""
    );
  } else {
    // Atualiza o título e o rótulo "Descrição / Exemplo" -> "Modelo / Exemplo" e garante {{MODELO_CARRO}}
    out = out.replace(
      /((?:<!--\s*VE[ÍI]CULO\s*-->\s*)?<tr>\s*<td[^>]*class="px"[^>]*>\s*<p[^>]*>)\s*Ve[íi]culo\s*(<\/p>\s*<table[^>]*>)([\s\S]*?)(<\/table>\s*<\/td>\s*<\/tr>)/gi,
      (_m, headOpen: string, headMid: string, rowsHtml: string, tailClose: string) => {
        let updatedRows = rowsHtml;

        if (!cfg.vehicleSection.showCommercialModel) {
          updatedRows = updatedRows.replace(
            /<tr>\s*<td[^>]*>\s*(?:Descri[çc][ãa]o\s*\/\s*Exemplo|Modelo\s*\/\s*Exemplo)\s*<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<\/tr>/gi,
            ""
          );
        } else {
          updatedRows = updatedRows.replace(
            /(<tr>\s*<td[^>]*>)\s*(?:Descri[çc][ãa]o\s*\/\s*Exemplo|Modelo\s*\/\s*Exemplo)\s*(<\/td>\s*<td[^>]*>)\s*\{\{(?:CARRO|MODELO_CARRO)\}\}\s*(<\/td>\s*<\/tr>)/gi,
            `$1${escHtml(cfg.vehicleSection.modelLabel || "Modelo / Exemplo")}$2{{MODELO_CARRO}}$3`
          );
        }

        if (!cfg.vehicleSection.showAcrissCode) {
          updatedRows = updatedRows.replace(
            /<tr>\s*<td[^>]*>\s*Categoria\s*\(ACRISS\)\s*<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<\/tr>/gi,
            ""
          );
        }

        // Adiciona linha de Especificações do XML se habilitada e ainda não presente no template
        if (cfg.vehicleSection.showSpecifications && !/ESPECIFICACOES_CARRO/.test(updatedRows)) {
          updatedRows += `
      {{#ESPECIFICACOES_CARRO}}<tr>
        <td class="meta-label" width="180" valign="top" style="width:38%;padding:10px 12px 10px 0;border-top:1px solid #ecefea;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#6d7a70;">Especificações</td>
        <td class="meta-val" valign="top" style="padding:10px 0;border-top:1px solid #ecefea;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1f2421;font-weight:bold;word-break:break-word;">{{ESPECIFICACOES_CARRO}}</td>
      </tr>{{/ESPECIFICACOES_CARRO}}`;
        } else if (!cfg.vehicleSection.showSpecifications) {
          updatedRows = updatedRows.replace(
            /\{\{#ESPECIFICACOES_CARRO\}\}[\s\S]*?\{\{\/ESPECIFICACOES_CARRO\}\}/gi,
            ""
          );
        }

        // Adiciona linha de Quilometragem do XML se habilitada e ainda não presente no template
        if (cfg.vehicleSection.showMileage && !/XML_QUILOMETRAGEM|QUILOMETRAGEM/.test(updatedRows)) {
          updatedRows += `
      {{#XML_QUILOMETRAGEM}}<tr>
        <td class="meta-label" width="180" valign="top" style="width:38%;padding:10px 12px 10px 0;border-top:1px solid #ecefea;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#6d7a70;">Quilometragem</td>
        <td class="meta-val" valign="top" style="padding:10px 0;border-top:1px solid #ecefea;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1f2421;font-weight:bold;word-break:break-word;">{{XML_QUILOMETRAGEM}}</td>
      </tr>{{/XML_QUILOMETRAGEM}}`;
        } else if (!cfg.vehicleSection.showMileage) {
          updatedRows = updatedRows.replace(
            /\{\{#(?:XML_)?QUILOMETRAGEM\}\}[\s\S]*?\{\{\/(?:XML_)?QUILOMETRAGEM\}\}/gi,
            ""
          );
        }

        return `${headOpen}${escHtml(cfg.vehicleSection.title || "Veículo")}${headMid}${updatedRows}${tailClose}`;
      }
    );
  }

  // ── 5. Título da seção Resumo de Caixa (Foto 3) ────────────────────────────
  if (cfg.cashSummary.sectionTitle && cfg.cashSummary.sectionTitle !== "Resumo de caixa") {
    out = out.replace(
      /(<p[^>]*>)\s*Resumo de caixa\s*(<\/p>)/gi,
      `$1${escHtml(cfg.cashSummary.sectionTitle)}$2`
    );
  }

  // ── 6. Bloco "Franquia, caução e cobranças" e textos editáveis (Foto 4) ────
  if (!cfg.sections.franchiseBlock) {
    out = out.replace(
      /(?:<!--\s*FRANQUIA[\s\S]*?-->\s*)?<tr>\s*<td[^>]*class="px"[^>]*>[\s\S]*?Franquia,\s*caução\s*e\s*cobranças[\s\S]*?(?:<\/table>\s*)?<\/td>\s*<\/tr>/gi,
      ""
    );
  } else {
    const ct = cfg.customTexts;
    const defCt = DEFAULT_EMAIL_SUMMARY_CONFIG.customTexts;

    if (ct.franchiseBlockTitle && ct.franchiseBlockTitle !== defCt.franchiseBlockTitle) {
      out = out.replace(
        /(<p[^>]*>)\s*Franquia,\s*caução\s*e\s*cobranças\s*(<\/p>)/gi,
        `$1${escHtml(ct.franchiseBlockTitle)}$2`
      );
    }

    // Sub-itens do bloco Franquia
    if (!cfg.sections.franchiseList) {
      out = out.replace(/<p[^>]*>Franquia das proteções contratadas<\/p>\s*<p[^>]*>[\s\S]*?<\/p>/gi, "");
    } else if (ct.franchiseListTitle && ct.franchiseListTitle !== defCt.franchiseListTitle) {
      out = out.replace(
        /(<p[^>]*>)\s*Franquia das proteções contratadas\s*(<\/p>)/gi,
        `$1${escHtml(ct.franchiseListTitle)}$2`
      );
    }

    if (!cfg.sections.whatIsNotCovered) {
      out = out.replace(/<p[^>]*>O que a proteção não cobre<\/p>\s*<p[^>]*>[\s\S]*?<\/p>/gi, "");
    } else {
      out = out.replace(
        /(<p[^>]*>)\s*O que a proteção não cobre\s*(<\/p>\s*<p[^>]*>)[\s\S]*?(<\/p>)/gi,
        `$1${escHtml(ct.whatIsNotCoveredTitle || defCt.whatIsNotCoveredTitle)}$2${escHtml(
          ct.whatIsNotCoveredBody || defCt.whatIsNotCoveredBody
        )}$3`
      );
    }

    if (!cfg.sections.depositNotice) {
      out = out.replace(
        /<p[^>]*>Caução \(pré-autorização no cartão de crédito\)<\/p>\s*<p[^>]*>[\s\S]*?<\/p>/gi,
        ""
      );
    } else {
      out = out.replace(
        /(<p[^>]*>)\s*Caução \(pré-autorização no cartão de crédito\)\s*(<\/p>\s*<p[^>]*>)[\s\S]*?(<\/p>)/gi,
        `$1${escHtml(ct.depositNoticeTitle || defCt.depositNoticeTitle)}$2${escHtml(
          ct.depositNoticeBody || defCt.depositNoticeBody
        )}$3`
      );
    }

    if (!cfg.sections.otherChargesNotice) {
      out = out.replace(
        /<p[^>]*>Outras cobranças no balcão ou após a devolução<\/p>\s*<p[^>]*>[\s\S]*?<\/p>/gi,
        ""
      );
    } else {
      out = out.replace(
        /(<p[^>]*>)\s*Outras cobranças no balcão ou após a devolução\s*(<\/p>\s*<p[^>]*>)[\s\S]*?(<\/p>)/gi,
        `$1${escHtml(ct.otherChargesTitle || defCt.otherChargesTitle)}$2${escHtml(
          ct.otherChargesBody || defCt.otherChargesBody
        )}$3`
      );
    }

    if (!cfg.sections.returnNotice) {
      out = out.replace(/<p[^>]*>Devolução e tolerância<\/p>\s*<p[^>]*>[\s\S]*?<\/p>/gi, "");
    } else {
      out = out.replace(
        /(<p[^>]*>)\s*Devolução e tolerância\s*(<\/p>\s*<p[^>]*>)[\s\S]*?(<\/p>)/gi,
        `$1${escHtml(ct.returnNoticeTitle || defCt.returnNoticeTitle)}$2${escHtml(
          ct.returnNoticeBody || defCt.returnNoticeBody
        )}$3`
      );
    }
  }

  // ── 7. Alerta Documentos ───────────────────────────────────────────────────
  if (!cfg.sections.documentAlert) {
    out = out.replace(
      /(?:<!--\s*ALERTA\s*DOCUMENTOS\s*-->\s*)?<tr>\s*<td[^>]*class="px"[^>]*>[\s\S]*?Na retirada apresente este e-mail[\s\S]*?(?:<\/table>\s*)?<\/td>\s*<\/tr>/gi,
      ""
    );
  } else if (
    cfg.customTexts.documentAlertBody &&
    cfg.customTexts.documentAlertBody !== DEFAULT_EMAIL_SUMMARY_CONFIG.customTexts.documentAlertBody
  ) {
    out = out.replace(
      /(<tr><td[^>]*>\s*)Na retirada apresente este e-mail[\s\S]*?(\s*<\/td><\/tr>)/gi,
      `$1${escHtml(cfg.customTexts.documentAlertBody)}$2`
    );
  }

  // ── 8. Seções numeradas (01, 02, 03, 04) ───────────────────────────────────
  if (!cfg.sections.section01) {
    out = out.replace(
      /<tr>\s*<td[^>]*class="px"[^>]*>(?:\s*<p[^>]*>)?\s*01\s+Sua reserva[\s\S]*?<\/td>\s*<\/tr>/gi,
      ""
    );
  }
  if (!cfg.sections.section02) {
    out = out.replace(
      /<tr>\s*<td[^>]*class="px"[^>]*>(?:\s*<p[^>]*>)?\s*02\s+Horário e comparecimento[\s\S]*?<\/td>\s*<\/tr>/gi,
      ""
    );
  }
  if (!cfg.sections.section03) {
    out = out.replace(
      /<tr>\s*<td[^>]*class="px"[^>]*>(?:\s*<p[^>]*>)?\s*03\s+Checklist[\s\S]*?<\/td>\s*<\/tr>/gi,
      ""
    );
  }
  if (!cfg.sections.section04) {
    out = out.replace(
      /<tr>\s*<td[^>]*class="px"[^>]*>(?:\s*<p[^>]*>)?\s*04\s+Regras aplicáveis[\s\S]*?<\/td>\s*<\/tr>/gi,
      ""
    );
  }

  // ── 9. Suporte ─────────────────────────────────────────────────────────────
  if (!cfg.sections.supportLink) {
    out = out.replace(
      /(?:<!--\s*SUPORTE\s*-->\s*)?<tr>\s*<td[^>]*class="px"[^>]*>[\s\S]*?Dúvidas\?\s*Acesse[\s\S]*?<\/td>\s*<\/tr>/gi,
      ""
    );
  }

  // ── 10. Bloco de Textos Informativos e Links Personalizados ────────────────
  const customBlockHtml = renderCustomInfoBlockHtml(cfg);
  if (customBlockHtml && !/\{\{\s*BLOCO_INFORMATIVO\s*\}\}/.test(out)) {
    const wrappedRow = `
<!-- BLOCO INFORMATIVO PERSONALIZADO -->
<tr>
  <td class="px" style="padding:22px 28px 0 28px;font-family:Arial,Helvetica,sans-serif;">
    ${customBlockHtml}
  </td>
</tr>`;

    const pos = cfg.customInfoBlock.position;
    if (pos === "above_cash_summary" && /<!--\s*PRE[ÇC]O/i.test(out)) {
      out = out.replace(/(<!--\s*PRE[ÇC]O[\s\S]*?-->)/i, `${wrappedRow}\n$1`);
    } else if (pos === "below_cash_summary" && /\{\{\s*RESUMO_CAIXA\s*\}\}/i.test(out)) {
      out = out.replace(/(\{\{\s*RESUMO_CAIXA\s*\}\}\s*<\/td>\s*<\/tr>)/i, `$1\n${wrappedRow}`);
    } else if (pos === "below_franchise" && /<!--\s*ALERTA\s*DOCUMENTOS/i.test(out)) {
      out = out.replace(/(<!--\s*ALERTA\s*DOCUMENTOS[\s\S]*?-->)/i, `${wrappedRow}\n$1`);
    } else if (/<!--\s*SUPORTE/i.test(out)) {
      out = out.replace(/(<!--\s*SUPORTE[\s\S]*?-->)/i, `${wrappedRow}\n$1`);
    } else if (/<!--\s*FOOTER/i.test(out)) {
      out = out.replace(/(<!--\s*FOOTER[\s\S]*?-->)/i, `${wrappedRow}\n$1`);
    }
  }

  return out;
}

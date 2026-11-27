"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  type EmailSummaryConfig,
  type CustomInfoLink,
  DEFAULT_EMAIL_SUMMARY_CONFIG,
  normalizeEmailSummaryConfig,
  filterEmailHtmlByConfig,
  renderCustomInfoBlockHtml,
  renderCustomLinksHtml,
} from "@/lib/email/emailSummaryConfig";
import { renderCashSummaryHtml } from "@/lib/email/cashSummaryHtml";

type Template = {
  id: string;
  name: string;
  subject: string;
  html: string;
};

const TRIGGERS = [
  { id: "RESERVA_SUCESSO", label: "Reserva Confirmada (Sucesso)" },
  { id: "CANCELAMENTO", label: "Cancelamento de Reserva" },
  { id: "RESERVA_ALTERADA", label: "Reserva Alterada / Modificada" },
  { id: "ATUALIZA_DADOS", label: "Atualização de Perfil" },
  { id: "RESET_SENHA", label: "Reset de Senha" },
  { id: "FALHA_PAGAMENTO", label: "Falha no Pagamento (PIX/Cartão/Etc)" },
  { id: "RESERVA_SOB_SOLICITACAO", label: "⏳ Reserva Sob Consulta (On Request) — aguardando aprovação" },
  { id: "RESERVA_CONFIRMADA", label: "✅ Reserva Confirmada pela Estação (On Request aprovado)" },
  { id: "RESERVA_REJEITADA", label: "❌ Reserva Rejeitada pela Estação (On Request recusado)" },
];

interface VariableDocItem {
  tag: string;
  label: string;
  description: string;
  example: string;
  source: "XML XRS" | "Financeiro" | "Cadastro" | "Painel";
}

interface VariableCategory {
  id: string;
  title: string;
  icon: string;
  subtitle: string;
  badgeColor: string;
  items: VariableDocItem[];
}

const VARIABLE_CATALOG: VariableCategory[] = [
  {
    id: "xml_protections",
    title: "Proteções e Franquias do XML (XRS)",
    icon: "🛡️",
    subtitle: "Todas as coberturas, pacotes (Franquia Zero, Básica, Média, Premium) e franquias vindas de <insuranceList> no XML da Europcar.",
    badgeColor: "text-emerald-400 bg-emerald-500/10 border-emerald-500/30",
    items: [
      {
        tag: "{{XML_PROTECOES_CONTRATADAS}}",
        label: "Proteções Contratadas/Inclusas (Lista HTML)",
        description: "Lista todas as proteções ativas da reserva vindas do XML da Europcar já traduzidas para português. Quando Franquia Zero está ativa, exibe 'Proteção Premium — Franquia Zero' sem duplicar coberturas base.",
        example: "• 🛡️ Proteção Premium — Franquia Zero",
        source: "XML XRS",
      },
      {
        tag: "{{XML_PROTECOES_TEXTO}}",
        label: "Proteções Contratadas (Texto Corrido)",
        description: "Mesma lista de proteções ativas do XML, porém em uma única linha separada por vírgulas (ideal para subtítulos ou resumos curtos).",
        example: "Proteção Premium — Franquia Zero, Assistência na estrada 24h",
        source: "XML XRS",
      },
      {
        tag: "{{XML_PROTECOES_DETALHADAS}}",
        label: "Proteções Detalhadas (Código + Status + Franquia)",
        description: "Mostra cada proteção do XML com seu código oficial, se está inclusa na tarifa ou contratada à parte, e o valor da franquia remanescente (excessWithPOM).",
        example: "• Proteção contra Danos por Colisão (CDW) — Incluso na tarifa • Franquia: € 1.900,00",
        source: "XML XRS",
      },
      {
        tag: "{{LISTA_FRANQUIA}}",
        label: "Resumo Limpo de Franquias das Proteções",
        description: "Lista inteligente de franquias exibida no bloco 'Franquia das proteções contratadas'. Elimina textos redundantes (': franquia zero') e oculta franquias base de Colisão/Roubo quando a Franquia Zero está ativa.",
        example: "• Proteção Premium — Franquia Zero (isento de franquia para danos por colisão e roubo cobertos)",
        source: "XML XRS",
      },
      {
        tag: "{{XML_FRANQUIA_RESUMO}}",
        label: "Alias de Resumo de Franquia do XML",
        description: "Idêntico a {{LISTA_FRANQUIA}} — resumo consolidado da franquia real aplicável à reserva segundo o XML.",
        example: "• Proteção Premium — Franquia Zero (isento de franquia para danos por colisão e roubo cobertos)",
        source: "XML XRS",
      },
      {
        tag: "{{XML_FRANQUIA_COLISAO}}",
        label: "Valor da Franquia de Colisão / Danos (CDW/LDW)",
        description: "Valor exato da franquia de danos por colisão (atributo excessWithPOM do código CDW/LDW no XML) na moeda local da estação, ou 'Franquia Zero' quando coberto pela Proteção Premium.",
        example: "€ 1.900,00 (ou 'Franquia Zero')",
        source: "XML XRS",
      },
      {
        tag: "{{XML_FRANQUIA_ROUBO}}",
        label: "Valor da Franquia de Roubo (THW)",
        description: "Valor exato da franquia de roubo (atributo excessWithPOM do código THW no XML) na moeda local da estação, ou 'Franquia Zero' quando coberto pela Proteção Premium.",
        example: "€ 2.910,00 (ou 'Franquia Zero')",
        source: "XML XRS",
      },
      {
        tag: "{{LISTA_PROTECOES}}",
        label: "Lista de Proteções Selecionadas",
        description: "Lista de proteções contratadas pelo cliente na reserva.",
        example: "• 🛡️ Proteção Premium — Franquia Zero (incluída no valor da reserva)",
        source: "XML XRS",
      },
    ],
  },
  {
    id: "xml_extras",
    title: "Extras, Equipamentos e Taxas Obrigatórias do XML (XRS)",
    icon: "🧰",
    subtitle: "Todos os acessórios de <equipmentList>, itens obrigatórios de estação (type='M', como Snow Chains Italy e Ecologic) e taxas de balcão.",
    badgeColor: "text-amber-400 bg-amber-500/10 border-amber-500/30",
    items: [
      {
        tag: "{{XML_EXTRAS_EQUIPAMENTOS}}",
        label: "Equipamentos e Acessórios do XML",
        description: "Lista todos os equipamentos e acessórios vindos de <equipmentList> no XML (GPS, cadeirinha infantil, condutor adicional, correntes para neve, Wi-Fi), traduzidos para português com quantidade e valor.",
        example: "• Equipamento de inverno / Correntes para neve (Snow Chains Italy) — € 29,28 (≈ R$ 194,07)",
        source: "XML XRS",
      },
      {
        tag: "{{XML_ITENS_OBRIGATORIOS}}",
        label: "Itens e Taxas Obrigatórias da Estação (type='M')",
        description: "Lista todas as taxas e equipamentos obrigatórios exigidos pela estação no XML (ex: Snow Chains Italy no inverno italiano, Contribuição Ambiental Ecologic, Taxas e Licenças LAF, Alta Temporada HSS).",
        example: "• Equipamento de inverno / Correntes para neve (Snow Chains Italy) (SNOW-IT) — € 29,28 (≈ R$ 194,07)",
        source: "XML XRS",
      },
      {
        tag: "{{XML_TAXAS_BALCAO}}",
        label: "Todas as Cobranças e Extras a Pagar no Balcão",
        description: "Lista consolidada de todos os itens (equipamentos, taxas de aeroporto, taxa de devolução em outra loja / One-Way e itens obrigatórios) cujo pagamento no XML é atribuído ao condutor na retirada.",
        example: "• Equipamento de inverno / Correntes para neve (Snow Chains Italy) — € 29,28 (≈ R$ 194,07)",
        source: "XML XRS",
      },
      {
        tag: "{{LISTA_BALCAO}}",
        label: "Itens Discriminados do Balcão",
        description: "Linhas exibidas dentro do bloco 'A pagar no balcão' do Resumo de Caixa.",
        example: "• Equipamento de inverno / Correntes para neve (Snow Chains Italy)",
        source: "XML XRS",
      },
      {
        tag: "{{LISTA_INCLUIDOS}}",
        label: "Itens e Taxas Incluídos na Tarifa",
        description: "Lista de taxas, quilometragem e impostos (IVA) já incluídos na cotação do XML.",
        example: "• Quilometragem: ilimitada • Taxas e licenças de circulação • IVA 22%",
        source: "XML XRS",
      },
      {
        tag: "{{LISTA_EXTRAS}}",
        label: "Lista de Acessórios Contratados",
        description: "Lista de acessórios selecionados pelo cliente com ícone e quantidade.",
        example: "• 📦 Cadeirinha Infantil ×1",
        source: "XML XRS",
      },
    ],
  },
  {
    id: "xml_vehicle",
    title: "Veículo, Modelo Comercial e Quilometragem (XML)",
    icon: "🚗",
    subtitle: "Modelo comercial real do carro (nunca a descrição técnica genérica em inglês), código ACRISS, especificações e franquia de km.",
    badgeColor: "text-sky-400 bg-sky-500/10 border-sky-500/30",
    items: [
      {
        tag: "{{MODELO_CARRO}}",
        label: "Modelo Comercial do Veículo (MOD)",
        description: "Exibe SEMPRE o modelo comercial de referência da categoria (ex: 'Alfa Romeo Giulia / Volkswagen Passat Automático ou similar' ou 'Mercedes-Benz Classe A ou similar'), substituindo descrições técnicas em inglês como 'STANDARD, 4 DOORS, AUTOMATIC, A/C'.",
        example: "Alfa Romeo Giulia / Volkswagen Passat Automático ou similar",
        source: "XML XRS",
      },
      {
        tag: "{{CARRO}}",
        label: "Veículo (Alias do Modelo Comercial)",
        description: "Mesmo valor comercial amigável de {{MODELO_CARRO}} para compatibilidade com todos os templates.",
        example: "Alfa Romeo Giulia / Volkswagen Passat Automático ou similar",
        source: "XML XRS",
      },
      {
        tag: "{{CATEGORIA_CARRO}}",
        label: "Código da Categoria (ACRISS / SIPP)",
        description: "Código internacional ACRISS de 4 letras da categoria reservada na Europcar.",
        example: "SGAR",
        source: "XML XRS",
      },
      {
        tag: "{{ESPECIFICACOES_CARRO}}",
        label: "Especificações do Veículo vindas do XML",
        description: "Resumo em português montado a partir dos atributos carCategoryAutomatic, carCategoryAirCond, carCategoryDoors, carCategorySeats, carCategoryBaggageQuantity e fuelTypeCode do XML.",
        example: "Câmbio Automático • Ar-condicionado • 5 portas • 5 lugares • 3 malas • Diesel",
        source: "XML XRS",
      },
      {
        tag: "{{XML_QUILOMETRAGEM}}",
        label: "Quilometragem Incluída e Custo do Km Excedente (XML)",
        description: "Extraído dos atributos includedKm, includedKmType, IncludedKmUnit e extraKmPrice do nó <quote> no XML.",
        example: "Ilimitada (ou '250 km por dia (km excedente: EUR 0,50/km)')",
        source: "XML XRS",
      },
      {
        tag: "{{QUILOMETRAGEM}}",
        label: "Quilometragem da Reserva",
        description: "Texto da franquia de quilometragem aplicável à locação.",
        example: "Ilimitada",
        source: "XML XRS",
      },
    ],
  },
  {
    id: "financial",
    title: "Resumo de Caixa e Valores Financeiros",
    icon: "💰",
    subtitle: "Bloco visual completo {{RESUMO_CAIXA}} e variáveis individuais de valores pagos on-line, no balcão, total e câmbio.",
    badgeColor: "text-purple-400 bg-purple-500/10 border-purple-500/30",
    items: [
      {
        tag: "{{RESUMO_CAIXA}}",
        label: "Bloco Visual Completo: Resumo de Caixa",
        description: "Tabela HTML pronta e responsiva com os 3 cartões: 💳 Pago On-line (com diárias, proteções do XML e km), 🏪 A Pagar no Balcão (com extras e taxas locais do XML) e 🟢 Valor Total.",
        example: "[Cartões visuais Pago On-line + A Pagar no Balcão + Valor Total]",
        source: "Financeiro",
      },
      {
        tag: "{{VALOR_PAGO_ONLINE}}",
        label: "Valor Pago On-line (R$ + Moeda Local)",
        description: "Subtotal cobrado on-line no site (cartão/PIX/voucher).",
        example: "R$ 1.133,11 (€ 170,96)",
        source: "Financeiro",
      },
      {
        tag: "{{VALOR_PAGO_ONLINE_LOCAL}}",
        label: "Valor Pago On-line (Apenas Moeda Local)",
        description: "Subtotal correspondente à parte on-line na moeda da estação.",
        example: "€ 170,96",
        source: "Financeiro",
      },
      {
        tag: "{{VALOR_BALCAO}}",
        label: "Valor a Pagar no Balcão (R$ + Moeda Local)",
        description: "Subtotal que será pago pelo condutor diretamente na retirada do veículo.",
        example: "R$ 194,07 (€ 29,28)",
        source: "Financeiro",
      },
      {
        tag: "{{VALOR_BALCAO_LOCAL}}",
        label: "Valor a Pagar no Balcão (Apenas Moeda Local)",
        description: "Valor exato na moeda local da estação a ser cobrado no balcão.",
        example: "€ 29,28",
        source: "Financeiro",
      },
      {
        tag: "{{VALOR_TOTAL}}",
        label: "Valor Total Combinado (On-line + Balcão)",
        description: "Soma total da reserva formatada em Reais e na moeda local.",
        example: "R$ 1.327,18 (€ 200,24)",
        source: "Financeiro",
      },
      {
        tag: "{{VALOR_BRL}}",
        label: "Valor Total em Reais (R$)",
        description: "Valor total da reserva formatado apenas em Reais.",
        example: "R$ 1.327,18",
        source: "Financeiro",
      },
      {
        tag: "{{VALOR_LOCAL}}",
        label: "Valor Total na Moeda Local",
        description: "Valor total da reserva formatado apenas na moeda da estação (EUR, USD, GBP, CHF, BRL).",
        example: "€ 200,24",
        source: "Financeiro",
      },
      {
        tag: "{{MOEDA_LOCAL}}",
        label: "Código da Moeda da Estação",
        description: "Código ISO de 3 letras da moeda local da estação de retirada.",
        example: "EUR",
        source: "Financeiro",
      },
      {
        tag: "{{CAMBIO}}",
        label: "Taxa de Câmbio da Reserva",
        description: "Cotação utilizada na conversão entre a moeda da estação e o Real.",
        example: "1 EUR = R$ 6,6280",
        source: "Financeiro",
      },
      {
        tag: "{{FORMA_PAGAMENTO}}",
        label: "Forma de Pagamento",
        description: "Método de pagamento escolhido pelo cliente.",
        example: "Cartão de Crédito",
        source: "Financeiro",
      },
    ],
  },
  {
    id: "stations",
    title: "Lojas de Retirada e Devolução (Datas, Endereço e Telefone)",
    icon: "📍",
    subtitle: "Dados completos das estações enriquecidos automaticamente via XRS getStation.",
    badgeColor: "text-teal-400 bg-teal-500/10 border-teal-500/30",
    items: [
      {
        tag: "{{DATA_RETIRADA}}",
        label: "Data de Retirada",
        description: "Data de retirada formatada no padrão brasileiro (DD/MM/AAAA).",
        example: "04/12/2026",
        source: "XML XRS",
      },
      {
        tag: "{{HORARIO_RETIRADA}}",
        label: "Horário de Retirada",
        description: "Horário previsto para retirada do veículo (HH:MM).",
        example: "16:30",
        source: "XML XRS",
      },
      {
        tag: "{{NOME_LOJA_RETIRADA}}",
        label: "Nome da Estação de Retirada",
        description: "Nome oficial da loja/aeroporto de retirada.",
        example: "Bolzano Airport",
        source: "XML XRS",
      },
      {
        tag: "{{CODIGO_LOJA_RETIRADA}}",
        label: "Código XRS da Estação de Retirada",
        description: "Código de 6 caracteres da estação na Europcar.",
        example: "BZOT03",
        source: "XML XRS",
      },
      {
        tag: "{{ENDERECO_LOJA_RETIRADA}}",
        label: "Endereço Físico da Estação de Retirada",
        description: "Logradouro, número, CEP, cidade e país da estação de retirada.",
        example: "FRANCESCO BARACCA APT, VIA AEROPORTO FRANCESCO BARACCA, 1, 39100 BOLZANO, Italy",
        source: "XML XRS",
      },
      {
        tag: "{{TELEFONE_LOJA_RETIRADA}}",
        label: "Telefone da Estação de Retirada",
        description: "Telefone de atendimento direto da loja de retirada.",
        example: "+39 (0) 471 252152",
        source: "XML XRS",
      },
      {
        tag: "{{DATA_DEVOLUCAO}}",
        label: "Data de Devolução",
        description: "Data prevista para devolução do veículo (DD/MM/AAAA).",
        example: "08/12/2026",
        source: "XML XRS",
      },
      {
        tag: "{{HORARIO_DEVOLUCAO}}",
        label: "Horário de Devolução",
        description: "Horário previsto para devolução do veículo (HH:MM).",
        example: "16:30",
        source: "XML XRS",
      },
      {
        tag: "{{NOME_LOJA_DEVOLUCAO}}",
        label: "Nome da Estação de Devolução",
        description: "Nome oficial da loja/aeroporto de devolução.",
        example: "Bolzano Airport",
        source: "XML XRS",
      },
      {
        tag: "{{CODIGO_LOJA_DEVOLUCAO}}",
        label: "Código XRS da Estação de Devolução",
        description: "Código de 6 caracteres da estação de devolução.",
        example: "BZOT03",
        source: "XML XRS",
      },
      {
        tag: "{{ENDERECO_LOJA_DEVOLUCAO}}",
        label: "Endereço Físico da Estação de Devolução",
        description: "Logradouro completo da estação de devolução.",
        example: "FRANCESCO BARACCA APT, VIA AEROPORTO FRANCESCO BARACCA, 1, 39100 BOLZANO, Italy",
        source: "XML XRS",
      },
      {
        tag: "{{TELEFONE_LOJA_DEVOLUCAO}}",
        label: "Telefone da Estação de Devolução",
        description: "Telefone de atendimento direto da loja de devolução.",
        example: "+39 (0) 471 252152",
        source: "XML XRS",
      },
    ],
  },
  {
    id: "customer",
    title: "Cliente, Reserva e Textos/Links Personalizados",
    icon: "👤",
    subtitle: "Identificação do condutor principal, número da reserva, diárias e blocos informativos personalizados.",
    badgeColor: "text-pink-400 bg-pink-500/10 border-pink-500/30",
    items: [
      {
        tag: "{{NOME}}",
        label: "Primeiro Nome do Condutor",
        description: "Primeiro nome (ou nome informado no campo Nome) para saudações.",
        example: "João Pedro",
        source: "Cadastro",
      },
      {
        tag: "{{SOBRENOME}}",
        label: "Sobrenome do Condutor",
        description: "Sobrenome do condutor principal.",
        example: "Bueno Ramos",
        source: "Cadastro",
      },
      {
        tag: "{{NOME_CLIENTE}}",
        label: "Nome Completo do Condutor Principal",
        description: "Nome e sobrenome concatenados.",
        example: "João Pedro Bueno Ramos",
        source: "Cadastro",
      },
      {
        tag: "{{EMAIL}}",
        label: "E-mail do Cliente",
        description: "Endereço de e-mail cadastrado na reserva.",
        example: "cliente@email.com",
        source: "Cadastro",
      },
      {
        tag: "{{TELEFONE}}",
        label: "Telefone / Celular do Cliente",
        description: "Telefone de contato do condutor.",
        example: "+55 (11) 99999-0000",
        source: "Cadastro",
      },
      {
        tag: "{{CPF}}",
        label: "CPF do Cliente",
        description: "CPF informado no checkout.",
        example: "000.000.000-00",
        source: "Cadastro",
      },
      {
        tag: "{{NUMERO_RESERVA}}",
        label: "Número Oficial da Reserva Europcar",
        description: "Código numérico oficial gerado pela Europcar (ou código do pedido).",
        example: "1209545383",
        source: "XML XRS",
      },
      {
        tag: "{{QTD_DIARIAS}}",
        label: "Quantidade de Diárias (Número)",
        description: "Número inteiro de diárias da locação.",
        example: "4",
        source: "XML XRS",
      },
      {
        tag: "{{TEXTO_DIARIAS}}",
        label: "Quantidade de Diárias por Extenso",
        description: "Texto formatado no singular ou plural ('1 diária' ou '4 diárias').",
        example: "4 diárias",
        source: "XML XRS",
      },
      {
        tag: "{{BLOCO_INFORMATIVO}}",
        label: "Bloco de Texto Informativo + Links Personalizados",
        description: "Insere o cartão completo configurado na aba 'Textos Informativos e Links' (com título, parágrafos e botões/links).",
        example: "[Cartão Informativo com Links Úteis]",
        source: "Painel",
      },
      {
        tag: "{{LINKS_UTEIS}}",
        label: "Apenas os Links / Botões Personalizados",
        description: "Insere somente os links/botões clicáveis configurados na aba 'Textos Informativos e Links'.",
        example: "[Botões: Ver Termos | Suporte WhatsApp]",
        source: "Painel",
      },
    ],
  },
];

function ToggleSwitch({
  label,
  description,
  badge,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  badge?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-3 p-3 rounded-lg border border-gray-800 bg-gray-950/60 hover:bg-gray-800/50 cursor-pointer transition-colors">
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-gray-200">{label}</span>
          {badge && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              {badge}
            </span>
          )}
        </div>
        {description && <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">{description}</p>}
      </div>
      <div className="relative inline-flex items-center shrink-0 mt-0.5">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="sr-only peer"
        />
        <div className="w-10 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
      </div>
    </label>
  );
}

export default function ConfigEmailPage() {
  // ─── Abas principais ───────────────────────────
  const [activeTab, setActiveTab] = useState<"visual" | "info_links" | "variables" | "advanced">("visual");

  // ─── Configuração Visual Unificada (EMAIL_SUMMARY_CONFIG) ───
  const [visualConfig, setVisualConfig] = useState<EmailSummaryConfig>(DEFAULT_EMAIL_SUMMARY_CONFIG);

  // ─── Simulador do Preview ao Vivo ──────────────
  const [simType, setSimType] = useState<"CONFIRMADA" | "SOB_SOLICITACAO" | "CANCELAMENTO">("CONFIRMADA");
  const [simZeroExcess, setSimZeroExcess] = useState(true);
  const [simHasCounter, setSimHasCounter] = useState(true);
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");

  // ─── Busca de Variáveis ────────────────────────
  const [varSearch, setVarSearch] = useState("");
  const [copiedVar, setCopiedVar] = useState<string | null>(null);

  // ─── Provider / Resend / SMTP ──────────────────
  const [emailProvider, setEmailProvider] = useState<"RESEND" | "SMTP">("RESEND");
  const [apiKey, setApiKey] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpSecure, setSmtpSecure] = useState(false);

  // ─── Templates & Triggers ─────────────────────
  const [templates, setTemplates] = useState<Template[]>([]);
  const [triggers, setTriggers] = useState<Record<string, string>>({});
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [showRawPreview, setShowRawPreview] = useState(false);

  // ─── UI State ─────────────────────────────────
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  // ─── Test Email ───────────────────────────────
  const [testEmail, setTestEmail] = useState("");
  const [testLoading, setTestLoading] = useState(false);
  const [testResult, setTestResult] = useState("");

  const [previewTestEmail, setPreviewTestEmail] = useState("");
  const [previewTrigger, setPreviewTrigger] = useState("RESERVA_SUCESSO");
  const [previewTestLoading, setPreviewTestLoading] = useState(false);
  const [previewTestResult, setPreviewTestResult] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const keys = [
        "RESEND_API_KEY",
        "RESEND_FROM_EMAIL",
        "EMAIL_PROVIDER",
        "SMTP_HOST",
        "SMTP_PORT",
        "SMTP_USER",
        "SMTP_PASS",
        "SMTP_SECURE",
        "EMAIL_SUMMARY_CONFIG",
      ];
      const configPromises = keys.map((k) => fetch(`/api/admin/config?key=${k}`).then((r) => r.json()));
      const tplPromise = fetch("/api/admin/email-templates").then((r) => r.json());

      const [
        resApiKey,
        resFrom,
        resProvider,
        resSmtpHost,
        resSmtpPort,
        resSmtpUser,
        resSmtpPass,
        resSmtpSecure,
        resSummaryCfg,
        resTpl,
      ] = await Promise.all([...configPromises, tplPromise]);

      if (resApiKey?.value) setApiKey(resApiKey.value);
      if (resFrom?.value) setFromEmail(resFrom.value);
      if (resProvider?.value) setEmailProvider(resProvider.value === "SMTP" ? "SMTP" : "RESEND");
      if (resSmtpHost?.value) setSmtpHost(resSmtpHost.value);
      if (resSmtpPort?.value) setSmtpPort(resSmtpPort.value);
      if (resSmtpUser?.value) setSmtpUser(resSmtpUser.value);
      if (resSmtpPass?.value) setSmtpPass(resSmtpPass.value);
      if (resSmtpSecure?.value === "true") setSmtpSecure(true);

      if (resSummaryCfg?.value) {
        try {
          setVisualConfig(normalizeEmailSummaryConfig(JSON.parse(resSummaryCfg.value)));
        } catch {
          setVisualConfig(DEFAULT_EMAIL_SUMMARY_CONFIG);
        }
      } else {
        setVisualConfig(DEFAULT_EMAIL_SUMMARY_CONFIG);
      }

      if (resTpl?.templates) {
        setTemplates(resTpl.templates);
        if (resTpl.templates.length > 0) setActiveTemplateId(resTpl.templates[0].id);
      }
      if (resTpl?.triggers) setTriggers(resTpl.triggers);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const saveAllSettings = async () => {
    setSaving(true);
    setMsg("");
    try {
      const configPairs = [
        { key: "EMAIL_SUMMARY_CONFIG", value: JSON.stringify(visualConfig) },
        { key: "RESEND_API_KEY", value: apiKey },
        { key: "RESEND_FROM_EMAIL", value: fromEmail },
        { key: "EMAIL_PROVIDER", value: emailProvider },
        { key: "SMTP_HOST", value: smtpHost },
        { key: "SMTP_PORT", value: smtpPort },
        { key: "SMTP_USER", value: smtpUser },
        { key: "SMTP_PASS", value: smtpPass },
        { key: "SMTP_SECURE", value: smtpSecure ? "true" : "false" },
      ];

      const responses = await Promise.all([
        ...configPairs.map((c) =>
          fetch("/api/admin/config", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(c),
          })
        ),
        fetch("/api/admin/email-templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ templates, triggers }),
        }),
      ]);

      const failed = responses.find((r) => !r.ok);
      if (failed) {
        const errData = await failed.json().catch(() => ({}));
        throw new Error(errData.error || "Falha ao salvar");
      }

      setMsg("✅ Todas as configurações visuais, textos, links e templates foram salvos e já estão ativos nos e-mails e na área do cliente!");
      setTimeout(() => setMsg(""), 6000);
    } catch (e: any) {
      setMsg(`❌ Erro ao salvar: ${e?.message || "Verifique sua sessão ou código 2FA."}`);
    } finally {
      setSaving(false);
    }
  };

  const handleResetVisual = () => {
    if (confirm("Restaurar o layout visual recomendado (com todas as correções das 4 fotos aplicadas)?")) {
      setVisualConfig(DEFAULT_EMAIL_SUMMARY_CONFIG);
      setMsg("ℹ️ Padrões recomendados restaurados na tela. Clique em 'Salvar Tudo' para gravar.");
    }
  };

  const copyVariable = (tag: string) => {
    navigator.clipboard?.writeText(tag);
    setCopiedVar(tag);
    setTimeout(() => setCopiedVar(null), 2000);
  };

  // Helpers para atualizar visualConfig de forma limpa
  const updateTopCard = (field: keyof EmailSummaryConfig["topCard"], val: boolean) =>
    setVisualConfig((p) => ({ ...p, topCard: { ...p.topCard, [field]: val } }));

  const updateResData = (field: keyof EmailSummaryConfig["reservationData"], val: any) =>
    setVisualConfig((p) => ({ ...p, reservationData: { ...p.reservationData, [field]: val } }));

  const updateVehicleSec = (field: keyof EmailSummaryConfig["vehicleSection"], val: any) =>
    setVisualConfig((p) => ({ ...p, vehicleSection: { ...p.vehicleSection, [field]: val } }));

  const updateCashOnline = (field: keyof EmailSummaryConfig["cashSummary"]["online"], val: any) =>
    setVisualConfig((p) => ({
      ...p,
      cashSummary: { ...p.cashSummary, online: { ...p.cashSummary.online, [field]: val } },
    }));

  const updateCashCounter = (field: keyof EmailSummaryConfig["cashSummary"]["counter"], val: any) =>
    setVisualConfig((p) => ({
      ...p,
      cashSummary: { ...p.cashSummary, counter: { ...p.cashSummary.counter, [field]: val } },
    }));

  const updateCashTotal = (field: keyof EmailSummaryConfig["cashSummary"]["total"], val: any) =>
    setVisualConfig((p) => ({
      ...p,
      cashSummary: { ...p.cashSummary, total: { ...p.cashSummary.total, [field]: val } },
    }));

  const updateSection = (field: keyof EmailSummaryConfig["sections"], val: boolean) =>
    setVisualConfig((p) => ({ ...p, sections: { ...p.sections, [field]: val } }));

  const updateCustomText = (field: keyof EmailSummaryConfig["customTexts"], val: string) =>
    setVisualConfig((p) => ({ ...p, customTexts: { ...p.customTexts, [field]: val } }));

  const updateInfoBlock = (field: keyof EmailSummaryConfig["customInfoBlock"], val: any) =>
    setVisualConfig((p) => ({ ...p, customInfoBlock: { ...p.customInfoBlock, [field]: val } }));

  const addCustomLink = () => {
    updateInfoBlock("links", [
      ...visualConfig.customInfoBlock.links,
      { label: "Consultar Termos e Condições", url: "https://europcar.com.br/termos/locacao", asButton: true },
    ]);
  };

  const updateCustomLink = (index: number, field: keyof CustomInfoLink, val: any) => {
    const next = visualConfig.customInfoBlock.links.map((l, i) => (i === index ? { ...l, [field]: val } : l));
    updateInfoBlock("links", next);
  };

  const removeCustomLink = (index: number) => {
    updateInfoBlock(
      "links",
      visualConfig.customInfoBlock.links.filter((_, i) => i !== index)
    );
  };

  // ─── Geração do Preview ao Vivo (Simulando exatamente a reserva 1209545383 das fotos!) ───
  const livePreviewHtml = useMemo(() => {
    const cfg = visualConfig;
    const cfgOn = cfg.cashSummary.online;

    const isOnlineItemVisible = (label: string) => {
      if (/diária|diarias|rental/i.test(label)) return cfgOn.showDailyRental;
      if (/franquia zero|premium/i.test(label)) return cfgOn.showZeroExcess;
      if (/básica|basica|roubo|danos|colisão/i.test(label)) return cfgOn.showBasicProtections;
      if (/aeroporto|airport/i.test(label)) return cfgOn.showAirportSurcharge;
      if (/devolução em outra|one way|one-way/i.test(label)) return cfgOn.showOneWayCharge;
      if (/alta temporada|estação|season/i.test(label)) return cfgOn.showHighSeasonSurcharge;
      if (/licenciamento|taxas e licenças|fee|license|laf/i.test(label)) return cfgOn.showLicensesAndFees;
      return cfgOn.showOtherItems;
    };

    const onlineItemsRaw = [
      { label: "Diárias do veículo (4 diárias)", value: "Incluso", isIncluded: true },
      ...(simZeroExcess
        ? [{ label: "Proteção Premium — Franquia Zero", value: "Incluso", isIncluded: true }]
        : [
            { label: "Proteção contra Danos por Colisão (CDW)", value: "Incluso", isIncluded: true },
            { label: "Proteção contra Roubo (THW)", value: "Incluso", isIncluded: true },
          ]),
      { label: "Taxas e Licenças de Circulação (LAF)", value: "Incluso", isIncluded: true },
      { label: "Sobretaxa de Aeroporto / Estação", value: "Incluso", isIncluded: true },
      { label: "Quilometragem: ilimitada", value: "Incluso", isIncluded: true },
    ];

    const onlineItems = onlineItemsRaw.filter((i) => isOnlineItemVisible(i.label));

    const counterItemsRaw = simHasCounter
      ? [
          {
            label: "Equipamento de inverno / Correntes para neve (Snow Chains Italy)",
            value: cfg.cashSummary.counter.showItemPrices ? "€ 29,28" : "",
          },
        ]
      : [];

    const cashSummaryHtml = renderCashSummaryHtml(
      {
        online: {
          title: cfg.cashSummary.online.title || "Pago on-line",
          main: "R$ 1.133,11",
          sub: "(€ 170,96)",
          items: onlineItems,
        },
        counter: {
          title: cfg.cashSummary.counter.title || "A pagar no balcão",
          main: simHasCounter ? "R$ 194,07" : "€ 0,00",
          sub: simHasCounter ? "(€ 29,28)" : undefined,
          items: counterItemsRaw,
          note: simHasCounter
            ? "Este valor será cobrado na retirada do veículo, em EUR, no cartão do condutor."
            : "Nenhum valor adicional a pagar no balcão (apenas a caução temporária no cartão de crédito).",
        },
        included: [],
        total: {
          title: cfg.cashSummary.total.title || "Valor total",
          main: simHasCounter ? "R$ 1.327,18" : "R$ 1.133,11",
          sub: simHasCounter ? "(€ 200,24)" : "(€ 170,96)",
          note: "",
        },
      },
      cfg.cashSummary
    );

    const statusBanners = {
      CONFIRMADA: {
        color: "#006b29",
        textColor: "#ffffff",
        subColor: "#b3dfc0",
        title: cfg.customTexts.bannerTitle || "✅ Sua reserva está confirmada!",
        subtitle: cfg.customTexts.bannerSubtitle,
        intro: cfg.customTexts.greetingIntro,
        titleTop: "Confirmação de reserva",
      },
      SOB_SOLICITACAO: {
        color: "#0369a1",
        textColor: "#ffffff",
        subColor: "#bae6fd",
        title: "⏳ Reserva sob solicitação",
        subtitle: "Estamos processando a confirmação com a estação de locação em até 48 horas úteis.",
        intro: "Recebemos o seu pedido de reserva com sucesso! A confirmação final está sendo concluída.",
        titleTop: "Reserva sob solicitação",
      },
      CANCELAMENTO: {
        color: "#991b1b",
        textColor: "#ffffff",
        subColor: "#fecaca",
        title: "❌ Reserva cancelada",
        subtitle: "A sua reserva foi cancelada com sucesso conforme solicitado.",
        intro: "Confirmamos o cancelamento da reserva abaixo.",
        titleTop: "Cancelamento de reserva",
      },
    };
    const b = statusBanners[simType];

    const showBrlInFranchise = cfg.sections.franchiseShowBrlConversion;
    const hideBaseOnZero = cfg.sections.franchiseHideBaseWhenZero;

    let franchiseLines: string[] = [];
    if (simZeroExcess) {
      franchiseLines.push(
        "• <strong>Proteção Premium — Franquia Zero</strong> (isento de franquia para danos por colisão e roubo cobertos)"
      );
      if (!hideBaseOnZero) {
        franchiseLines.push(
          `• Proteção contra Danos por Colisão: franquia de <strong>€ 1.900,00${
            showBrlInFranchise ? " (≈ R$ 12.593,20)" : ""
          }</strong>`
        );
        franchiseLines.push(
          `• Proteção contra Roubo (THW): franquia de <strong>€ 2.910,00${
            showBrlInFranchise ? " (≈ R$ 19.287,48)" : ""
          }</strong>`
        );
      }
    } else {
      franchiseLines.push(
        `• Proteção contra Danos por Colisão (CDW): franquia de <strong>€ 1.900,00${
          showBrlInFranchise ? " (≈ R$ 12.593,20)" : ""
        }</strong>`
      );
      franchiseLines.push(
        `• Proteção contra Roubo (THW): franquia de <strong>€ 2.910,00${
          showBrlInFranchise ? " (≈ R$ 19.287,48)" : ""
        }</strong>`
      );
    }

    const baseTemplateHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
* { box-sizing: border-box; }
body { margin:0; padding:0; font-family: Arial, Helvetica, sans-serif; background-color:#eef1ed; }
table { border-collapse:collapse; }
</style>
</head>
<body style="margin:0;padding:0;background-color:#eef1ed;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#eef1ed;">
<tr><td align="center" style="padding:18px 8px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #dfe4dd;border-radius:10px;overflow:hidden;">

<!-- HEADER -->
<tr>
  <td style="background-color:#008d36;padding:20px 24px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
      <tr>
        <td align="left" style="font-size:22px;font-weight:900;color:#ffffff;font-style:italic;">Europcar</td>
        <td align="right" style="font-size:12px;color:#b3dfc0;">${b.titleTop}</td>
      </tr>
    </table>
  </td>
</tr>

<!-- STATUS BANNER -->
<tr>
  <td style="background-color:${b.color};padding:18px 24px;text-align:center;">
    <p style="margin:0;font-size:17px;color:${b.textColor};font-weight:bold;">${b.title}</p>
    <p style="margin:6px 0 0 0;font-size:13px;color:${b.subColor};">${b.subtitle}</p>
  </td>
</tr>

<!-- INTRO -->
<tr>
  <td class="px" style="padding:22px 28px 8px 28px;">
    <p style="margin:0 0 6px 0;font-size:22px;line-height:28px;color:#1f2421;font-weight:bold;">${(
      cfg.customTexts.greetingTitle || "Olá, {{NOME}}!"
    ).replace(/\{\{NOME\}\}/g, "João Pedro")}</p>
    <p style="margin:0;font-size:14px;line-height:22px;color:#525c54;">${b.intro}</p>
  </td>
</tr>

<!-- CARD RESUMO -->
<tr>
  <td class="px" style="padding:16px 28px 4px 28px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border:1px solid #dfe4dd;border-radius:10px;overflow:hidden;background-color:#f7f9f6;">
      <!-- Número reserva -->
      <tr>
        <td colspan="2" style="padding:16px 20px;border-bottom:1px solid #dfe4dd;text-align:center;background-color:#f0faf2;">
          <p style="margin:0 0 4px 0;font-size:11px;letter-spacing:1.2px;color:#6d7a70;font-weight:bold;">NÚMERO DA RESERVA</p>
          <p style="margin:0;font-size:26px;color:#008d36;font-weight:900;letter-spacing:3px;">1209545383</p>
        </td>
      </tr>
      <!-- Retirada | Devolução -->
      <tr>
        <td width="50%" valign="top" style="width:50%;padding:16px 20px;border-bottom:1px solid #dfe4dd;border-right:1px solid #dfe4dd;">
          <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.2px;color:#008d36;font-weight:bold;">RETIRADA</p>
          <p style="margin:0 0 4px 0;font-size:15px;color:#1f2421;font-weight:bold;">04/12/2026 &middot; 16:30</p>
          <p style="margin:0;font-size:13px;color:#1f2421;font-weight:bold;">Bolzano Airport <span style="font-weight:normal;color:#8a948c;">(BZOT03)</span></p>{{#ENDERECO_LOJA_RETIRADA}}<p style="margin:3px 0 0 0;font-size:12px;line-height:18px;color:#6d7a70;">&#x1F4CD; FRANCESCO BARACCA APT, VIA AEROPORTO FRANCESCO BARACCA, 1, 39100 BOLZANO, Italy</p>{{/ENDERECO_LOJA_RETIRADA}}{{#TELEFONE_LOJA_RETIRADA}}<p style="margin:2px 0 0 0;font-size:12px;line-height:18px;color:#6d7a70;">Tel.: +39 (0) 471 252152</p>{{/TELEFONE_LOJA_RETIRADA}}
        </td>
        <td width="50%" valign="top" style="width:50%;padding:16px 20px;border-bottom:1px solid #dfe4dd;">
          <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.2px;color:#008d36;font-weight:bold;">DEVOLUÇÃO</p>
          <p style="margin:0 0 4px 0;font-size:15px;color:#1f2421;font-weight:bold;">08/12/2026 &middot; 16:30</p>
          <p style="margin:0;font-size:13px;color:#1f2421;font-weight:bold;">Bolzano Airport <span style="font-weight:normal;color:#8a948c;">(BZOT03)</span></p>{{#ENDERECO_LOJA_DEVOLUCAO}}<p style="margin:3px 0 0 0;font-size:12px;line-height:18px;color:#6d7a70;">&#x1F4CD; FRANCESCO BARACCA APT, VIA AEROPORTO FRANCESCO BARACCA, 1, 39100 BOLZANO, Italy</p>{{/ENDERECO_LOJA_DEVOLUCAO}}{{#TELEFONE_LOJA_DEVOLUCAO}}<p style="margin:2px 0 0 0;font-size:12px;line-height:18px;color:#6d7a70;">Tel.: +39 (0) 471 252152</p>{{/TELEFONE_LOJA_DEVOLUCAO}}
        </td>
      </tr>
      <!-- Veículo | Valor -->
      <tr>
        <td width="50%" valign="top" style="width:50%;padding:16px 20px;border-right:1px solid #dfe4dd;">
          <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.2px;color:#6d7a70;font-weight:bold;">VEÍCULO</p>
          <p style="margin:0 0 4px 0;font-size:15px;color:#1f2421;font-weight:bold;">Alfa Romeo Giulia / VW Passat Automático ou similar</p>
          <p style="margin:0;font-size:13px;color:#6d7a70;">SGAR</p>
        </td>
        <td width="50%" valign="top" bgcolor="#008d36" style="width:50%;padding:16px 20px;background-color:#008d36;">
          <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.2px;color:#b3dfc0;font-weight:bold;">VALOR TOTAL</p>
          <p style="margin:0;font-size:20px;color:#ffffff;font-weight:bold;">€ 200,24</p>
          <p style="margin:4px 0 0 0;font-size:12px;color:#b3dfc0;">(&asymp; R$ 1.327,18)</p>
        </td>
      </tr>
    </table>
  </td>
</tr>

<!-- DADOS DA RESERVA -->
<tr>
  <td class="px" style="padding:26px 28px 0 28px;">
    <p style="margin:0 0 12px 0;font-size:13px;letter-spacing:1px;color:#008d36;font-weight:bold;text-transform:uppercase;">Dados da reserva</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-top:1px solid #dfe4dd;">
      <tr>
        <td width="180" valign="top" style="width:38%;padding:10px 12px 10px 0;border-bottom:1px solid #ecefea;font-size:13px;color:#6d7a70;">Condutor principal</td>
        <td valign="top" style="padding:10px 0;border-bottom:1px solid #ecefea;font-size:13px;color:#1f2421;font-weight:bold;">João Pedro Bueno Ramos</td>
      </tr>
      <tr>
        <td width="180" valign="top" style="width:38%;padding:10px 12px 10px 0;border-bottom:1px solid #ecefea;font-size:13px;color:#6d7a70;">Número da reserva</td>
        <td valign="top" style="padding:10px 0;border-bottom:1px solid #ecefea;font-size:13px;color:#1f2421;font-weight:bold;">1209545383</td>
      </tr>
      <tr>
        <td width="180" valign="top" style="width:38%;padding:10px 12px 10px 0;border-bottom:1px solid #ecefea;font-size:13px;color:#6d7a70;">Forma de pagamento</td>
        <td valign="top" style="padding:10px 0;border-bottom:1px solid #ecefea;font-size:13px;color:#1f2421;font-weight:bold;">Cartão de Crédito</td>
      </tr>
      <tr>
        <td width="180" valign="top" style="width:38%;padding:10px 12px 10px 0;font-size:13px;color:#6d7a70;">Valor total</td>
        <td valign="top" style="padding:10px 0;font-size:13px;color:#1f2421;font-weight:bold;">R$ 1.327,18 (€ 200,24)</td>
      </tr>
    </table>
  </td>
</tr>

<!-- INFORMAÇÕES DO ALUGUEL -->
<tr>
  <td class="px" style="padding:26px 28px 0 28px;">
    <p style="margin:0 0 12px 0;font-size:13px;letter-spacing:1px;color:#008d36;font-weight:bold;text-transform:uppercase;">Informações do aluguel</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
      <tr>
        <td width="50%" valign="top" style="width:50%;padding:0 6px 0 0;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f7f9f6;border:1px solid #dfe4dd;border-radius:8px;">
            <tr><td style="padding:16px 18px;">
              <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:1.2px;color:#008d36;font-weight:bold;">LEVANTAMENTO</p>
              <p style="margin:0 0 4px 0;font-size:14px;color:#1f2421;font-weight:bold;">04/12/2026 às 16:30</p>
              <p style="margin:0;font-size:13px;color:#1f2421;font-weight:bold;">Bolzano Airport (BZOT03)</p>
            </td></tr>
          </table>
        </td>
        <td width="50%" valign="top" style="width:50%;padding:0 0 0 6px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f7f9f6;border:1px solid #dfe4dd;border-radius:8px;">
            <tr><td style="padding:16px 18px;">
              <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:1.2px;color:#008d36;font-weight:bold;">DEVOLUÇÃO</p>
              <p style="margin:0 0 4px 0;font-size:14px;color:#1f2421;font-weight:bold;">08/12/2026 às 16:30</p>
              <p style="margin:0;font-size:13px;color:#1f2421;font-weight:bold;">Bolzano Airport (BZOT03)</p>
            </td></tr>
          </table>
        </td>
      </tr>
    </table>
  </td>
</tr>

<!-- VEÍCULO -->
<tr>
  <td class="px" style="padding:26px 28px 0 28px;">
    <p style="margin:0 0 12px 0;font-size:13px;letter-spacing:1px;color:#008d36;font-weight:bold;text-transform:uppercase;">Veículo</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-top:1px solid #dfe4dd;">
      <tr>
        <td width="180" valign="top" style="width:38%;padding:10px 12px 10px 0;border-bottom:1px solid #ecefea;font-size:13px;color:#6d7a70;">Descrição / Exemplo</td>
        <td valign="top" style="padding:10px 0;border-bottom:1px solid #ecefea;font-size:13px;color:#1f2421;font-weight:bold;">{{CARRO}}</td>
      </tr>
      <tr>
        <td width="180" valign="top" style="width:38%;padding:10px 12px 10px 0;font-size:13px;color:#6d7a70;">Categoria (ACRISS)</td>
        <td valign="top" style="padding:10px 0;font-size:13px;color:#1f2421;font-weight:bold;">SGAR</td>
      </tr>
    </table>
  </td>
</tr>

<!-- PREÇO -->
<tr>
  <td class="px" style="padding:26px 28px 0 28px;">
    <p style="margin:0 0 12px 0;font-size:13px;letter-spacing:1px;color:#008d36;font-weight:bold;text-transform:uppercase;">Resumo de caixa</p>
    {{RESUMO_CAIXA}}
  </td>
</tr>

<!-- FRANQUIA, CAUÇÃO E COBRANÇAS -->
<tr>
  <td class="px" style="padding:26px 28px 0 28px;">
    <p style="margin:0 0 12px 0;font-size:13px;letter-spacing:1px;color:#008d36;font-weight:bold;text-transform:uppercase;">Franquia, caução e cobranças</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f7f9f6;border:1px solid #dfe4dd;border-radius:8px;">
      <tr><td style="padding:16px 20px;">
        <p style="margin:0 0 6px 0;font-size:13px;font-weight:bold;color:#1f2421;">Franquia das proteções contratadas</p>
        <p style="margin:0 0 14px 0;font-size:13px;line-height:22px;color:#3d463f;">${franchiseLines.join("<br>")}</p>
        <p style="margin:0 0 6px 0;font-size:13px;font-weight:bold;color:#1f2421;">O que a proteção não cobre</p>
        <p style="margin:0 0 14px 0;font-size:13px;line-height:21px;color:#3d463f;">As exclusões variam conforme a proteção contratada e o país de retirada e constam no Contrato de Locação.</p>
        <p style="margin:0 0 6px 0;font-size:13px;font-weight:bold;color:#1f2421;">Caução (pré-autorização no cartão de crédito)</p>
        <p style="margin:0 0 14px 0;font-size:13px;line-height:21px;color:#3d463f;">O valor da caução não é definido nem informado na reserva.</p>
        <p style="margin:0 0 6px 0;font-size:13px;font-weight:bold;color:#1f2421;">Outras cobranças no balcão ou após a devolução</p>
        <p style="margin:0 0 14px 0;font-size:13px;line-height:21px;color:#3d463f;">Além dos valores informados neste e-mail, podem ser cobrados combustível, pedágios e multas.</p>
        <p style="margin:0 0 6px 0;font-size:13px;font-weight:bold;color:#1f2421;">Devolução e tolerância</p>
        <p style="margin:0 0 0 0;font-size:13px;line-height:21px;color:#3d463f;">A devolução está prevista para 08/12/2026 às 16:30.</p>
      </td></tr>
    </table>
  </td>
</tr>

<!-- ALERTA DOCUMENTOS -->
<tr>
  <td class="px" style="padding:24px 28px 0 28px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-left:3px solid #008d36;background-color:#f2f7f2;">
      <tr><td style="padding:14px 16px;font-size:13px;line-height:20px;color:#3d463f;">
        Na retirada apresente este e-mail (reserva <strong>1209545383</strong>), documento de identidade, carteira de habilitação válida e cartão de crédito em nome do condutor principal.
      </td></tr>
    </table>
  </td>
</tr>

<tr>
  <td class="px" style="padding:24px 28px 2px 28px;">
    <p style="margin:0 0 12px 0;padding:12px 16px;background-color:#008d36;border-radius:6px;font-size:15px;font-weight:bold;color:#ffffff;">01   Sua reserva</p>
    <p style="margin:0 0 10px 0;font-size:15px;font-weight:bold;color:#1f2421;">Informações importantes</p>
    <p style="margin:0 0 10px 0;font-size:13px;line-height:21px;color:#3d463f;">Os itens incluídos nesta reserva são suficientes para a retirada do veículo. Serviços adicionais oferecidos no balcão são opcionais.</p>
  </td>
</tr>
<tr>
  <td class="px" style="padding:24px 28px 2px 28px;">
    <p style="margin:0 0 12px 0;padding:12px 16px;background-color:#008d36;border-radius:6px;font-size:15px;font-weight:bold;color:#ffffff;">02   Horário e comparecimento</p>
    <p style="margin:0 0 10px 0;font-size:13px;line-height:21px;color:#3d463f;"><strong>Tolerância para retirada:</strong> de 29 a 59 minutos conforme país e estação.</p>
  </td>
</tr>
<tr>
  <td class="px" style="padding:24px 28px 2px 28px;">
    <p style="margin:0 0 12px 0;padding:12px 16px;background-color:#008d36;border-radius:6px;font-size:15px;font-weight:bold;color:#ffffff;">03   Checklist</p>
    <p style="margin:0 0 10px 0;font-size:13px;line-height:21px;color:#3d463f;">CNH física original válida, PID (quando exigida), Passaporte/RG e Cartão de Crédito físico em nome do condutor principal.</p>
  </td>
</tr>
<tr>
  <td class="px" style="padding:24px 28px 2px 28px;">
    <p style="margin:0 0 12px 0;padding:12px 16px;background-color:#008d36;border-radius:6px;font-size:15px;font-weight:bold;color:#ffffff;">04   Regras aplicáveis</p>
    <p style="margin:0 0 10px 0;font-size:13px;line-height:21px;color:#3d463f;">Este comprovante reúne as principais informações da sua reserva e é regido pelo Contrato de Locação.</p>
  </td>
</tr>

<!-- SUPORTE -->
<tr>
  <td class="px" style="padding:22px 28px 28px 28px;font-size:13px;line-height:20px;color:#525c54;">
    Dúvidas? Acesse <a href="https://europcar.com.br/reservas" style="color:#008d36;text-decoration:underline;">europcar.com.br/reservas</a> para gerenciar sua reserva.
  </td>
</tr>

<!-- FOOTER -->
<tr>
  <td style="background-color:#1f2421;padding:20px 28px;font-size:11px;line-height:18px;color:#b6bfb8;text-align:center;">
    Europcar Brasil &mdash; europcar.com.br
  </td>
</tr>
</table>
</td></tr>
</table>
</body>
</html>`;

    let filtered = filterEmailHtmlByConfig(baseTemplateHtml, cfg);
    filtered = filtered
      .replace(/\{\{RESUMO_CAIXA\}\}/g, cashSummaryHtml)
      .replace(/\{\{MODELO_CARRO\}\}/g, "Alfa Romeo Giulia / Volkswagen Passat Automático ou similar")
      .replace(/\{\{CARRO\}\}/g, "Alfa Romeo Giulia / Volkswagen Passat Automático ou similar")
      .replace(/\{\{ESPECIFICACOES_CARRO\}\}/g, "Câmbio Automático • Ar-condicionado • 4 portas • 5 lugares • 3 malas")
      .replace(/\{\{XML_QUILOMETRAGEM\}\}/g, "Ilimitada")
      .replace(/\{\{DATA_DEVOLUCAO\}\}/g, "08/12/2026")
      .replace(/\{\{HORARIO_DEVOLUCAO\}\}/g, "16:30")
      .replace(/\{\{NUMERO_RESERVA\}\}/g, "1209545383")
      .replace(/\{\{NOME\}\}/g, "João Pedro")
      .replace(/\{\{\/?#?[A-Za-z0-9_]+\}\}/g, "");

    return filtered;
  }, [visualConfig, simType, simZeroExcess, simHasCounter]);

  const handleTestEmail = async () => {
    if (!testEmail || !testEmail.includes("@")) {
      setTestResult("❌ Informe um e-mail válido.");
      return;
    }
    setTestLoading(true);
    setTestResult("");
    try {
      const res = await fetch("/api/admin/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testEmail }),
      });
      const data = await res.json();
      setTestResult(data.success ? `✅ ${data.message}` : `❌ ${data.error || "Falha ao enviar."}`);
    } catch {
      setTestResult("❌ Erro de rede ao testar.");
    } finally {
      setTestLoading(false);
    }
  };

  const handlePreviewTemplateEmail = async () => {
    if (!previewTestEmail || !previewTestEmail.includes("@")) {
      setPreviewTestResult("❌ Informe um e-mail válido.");
      return;
    }
    setPreviewTestLoading(true);
    setPreviewTestResult("");
    try {
      const res = await fetch("/api/admin/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: previewTestEmail, trigger: previewTrigger, useTemplate: true }),
      });
      const data = await res.json();
      setPreviewTestResult(
        data.success
          ? `✅ E-mail de teste enviado via ${data.provider || "provedor"}`
          : `❌ ${data.error || "Falha ao enviar."}`
      );
    } catch {
      setPreviewTestResult("❌ Erro de rede ao testar.");
    } finally {
      setPreviewTestLoading(false);
    }
  };

  const activeTemplate = templates.find((t) => t.id === activeTemplateId);
  const updateActiveTemplate = (field: keyof Template, value: string) => {
    setTemplates((prev) => prev.map((t) => (t.id === activeTemplateId ? { ...t, [field]: value } : t)));
  };

  const filteredCategories = useMemo(() => {
    const q = varSearch.trim().toLowerCase();
    if (!q) return VARIABLE_CATALOG;
    return VARIABLE_CATALOG.map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (item) =>
          item.tag.toLowerCase().includes(q) ||
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.example.toLowerCase().includes(q)
      ),
    })).filter((cat) => cat.items.length > 0);
  }, [varSearch]);

  return (
    <div className="space-y-6 pb-24">
      {/* Cabeçalho Principal Fixo */}
      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="text-2xl">✉️</span>
            <h1 className="text-xl md:text-2xl font-black text-white">
              Editor Visual de E-mails &amp; Comprovante do Cliente
            </h1>
          </div>
          <p className="text-gray-400 text-xs md:text-sm mt-1">
            Personalize visualmente cada bloco, texto, link e variável do XML da Europcar — sem programação. Tudo o que você ajustar aqui também reflete automaticamente na reserva do cliente em <code className="text-emerald-400">/reservas</code>.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={handleResetVisual}
            disabled={loading || saving}
            className="px-4 py-2.5 rounded-xl border border-gray-700 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-bold transition-colors"
          >
            ↺ Restaurar Padrão
          </button>
          <button
            onClick={saveAllSettings}
            disabled={loading || saving}
            className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold px-6 py-2.5 rounded-xl transition-colors flex items-center gap-2 text-sm shadow-lg shadow-emerald-900/30"
          >
            {saving ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Salvando...
              </>
            ) : (
              "💾 Salvar Tudo"
            )}
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={`p-4 rounded-xl font-bold text-sm border ${
            msg.includes("✅")
              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              : msg.includes("ℹ️")
              ? "bg-blue-500/15 text-blue-300 border-blue-500/30"
              : "bg-red-500/15 text-red-300 border-red-500/30"
          }`}
        >
          {msg}
        </div>
      )}

      {/* Barra de Navegação por Abas */}
      <div className="flex flex-wrap gap-2 bg-gray-900/90 p-1.5 rounded-xl border border-gray-800">
        <button
          onClick={() => setActiveTab("visual")}
          className={`flex-1 min-w-[200px] py-2.5 px-4 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
            activeTab === "visual"
              ? "bg-emerald-600 text-white shadow"
              : "text-gray-400 hover:text-white hover:bg-gray-800"
          }`}
        >
          <span>🎨</span> 1. Editor Visual do E-mail (Sem Código)
        </button>
        <button
          onClick={() => setActiveTab("info_links")}
          className={`flex-1 min-w-[200px] py-2.5 px-4 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
            activeTab === "info_links"
              ? "bg-emerald-600 text-white shadow"
              : "text-gray-400 hover:text-white hover:bg-gray-800"
          }`}
        >
          <span>📌</span> 2. Textos Informativos e Links
          {visualConfig.customInfoBlock.enabled && (
            <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-white/20 text-white">ATIVO</span>
          )}
        </button>
        <button
          onClick={() => setActiveTab("variables")}
          className={`flex-1 min-w-[200px] py-2.5 px-4 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
            activeTab === "variables"
              ? "bg-emerald-600 text-white shadow"
              : "text-gray-400 hover:text-white hover:bg-gray-800"
          }`}
        >
          <span>📋</span> 3. Catálogo de Variáveis (XML + Descrição)
        </button>
        <button
          onClick={() => setActiveTab("advanced")}
          className={`flex-1 min-w-[200px] py-2.5 px-4 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
            activeTab === "advanced"
              ? "bg-emerald-600 text-white shadow"
              : "text-gray-400 hover:text-white hover:bg-gray-800"
          }`}
        >
          <span>⚙️</span> 4. Provedor SMTP/Resend, Gatilhos &amp; HTML
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
        </div>
      ) : (
        <>
          {/* ═══════════════════════════════════════════════════════════════════════════
              ABA 1: EDITOR VISUAL POR BLOCOS + PREVIEW AO VIVO
             ═══════════════════════════════════════════════════════════════════════════ */}
          {activeTab === "visual" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Coluna Esquerda: Blocos na ordem exata do e-mail */}
              <div className="lg:col-span-6 space-y-5">
                {/* 1. Cabeçalho e Saudação */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center gap-2 border-b border-gray-800 pb-3">
                    <span className="text-lg">🟢</span>
                    <div>
                      <h2 className="text-sm font-bold text-white">1. Banner de Confirmação e Saudação</h2>
                      <p className="text-[11px] text-gray-500">Frases do topo do e-mail de confirmação.</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-400 mb-1">Título do Banner Verde</label>
                      <input
                        type="text"
                        value={visualConfig.customTexts.bannerTitle}
                        onChange={(e) => updateCustomText("bannerTitle", e.target.value)}
                        className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-xs focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-400 mb-1">Saudação ao Cliente</label>
                      <input
                        type="text"
                        value={visualConfig.customTexts.greetingTitle}
                        onChange={(e) => updateCustomText("greetingTitle", e.target.value)}
                        className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-xs focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 mb-1">Subtítulo do Banner (CNH / PID)</label>
                    <input
                      type="text"
                      value={visualConfig.customTexts.bannerSubtitle}
                      onChange={(e) => updateCustomText("bannerSubtitle", e.target.value)}
                      className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-xs focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* 2. Card Principal do Topo (Foto 1) */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-gray-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">🎫</span>
                      <div>
                        <h2 className="text-sm font-bold text-white">2. Card Principal do Topo (Número + Retirada/Devolução)</h2>
                        <p className="text-[11px] text-gray-500">
                          Os blocos &ldquo;Veículo&rdquo; e &ldquo;Valor Total&rdquo; dentro do card do topo vêm ocultos por padrão para não repetir informações.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleSwitch
                      label="Mostrar Número da Reserva"
                      checked={visualConfig.topCard.showReservationNumber}
                      onChange={(v) => updateTopCard("showReservationNumber", v)}
                    />
                    <ToggleSwitch
                      label="Mostrar Retirada e Devolução"
                      checked={visualConfig.topCard.showPickupReturn}
                      onChange={(v) => updateTopCard("showPickupReturn", v)}
                    />
                    <ToggleSwitch
                      label="Mostrar Endereço das Estações"
                      checked={visualConfig.topCard.showStationAddress}
                      onChange={(v) => updateTopCard("showStationAddress", v)}
                    />
                    <ToggleSwitch
                      label="Mostrar Telefone das Estações"
                      checked={visualConfig.topCard.showStationPhone}
                      onChange={(v) => updateTopCard("showStationPhone", v)}
                    />
                    <ToggleSwitch
                      label="Mostrar Veículo no Card do Topo"
                      description="Desmarcado remove a célula esquerda inferior do card do topo."
                      checked={visualConfig.topCard.showVehicle}
                      onChange={(v) => updateTopCard("showVehicle", v)}
                    />
                    <ToggleSwitch
                      label="Mostrar Valor Total no Card do Topo"
                      description="Desmarcado remove a caixa verde de valor do card do topo."
                      checked={visualConfig.topCard.showTotal}
                      onChange={(v) => updateTopCard("showTotal", v)}
                    />
                  </div>
                </div>

                {/* 3. Dados da Reserva & Informações do Aluguel Duplicadas (Foto 2) */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-gray-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">📋</span>
                      <div>
                        <h2 className="text-sm font-bold text-white">3. Dados da Reserva &amp; Bloco de Aluguel</h2>
                        <p className="text-[11px] text-gray-500">
                          Escolha quais linhas aparecem em &ldquo;Dados da reserva&rdquo; e mantenha o bloco duplicado de Levantamento/Devolução oculto.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleSwitch
                      label="Exibir seção Dados da Reserva"
                      checked={visualConfig.reservationData.enabled}
                      onChange={(v) => updateResData("enabled", v)}
                    />
                    <ToggleSwitch
                      label="Linha: Condutor principal"
                      checked={visualConfig.reservationData.showDriver}
                      onChange={(v) => updateResData("showDriver", v)}
                    />
                    <ToggleSwitch
                      label="Linha: Número da reserva"
                      checked={visualConfig.reservationData.showReservationNumber}
                      onChange={(v) => updateResData("showReservationNumber", v)}
                    />
                    <ToggleSwitch
                      label="Linha: Forma de pagamento"
                      description="Oculto por padrão."
                      checked={visualConfig.reservationData.showPaymentMethod}
                      onChange={(v) => updateResData("showPaymentMethod", v)}
                    />
                    <ToggleSwitch
                      label="Linha: Valor total"
                      description="Oculto por padrão (já exibido no Resumo de Caixa)."
                      checked={visualConfig.reservationData.showTotal}
                      onChange={(v) => updateResData("showTotal", v)}
                    />
                    <ToggleSwitch
                      label="Bloco repetido 'Informações do Aluguel' (Levantamento / Devolução)"
                      description="Oculto por padrão pois Retirada e Devolução já aparecem no topo."
                      checked={visualConfig.rentalInfoSection.enabled}
                      onChange={(v) =>
                        setVisualConfig((p) => ({ ...p, rentalInfoSection: { enabled: v } }))
                      }
                    />
                  </div>
                </div>

                {/* 4. Seção Veículo — Modelo Comercial (Foto 2 — "MOD") */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-gray-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">🚗</span>
                      <div>
                        <h2 className="text-sm font-bold text-white">4. Seção Veículo (Modelo Comercial do XML)</h2>
                        <p className="text-[11px] text-gray-500">
                          Exibe automaticamente o Modelo Comercial (ex: &ldquo;Alfa Romeo Giulia ou similar&rdquo;) em vez de textos técnicos em inglês.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-400 mb-1">Título da Seção</label>
                      <input
                        type="text"
                        value={visualConfig.vehicleSection.title}
                        onChange={(e) => updateVehicleSec("title", e.target.value)}
                        className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-xs focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-400 mb-1">Rótulo da Linha do Modelo</label>
                      <input
                        type="text"
                        value={visualConfig.vehicleSection.modelLabel}
                        onChange={(e) => updateVehicleSec("modelLabel", e.target.value)}
                        className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-xs focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleSwitch
                      label="Modelo Comercial ({{MODELO_CARRO}})"
                      badge="MOD"
                      description="Ex: Alfa Romeo Giulia ou similar"
                      checked={visualConfig.vehicleSection.showCommercialModel}
                      onChange={(v) => updateVehicleSec("showCommercialModel", v)}
                    />
                    <ToggleSwitch
                      label="Código da Categoria (ACRISS)"
                      description="Ex: SGAR, EDMR, CDAR"
                      checked={visualConfig.vehicleSection.showAcrissCode}
                      onChange={(v) => updateVehicleSec("showAcrissCode", v)}
                    />
                    <ToggleSwitch
                      label="Especificações do XML ({{ESPECIFICACOES_CARRO}})"
                      description="Câmbio, A/C, portas, lugares e malas vindos do XML."
                      checked={visualConfig.vehicleSection.showSpecifications}
                      onChange={(v) => updateVehicleSec("showSpecifications", v)}
                    />
                    <ToggleSwitch
                      label="Quilometragem do XML ({{XML_QUILOMETRAGEM}})"
                      description="Ilimitada ou limite diário + km extra."
                      checked={visualConfig.vehicleSection.showMileage}
                      onChange={(v) => updateVehicleSec("showMileage", v)}
                    />
                  </div>
                </div>

                {/* 5. Resumo de Caixa — Pago On-line × Balcão × Total (Foto 3) */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-gray-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">💳</span>
                      <div>
                        <h2 className="text-sm font-bold text-white">5. Resumo de Caixa (Pago On-line × A Pagar no Balcão)</h2>
                        <p className="text-[11px] text-gray-500">
                          Lista todas as diárias e proteções do XML dentro de &ldquo;Pago On-line&rdquo; e todos os extras/equipamentos do XML em &ldquo;A Pagar no Balcão&rdquo;.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Sub-bloco On-line */}
                  <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                        💳 Bloco Pago On-line
                      </span>
                      <input
                        type="text"
                        value={visualConfig.cashSummary.online.title}
                        onChange={(e) => updateCashOnline("title", e.target.value)}
                        className="bg-gray-950 border border-gray-800 rounded-lg px-2.5 py-1 text-white text-xs w-44"
                        placeholder="Pago on-line"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <ToggleSwitch
                        label="Exibir bloco Pago On-line"
                        checked={visualConfig.cashSummary.online.enabled}
                        onChange={(v) => updateCashOnline("enabled", v)}
                      />
                      <ToggleSwitch
                        label="Subtotal em R$ e Moeda Local"
                        checked={visualConfig.cashSummary.online.showSubtotalBRL}
                        onChange={(v) => {
                          updateCashOnline("showSubtotalBRL", v);
                          updateCashOnline("showSubtotalLocal", v);
                        }}
                      />
                      <ToggleSwitch
                        label="Diárias do veículo"
                        checked={visualConfig.cashSummary.online.showDailyRental}
                        onChange={(v) => updateCashOnline("showDailyRental", v)}
                      />
                      <ToggleSwitch
                        label="Proteção Premium — Franquia Zero"
                        checked={visualConfig.cashSummary.online.showZeroExcess}
                        onChange={(v) => updateCashOnline("showZeroExcess", v)}
                      />
                      <ToggleSwitch
                        label="Proteções do XML (Colisão/Roubo/etc.)"
                        checked={visualConfig.cashSummary.online.showBasicProtections}
                        onChange={(v) => updateCashOnline("showBasicProtections", v)}
                      />
                      <ToggleSwitch
                        label="Taxas inclusas (Aeroporto/LAF/Alta Temp.)"
                        checked={visualConfig.cashSummary.online.showLicensesAndFees}
                        onChange={(v) => {
                          updateCashOnline("showLicensesAndFees", v);
                          updateCashOnline("showAirportSurcharge", v);
                          updateCashOnline("showHighSeasonSurcharge", v);
                        }}
                      />
                      <ToggleSwitch
                        label="Quilometragem e outros itens"
                        checked={visualConfig.cashSummary.online.showOtherItems}
                        onChange={(v) => updateCashOnline("showOtherItems", v)}
                      />
                    </div>
                  </div>

                  {/* Sub-bloco Balcão */}
                  <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                        🏪 Bloco A Pagar no Balcão (Extras &amp; Taxas do XML)
                      </span>
                      <input
                        type="text"
                        value={visualConfig.cashSummary.counter.title}
                        onChange={(e) => updateCashCounter("title", e.target.value)}
                        className="bg-gray-950 border border-gray-800 rounded-lg px-2.5 py-1 text-white text-xs w-44"
                        placeholder="A pagar no balcão"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <ToggleSwitch
                        label="Exibir bloco A Pagar no Balcão"
                        checked={visualConfig.cashSummary.counter.enabled}
                        onChange={(v) => updateCashCounter("enabled", v)}
                      />
                      <ToggleSwitch
                        label="Listar todos os extras/equipamentos do XML"
                        description="Ex: Snow Chains Italy, GPS, Cadeirinha, One-Way"
                        checked={visualConfig.cashSummary.counter.showItemsList}
                        onChange={(v) => updateCashCounter("showItemsList", v)}
                      />
                      <ToggleSwitch
                        label="Mostrar preço individual ao lado do extra"
                        checked={visualConfig.cashSummary.counter.showItemPrices}
                        onChange={(v) => updateCashCounter("showItemPrices", v)}
                      />
                      <ToggleSwitch
                        label="Mostrar aviso de cobrança na retirada"
                        checked={visualConfig.cashSummary.counter.showNotice}
                        onChange={(v) => updateCashCounter("showNotice", v)}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-400 mb-1">
                        Frase do rodapé do balcão (deixe vazio para usar o padrão automático com a moeda da estação)
                      </label>
                      <input
                        type="text"
                        value={visualConfig.cashSummary.counter.customNoticeText}
                        onChange={(e) => updateCashCounter("customNoticeText", e.target.value)}
                        placeholder="Ex: Este valor será cobrado na retirada do veículo, na moeda local da estação, no cartão do condutor."
                        className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-xs focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Sub-bloco Total */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <ToggleSwitch
                      label="Exibir bloco Valor Total"
                      checked={visualConfig.cashSummary.total.enabled}
                      onChange={(v) => updateCashTotal("enabled", v)}
                    />
                    <ToggleSwitch
                      label="Mostrar equivalente em Moeda Local no Total"
                      checked={visualConfig.cashSummary.total.showLocal}
                      onChange={(v) => updateCashTotal("showLocal", v)}
                    />
                  </div>
                </div>

                {/* 6. Franquia, Caução e Cobranças + Edição Visual dos Textos (Foto 4) */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-gray-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">🛡️</span>
                      <div>
                        <h2 className="text-sm font-bold text-white">6. Franquia, Caução, Cobranças e Regulamentos</h2>
                        <p className="text-[11px] text-gray-500">
                          Elimina duplicidades na Franquia Zero e permite editar cada texto explicativo sem mexer em HTML.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleSwitch
                      label="Exibir bloco Franquia, Caução e Cobranças"
                      checked={visualConfig.sections.franchiseBlock}
                      onChange={(v) => updateSection("franchiseBlock", v)}
                    />
                    <ToggleSwitch
                      label="Exibir lista de Franquia das proteções"
                      checked={visualConfig.sections.franchiseList}
                      onChange={(v) => updateSection("franchiseList", v)}
                    />
                    <ToggleSwitch
                      label="Ocultar franquias base (Colisão/Roubo) quando Franquia Zero estiver ativa"
                      badge="Foto 4"
                      description="Evita exibir franquias de € 1.900 / € 2.910 quando o cliente tem Franquia Zero."
                      checked={visualConfig.sections.franchiseHideBaseWhenZero}
                      onChange={(v) => updateSection("franchiseHideBaseWhenZero", v)}
                    />
                    <ToggleSwitch
                      label="Mostrar conversão aproximada (≈ R$) ao lado da franquia"
                      badge="Foto 4"
                      description="Desmarcado mostra apenas o valor oficial na moeda local (ex: € 1.900,00)."
                      checked={visualConfig.sections.franchiseShowBrlConversion}
                      onChange={(v) => updateSection("franchiseShowBrlConversion", v)}
                    />
                  </div>

                  {visualConfig.sections.franchiseBlock && (
                    <div className="space-y-3 pt-2 border-t border-gray-800">
                      <div className="space-y-1.5">
                        <ToggleSwitch
                          label="Parágrafo: O que a proteção não cobre"
                          checked={visualConfig.sections.whatIsNotCovered}
                          onChange={(v) => updateSection("whatIsNotCovered", v)}
                        />
                        {visualConfig.sections.whatIsNotCovered && (
                          <textarea
                            rows={3}
                            value={visualConfig.customTexts.whatIsNotCoveredBody}
                            onChange={(e) => updateCustomText("whatIsNotCoveredBody", e.target.value)}
                            className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-gray-200 text-xs focus:border-emerald-500 focus:outline-none"
                          />
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <ToggleSwitch
                          label="Parágrafo: Caução (pré-autorização no cartão de crédito)"
                          checked={visualConfig.sections.depositNotice}
                          onChange={(v) => updateSection("depositNotice", v)}
                        />
                        {visualConfig.sections.depositNotice && (
                          <textarea
                            rows={3}
                            value={visualConfig.customTexts.depositNoticeBody}
                            onChange={(e) => updateCustomText("depositNoticeBody", e.target.value)}
                            className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-gray-200 text-xs focus:border-emerald-500 focus:outline-none"
                          />
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <ToggleSwitch
                          label="Parágrafo: Outras cobranças no balcão ou após a devolução"
                          checked={visualConfig.sections.otherChargesNotice}
                          onChange={(v) => updateSection("otherChargesNotice", v)}
                        />
                        {visualConfig.sections.otherChargesNotice && (
                          <textarea
                            rows={2}
                            value={visualConfig.customTexts.otherChargesBody}
                            onChange={(e) => updateCustomText("otherChargesBody", e.target.value)}
                            className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-gray-200 text-xs focus:border-emerald-500 focus:outline-none"
                          />
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <ToggleSwitch
                          label="Parágrafo: Devolução e tolerância"
                          checked={visualConfig.sections.returnNotice}
                          onChange={(v) => updateSection("returnNotice", v)}
                        />
                        {visualConfig.sections.returnNotice && (
                          <textarea
                            rows={2}
                            value={visualConfig.customTexts.returnNoticeBody}
                            onChange={(e) => updateCustomText("returnNoticeBody", e.target.value)}
                            className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-gray-200 text-xs focus:border-emerald-500 focus:outline-none"
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Seções 01 a 04 e Documentos */}
                  <div className="pt-3 border-t border-gray-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleSwitch
                      label="Alerta de Documentos na Retirada"
                      checked={visualConfig.sections.documentAlert}
                      onChange={(v) => updateSection("documentAlert", v)}
                    />
                    <ToggleSwitch
                      label="01 Sua reserva — Informações importantes"
                      checked={visualConfig.sections.section01}
                      onChange={(v) => updateSection("section01", v)}
                    />
                    <ToggleSwitch
                      label="02 Horário e comparecimento"
                      checked={visualConfig.sections.section02}
                      onChange={(v) => updateSection("section02", v)}
                    />
                    <ToggleSwitch
                      label="03 Checklist de documentos"
                      checked={visualConfig.sections.section03}
                      onChange={(v) => updateSection("section03", v)}
                    />
                    <ToggleSwitch
                      label="04 Regras aplicáveis e Termos"
                      checked={visualConfig.sections.section04}
                      onChange={(v) => updateSection("section04", v)}
                    />
                    <ToggleSwitch
                      label="Rodapé de Suporte (link /reservas)"
                      checked={visualConfig.sections.supportLink}
                      onChange={(v) => updateSection("supportLink", v)}
                    />
                  </div>
                </div>
              </div>

              {/* Coluna Direita: Preview em Tempo Real */}
              <div className="lg:col-span-6 sticky top-4">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden shadow-2xl">
                  <div className="p-4 bg-gray-950 border-b border-gray-800 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="text-xs font-bold text-white uppercase tracking-wider">
                          Preview ao Vivo (Espelho do E-mail e da Reserva do Cliente)
                        </span>
                      </div>
                      <div className="flex items-center gap-1 bg-gray-800 p-1 rounded-lg text-xs">
                        <button
                          onClick={() => setPreviewDevice("desktop")}
                          className={`px-2.5 py-1 rounded font-bold ${
                            previewDevice === "desktop" ? "bg-emerald-600 text-white" : "text-gray-400"
                          }`}
                        >
                          💻 Desktop
                        </button>
                        <button
                          onClick={() => setPreviewDevice("mobile")}
                          className={`px-2.5 py-1 rounded font-bold ${
                            previewDevice === "mobile" ? "bg-emerald-600 text-white" : "text-gray-400"
                          }`}
                        >
                          📱 Celular
                        </button>
                      </div>
                    </div>

                    {/* Filtros do Simulador */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <select
                        value={simType}
                        onChange={(e) => setSimType(e.target.value as any)}
                        className="bg-gray-800 border border-gray-700 text-white text-xs rounded-lg px-2.5 py-1.5"
                      >
                        <option value="CONFIRMADA">✅ Reserva Confirmada</option>
                        <option value="SOB_SOLICITACAO">⏳ Sob Solicitação</option>
                        <option value="CANCELAMENTO">❌ Cancelamento</option>
                      </select>
                      <button
                        onClick={() => setSimZeroExcess((v) => !v)}
                        className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border transition-colors ${
                          simZeroExcess
                            ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                            : "bg-gray-800 border-gray-700 text-gray-300"
                        }`}
                      >
                        {simZeroExcess ? "🛡️ Com Franquia Zero" : "🛡️ Franquia Padrão (€ 1.900)"}
                      </button>
                      <button
                        onClick={() => setSimHasCounter((v) => !v)}
                        className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border transition-colors ${
                          simHasCounter
                            ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                            : "bg-gray-800 border-gray-700 text-gray-300"
                        }`}
                      >
                        {simHasCounter ? "🏪 Com Snow Chains (€ 29,28)" : "🏪 Sem Extras Balcão"}
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-200 p-3 flex justify-center overflow-auto max-h-[800px]">
                    <div
                      className={`bg-white rounded-xl shadow-lg overflow-hidden transition-all duration-300 ${
                        previewDevice === "mobile" ? "w-[375px]" : "w-full"
                      }`}
                    >
                      <iframe
                        title="Live Email Preview"
                        srcDoc={livePreviewHtml}
                        className="w-full h-[740px] border-0"
                        sandbox="allow-same-origin"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════════
              ABA 2: CAMPO DE TEXTOS INFORMATIVOS E LINKS PERSONALIZADOS
             ═══════════════════════════════════════════════════════════════════════════ */}
          {activeTab === "info_links" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-gray-900 border border-gray-800 rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-gray-800 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      📌 Bloco de Textos Informativos e Links Úteis
                    </h2>
                    <p className="text-xs text-gray-400 mt-0.5">
                      Adicione avisos personalizados, instruções de viagem, regras locais ou botões com links para PDFs, Termos e WhatsApp.
                    </p>
                  </div>
                </div>

                <ToggleSwitch
                  label="Ativar Bloco de Textos Informativos e Links nos E-mails e na Reserva do Cliente"
                  description="Quando ativado, o bloco abaixo aparece automaticamente na posição escolhida (e também nas variáveis {{BLOCO_INFORMATIVO}} e {{LINKS_UTEIS}})."
                  checked={visualConfig.customInfoBlock.enabled}
                  onChange={(v) => updateInfoBlock("enabled", v)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-300 mb-1.5">
                      Posição no E-mail e no Comprovante
                    </label>
                    <select
                      value={visualConfig.customInfoBlock.position}
                      onChange={(e) => updateInfoBlock("position", e.target.value)}
                      className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2.5 text-white text-xs focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="below_cash_summary">Abaixo do Resumo de Caixa (Recomendado)</option>
                      <option value="above_cash_summary">Acima do Resumo de Caixa</option>
                      <option value="below_franchise">Abaixo de Franquia, Caução e Cobranças</option>
                      <option value="footer">No final do e-mail (antes do Suporte)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-300 mb-1.5">Cor / Estilo Visual</label>
                    <select
                      value={visualConfig.customInfoBlock.style}
                      onChange={(e) => updateInfoBlock("style", e.target.value)}
                      className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2.5 text-white text-xs focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="green">🟢 Verde Europcar (Informativo / Destaque)</option>
                      <option value="amber">🟡 Âmbar (Atenção / Aviso Importante)</option>
                      <option value="neutral">⚪ Neutro (Cinza suave institucional)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">Título do Bloco Informativo</label>
                  <input
                    type="text"
                    value={visualConfig.customInfoBlock.title}
                    onChange={(e) => updateInfoBlock("title", e.target.value)}
                    placeholder="Ex: Informações Importantes e Links Úteis"
                    className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">
                    Texto Informativo (você pode usar várias linhas e variáveis como {"{{NOME}}"} ou {"{{NUMERO_RESERVA}}"})
                  </label>
                  <textarea
                    rows={5}
                    value={visualConfig.customInfoBlock.body}
                    onChange={(e) => updateInfoBlock("body", e.target.value)}
                    placeholder="Digite aqui avisos importantes, orientações para retirada internacional, regras de pedágio, contatos de suporte ou qualquer texto informativo..."
                    className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Lista de Links */}
                <div className="space-y-3 pt-2 border-t border-gray-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                        🔗 Links e Botões Clicáveis
                      </h3>
                      <p className="text-[11px] text-gray-500">
                        Adicione links para Termos e Condições, PDFs, Minha Reserva ou atendimento.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addCustomLink}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30 text-xs font-bold transition-colors"
                    >
                      + Adicionar Link / Botão
                    </button>
                  </div>

                  {visualConfig.customInfoBlock.links.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-gray-800 text-center text-xs text-gray-500">
                      Nenhum link adicionado ainda. Clique em &ldquo;+ Adicionar Link / Botão&rdquo; acima se desejar incluir links.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {visualConfig.customInfoBlock.links.map((link, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-gray-950 border border-gray-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                        >
                          <div className="sm:col-span-4">
                            <label className="block text-[10px] text-gray-500 mb-0.5">Texto do Link / Botão</label>
                            <input
                              type="text"
                              value={link.label}
                              onChange={(e) => updateCustomLink(idx, "label", e.target.value)}
                              placeholder="Ex: Ver Termos de Locação"
                              className="w-full bg-gray-900 border border-gray-800 rounded px-2.5 py-1.5 text-white text-xs"
                            />
                          </div>
                          <div className="sm:col-span-5">
                            <label className="block text-[10px] text-gray-500 mb-0.5">URL (https://...)</label>
                            <input
                              type="url"
                              value={link.url}
                              onChange={(e) => updateCustomLink(idx, "url", e.target.value)}
                              placeholder="https://europcar.com.br/termos/locacao"
                              className="w-full bg-gray-900 border border-gray-800 rounded px-2.5 py-1.5 text-emerald-400 font-mono text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2 flex items-center gap-1.5 pt-3">
                            <input
                              type="checkbox"
                              checked={Boolean(link.asButton)}
                              onChange={(e) => updateCustomLink(idx, "asButton", e.target.checked)}
                              className="rounded border-gray-700"
                            />
                            <span className="text-[11px] text-gray-300">Botão</span>
                          </div>
                          <div className="sm:col-span-1 flex justify-end pt-3">
                            <button
                              type="button"
                              onClick={() => removeCustomLink(idx)}
                              className="text-red-400 hover:text-red-300 text-xs font-bold px-2 py-1"
                              title="Remover link"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Preview do Bloco Informativo */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
                  <h3 className="text-sm font-bold text-white">👁️ Pré-visualização do Bloco Informativo</h3>
                  <div className="bg-white rounded-xl p-5 border border-gray-200">
                    {renderCustomInfoBlockHtml(visualConfig, true) ? (
                      <div
                        dangerouslySetInnerHTML={{
                          __html: renderCustomInfoBlockHtml(visualConfig, true),
                        }}
                      />
                    ) : (
                      <p className="text-xs text-gray-400 text-center py-6">
                        Preencha um texto informativo ou adicione um link ao lado para visualizar o bloco aqui.
                      </p>
                    )}
                  </div>
                  <div className="p-3.5 rounded-xl bg-gray-950 border border-gray-800 text-xs text-gray-400 space-y-1.5">
                    <p className="font-bold text-gray-200">💡 Como usar também por variável:</p>
                    <p>
                      Além de aparecer automaticamente na posição escolhida quando ativado, você também pode colar{" "}
                      <code
                        onClick={() => copyVariable("{{BLOCO_INFORMATIVO}}")}
                        className="text-emerald-400 font-mono cursor-pointer hover:underline"
                      >
                        {"{{BLOCO_INFORMATIVO}}"}
                      </code>{" "}
                      ou{" "}
                      <code
                        onClick={() => copyVariable("{{LINKS_UTEIS}}")}
                        className="text-emerald-400 font-mono cursor-pointer hover:underline"
                      >
                        {"{{LINKS_UTEIS}}"}
                      </code>{" "}
                      em qualquer lugar de qualquer template.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════════
              ABA 3: CATÁLOGO COMPLETO DE VARIÁVEIS COM DESCRIÇÃO E ORIGEM XML
             ═══════════════════════════════════════════════════════════════════════════ */}
          {activeTab === "variables" && (
            <div className="space-y-6">
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    📋 Dicionário Completo de Variáveis (com todas as Proteções, Extras e Taxas do XML)
                  </h2>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Clique em qualquer variável para copiar. Todas as variáveis abaixo funcionam automaticamente nos e-mails e no espelho da reserva do cliente.
                  </p>
                </div>
                <div className="w-full md:w-80">
                  <input
                    type="text"
                    value={varSearch}
                    onChange={(e) => setVarSearch(e.target.value)}
                    placeholder="🔍 Buscar variável (ex: franquia, xml, snow, carro)..."
                    className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2.5 text-white text-xs focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {copiedVar && (
                <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold">
                  ✅ Variável {copiedVar} copiada para a área de transferência!
                </div>
              )}

              <div className="space-y-6">
                {filteredCategories.map((cat) => (
                  <div key={cat.id} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
                    <div className="p-4 bg-gray-950/70 border-b border-gray-800 flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-lg">{cat.icon}</span>
                          <h3 className="text-sm font-bold text-white">{cat.title}</h3>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${cat.badgeColor}`}>
                            {cat.items.length} variáveis
                          </span>
                        </div>
                        <p className="text-xs text-gray-400 mt-1">{cat.subtitle}</p>
                      </div>
                    </div>

                    <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                      {cat.items.map((item) => (
                        <div
                          key={item.tag}
                          className="p-3.5 rounded-xl bg-gray-950 border border-gray-800/90 hover:border-emerald-500/40 transition-colors flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <code
                                onClick={() => copyVariable(item.tag)}
                                className="text-xs font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded border border-emerald-500/20 cursor-pointer hover:bg-emerald-500/20"
                                title="Clique para copiar"
                              >
                                {item.tag}
                              </code>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-semibold text-gray-500 uppercase">{item.source}</span>
                                <button
                                  type="button"
                                  onClick={() => copyVariable(item.tag)}
                                  className="px-2 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-200 text-[11px] font-bold transition-colors"
                                >
                                  {copiedVar === item.tag ? "✓ Copiado" : "Copiar"}
                                </button>
                              </div>
                            </div>
                            <p className="text-xs font-bold text-white mt-2">{item.label}</p>
                            <p className="text-[11px] text-gray-400 mt-1 leading-relaxed">{item.description}</p>
                          </div>
                          <div className="pt-2 border-t border-gray-900">
                            <p className="text-[10px] text-gray-500">
                              <strong className="text-gray-400">Exemplo:</strong>{" "}
                              <span className="text-gray-300 font-mono">{item.example}</span>
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════════
              ABA 4: PROVEDOR (SMTP/RESEND), GATILHOS, TESTES E TEMPLATES HTML
             ═══════════════════════════════════════════════════════════════════════════ */}
          {activeTab === "advanced" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="space-y-6">
                {/* Seletor de Provedor */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
                  <h2 className="text-sm font-bold text-white mb-3 flex items-center gap-2">🔌 Provedor de E-mail</h2>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setEmailProvider("RESEND")}
                      className={`flex-1 py-2.5 px-3 rounded-lg text-sm font-bold transition-all ${
                        emailProvider === "RESEND"
                          ? "bg-emerald-600 text-white ring-2 ring-emerald-400"
                          : "bg-gray-800 text-gray-400 hover:bg-gray-700"
                      }`}
                    >
                      Resend.com
                    </button>
                    <button
                      onClick={() => setEmailProvider("SMTP")}
                      className={`flex-1 py-2.5 px-3 rounded-lg text-sm font-bold transition-all ${
                        emailProvider === "SMTP"
                          ? "bg-blue-600 text-white ring-2 ring-blue-400"
                          : "bg-gray-800 text-gray-400 hover:bg-gray-700"
                      }`}
                    >
                      SMTP Genérico
                    </button>
                  </div>
                </div>

                {/* Credenciais Resend */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-white">Resend.com &amp; Remetente</h2>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">API Key</label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">E-mail Remetente</label>
                    <input
                      type="email"
                      value={fromEmail}
                      onChange={(e) => setFromEmail(e.target.value)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                    />
                  </div>
                </div>

                {/* Configuração SMTP */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-white">SMTP Genérico</h2>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs text-gray-400 mb-1">Host</label>
                      <input
                        type="text"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Porta</label>
                      <input
                        type="text"
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(e.target.value)}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">Usuário</label>
                    <input
                      type="text"
                      value={smtpUser}
                      onChange={(e) => setSmtpUser(e.target.value)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">Senha</label>
                    <input
                      type="password"
                      value={smtpPass}
                      onChange={(e) => setSmtpPass(e.target.value)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                    />
                  </div>
                </div>

                {/* Testar Envio */}
                <div className="bg-gray-900 border border-purple-500/30 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-white">🚀 Enviar E-mail de Teste com Template</h2>
                  <select
                    value={previewTrigger}
                    onChange={(e) => setPreviewTrigger(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                  >
                    {TRIGGERS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={previewTestEmail}
                      onChange={(e) => setPreviewTestEmail(e.target.value)}
                      placeholder="destinatario@email.com"
                      className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                    />
                    <button
                      onClick={handlePreviewTemplateEmail}
                      disabled={previewTestLoading}
                      className="bg-purple-600 hover:bg-purple-500 text-white font-bold px-4 py-2 rounded-lg text-xs"
                    >
                      {previewTestLoading ? "..." : "Enviar"}
                    </button>
                  </div>
                  {previewTestResult && <p className="text-xs font-bold text-emerald-400">{previewTestResult}</p>}
                </div>

                {/* Gatilhos */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-white">⚡ Mapeamento de Gatilhos</h2>
                  {TRIGGERS.map((trig) => (
                    <div key={trig.id}>
                      <label className="block text-xs text-gray-300 mb-1">{trig.label}</label>
                      <select
                        value={triggers[trig.id] || ""}
                        onChange={(e) => setTriggers({ ...triggers, [trig.id]: e.target.value })}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-xs"
                      >
                        <option value="">Não enviar</option>
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Editor de Templates HTML Avançado */}
              <div className="lg:col-span-2 space-y-4">
                <div className="bg-gray-900 border border-gray-800 rounded-xl flex overflow-hidden min-h-[680px]">
                  <div className="w-1/3 border-r border-gray-800 bg-gray-900/50 overflow-y-auto">
                    {templates.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => setActiveTemplateId(t.id)}
                        className={`p-4 cursor-pointer border-b border-gray-800 ${
                          activeTemplateId === t.id
                            ? "bg-gray-800 border-l-4 border-l-emerald-500"
                            : "hover:bg-gray-800/50"
                        }`}
                      >
                        <p className="font-bold text-xs text-white truncate">{t.name}</p>
                        <p className="text-[11px] text-gray-500 truncate mt-1">{t.subject}</p>
                      </div>
                    ))}
                  </div>
                  {activeTemplate && (
                    <div className="w-2/3 p-5 flex flex-col space-y-4">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-gray-400">
                          Código HTML Base (todas as opções da Aba 1 são aplicadas automaticamente sobre este template)
                        </span>
                        <button
                          onClick={() => setShowRawPreview(true)}
                          className="px-3 py-1 bg-purple-900/30 text-purple-300 rounded text-xs font-bold"
                        >
                          👁 Preview
                        </button>
                      </div>
                      <input
                        type="text"
                        value={activeTemplate.name}
                        onChange={(e) => updateActiveTemplate("name", e.target.value)}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                        placeholder="Nome do template"
                      />
                      <input
                        type="text"
                        value={activeTemplate.subject}
                        onChange={(e) => updateActiveTemplate("subject", e.target.value)}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                        placeholder="Assunto do e-mail"
                      />
                      <textarea
                        value={activeTemplate.html}
                        onChange={(e) => updateActiveTemplate("html", e.target.value)}
                        spellCheck={false}
                        className="w-full flex-1 bg-gray-950 border border-gray-700 rounded-lg px-4 py-3 text-green-400 text-xs font-mono min-h-[450px]"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {showRawPreview && activeTemplate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
          onClick={() => setShowRawPreview(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
              <h3 className="text-sm font-bold text-gray-800">{activeTemplate.subject}</h3>
              <button onClick={() => setShowRawPreview(false)} className="text-gray-500 font-bold">
                ✕
              </button>
            </div>
            <iframe
              srcDoc={filterEmailHtmlByConfig(activeTemplate.html, visualConfig)}
              className="w-full h-[550px] bg-white"
              sandbox="allow-same-origin"
              title="Template Preview"
            />
          </div>
        </div>
      )}
    </div>
  );
}

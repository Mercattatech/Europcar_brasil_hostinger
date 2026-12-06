export const SITE_CANONICAL_URL = (
  process.env.SITE_CANONICAL_URL || 'https://europcar.com.br'
)
  .trim()
  .replace(/\/+$/, '');

export const SEO_CANONICAL_REDIRECT_ENABLED =
  String(process.env.SEO_CANONICAL_REDIRECT_ENABLED || 'false').trim().toLowerCase() === 'true';

export const NON_INDEXABLE_PREFIXES = [
  '/login',
  '/esqueci-senha',
  '/reset-senha',
  '/painel',
  '/checkout',
  '/obrigado',
  '/pagar',
  '/pix-retry',
  '/reservas',
  '/parceiro',
  '/checkin',
  '/reservation/searchbooking',
  '/comunicado',
  '/api',
] as const;

export const STATIC_PUBLIC_ROUTES = [
  '/',
  '/frota',
  '/filiais',
  '/promocoes',
  '/seja-um-franqueado',
  '/aluguel-de-carros',
  '/aluguel-mensal',
  '/aluguel-para-empresas',
  '/unidades',
  '/guias',
  '/en',
  '/es',
  '/termos/privacidade',
  '/termos/cookies',
  '/termos/uso-site',
  '/termos/reserva-online',
  '/termos/locacao',
] as const;

export interface RouteIndexability {
  indexable: boolean;
  robotsHeader: string;
  reason: string;
}

export function classifyRouteIndexability(pathname?: string | null): RouteIndexability {
  const cleanPath = (pathname || '/').split('?')[0].trim() || '/';

  if (cleanPath === '/seja-um-franqueado/obrigado') {
    return {
      indexable: false,
      robotsHeader: 'noindex, nofollow, noarchive',
      reason: 'CONFIRMATION_PAGE',
    };
  }

  for (const prefix of NON_INDEXABLE_PREFIXES) {
    if (cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)) {
      return {
        indexable: false,
        robotsHeader: 'noindex, nofollow, noarchive',
        reason: `PRIVATE_OR_TRANSACTIONAL:${prefix}`,
      };
    }
  }

  return {
    indexable: true,
    robotsHeader: 'index, follow',
    reason: 'PUBLIC_ELIGIBLE',
  };
}

export function getAbsoluteCanonicalUrl(path: string = '/', baseUrl: string = SITE_CANONICAL_URL): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (cleanPath === '/') return `${cleanBase}/`;
  return `${cleanBase}${cleanPath.replace(/\/+$/, '')}`;
}

export interface CrawlerRuleEntry {
  userAgent: string;
  category: 'search' | 'ai_search_retrieval' | 'ai_model_training';
  allowed: boolean;
  description: string;
}

export const DEFAULT_CRAWLER_POLICY: CrawlerRuleEntry[] = [
  {
    userAgent: 'Googlebot',
    category: 'search',
    allowed: true,
    description: 'Indexação orgânica principal Google Search',
  },
  {
    userAgent: 'Bingbot',
    category: 'search',
    allowed: true,
    description: 'Indexação orgânica Bing e Copilot Search',
  },
  {
    userAgent: 'OAI-SearchBot',
    category: 'ai_search_retrieval',
    allowed: true,
    description: 'Pesquisa e citação em ChatGPT Search (não realiza treinamento)',
  },
  {
    userAgent: 'ChatGPT-User',
    category: 'ai_search_retrieval',
    allowed: true,
    description: 'Recuperação sob demanda solicitada pelo usuário no ChatGPT',
  },
  {
    userAgent: 'PerplexityBot',
    category: 'ai_search_retrieval',
    allowed: true,
    description: 'Pesquisa e citação em respostas do Perplexity',
  },
  {
    userAgent: 'GPTBot',
    category: 'ai_model_training',
    allowed: false,
    description: 'Coleta para treinamento de modelos OpenAI (padrão restrito)',
  },
  {
    userAgent: 'ClaudeBot',
    category: 'ai_model_training',
    allowed: false,
    description: 'Coleta para treinamento de modelos Anthropic (padrão restrito)',
  },
  {
    userAgent: 'Google-Extended',
    category: 'ai_model_training',
    allowed: false,
    description: 'Controle de treinamento Gemini/Vertex sem afetar Google Search',
  },
];

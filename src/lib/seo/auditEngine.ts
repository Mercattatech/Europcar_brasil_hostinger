import prisma from '@/lib/prisma';
import {
  classifyRouteIndexability,
  STATIC_PUBLIC_ROUTES,
  SITE_CANONICAL_URL,
} from './config';
import {
  listActiveRedirects,
  listPublishedArticles,
  listPublishedCmsPages,
  listPublishedDestinations,
  listPublishedStations,
} from './repository';

export interface AuditIssueDraft {
  url: string;
  issueType: string;
  severity: 'P0' | 'P1' | 'P2';
  evidence: string;
  recommendation: string;
}

export interface AuditRunSummary {
  healthScore: number;
  methodology: string;
  pagesScanned: number;
  p0Count: number;
  p1Count: number;
  p2Count: number;
  issues: AuditIssueDraft[];
}

export async function evaluateSeoHealth(): Promise<AuditRunSummary> {
  const issues: AuditIssueDraft[] = [];

  const [destinations, stations, articles, cmsPages, redirects] = await Promise.all([
    listPublishedDestinations(),
    listPublishedStations(),
    listPublishedArticles(),
    listPublishedCmsPages(),
    listActiveRedirects(),
  ]);

  const titlesSeen = new Map<string, string>();
  const descsSeen = new Map<string, string>();
  let pagesScanned = STATIC_PUBLIC_ROUTES.length;

  const checkMetaFields = (url: string, metaTitle?: string | null, metaDesc?: string | null) => {
    const t = String(metaTitle || '').trim();
    const d = String(metaDesc || '').trim();

    if (!t) {
      issues.push({
        url,
        issueType: 'MISSING_META_TITLE',
        severity: 'P0',
        evidence: 'metaTitle vazio',
        recommendation: 'Definir metaTitle único entre 45 e 65 caracteres.',
      });
    } else {
      const existingUrl = titlesSeen.get(t.toLowerCase());
      if (existingUrl && existingUrl !== url) {
        issues.push({
          url,
          issueType: 'DUPLICATE_META_TITLE',
          severity: 'P1',
          evidence: `Título igual ao de ${existingUrl}`,
          recommendation: 'Diferenciar metaTitle por destino/página.',
        });
      }
      titlesSeen.set(t.toLowerCase(), url);
      if (t.length > 70) {
        issues.push({
          url,
          issueType: 'LONG_META_TITLE',
          severity: 'P2',
          evidence: `Comprimento de ${t.length} caracteres`,
          recommendation: 'Manter idealmente abaixo de 65 caracteres.',
        });
      }
    }

    if (!d || d.length < 50) {
      issues.push({
        url,
        issueType: 'WEAK_OR_MISSING_META_DESCRIPTION',
        severity: 'P1',
        evidence: `metaDescription com ${d.length} caracteres`,
        recommendation: 'Escrever metaDescription objetiva entre 120 e 160 caracteres.',
      });
    } else {
      const existingUrl = descsSeen.get(d.toLowerCase());
      if (existingUrl && existingUrl !== url) {
        issues.push({
          url,
          issueType: 'DUPLICATE_META_DESCRIPTION',
          severity: 'P1',
          evidence: `Descrição duplicada com ${existingUrl}`,
          recommendation: 'Personalizar metaDescription por URL.',
        });
      }
      descsSeen.set(d.toLowerCase(), url);
    }
  };

  for (const d of destinations) {
    pagesScanned++;
    const path =
      d.locale === 'en'
        ? `/en/car-rental/${d.slug}`
        : d.locale === 'es'
        ? `/es/alquiler-de-autos/${d.slug}`
        : `/aluguel-de-carros/${d.slug}`;
    checkMetaFields(path, d.metaTitle, d.metaDescription);
  }

  for (const s of stations) {
    pagesScanned++;
    checkMetaFields(`/unidades/${s.slug}`, s.metaTitle, s.metaDescription);
  }

  for (const a of articles) {
    pagesScanned++;
    checkMetaFields(`/guias/${a.slug}`, a.metaTitle, a.metaDescription);
  }

  for (const p of cmsPages) {
    pagesScanned++;
    checkMetaFields(`/p/${p.slug}`, p.metaTitle, p.metaDescription);
    if (!p.h1?.trim()) {
      issues.push({
        url: `/p/${p.slug}`,
        issueType: 'MISSING_H1',
        severity: 'P0',
        evidence: 'Página publicada sem H1 definido',
        recommendation: 'Preencher H1 comercial claro na página.',
      });
    }
  }

  // Validação de proteção de rotas privadas/transacionais
  for (const critical of ['/checkout', '/painel', '/obrigado', '/login']) {
    const check = classifyRouteIndexability(critical);
    if (check.indexable) {
      issues.push({
        url: critical,
        issueType: 'SENSITIVE_ROUTE_INDEXABLE',
        severity: 'P0',
        evidence: 'Rota crítica classificada como indexável',
        recommendation: 'Aplicar noindex, nofollow imediato.',
      });
    }
  }

  // Verifica cadeias entre redirects ativos
  const sourceSet = new Set(redirects.map((r) => r.sourcePath));
  for (const r of redirects) {
    if (sourceSet.has(r.targetUrl)) {
      issues.push({
        url: r.sourcePath,
        issueType: 'REDIRECT_CHAIN',
        severity: 'P1',
        evidence: `${r.sourcePath} -> ${r.targetUrl} aponta para outro redirect`,
        recommendation: 'Apontar diretamente para o destino final canônico.',
      });
    }
  }

  const p0Count = issues.filter((i) => i.severity === 'P0').length;
  const p1Count = issues.filter((i) => i.severity === 'P1').length;
  const p2Count = issues.filter((i) => i.severity === 'P2').length;

  // Metodologia documentada (indicador técnico interno, NÃO métrica oficial do Google):
  // Base 100 - 15 por P0 - 5 por P1 - 1 por P2 (mínimo 0)
  const rawScore = 100 - p0Count * 15 - p1Count * 5 - p2Count * 1;
  const healthScore = Math.max(0, Math.min(100, rawScore));

  return {
    healthScore,
    methodology: `Indicador técnico interno (não oficial do Google): Base 100 - (15×P0) - (5×P1) - (1×P2) sobre ${pagesScanned} rotas públicas e ${redirects.length} redirects ativos (${SITE_CANONICAL_URL}).`,
    pagesScanned,
    p0Count,
    p1Count,
    p2Count,
    issues,
  };
}

export async function runAndPersistSeoAudit(actorEmail: string = 'system') {
  const summary = await evaluateSeoHealth();
  try {
    const audit = await prisma.seoAudit.create({
      data: {
        healthScore: summary.healthScore,
        pagesScanned: summary.pagesScanned,
        p0Count: summary.p0Count,
        p1Count: summary.p1Count,
        p2Count: summary.p2Count,
        summaryJson: { methodology: summary.methodology },
        createdBy: actorEmail,
        issues: {
          create: summary.issues.slice(0, 100).map((issue) => ({
            url: issue.url,
            issueType: issue.issueType,
            severity: issue.severity,
            evidence: issue.evidence,
            recommendation: issue.recommendation,
            status: 'OPEN',
          })),
        },
      },
      include: { issues: true },
    });
    return { ...summary, id: audit.id, createdAt: audit.createdAt };
  } catch {
    return summary;
  }
}

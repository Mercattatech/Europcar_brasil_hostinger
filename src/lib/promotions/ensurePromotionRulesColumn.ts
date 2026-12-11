import prisma from '@/lib/prisma';

let promotionRulesColumnEnsured = false;
let promotionRulesColumnPromise: Promise<void> | null = null;

/**
 * Garante de forma idempotente que a coluna "rules_json" exista na tabela Promotion.
 */
export async function ensurePromotionRulesColumn(): Promise<void> {
  if (promotionRulesColumnEnsured) return;
  if (promotionRulesColumnPromise) return promotionRulesColumnPromise;

  promotionRulesColumnPromise = (async () => {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Promotion" ADD COLUMN IF NOT EXISTS "rules_json" JSONB`
    );
    promotionRulesColumnEnsured = true;
  })()
    .catch((err: any) => {
      console.warn('[ensurePromotionRulesColumn] Aviso ao garantir coluna rules_json:', err?.message);
    })
    .finally(() => {
      promotionRulesColumnPromise = null;
    });

  return promotionRulesColumnPromise;
}

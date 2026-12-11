# =============================================================================
# Stage 1 — Dependências
# =============================================================================
FROM node:22-alpine AS deps

RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

# Copia manifests de pacotes
COPY package.json package-lock.json* ./
COPY prisma ./prisma/

# Configura npm para ser resiliente a quedas de rede temporárias (ECONNRESET)
# --fetch-retries: tenta até 5x antes de desistir
# --fetch-retry-mintimeout / --fetch-retry-maxtimeout: aguarda mais entre tentativas
# --fetch-timeout: tempo máximo por requisição individual (5 min)
RUN npm config set fetch-retry-mintimeout 20000 && \
    npm config set fetch-retry-maxtimeout 120000 && \
    npm config set fetch-retries 5 && \
    npm config set fetch-timeout 300000 && \
    npm ci --no-audit

# =============================================================================
# Stage 2 — Build
# =============================================================================
FROM deps AS builder

WORKDIR /app

# Copia código-fonte (node_modules e prisma client já estão presentes de deps)
COPY . .

# Variáveis de build necessárias (valores reais são injetados em runtime pelo Coolify)
ARG NEXTAUTH_URL
ARG NEXTAUTH_SECRET

ENV NEXTAUTH_URL=$NEXTAUTH_URL \
    NEXTAUTH_SECRET=$NEXTAUTH_SECRET \
    NEXT_TELEMETRY_DISABLED=1

# DATABASE_URL fictício para o build — Prisma precisa da variável para compilar,
# mas NÃO acessa o banco durante o build. A URL real é injetada em runtime.
ENV DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder"

# NÃO rodar prisma db push aqui! Migrações devem ser feitas manualmente ou
# via job separado no Coolify. Rodar no build é perigoso (--accept-data-loss)
# e requer acesso ao banco durante o build.

# Roda o build do Next.js (gera .next/standalone)
# NODE_OPTIONS limita o heap para 768MB para forçar GC precoce e caber na RAM da VPS com Supabase rodando junto.
RUN NODE_OPTIONS=--max-old-space-size=768 npm run build
# =============================================================================
# Stage 3 — Runner (imagem final leve)
# =============================================================================
FROM node:22-alpine AS runner

RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1

# Cria usuário não-root por segurança
RUN addgroup --system --gid 1001 nodejs && \
    adduser  --system --uid 1001 nextjs

# Copia apenas os artefatos necessários do stage de build
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Prisma schema (necessário em runtime para migrações/queries)
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma ./node_modules/@prisma

# Copia prisma CLI necessário para rodar migrate deploy no startup
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/prisma ./node_modules/prisma

USER nextjs


EXPOSE 3000

ENV PORT=3000 \
    HOSTNAME="0.0.0.0"

# Roda migrate deploy ao iniciar (|| true = não falha se já aplicado ou se houver erro)
# Usa caminho direto ao entrypoint do Prisma CLI — evita symlink .bin e camada extra de chown
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261110120000_add_sellers_payment_links/migration.sql 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261110150000_nullable_payment_link_seller/migration.sql 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261206180000_add_tracking_outbox_and_attribution/migration.sql 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261206200000_add_seo_geo_engine/migration.sql 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261207180000_ensure_xrs_config_columns/migration.sql 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261207190000_add_coupon_dual_scope_and_premium/migration.sql 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261210160000_add_xrs_net_commission_fields/migration.sql 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261210210000_add_reservation_events/migration.sql 2>&1 || true; node node_modules/prisma/build/index.js db execute --schema prisma/schema.prisma --file prisma/migrations/20261210223000_add_promotion_rules_json/migration.sql 2>&1 || true; node server.js"]

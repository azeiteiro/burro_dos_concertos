# ===== Stage 1: Builder =====
FROM node:24-slim AS builder

WORKDIR /app

# Install build dependencies (Debian-based)
RUN apt-get update -y && \
    apt-get install -y openssl && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy dependency files (root and workspace)
COPY package.json pnpm-lock.yaml tsconfig.json pnpm-workspace.yaml prisma7.config.ts ./
COPY prisma ./prisma

# Copy web app files
COPY web/package.json web/tsconfig.json web/tsconfig.node.json web/vite.config.ts ./web/
COPY web/src ./web/src
COPY web/index.html ./web/
# Copy public directory (may be empty, .gitkeep ensures it exists)
COPY web/public ./web/public

# Install ALL dependencies (needed for build)
RUN pnpm install --frozen-lockfile

# Build Mini App with production API URL
ARG VITE_API_URL
ENV VITE_API_URL=${VITE_API_URL}
RUN cd web && pnpm run build

# Copy source and build bot
COPY src ./src
RUN pnpm build

# ===== Stage 2: Production (Alpine) =====
FROM node:24-alpine AS production

WORKDIR /app

# Install runtime dependencies (Alpine uses apk)
RUN apk add --no-cache openssl

# Enable corepack for pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Set NODE_ENV before install to skip husky in prepare script
ENV NODE_ENV=production

# Copy package files. prisma7.config.ts and prisma/ are kept for the release command
# (`prisma7 migrate deploy`); the app itself uses the Prisma 8 client (src/prisma).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma7.config.ts ./
COPY prisma ./prisma

# Prisma 8 CLI (`prisma db update`) reads prisma.config.ts and the emitted contract
COPY prisma.config.ts ./
COPY src/prisma/contract.json src/prisma/contract.d.ts ./src/prisma/

# Fetch, install and delete the pnpm store in ONE layer.
# A rm in a later layer does not shrink the image, so the store must never be
# written into a layer of its own.
RUN pnpm fetch --prod \
 && pnpm install --prod --frozen-lockfile --offline \
 && rm -rf \
    /root/.local/share/pnpm \
    /root/.npm \
    /root/.cache \
    /tmp/* \
    /app/.pnpm-store \
    /root/.cache/node/corepack

# Copy built application from builder
COPY --from=builder /app/dist ./dist

# Copy built Mini App from builder
COPY --from=builder /app/web/dist ./web/dist

# Remove pnpm itself (tiny, kept last)
RUN rm -f "$(which pnpm)"

CMD ["node", "dist/bot.js"]
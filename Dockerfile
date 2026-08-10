# Build control-service (Next.js) from the monorepo.
# control-service imports control-plane/provisioner + control-plane/onboarding (build)
# and uses client-kit/ (runtime) — so the build context must be the repo root.
FROM node:20-slim

# `zip` is used at runtime by kit-builder (buildKitZip → execFileSync('zip')).
RUN apt-get update && apt-get install -y --no-install-recommends zip ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY control-plane ./control-plane
COPY client-kit ./client-kit

WORKDIR /app/control-plane/control-service
RUN npm ci && npm run build

ENV NODE_ENV=production
# Railway injects PORT; `next start` respects it.
CMD ["npm", "run", "start"]

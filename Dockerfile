# Build do control-service (Next.js) a partir do monorepo.
# O control-service importa control-plane/provisioner + control-plane/onboarding (build)
# e usa client-kit/ (runtime) — por isso o build context precisa ser a raiz do repo.
FROM node:20-slim

# `zip` é usado em runtime pelo kit-builder (buildKitZip → execFileSync('zip')).
RUN apt-get update && apt-get install -y --no-install-recommends zip ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY control-plane ./control-plane
COPY client-kit ./client-kit

WORKDIR /app/control-plane/control-service
RUN npm ci && npm run build

ENV NODE_ENV=production
# Railway injeta PORT; `next start` respeita.
CMD ["npm", "run", "start"]

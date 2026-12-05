# ---------- stage 1: build the static bundle ----------
FROM node:22-alpine AS build

WORKDIR /app

# Copy manifests first so `npm ci` stays cached while only source changes.
COPY package*.json ./
# `npm ci`, not `npm install`: the build follows package-lock.json exactly,
# so the image built today and the one built next month run the same code.
RUN npm ci --no-audit --no-fund

COPY . .

# Inside the container the app talks to LM Studio through nginx on the same
# origin, so the browser never needs CORS. Override at build time if needed:
#   docker build --build-arg DEFAULT_BASE_URL=http://localhost:1234/v1 .
ARG DEFAULT_BASE_URL=/lmstudio/v1
ENV VITE_DEFAULT_BASE_URL=$DEFAULT_BASE_URL

RUN npm run build

# ---------- stage 2: serve ----------
FROM nginx:1.27-alpine AS runtime

# Host where LM Studio is reachable from inside the container.
# host.docker.internal works on Docker Desktop (Windows/macOS) and on Linux
# via the host-gateway mapping in docker-compose.yml.
ENV LMSTUDIO_HOST=host.docker.internal
ENV LMSTUDIO_PORT=1234

COPY --from=build /app/dist /usr/share/nginx/html
# Files in this directory are envsubst-templated by the nginx entrypoint,
# which is how LMSTUDIO_HOST/PORT get injected at container start.
COPY nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

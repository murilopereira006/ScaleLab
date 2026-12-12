# syntax=docker/dockerfile:1

# ScaleLab is a static web application: the first stage builds it, the second one only serves the
# result. The image that runs holds a web server and the built files, no Node, no Bun, no source,
# and it runs as a user that is not root.

# ---- build ---------------------------------------------------------------------------------------
FROM oven/bun:1.4.5-alpine AS build
WORKDIR /app

COPY . .
RUN bun install --frozen-lockfile
RUN bun run build
RUN mkdir -p /out && bun scripts/render-nginx-conf.mjs docker/nginx.conf.template /out/default.conf

# ---- run -----------------------------------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:1.28-alpine AS run

COPY --from=build /out/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

# The server of this image listens on 8080 and runs as the user `nginx` (not root).
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

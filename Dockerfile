# CEJJAS Monitor — All-in-One Multi-Stage Dockerfile (React UI + Go/PocketBase Backend + Probe Engine)

# Stage 1: Build React / Vite production bundle
FROM node:20-alpine AS frontend-build
WORKDIR /ui

COPY application/package.json application/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY application/ ./
RUN npm run build

# Stage 2: Build Go backend & probe engine binaries
FROM golang:alpine AS backend-build
ARG INCLUDE_NUCLEI=false
ENV GOTOOLCHAIN=auto \
    GOPROXY=https://proxy.golang.org,https://goproxy.io,direct
WORKDIR /src

RUN apk add --no-cache git ca-certificates

COPY server/core_backend-server/go.mod server/core_backend-server/go.sum ./
RUN go mod download

COPY server/core_backend-server/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /cejjas ./cmd/cejjas

WORKDIR /engine-src
COPY server/service-operation/go.mod server/service-operation/go.sum ./
RUN go mod download

COPY server/service-operation/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /cejjas-engine .

# Optional Nuclei build
RUN mkdir -p /opt/optional-bin && \
    if [ "$INCLUDE_NUCLEI" = "true" ]; then \
      CGO_ENABLED=0 GOOS=linux GOBIN=/opt/optional-bin go install github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest; \
    fi

# Stage 3: Minimal production runtime image (includes Nmap + Probe Engine for single-container hosting)
FROM alpine:3.20
LABEL org.opencontainers.image.title="CEJJAS Monitor" \
      org.opencontainers.image.description="All-in-one IT infrastructure monitoring, Direct Tools (Nmap/Nuclei/Prometheus) & AI Copilot platform"

RUN apk add --no-cache ca-certificates iputils tzdata wget nmap nmap-scripts
WORKDIR /app

COPY --from=backend-build /cejjas /app/cejjas
COPY --from=backend-build /cejjas-engine /app/cejjas-engine
COPY --from=backend-build /opt/optional-bin/ /usr/local/bin/
COPY --from=frontend-build /ui/dist /app/pb_public
RUN mkdir -p /mnt/pb_data && \
    printf '%s\n' \
      '#!/bin/sh' \
      'set -eu' \
      'APP_PORT="${PORT:-8090}"' \
      'DATA_DIR="${PB_DATA_DIR:-/mnt/pb_data}"' \
      'mkdir -p "$DATA_DIR"' \
      'export PB_PUBLIC_DIR="${PB_PUBLIC_DIR:-/app/pb_public}"' \
      'export PB_DATA_DIR="$DATA_DIR"' \
      'export PB_HTTP_ADDR="0.0.0.0:${APP_PORT}"' \
      'export CEJJAS_ENGINE_URL="http://127.0.0.1:8091"' \
      'PORT=8091 BIND_ADDR=127.0.0.1 POCKETBASE_ENABLED=true POCKETBASE_URL="http://127.0.0.1:${APP_PORT}" ENABLE_LOGGING=true /app/cejjas-engine &' \
      'ENGINE_PID=$!' \
      '/app/cejjas serve --http="0.0.0.0:${APP_PORT}" --dir="$DATA_DIR" &' \
      'BACKEND_PID=$!' \
      'trap "kill $ENGINE_PID $BACKEND_PID 2>/dev/null || true" TERM INT' \
      'wait "$BACKEND_PID"' \
      > /app/start.sh && \
    chmod +x /app/start.sh

ENV PB_PUBLIC_DIR=/app/pb_public \
    PB_DATA_DIR=/mnt/pb_data

EXPOSE 8090

HEALTHCHECK --interval=20s --timeout=5s --start-period=20s --retries=3 \
  CMD sh -c 'wget -qO- "http://127.0.0.1:${PORT:-8090}/api/cejjas/health" >/dev/null 2>&1 || exit 1'

CMD ["/app/start.sh"]

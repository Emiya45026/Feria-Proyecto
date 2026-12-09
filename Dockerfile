# CEJJAS Monitor — All-in-One Multi-Stage Dockerfile (React UI + Go/PocketBase Backend)
# Eliminates manual `npm run build` on host machines across Windows, Kali Linux, and Linux servers.

# Stage 1: Build React / Vite production bundle
FROM node:20-alpine AS frontend-build
WORKDIR /ui

COPY application/package.json application/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY application/ ./
RUN npm run build

# Stage 2: Build Go / PocketBase backend binary (golang:alpine ships Go 1.27+ with compact footprint)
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

# Optional Nuclei build (enable with: docker compose build --build-arg INCLUDE_NUCLEI=true)
RUN mkdir -p /opt/optional-bin && \
    if [ "$INCLUDE_NUCLEI" = "true" ]; then \
      CGO_ENABLED=0 GOOS=linux GOBIN=/opt/optional-bin go install github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest; \
    fi

# Stage 3: Minimal production runtime image (includes Nmap for out-of-the-box direct port inventory)
FROM alpine:3.20
LABEL org.opencontainers.image.title="CEJJAS Monitor" \
      org.opencontainers.image.description="All-in-one IT infrastructure monitoring, Direct Tools (Nmap/Nuclei/Prometheus) & AI Copilot platform"

RUN apk add --no-cache ca-certificates iputils tzdata wget nmap nmap-scripts
WORKDIR /app

COPY --from=backend-build /cejjas /app/cejjas
COPY --from=backend-build /opt/optional-bin/ /usr/local/bin/
COPY --from=frontend-build /ui/dist /app/pb_public
RUN mkdir -p /mnt/pb_data

ENV PB_PUBLIC_DIR=/app/pb_public \
    PB_DATA_DIR=/mnt/pb_data \
    PB_HTTP_ADDR=0.0.0.0:8090

EXPOSE 8090

HEALTHCHECK --interval=20s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8090/api/cejjas/health >/dev/null 2>&1 || exit 1

CMD ["/app/cejjas", "serve", "--http=0.0.0.0:8090", "--dir=/mnt/pb_data"]

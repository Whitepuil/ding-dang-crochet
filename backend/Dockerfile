# Stage 1: Build static Go binary
FROM golang:1.26-alpine AS builder

WORKDIR /src

COPY go.mod go.sum ./
COPY cmd ./cmd
COPY internal ./internal

# Resolve dependencies (with BuildKit cache) and build a stripped, static Linux binary
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    mkdir -p /out/uploads && \
    GOPROXY=https://proxy.golang.org,direct go mod tidy && \
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/api

# Stage 2: Minimal distroless runtime (no shell, non-root user)
FROM gcr.io/distroless/static-debian12:nonroot

WORKDIR /app
COPY --from=builder /out/server /app/server
COPY --from=builder --chown=65532:65532 /out/uploads /data/uploads

USER nonroot:nonroot
EXPOSE 8080

ENTRYPOINT ["/app/server"]

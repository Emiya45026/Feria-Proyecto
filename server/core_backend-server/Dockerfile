FROM golang:alpine AS build
WORKDIR /app

RUN apk add --no-cache git ca-certificates

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /cejjas ./cmd/cejjas

FROM alpine:3.20
RUN apk add --no-cache ca-certificates iputils tzdata
WORKDIR /app

COPY --from=build /cejjas /app/cejjas
RUN mkdir -p /mnt/pb_data

EXPOSE 8090
CMD ["/app/cejjas", "serve", "--http=0.0.0.0:8090", "--dir=/mnt/pb_data"]

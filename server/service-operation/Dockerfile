FROM golang:alpine AS build
WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /cejjas-engine .

FROM alpine:3.20
RUN apk add --no-cache ca-certificates iputils tzdata
WORKDIR /app

COPY --from=build /cejjas-engine /app/cejjas-engine

EXPOSE 8091
CMD ["/app/cejjas-engine"]

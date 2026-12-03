package handlers

import (
	"bytes"
	"io"
)

func bodyReader(data []byte) io.ReadCloser {
	return io.NopCloser(bytes.NewReader(data))
}

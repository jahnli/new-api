package middleware

import (
	"io"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/gin-gonic/gin"
)

// TrackRequestSize runs before decompression and relay rewrites. Each Responses
// WebSocket turn enters as a POST containing the original client message.
func TrackRequestSize(c *gin.Context) {
	req := c.Request
	if req.Method != http.MethodGet && req.Body != nil {
		if req.ContentLength >= 0 {
			common.SetContextKey(c, constant.ContextKeyRequestSize, req.ContentLength)
		} else {
			req.Body = &requestSizeReader{ReadCloser: req.Body, ctx: c}
		}
	}
	c.Next()
}

type requestSizeReader struct {
	io.ReadCloser
	ctx  *gin.Context
	size int64
}

func (r *requestSizeReader) Read(p []byte) (int, error) {
	n, err := r.ReadCloser.Read(p)
	r.size += int64(n)
	// An interrupted upload without Content-Length has no known total size.
	if err == io.EOF {
		common.SetContextKey(r.ctx, constant.ContextKeyRequestSize, r.size)
	}
	return n, err
}

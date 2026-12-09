package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
)

const maxUploadBytes = 5 << 20 // 5MB per image

var allowedImageMIME = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
	"image/gif":  ".gif",
}

type UploadHandler struct {
	UploadDir string
}

// UploadImage validates real file content (magic bytes), stores with a random filename,
// and returns the relative /api/uploads/<name> URL.
func (h *UploadHandler) UploadImage(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxUploadBytes+1024)

	fileHeader, err := c.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng chọn tệp ảnh hợp lệ (tối đa 5MB)"})
		return
	}
	if fileHeader.Size > maxUploadBytes {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "Ảnh vượt quá dung lượng tối đa 5MB"})
		return
	}

	src, err := fileHeader.Open()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể đọc tệp ảnh"})
		return
	}
	defer src.Close()

	// Sniff first 512 bytes for real MIME type (prevents disguised executables/SVG XSS)
	sniffBuf := make([]byte, 512)
	n, err := src.Read(sniffBuf)
	if err != nil && err != io.EOF {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể kiểm tra định dạng ảnh"})
		return
	}
	detectedMIME := http.DetectContentType(sniffBuf[:n])
	ext, ok := allowedImageMIME[detectedMIME]
	if !ok {
		c.JSON(http.StatusUnsupportedMediaType, gin.H{"error": "Chỉ hỗ trợ ảnh định dạng JPG, PNG, WEBP hoặc GIF"})
		return
	}

	if err := os.MkdirAll(h.UploadDir, 0o755); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể chuẩn bị thư mục lưu ảnh"})
		return
	}

	randBytes := make([]byte, 16)
	if _, err := rand.Read(randBytes); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo tên tệp"})
		return
	}
	filename := hex.EncodeToString(randBytes) + ext
	destPath := filepath.Join(h.UploadDir, filename)

	dst, err := os.OpenFile(destPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể lưu ảnh lên máy chủ"})
		return
	}
	defer dst.Close()

	if _, err := dst.Write(sniffBuf[:n]); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Lỗi ghi dữ liệu ảnh"})
		return
	}
	if _, err := io.Copy(dst, src); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Lỗi lưu dữ liệu ảnh"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"url":      "/api/uploads/" + filename,
		"filename": filename,
	})
}

func (h *UploadHandler) ServeImage(c *gin.Context) {
	name := filepath.Base(c.Param("filename"))
	if name == "." || name == "/" || strings.Contains(name, "..") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid filename"})
		return
	}
	fullPath := filepath.Join(h.UploadDir, name)
	if _, err := os.Stat(fullPath); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "image not found"})
		return
	}
	c.Header("Cache-Control", "public, max-age=31536000, immutable")
	c.File(fullPath)
}

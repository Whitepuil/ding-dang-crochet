package mailer

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"log"
	"mime"
	"net/smtp"
	"strings"
	"time"
)

type Mailer struct {
	Host string
	Port string
	User string
	Pass string
	From string
}

func (m *Mailer) Enabled() bool {
	return strings.TrimSpace(m.User) != "" && strings.TrimSpace(m.Pass) != ""
}

func encodeBase64Lines(input string) string {
	encoded := base64.StdEncoding.EncodeToString([]byte(input))
	var b strings.Builder
	for i := 0; i < len(encoded); i += 76 {
		end := i + 76
		if end > len(encoded) {
			end = len(encoded)
		}
		b.WriteString(encoded[i:end])
		b.WriteString("\r\n")
	}
	return b.String()
}

func (m *Mailer) SendHTML(to, subject, htmlBody string) error {
	plainBody := stripTags(htmlBody)
	if !m.Enabled() {
		log.Printf("[MAILER DEV LOG] To=%s | Subject=%s | Body=%s", to, subject, plainBody)
		return nil
	}

	from := m.From
	if from == "" {
		from = m.User
	}

	bBytes := make([]byte, 12)
	_, _ = rand.Read(bBytes)
	boundary := "ddc_" + hex.EncodeToString(bBytes)

	encodedSubject := mime.BEncoding.Encode("utf-8", subject)
	headers := []string{
		fmt.Sprintf("From: Ding Dang Crochet <%s>", from),
		fmt.Sprintf("To: %s", to),
		fmt.Sprintf("Subject: %s", encodedSubject),
		fmt.Sprintf("Date: %s", time.Now().UTC().Format(time.RFC1123Z)),
		"MIME-Version: 1.0",
		fmt.Sprintf(`Content-Type: multipart/alternative; boundary="%s"`, boundary),
	}

	var msg strings.Builder
	msg.WriteString(strings.Join(headers, "\r\n"))
	msg.WriteString("\r\n\r\n")

	// Plain-text fallback part (improves Gmail Inbox deliverability)
	msg.WriteString("--" + boundary + "\r\n")
	msg.WriteString("Content-Type: text/plain; charset=UTF-8\r\n")
	msg.WriteString("Content-Transfer-Encoding: base64\r\n\r\n")
	msg.WriteString(encodeBase64Lines(plainBody))
	msg.WriteString("\r\n")

	// HTML part
	msg.WriteString("--" + boundary + "\r\n")
	msg.WriteString("Content-Type: text/html; charset=UTF-8\r\n")
	msg.WriteString("Content-Transfer-Encoding: base64\r\n\r\n")
	msg.WriteString(encodeBase64Lines(htmlBody))
	msg.WriteString("\r\n--" + boundary + "--\r\n")

	auth := smtp.PlainAuth("", m.User, m.Pass, m.Host)
	addr := fmt.Sprintf("%s:%s", m.Host, m.Port)
	if err := smtp.SendMail(addr, auth, from, []string{to}, []byte(msg.String())); err != nil {
		return fmt.Errorf("smtp send failed: %w", err)
	}
	log.Printf("[MAILER] Sent email successfully to=%s subject=%q", to, subject)
	return nil
}

func (m *Mailer) SendGoogleVerification(to, fullName, verifyLink string) error {
	subject := "Xác nhận đăng ký tài khoản Ding Dang Crochet"
	body := fmt.Sprintf(`
	<div style="background:#f6f1eb;padding:32px 16px;font-family:Segoe UI,Arial,sans-serif;color:#2e1502;">
		<div style="max-width:520px;margin:0 auto;padding:28px 26px;background:#ffffff;border:1px solid #e6dacb;border-radius:14px;">
			<h2 style="margin:0 0 14px;color:#8b3a0e;font-size:20px;">Ding Dang Crochet — Xác nhận đăng ký</h2>
			<p style="margin:0 0 10px;line-height:1.6;">Xin chào <strong>%s</strong>,</p>
			<p style="margin:0 0 18px;line-height:1.6;">Bạn vừa yêu cầu đăng ký tài khoản bằng Google tại <strong>Ding Dang Crochet</strong>. Vui lòng bấm nút bên dưới để đồng ý xác nhận và đăng nhập vào cửa hàng:</p>
			<p style="text-align:center;margin:24px 0;">
				<a href="%s" style="display:inline-block;padding:13px 28px;background:#8b3a0e;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;">
					Xác nhận &amp; Vào Shop
				</a>
			</p>
			<p style="margin:18px 0 0;font-size:13px;color:#6f6259;line-height:1.5;">Liên kết này có hiệu lực trong <strong>15 phút</strong>. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.</p>
		</div>
	</div>`, fullName, verifyLink)
	return m.SendHTML(to, subject, body)
}

func (m *Mailer) SendPasswordResetOTP(to, fullName, otp string) error {
	subject := "Mã OTP đặt lại mật khẩu — Ding Dang Crochet"
	body := fmt.Sprintf(`
	<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#faf6f0;border:1px solid #d9c3a5;border-radius:16px;color:#2e1502;">
		<h2 style="margin:0 0 12px;color:#944520;">Xin chào %s,</h2>
		<p>Mã OTP đặt lại mật khẩu của bạn tại <strong>Ding Dang Crochet</strong> là:</p>
		<div style="text-align:center;margin:20px 0;padding:14px;background:#ffffff;border:1.5px dashed #944520;border-radius:12px;font-size:30px;font-weight:800;letter-spacing:8px;color:#944520;">
			%s
		</div>
		<p style="font-size:13px;color:#5c4635;">Mã có hiệu lực trong <strong>5 phút</strong> (tối đa 5 lần nhập sai). Tuyệt đối không chia sẻ mã này cho bất kỳ ai.</p>
	</div>`, fullName, otp)
	return m.SendHTML(to, subject, body)
}

func stripTags(s string) string {
	var b strings.Builder
	inTag := false
	for _, r := range s {
		if r == '<' {
			inTag = true
			continue
		}
		if r == '>' {
			inTag = false
			b.WriteRune(' ')
			continue
		}
		if !inTag {
			b.WriteRune(r)
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

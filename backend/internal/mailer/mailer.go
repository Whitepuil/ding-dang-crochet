package mailer

import (
	"crypto/rand"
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

func (m *Mailer) SendHTML(to, subject, htmlBody string) error {
	if !m.Enabled() {
		log.Printf("[MAILER DEV LOG] To=%s | Subject=%s | Body=%s", to, subject, stripTags(htmlBody))
		return nil
	}

	from := m.From
	if from == "" {
		from = m.User
	}

	msgIDBytes := make([]byte, 8)
	_, _ = rand.Read(msgIDBytes)
	msgID := fmt.Sprintf("<%s.%d@dingdangcrochet.netlify.app>", hex.EncodeToString(msgIDBytes), time.Now().Unix())

	encodedSubject := mime.BEncoding.Encode("utf-8", subject)
	headers := []string{
		fmt.Sprintf("From: Ding Dang Crochet <%s>", from),
		fmt.Sprintf("To: %s", to),
		fmt.Sprintf("Subject: %s", encodedSubject),
		fmt.Sprintf("Date: %s", time.Now().UTC().Format(time.RFC1123Z)),
		fmt.Sprintf("Message-ID: %s", msgID),
		"MIME-Version: 1.0",
		"Content-Type: text/html; charset=UTF-8",
	}
	msg := strings.Join(headers, "\r\n") + "\r\n\r\n" + htmlBody

	auth := smtp.PlainAuth("", m.User, m.Pass, m.Host)
	addr := fmt.Sprintf("%s:%s", m.Host, m.Port)
	if err := smtp.SendMail(addr, auth, from, []string{to}, []byte(msg)); err != nil {
		return fmt.Errorf("smtp send failed: %w", err)
	}
	return nil
}

func (m *Mailer) SendGoogleVerification(to, fullName, verifyLink string) error {
	subject := "Xác nhận tài khoản Google — Ding Dang Crochet"
	body := fmt.Sprintf(`
	<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#faf6f0;border:1px solid #d9c3a5;border-radius:16px;color:#2e1502;">
		<h2 style="margin:0 0 12px;color:#944520;">Xin chào %s,</h2>
		<p>Cảm ơn bạn đã đăng ký tài khoản tại <strong>Ding Dang Crochet</strong> bằng Google.</p>
		<p>Vui lòng bấm vào nút bên dưới để xác nhận email và vào thẳng cửa hàng (liên kết có hiệu lực trong <strong>15 phút</strong>):</p>
		<p style="text-align:center;margin:24px 0;">
			<a href="%s" style="display:inline-block;padding:12px 28px;background:#944520;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;">
				Xác nhận &amp; Vào Shop
			</a>
		</p>
		<p style="font-size:12px;color:#6f6259;">Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.</p>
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

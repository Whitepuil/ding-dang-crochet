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

func formatVND(amount int64) string {
	s := fmt.Sprintf("%d", amount)
	var out []byte
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, '.')
		}
		out = append(out, byte(c))
	}
	return string(out) + " đ"
}

func orderStatusLabelVN(status string) string {
	switch status {
	case "pending":
		return "Chờ xác nhận"
	case "confirmed":
		return "Đã xác nhận"
	case "shipped":
		return "Đang giao hàng"
	case "cancelled":
		return "Đã hủy"
	default:
		return status
	}
}

type OrderEmailItem struct {
	ProductName  string
	Quantity     int
	UnitPriceVND int64
}

func (m *Mailer) SendOrderConfirmation(to, fullName string, orderID int64, paymentCode, paymentMethod, shippingAddress, phone string, totalVND int64, items []OrderEmailItem, bankID, accountNo, accountName string) error {
	subject := fmt.Sprintf("Xác nhận đơn hàng #%d (%s) — Ding Dang Crochet", orderID, paymentCode)
	var rows strings.Builder
	for _, it := range items {
		rows.WriteString(fmt.Sprintf(
			`<tr><td style="padding:8px 0;border-bottom:1px solid #efe4d6;">%s</td><td style="padding:8px 0;border-bottom:1px solid #efe4d6;text-align:center;">x%d</td><td style="padding:8px 0;border-bottom:1px solid #efe4d6;text-align:right;font-weight:700;">%s</td></tr>`,
			it.ProductName, it.Quantity, formatVND(it.UnitPriceVND*int64(it.Quantity)),
		))
	}

	payBlock := `<p style="margin:14px 0 0;font-size:14px;">Hình thức thanh toán: <strong>Thanh toán khi nhận hàng (COD)</strong>.</p>`
	if paymentMethod == "vietqr" && bankID != "" && accountNo != "" {
		payBlock = fmt.Sprintf(`
		<div style="margin:18px 0;padding:14px 16px;background:#faf4eb;border:1.5px dashed #944520;border-radius:12px;">
			<p style="margin:0 0 8px;font-weight:700;color:#8b3a0e;">Thông tin chuyển khoản VietQR</p>
			<p style="margin:4px 0;font-size:13px;">Ngân hàng: <strong>%s</strong></p>
			<p style="margin:4px 0;font-size:13px;">Số tài khoản: <strong>%s</strong></p>
			<p style="margin:4px 0;font-size:13px;">Chủ tài khoản: <strong>%s</strong></p>
			<p style="margin:4px 0;font-size:13px;">Số tiền: <strong>%s</strong></p>
			<p style="margin:4px 0;font-size:13px;">Nội dung chuyển khoản: <strong style="color:#944520;">%s</strong></p>
		</div>`, bankID, accountNo, accountName, formatVND(totalVND), paymentCode)
	}

	body := fmt.Sprintf(`
	<div style="background:#f6f1eb;padding:28px 16px;font-family:Segoe UI,Arial,sans-serif;color:#2e1502;">
		<div style="max-width:560px;margin:0 auto;padding:26px;background:#ffffff;border:1px solid #e6dacb;border-radius:14px;">
			<h2 style="margin:0 0 12px;color:#8b3a0e;font-size:20px;">Cảm ơn bạn đã đặt hàng tại Ding Dang Crochet!</h2>
			<p style="margin:0 0 14px;line-height:1.6;">Xin chào <strong>%s</strong>, đơn hàng <strong>#%d</strong> (mã <strong>%s</strong>) của bạn đã được ghi nhận.</p>
			<table style="width:100%%;border-collapse:collapse;font-size:14px;margin:12px 0;">
				<thead>
					<tr style="border-bottom:2px solid #d9c3a5;color:#6f6259;">
						<th style="text-align:left;padding-bottom:8px;">Sản phẩm</th>
						<th style="text-align:center;padding-bottom:8px;">SL</th>
						<th style="text-align:right;padding-bottom:8px;">Thành tiền</th>
					</tr>
				</thead>
				<tbody>%s</tbody>
			</table>
			<p style="text-align:right;font-size:16px;margin:12px 0;">Tổng cộng: <strong style="color:#8b3a0e;">%s</strong></p>
			<p style="margin:10px 0 4px;font-size:13px;color:#5c4635;"><strong>Địa chỉ giao hàng:</strong> %s</p>
			<p style="margin:0 0 10px;font-size:13px;color:#5c4635;"><strong>Số điện thoại:</strong> %s</p>
			%s
		</div>
	</div>`, fullName, orderID, paymentCode, rows.String(), formatVND(totalVND), shippingAddress, phone, payBlock)
	return m.SendHTML(to, subject, body)
}

func (m *Mailer) SendNewOrderAdminAlert(to, customerName, customerEmail string, orderID int64, paymentCode, paymentMethod, shippingAddress, phone string, totalVND int64) error {
	subject := fmt.Sprintf("[Đơn mới #%d] %s — %s", orderID, paymentCode, formatVND(totalVND))
	body := fmt.Sprintf(`
	<div style="background:#f6f1eb;padding:24px 16px;font-family:Segoe UI,Arial,sans-serif;color:#2e1502;">
		<div style="max-width:540px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e6dacb;border-radius:14px;">
			<h2 style="margin:0 0 12px;color:#8b3a0e;">Có đơn hàng mới trên Ding Dang Crochet!</h2>
			<p style="margin:4px 0;">Mã đơn: <strong>#%d (%s)</strong></p>
			<p style="margin:4px 0;">Khách hàng: <strong>%s</strong> (%s)</p>
			<p style="margin:4px 0;">SĐT: <strong>%s</strong></p>
			<p style="margin:4px 0;">Địa chỉ: %s</p>
			<p style="margin:4px 0;">Thanh toán: <strong>%s</strong></p>
			<p style="margin:10px 0 0;font-size:16px;">Tổng tiền: <strong style="color:#8b3a0e;">%s</strong></p>
		</div>
	</div>`, orderID, paymentCode, customerName, customerEmail, phone, shippingAddress, strings.ToUpper(paymentMethod), formatVND(totalVND))
	return m.SendHTML(to, subject, body)
}

func (m *Mailer) SendOrderStatusUpdate(to, fullName string, orderID int64, paymentCode, newStatus string) error {
	statusVN := orderStatusLabelVN(newStatus)
	subject := fmt.Sprintf("Cập nhật đơn hàng #%d: %s — Ding Dang Crochet", orderID, statusVN)
	body := fmt.Sprintf(`
	<div style="background:#f6f1eb;padding:24px 16px;font-family:Segoe UI,Arial,sans-serif;color:#2e1502;">
		<div style="max-width:520px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e6dacb;border-radius:14px;">
			<h2 style="margin:0 0 12px;color:#8b3a0e;">Cập nhật trạng thái đơn hàng #%d</h2>
			<p style="margin:0 0 12px;line-height:1.6;">Xin chào <strong>%s</strong>,</p>
			<p style="margin:0 0 12px;line-height:1.6;">Đơn hàng <strong>#%d (%s)</strong> của bạn vừa được cập nhật sang trạng thái:</p>
			<div style="text-align:center;margin:16px 0;padding:12px;background:#faf4eb;border:1.5px dashed #944520;border-radius:10px;font-size:18px;font-weight:700;color:#8b3a0e;">
				%s
			</div>
			<p style="margin:12px 0 0;font-size:13px;color:#6f6259;">Bạn có thể đăng nhập vào mục <strong>Tài khoản</strong> trên website để theo dõi chi tiết đơn hàng.</p>
		</div>
	</div>`, orderID, fullName, orderID, paymentCode, statusVN)
	return m.SendHTML(to, subject, body)
}

func (m *Mailer) SendOrderPaidConfirmation(to, fullName string, orderID int64, paymentCode string, amountVND int64) error {
	subject := fmt.Sprintf("Thanh toán thành công đơn #%d (%s) — Ding Dang Crochet", orderID, paymentCode)
	body := fmt.Sprintf(`
	<div style="background:#f6f1eb;padding:24px 16px;font-family:Segoe UI,Arial,sans-serif;color:#2e1502;">
		<div style="max-width:520px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e6dacb;border-radius:14px;">
			<h2 style="margin:0 0 12px;color:#1b6b3a;">Thanh toán VietQR thành công!</h2>
			<p style="margin:0 0 12px;line-height:1.6;">Xin chào <strong>%s</strong>,</p>
			<p style="margin:0 0 12px;line-height:1.6;">Ding Dang Crochet đã nhận được khoản thanh toán <strong>%s</strong> cho đơn hàng <strong>#%d (%s)</strong>.</p>
			<p style="margin:0;line-height:1.6;">Đơn hàng của bạn đã tự động chuyển sang trạng thái <strong>Đã xác nhận</strong> và sẽ sớm được chuẩn bị gói gửi đến bạn.</p>
		</div>
	</div>`, fullName, formatVND(amountVND), orderID, paymentCode)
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

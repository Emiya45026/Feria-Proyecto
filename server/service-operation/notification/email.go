package notification

import (
	"crypto/tls"
	"fmt"
	"net"
	"net/smtp"
	"strconv"
	"strings"
	"time"
)

// EmailService sends alert notifications via SMTP with HTML and plain-text parts.
type EmailService struct{}

func NewEmailService() *EmailService {
	return &EmailService{}
}

func (es *EmailService) SendNotification(config *AlertConfiguration, message string) error {
	if config.EmailAddress == "" || config.SMTPServer == "" || config.SMTPPort == "" {
		return fmt.Errorf("email configuration is incomplete")
	}

	port, err := strconv.Atoi(config.SMTPPort)
	if err != nil {
		return fmt.Errorf("invalid SMTP port: %w", err)
	}

	sev := severityOf(message)
	subject := createEmailSubject(config.EmailSenderName, sev)
	htmlBody := createHTMLEmailBody(message, sev)
	plainBody := createPlainEmailBody(message, sev)
	mimeMsg := createMIMEMessage(config.EmailSenderName, config.EmailAddress, subject, htmlBody, plainBody)

	if err := es.sendSMTPEmail(config.SMTPServer, port, config.EmailSenderName, config.EmailAddress, config.SMTPPassword, mimeMsg); err != nil {
		return fmt.Errorf("failed to send email: %w", err)
	}
	return nil
}

type emailStyle struct {
	label  string
	emoji  string
	bg     string
	border string
	text   string
}

var emailStyles = map[string]emailStyle{
	"critical":    {label: "CRITICAL", emoji: "🚨", bg: "#fee2e2", border: "#dc2626", text: "#991b1b"},
	"warning":     {label: "WARNING", emoji: "⚠️", bg: "#fef3c7", border: "#d97706", text: "#92400e"},
	"success":     {label: "RESOLVED", emoji: "✅", bg: "#dcfce7", border: "#16a34a", text: "#15803d"},
	"maintenance": {label: "MAINTENANCE", emoji: "🔧", bg: "#fed7aa", border: "#ea580c", text: "#c2410c"},
	"info":        {label: "INFO", emoji: "ℹ️", bg: "#dbeafe", border: "#2563eb", text: "#1d4ed8"},
}

func createEmailSubject(senderName, severity string) string {
	style := emailStyles[severity]
	prefix := "Service Alert"
	if senderName != "" {
		prefix = senderName + " - Service Alert"
	}
	return fmt.Sprintf("%s [%s] %s", style.emoji, style.label, prefix)
}

func createHTMLEmailBody(message, severity string) string {
	style := emailStyles[severity]
	formatted := strings.ReplaceAll(message, "\n", "<br>")
	formatted = strings.ReplaceAll(formatted, " - ", "<br>&nbsp;&nbsp;• ")
	for _, field := range []string{
		"Service:", "Status:", "Host:", "Type:", "Response time:",
		"Time:", "Domain:", "Days Remaining:", "Expiration Date:",
	} {
		formatted = strings.ReplaceAll(formatted, field, "<strong>"+field+"</strong>")
	}

	return fmt.Sprintf(`<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:20px;font-family:Arial,sans-serif;background-color:#f5f5f5;">
<div style="max-width:600px;margin:0 auto;background-color:white;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,0.1);">
  <div style="background-color:%s;color:%s;padding:20px;border-radius:8px 8px 0 0;border-left:4px solid %s;">
    <h2 style="margin:0;font-size:18px;">%s Alerta CEJJAS Monitor</h2>
  </div>
  <div style="padding:20px;">
    <div style="background-color:#f8f9fa;padding:15px;border-radius:6px;border-left:3px solid %s;">
      <p style="margin:0;font-size:14px;line-height:1.6;color:#333;">%s</p>
    </div>
    <div style="margin-top:20px;padding-top:15px;border-top:1px solid #e5e7eb;">
      <p style="margin:0;font-size:12px;color:#6b7280;text-align:center;">
        Notificación automática de CEJJAS Monitor — %s
      </p>
    </div>
  </div>
</div>
</body>
</html>`, style.bg, style.text, style.border, style.emoji, style.border, formatted, time.Now().Format("2006-01-02 15:04:05 MST"))
}

func createPlainEmailBody(message, severity string) string {
	style := emailStyles[severity]
	sep := strings.Repeat("=", 50)
	return fmt.Sprintf("%s\n%s %s — CEJJAS MONITOR\n%s\n\n%s\n\n%s\n%s\n",
		sep, style.emoji, style.label, sep, message, sep, time.Now().Format("2006-01-02 15:04:05 MST"))
}

func createMIMEMessage(fromName, toEmail, subject, htmlBody, plainBody string) string {
	boundary := fmt.Sprintf("boundary_%d", time.Now().UnixNano())
	return fmt.Sprintf(
		"From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=\"%s\"\r\n\r\n"+
			"--%s\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 7bit\r\n\r\n%s\r\n\r\n"+
			"--%s\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: 7bit\r\n\r\n%s\r\n\r\n--%s--\r\n",
		fromName, toEmail, subject, boundary, boundary, plainBody, boundary, htmlBody, boundary,
	)
}

func (es *EmailService) sendSMTPEmail(smtpServer string, port int, fromEmail, toEmail, password, message string) error {
	addr := net.JoinHostPort(smtpServer, strconv.Itoa(port))
	tlsConfig := &tls.Config{ServerName: smtpServer, InsecureSkipVerify: false}

	var client *smtp.Client
	var useSTARTTLS bool
	if port == 465 {
		conn, err := tls.Dial("tcp", addr, tlsConfig)
		if err != nil {
			return fmt.Errorf("failed to establish TLS connection: %w", err)
		}
		defer conn.Close()
		client, err = smtp.NewClient(conn, smtpServer)
		if err != nil {
			return fmt.Errorf("failed to create SMTP client: %w", err)
		}
	} else {
		var err error
		client, err = smtp.Dial(addr)
		if err != nil {
			return fmt.Errorf("failed to connect to SMTP server: %w", err)
		}
		useSTARTTLS = true
	}
	defer client.Close()

	if err := client.Hello(smtpServer); err != nil {
		return fmt.Errorf("EHLO failed: %w", err)
	}
	if useSTARTTLS {
		if ok, _ := client.Extension("STARTTLS"); ok {
			if err := client.StartTLS(tlsConfig); err != nil {
				return fmt.Errorf("STARTTLS failed: %w", err)
			}
		}
	}

	if ok, _ := client.Extension("AUTH"); ok {
		if password == "" {
			return fmt.Errorf("SMTP password is required for authentication")
		}
		if err := client.Auth(smtp.PlainAuth("", fromEmail, password, smtpServer)); err != nil {
			return fmt.Errorf("SMTP authentication failed: %w", err)
		}
	}

	if err := client.Mail(fromEmail); err != nil {
		return fmt.Errorf("failed to set sender: %w", err)
	}
	if err := client.Rcpt(toEmail); err != nil {
		return fmt.Errorf("failed to set recipient: %w", err)
	}
	w, err := client.Data()
	if err != nil {
		return fmt.Errorf("failed to initiate data transfer: %w", err)
	}
	if _, err := w.Write([]byte(message)); err != nil {
		return fmt.Errorf("failed to write message data: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("failed to close data writer: %w", err)
	}
	_ = client.Quit()
	return nil
}

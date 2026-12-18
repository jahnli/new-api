package service

import (
	"errors"
	"fmt"
	"net/mail"
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
)

type RequestNoticeOptions struct {
	TargetVendorName string
	RequestPath      string
	RelayFormat      string
	RequestSize      int64
}

// Use the incoming protocol, even when the gateway converted the request upstream.
func (options RequestNoticeOptions) currentProtocol() string {
	path, _, _ := strings.Cut(strings.TrimSpace(options.RequestPath), "?")
	switch strings.TrimSuffix(path, "/") {
	case "/v1/chat/completions", "/pg/chat/completions":
		return "OpenAI Chat Completions"
	case "/v1/completions":
		return "OpenAI Completions"
	case "/v1/responses", "/v1/responses/compact":
		return "OpenAI Responses"
	case "/v1/messages":
		return "Anthropic Messages"
	}
	if strings.HasPrefix(path, "/v1beta/models/") || strings.HasPrefix(path, "/v1/models/") {
		return "Google Gemini"
	}

	// Request messages store format IDs, while conversion logs store display names.
	switch strings.ToLower(strings.TrimSpace(options.RelayFormat)) {
	case "openai", "openai compatible":
		return "OpenAI Chat Completions"
	case "openai_responses", "openai_responses_compaction", "openai responses":
		return "OpenAI Responses"
	case "claude", "claude messages":
		return "Anthropic Messages"
	case "gemini", "google gemini":
		return "Google Gemini"
	default:
		return ""
	}
}

var (
	noticeClaudeModel = regexp.MustCompile(`^(?:(?:[a-z]+\.)?anthropic\.)?claude(?:[-_.\d]|$)`)
	noticeGPTModel    = regexp.MustCompile(`^gpt(?:[-_.\d]|$)`)
)

// A combined notice must have both mismatches. Match the same incoming
// client and requested model as the usage log, never the upstream mapping.
func combinedMismatchTarget(client, modelName, protocol string) (currentClient, targetClient, targetPath string) {
	if protocol == "" {
		return "", "", ""
	}
	app, _, _ := strings.Cut(client, "/")
	app = strings.ToLower(strings.TrimSpace(app))
	app = strings.ReplaceAll(strings.ReplaceAll(app, "_", "-"), " ", "-")
	model := strings.ToLower(strings.TrimSpace(modelName))
	model = model[strings.LastIndexByte(model, '/')+1:]
	switch app {
	case "claude-cli", "claude-code", "claudecode":
		if noticeGPTModel.MatchString(model) && protocol != "OpenAI Responses" {
			currentClient = "Claude Code"
			if app == "claude-cli" {
				currentClient = "Claude CLI"
			}
			return currentClient, "Codex", "/v1/responses"
		}
	case "codex", "codex-desktop", "codex-cli", "codex-cli-rs", "codex-vscode", "codex-sdk", "codex-sdk-ts":
		if noticeClaudeModel.MatchString(model) && protocol != "Anthropic Messages" {
			return "Codex", "Claude Code", "/v1/messages"
		}
	}
	return "", "", ""
}

func (preview *RequestNoticePreview) formatAdvice(text string, escape func(string) string) string {
	if preview.RecommendedClient == "" {
		return escape(text)
	}
	if link := preview.ClientLink; link != nil {
		if before, after, found := strings.Cut(text, link.Label); found {
			return "💡 " + escape(before) + "[" + escape(link.Label) + "](" + link.URL + ")" + escape(after)
		}
	}
	return "💡 " + escape(text)
}

// PrepareUserRequestNotice resolves the recipient's company for both preview and
// delivery. Missing company/platform assignments use email; broken configured
// platforms must be fixed rather than silently switching delivery channels.
func PrepareUserRequestNotice(user *model.User, preview *RequestNoticePreview) (NotificationMessage, error) {
	message := NotificationMessage{Channel: "email", Title: preview.Title, TitleTheme: preview.Template}
	recipient := strings.TrimSpace(user.Email)
	companyName := model.NormalizeCompany(user.Company)
	if companyName != "" {
		company, err := model.GetCompanyByName(companyName)
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return message, err
		}
		if err == nil {
			if company.Status != model.CompanyStatusEnabled {
				return message, common.NewMessage("The user's company is disabled")
			}
			if company.Platform == "" || company.Platform == model.CompanyPlatformNone {
				// No company platform: continue with the email fallback below.
			} else {
				config, err := company.GetConfig()
				if err != nil {
					return message, common.NewMessage("The company notification platform is not configured correctly")
				}
				configured := false
				switch company.Platform {
				case model.CompanyPlatformFeishu:
					configured = strings.TrimSpace(config.Feishu.AppID) != "" && strings.TrimSpace(config.Feishu.AppSecret) != ""
				case model.CompanyPlatformDingTalk:
					configured = strings.TrimSpace(config.DingTalk.ClientID) != "" && strings.TrimSpace(config.DingTalk.ClientSecret) != "" && config.DingTalk.AgentID > 0
				}
				if !configured {
					return message, common.NewMessage("The company notification platform is not configured correctly")
				}
				message.Channel, message.CompanyID = company.Platform, company.Id
				recipient = strings.TrimSpace(user.PlatformID(company.Platform))
				if !notificationPlatformIDPattern.MatchString(recipient) || strings.EqualFold(strings.TrimPrefix(recipient, "@"), "all") || recipient == "0" {
					return message, common.NewMessage("The user has no valid identity for the company platform")
				}
			}
		}
	}
	if message.Channel == "email" {
		address, err := mail.ParseAddress(recipient)
		if err != nil || address.Address != recipient || !strings.Contains(recipient, "@") || strings.ContainsAny(recipient, ";\r\n\x00") {
			return message, common.NewMessage("Invalid email address")
		}
		if common.SMTPServer == "" && common.SMTPAccount == "" {
			return message, common.NewMessage("SMTP is not configured")
		}
	}
	message.Recipients = []string{recipient}
	// Preview text and request metadata are plain text. Escape Markdown and HTML
	// delimiters before passing them to the shared platform/email renderers.
	escape := strings.NewReplacer("\\", "\\\\", "`", "\\`", "*", "\\*", "_", "\\_", "~", "\\~", "[", "\\[", "]", "\\]", "<", "&lt;", ">", "&gt;", "#", "\\#", "+", "\\+", "-", "\\-", "!", "\\!", "|", "\\|", ".", "\\.")
	var content strings.Builder
	heading := escape.Replace(preview.Content)
	if preview.RecommendedClient != "" {
		heading = "**" + heading + "**"
	}
	content.WriteString(heading)
	if preview.Subtitle != "" {
		content.WriteString("\n\n" + escape.Replace(preview.Subtitle))
	}
	for _, advice := range preview.Advice {
		content.WriteString("\n\n" + preview.formatAdvice(advice, escape.Replace))
	}
	for _, field := range preview.Fields {
		fmt.Fprintf(&content, "\n\n**%s**\n\n%s", escape.Replace(field.Label), escape.Replace(field.Value))
	}
	message.Content = content.String()
	if err := PrepareNotificationMessage(&message, 1, true); err != nil {
		return message, err
	}
	return message, nil
}

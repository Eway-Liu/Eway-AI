package service

import (
	"bytes"
	"fmt"
	"html/template"
	"net/url"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// EmailMessage contains plain text only; html/template escapes all dynamic data.
type EmailMessage struct {
	Title, Category, Intro, Label, Value, Detail, Notice string
	Action, ActionURL                                    string
	ActionPrimary                                        bool
}

var emailLayout = template.Must(template.New("email").Parse(`<!doctype html>
<html lang="{{.Language}}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>{{.Title}}</title>
<style>@media(prefers-color-scheme:dark){.mail-bg{background:#171c24!important}.mail-card{background:#1c212a!important;color:#edf2fa!important}.mail-soft{background:#262e3b!important}.mail-muted{color:#a4b1c3!important}.mail-title{color:#edf2fa!important}.mail-rule{border-color:#343e4e!important}.mail-link{color:#8aafff!important}.mail-button{background:#8aafff!important;color:#12264b!important}}@media(max-width:480px){.mail-pad{padding-left:22px!important;padding-right:22px!important}.mail-domain{display:none!important}}</style></head>
<body class="mail-bg" style="margin:0;padding:0;background:#f3f5f8;color:#172538;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC',Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table class="mail-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e7ebf1;border-radius:14px;border-spacing:0;color:#172538">
<tr><td class="mail-pad mail-rule" style="padding:25px 34px;border-bottom:1px solid #e7ebf1"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font-size:18px;font-weight:700">{{.SystemName}}</td><td class="mail-domain mail-muted" align="right" style="font-size:12px;color:#627084">{{.Domain}}</td></tr></table></td></tr>
<tr><td class="mail-pad" style="padding:32px 34px 24px;overflow-wrap:anywhere;word-break:break-word">
<div class="mail-link" style="font-size:12px;font-weight:600;color:#285ed6;letter-spacing:1px;margin-bottom:12px">{{.Category}}</div>
<h1 class="mail-title" style="font-size:25px;line-height:1.4;color:#172538;margin:0 0 16px">{{.Title}}</h1>
{{if .Intro}}<p class="mail-muted" style="font-size:15px;line-height:1.9;color:#627084;margin:0 0 20px">{{range .IntroLines}}{{.}}<br>{{end}}</p>{{end}}
{{if and .ActionPrimary .ActionURL}}<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:24px 0"><tr><td class="mail-button" align="center" bgcolor="#285ed6" style="background:#285ed6;border-radius:9px;mso-padding-alt:26px"><a class="mail-button" href="{{.ActionURL}}" style="display:block;padding:26px 16px;font-size:24px;font-weight:700;line-height:1.5;color:#ffffff;background:#285ed6;border-radius:9px;text-decoration:none">{{.Action}}</a></td></tr></table>{{end}}
{{if and .Value (not .ActionPrimary)}}<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:24px 0"><tr><td class="mail-soft" style="padding:22px 24px;background:#f5f7fa;border-radius:9px"><div class="mail-muted" style="font-size:12px;color:#627084;margin-bottom:8px">{{.Label}}</div><div class="mail-title" style="font-size:32px;line-height:1.4;font-weight:700;color:#172538"><strong>{{.Value}}</strong></div></td></tr></table>{{end}}
{{if .Detail}}<p class="mail-muted" style="font-size:15px;line-height:1.9;color:#627084;margin:0 0 20px">{{.Detail}}</p>{{end}}
{{if and .ActionPrimary .Value}}<p class="mail-muted" style="font-size:13px;line-height:1.8;color:#627084;margin:0 0 16px">{{.Label}}：{{.Value}}</p>{{end}}
{{if and (not .ActionPrimary) .ActionURL}}<table role="presentation" cellspacing="0" cellpadding="0"><tr><td class="mail-button" bgcolor="#285ed6" style="background:#285ed6;border-radius:7px;mso-padding-alt:14px 24px"><a class="mail-button" href="{{.ActionURL}}" style="display:inline-block;padding:14px 24px;font-size:15px;font-weight:600;line-height:1.5;color:#ffffff;background:#285ed6;border-radius:7px;text-decoration:none">{{.Action}}</a></td></tr></table>{{end}}
{{if .ActionURL}}<p class="mail-muted" style="font-size:12px;line-height:1.9;color:#627084;margin:18px 0 24px;word-break:break-all">{{.Fallback}}<br><a class="mail-link" href="{{.ActionURL}}" style="color:#285ed6;text-decoration:none">{{.ActionURL}}</a></p>{{end}}
{{if .Notice}}<p class="mail-muted mail-rule" style="border-top:1px solid #e7ebf1;padding-top:18px;font-size:12px;line-height:1.9;color:#627084;margin:24px 0 0">{{.Notice}}</p>{{end}}
</td></tr><tr><td class="mail-pad mail-soft mail-muted" style="padding:20px 34px;background:#f5f7fa;color:#627084;font-size:12px;border-radius:0 0 14px 14px">{{.SystemName}} · {{.Footer}}<p style="font-size:11px;line-height:1.8;margin:5px 0 0">{{.NoReply}}</p></td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`))

func RenderEmail(lang string, message EmailMessage) (string, error) {
	base, _ := url.Parse(system_setting.ServerAddress)
	domain := ""
	if base != nil {
		domain = base.Hostname()
	}
	action, err := url.Parse(message.ActionURL)
	if err != nil || action == nil || (action.Scheme != "https" && action.Scheme != "http") || action.Host == "" || action.User != nil {
		message.ActionURL = ""
	}
	language := lang
	if language == "" {
		language = common.DefaultLanguage
	}
	data := struct {
		EmailMessage
		SystemName, Domain, Language, Fallback, Footer, NoReply string
		IntroLines                                              []string
	}{message, common.SystemName, domain, language, i18n.Translate(lang, "mail.fallback"), i18n.Translate(lang, "mail.footer"), i18n.Translate(lang, "mail.no_reply"), strings.Split(message.Intro, "\n")}
	var output bytes.Buffer
	err = emailLayout.Execute(&output, data)
	return strings.ReplaceAll(output.String(), "><", ">\n<"), err
}

func SendStyledEmail(lang, receiver string, message EmailMessage) error {
	content, err := RenderEmail(lang, message)
	if err != nil {
		return err
	}
	subject := fmt.Sprintf("【%s】%s", common.SystemName, message.Title)
	return common.SendEmail(subject, receiver, content)
}

func VerificationEmail(lang, code, link string, minutes int) EmailMessage {
	message := EmailMessage{Category: i18n.Translate(lang, "mail.verification"), Title: i18n.Translate(lang, "mail.verify_title"), Intro: i18n.Translate(lang, "mail.verify_intro"), Label: i18n.Translate(lang, "mail.code"), Value: code, Detail: i18n.Translate(lang, "mail.code_validity", map[string]any{"Minutes": minutes}), Notice: i18n.Translate(lang, "mail.ignore")}
	if link != "" {
		message.Title = i18n.Translate(lang, "mail.reset_title")
		message.Intro = i18n.Translate(lang, "mail.reset_intro")
		message.Label = i18n.Translate(lang, "mail.link_validity")
		message.Value = i18n.Translate(lang, "mail.minutes", map[string]any{"Minutes": minutes})
		message.Detail = i18n.Translate(lang, "mail.no_forward")
		message.Action, message.ActionURL, message.ActionPrimary = i18n.Translate(lang, "mail.reset_action"), link, true
	}
	return message
}

func notificationEmail(lang string, data dto.Notify) EmailMessage {
	message := EmailMessage{Title: data.Title, Category: i18n.Translate(lang, "mail.operations"), Intro: data.Content, Action: i18n.Translate(lang, "mail.channels"), ActionURL: PaymentReturnURL("/channels")}
	if data.Type == dto.NotifyTypeBotOffline {
		message.Action, message.ActionURL = "", ""
	}
	if data.Type == dto.NotifyTypeQuotaExceed && len(data.Values) >= 3 {
		message.Category = i18n.Translate(lang, "mail.quota")
		message.Label = i18n.Translate(lang, "mail.balance_label")
		message.Value = fmt.Sprint(data.Values[1])
		message.Intro = i18n.Translate(lang, "mail.balance_intro")
		message.Detail = i18n.Translate(lang, "mail.balance_detail")
		message.Action, message.ActionURL = i18n.Translate(lang, "mail.wallet"), fmt.Sprint(data.Values[2])
		message.Notice = i18n.Translate(lang, "mail.quota_notice")
		if data.Title == i18n.Translate(lang, i18n.MsgNotifySubscriptionQuotaLowTitle) {
			message.Label = i18n.Translate(lang, "mail.subscription_label")
			message.Intro = i18n.Translate(lang, "mail.subscription_intro")
			message.Detail = i18n.Translate(lang, "mail.subscription_detail")
			message.Action = i18n.Translate(lang, "mail.subscription_action")
		}
	}
	return message
}

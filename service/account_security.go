package service

import (
	"strings"

	"github.com/QuantumNous/new-api/i18n"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/oauth"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

func UnbindAccountOAuth(identity AuthIdentity, providerID int) error {
	enabled := model.AccountLoginMethods{
		Password: common.PasswordLoginEnabled,
		Passkey:  system_setting.PasskeySettingsSnapshot().Enabled,
		WeChat:   common.WeChatAuthEnabled,
	}
	for _, provider := range oauth.GetAllProviders() {
		if !provider.IsEnabled() {
			continue
		}
		if custom, ok := provider.(*oauth.GenericOAuthProvider); ok {
			enabled.CustomProviderIDs = append(enabled.CustomProviderIDs, custom.GetProviderId())
		} else {
			enabled.OAuthColumns = append(enabled.OAuthColumns, provider.ProviderUserIDColumn())
		}
	}
	return model.UnbindUserOAuthForSession(identity, providerID, enabled)
}

// NotifyAccountSecurityChange never includes credentials or tokens. The caller
// records delivery failure independently from the already-committed change.
func NotifyAccountSecurityChange(email, event string) error {
	if email == "" {
		return nil
	}
	lang := emailRecipientLanguage(email)
	key := map[string]string{
		"Password updated": "mail.event.password",
		"A change of your email address was requested": "mail.event.email_requested",
		"Email address changed":                        "mail.event.email_changed",
		"Email address confirmed":                      "mail.event.email_confirmed",
		"Login account unlinked":                       "mail.event.unlinked",
		"WeChat account linked":                        "mail.event.wechat",
	}[event]
	if key != "" {
		event = i18n.Translate(lang, key)
	} else if provider, ok := strings.CutPrefix(event, "Login account linked: "); ok {
		event = i18n.Translate(lang, "mail.event.linked", map[string]any{"Provider": provider})
	}
	return SendStyledEmail(lang, email, EmailMessage{
		Title: i18n.Translate(lang, "mail.security_title"), Category: i18n.Translate(lang, "mail.security"), Intro: i18n.Translate(lang, "mail.security_intro"),
		Label: i18n.Translate(lang, "mail.event"), Value: event, Detail: i18n.Translate(lang, "mail.security_detail"), Action: i18n.Translate(lang, "mail.security_action"), ActionURL: PaymentReturnURL("/security"),
	})
}

func emailRecipientLanguage(email string) string {
	if email != "" {
		if user, err := model.GetUniqueUserByEmail(email); err == nil {
			return user.GetSetting().Language
		}
	}
	return ""
}

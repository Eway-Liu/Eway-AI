package service

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/oauth"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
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

// AccountMailLanguage is the language of mail about a user's account: the
// language the user saved, else the site's default used by the mail template.
func AccountMailLanguage(_ *gin.Context, userId int) string {
	return model.GetUserLanguage(userId)
}

// NotifyAccountSecurityChange never includes credentials or tokens. The caller
// records delivery failure independently from the already-committed change.
// eventKey names the change; the notice is written in lang (see
// AccountMailLanguage).
func NotifyAccountSecurityChange(lang, email, eventKey string, eventArgs ...map[string]any) error {
	if email == "" {
		return nil
	}
	// Keep the custom event copy while accepting the upstream event-key API.
	if key := map[string]string{
		i18n.MsgSecurityEventPasswordUpdated:      i18n.MsgMailEventPassword,
		i18n.MsgSecurityEventEmailChangeRequested: i18n.MsgMailEventEmailRequested,
		i18n.MsgSecurityEventEmailChanged:         i18n.MsgMailEventEmailChanged,
		i18n.MsgSecurityEventEmailConfirmed:       i18n.MsgMailEventEmailConfirmed,
		i18n.MsgSecurityEventLoginLinked:          i18n.MsgMailEventLinked,
		i18n.MsgSecurityEventLoginUnlinked:        i18n.MsgMailEventUnlinked,
		i18n.MsgSecurityEventWeChatLinked:         i18n.MsgMailEventWechat,
	}[eventKey]; key != "" {
		eventKey = key
	}
	return SendStyledEmail(lang, email, EmailMessage{
		Title: i18n.Translate(lang, "mail.security_title"), Category: i18n.Translate(lang, "mail.security"), Intro: i18n.Translate(lang, "mail.security_intro"),
		Label: i18n.Translate(lang, "mail.event"), Value: i18n.Translate(lang, eventKey, eventArgs...), Detail: i18n.Translate(lang, "mail.security_detail"), Action: i18n.Translate(lang, "mail.security_action"), ActionURL: PaymentReturnURL("/security"),
	})
}

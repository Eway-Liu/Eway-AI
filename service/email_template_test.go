package service

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStyledEmailsPreserveActionsAndEscapeContent(t *testing.T) {
	require.NoError(t, i18n.Init())
	oldName, oldAddress := common.SystemName, system_setting.ServerAddress
	common.SystemName, system_setting.ServerAddress = "Eway <AI>", "https://example.com"
	t.Cleanup(func() { common.SystemName, system_setting.ServerAddress = oldName, oldAddress })
	reset := VerificationEmail("zh-CN", "", "https://example.com/user/reset?email=a%2Bb%40example.com&token=sample", 17)
	output, err := RenderEmail("zh-CN", reset)
	require.NoError(t, err)
	assert.Contains(t, output, "Eway &lt;AI&gt;")
	assert.Contains(t, output, "a%2Bb%40example.com&amp;token=sample")
	assert.Contains(t, output, "17 分钟")
	assert.Less(t, strings.Index(output, ">重置密码</a>"), strings.Index(output, "17 分钟"))
	assert.Contains(t, output, "font-size:24px")
	code := VerificationEmail("en", "123456", "", 9)
	output, err = RenderEmail("en", code)
	require.NoError(t, err)
	assert.Contains(t, output, "123456")
	assert.Contains(t, output, "9 minutes")
	assert.NotContains(t, output, "重置密码")
	message := notificationEmail("zh-CN", dto.NewNotify(dto.NotifyTypeChannelUpdate, "<script>alert(1)</script>", "Upstream <img src=x onerror=bad>\n- model-a", nil))
	output, err = RenderEmail("zh-CN", message)
	require.NoError(t, err)
	assert.NotContains(t, output, "<script>")
	assert.NotContains(t, output, "<img")
	assert.Contains(t, output, "&lt;img")
	assert.Contains(t, output, "<br>")
}

func TestQuotaEmailKeepsAmountAndSeparatesSubscription(t *testing.T) {
	require.NoError(t, i18n.Init())
	for _, lang := range []string{"en", "zh-CN", "zh-TW"} {
		for _, subscription := range []bool{false, true} {
			title := i18n.Translate(lang, i18n.MsgNotifyQuotaLowTitle)
			if subscription {
				title = i18n.Translate(lang, i18n.MsgNotifySubscriptionQuotaLowTitle)
			}
			data := dto.NewNotify(dto.NotifyTypeQuotaExceed, title, "original webhook body", []any{title, "¥1.234567", "https://example.com/wallet"})
			message := notificationEmail(lang, data)
			assert.Equal(t, "¥1.234567", message.Value)
			if subscription {
				assert.Equal(t, i18n.Translate(lang, "mail.subscription_action"), message.Action)
			} else {
				assert.Equal(t, "https://example.com/wallet", message.ActionURL)
			}
			_, err := RenderEmail(lang, message)
			require.NoError(t, err)
			assert.Equal(t, "original webhook body", data.Content)
		}
	}
}

func TestEmailRejectsUnsafeActionURL(t *testing.T) {
	require.NoError(t, i18n.Init())
	output, err := RenderEmail("en", EmailMessage{Title: "test", Action: "Open", ActionURL: "javascript:alert(1)"})
	require.NoError(t, err)
	assert.NotContains(t, output, "javascript:")
	assert.NotContains(t, output, "href=\"#ZgotmplZ\"")
}

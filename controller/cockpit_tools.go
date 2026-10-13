package controller

import (
	"fmt"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

// GetCockpitToolsTokenProfile returns the quota shape used by Cockpit Tools for
// an API-key account. The route is protected by TokenAuthReadOnly, which makes
// token_id refer to the bearer token that made this request.
func GetCockpitToolsTokenProfile(c *gin.Context) {
	token, err := model.GetTokenById(c.GetInt("token_id"))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": "failed to load token profile",
		})
		return
	}

	user, err := model.GetUserById(token.UserId, false)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": "failed to load account balance",
		})
		return
	}
	total := token.RemainQuota + token.UsedQuota
	summary := fmt.Sprintf("API 剩余 %s / 限额 %s", cockpitQuotaDisplay(token.RemainQuota), cockpitQuotaDisplay(total))
	usedPercent := 0.0
	if token.UnlimitedQuota {
		summary = "API 不限量"
	} else if total > 0 {
		usedPercent = min(100.0, max(0.0, float64(token.UsedQuota)/float64(total)*100))
	}

	expiresAt := token.ExpiredTime
	if expiresAt == -1 {
		expiresAt = 0
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data": gin.H{
			"plan_type":               "Cockpit Api",
			"account_balance":         float64(user.Quota) / common.QuotaPerUnit,
			"account_balance_display": cockpitQuotaDisplay(user.Quota),
			"usage": gin.H{
				"summary_display": summary,
				"used_percent":    usedPercent,
				"total_granted":   total,
				"total_used":      token.UsedQuota,
				"total_available": token.RemainQuota,
				"unlimited_quota": token.UnlimitedQuota,
				"expires_at":      expiresAt,
			},
		},
	})
}

func cockpitQuotaDisplay(quota int) string {
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		return fmt.Sprintf("%d tokens", quota)
	}
	amount := float64(quota) / common.QuotaPerUnit * operation_setting.GetUsdToCurrencyRate(operation_setting.USDExchangeRate)
	return fmt.Sprintf("%s%.2f", operation_setting.GetCurrencySymbol(), amount)
}

package model

import (
	"cmp"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm"
)

const (
	qqBindCodeLifetime = 10 * time.Minute
	qqBindCodeHourly   = 5
)

var ErrQQBindCodeLimit = errors.New("too many QQ binding codes")

// CreateQQBindCode issues the one-time code that proves control of qq to the
// account that submits it. issuerID is the account asking for it, the bot's:
// its row is locked so that simultaneous requests cannot pass the hourly limit.
func CreateQQBindCode(issuerID int, qq string) (string, error) {
	var code string
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).Select("id").First(&User{}, issuerID).Error; err != nil {
			return err
		}
		now := time.Now()
		var issued int64
		// A code issued within the last hour expires later than 50 minutes ago,
		// and expires_at is the indexed column.
		if err := tx.Model(&AuthFlow{}).
			Where("purpose = ? AND expires_at > ? AND payload = ?", AuthFlowPurposeQQBind, now.Add(qqBindCodeLifetime-time.Hour), qq).
			Count(&issued).Error; err != nil {
			return err
		}
		if issued >= qqBindCodeHourly {
			return ErrQQBindCodeLimit
		}
		var err error
		code, _, err = createAuthFlowWithTx(tx, AuthFlowCreate{
			Purpose: AuthFlowPurposeQQBind, Provider: ExternalIdentityProviderQQ, Intent: AuthFlowIntentBind,
			Payload: qq, ExpiresAt: now.Add(qqBindCodeLifetime),
		})
		return err
	})
	if err != nil {
		return "", err
	}
	return code, nil
}

// BindQQForSession binds the QQ that received code to the signed-in account. A
// rejected binding leaves the code usable.
func BindQQForSession(identity AuthSessionIdentity, code string) error {
	_, err := ConsumeAuthFlowWithAction(strings.TrimSpace(code), AuthFlowMatch{Purpose: AuthFlowPurposeQQBind, Provider: ExternalIdentityProviderQQ}, func(tx *gorm.DB, flow *AuthFlow) error {
		if err := ValidateAuthSessionWithTx(tx, identity); err != nil {
			return err
		}
		var other int64
		if err := tx.Model(&ExternalIdentityClaim{}).
			Where("provider = ? AND user_id = ? AND subject <> ?", ExternalIdentityProviderQQ, identity.UserID, flow.Payload).
			Count(&other).Error; err != nil {
			return err
		}
		if other > 0 {
			return ErrAccountBindingChanged
		}
		return ClaimExternalIdentityWithTx(tx, ExternalIdentityProviderQQ, flow.Payload, identity.UserID)
	})
	return err
}

func UnbindQQForSession(identity AuthSessionIdentity) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := ValidateAuthSessionWithTx(tx, identity); err != nil {
			return err
		}
		result := tx.Where("provider = ? AND user_id = ?", ExternalIdentityProviderQQ, identity.UserID).Delete(&ExternalIdentityClaim{})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return ErrAccountBindingChanged
		}
		return nil
	})
}

// GetUserByQQ returns the enabled account bound to qq. Unbound, disabled and
// deleted accounts are all gorm.ErrRecordNotFound.
func GetUserByQQ(qq string) (*User, error) {
	var user User
	err := DB.Omit("password", "access_token").
		Where("status = ? AND id IN (?)", common.UserStatusEnabled,
			DB.Model(&ExternalIdentityClaim{}).Select("user_id").Where("provider = ? AND subject = ?", ExternalIdentityProviderQQ, qq)).
		First(&user).Error
	return &user, err
}

// GetUserQQ returns the QQ bound to a user, or "" when there is none.
func GetUserQQ(userID int) (string, error) {
	var qq string
	err := DB.Model(&ExternalIdentityClaim{}).Select("subject").
		Where("provider = ? AND user_id = ?", ExternalIdentityProviderQQ, userID).Scan(&qq).Error
	return qq, err
}

// fillUserQQs sets the bound QQ of every listed user with one query.
func fillUserQQs(tx *gorm.DB, users []*User) error {
	ids := make([]int, len(users))
	for i, user := range users {
		ids[i] = user.Id
	}
	var claims []ExternalIdentityClaim
	if err := tx.Where("provider = ? AND user_id IN ?", ExternalIdentityProviderQQ, ids).Find(&claims).Error; err != nil {
		return err
	}
	qqs := make(map[int]string, len(claims))
	for _, claim := range claims {
		qqs[claim.UserId] = claim.Subject
	}
	for _, user := range users {
		user.QQId = qqs[user.Id]
	}
	return nil
}

// CountUsableTokens counts a user's API keys that can still pay for a request:
// enabled, not expired and with quota left.
func CountUsableTokens(userID int) (int64, error) {
	var count int64
	err := DB.Model(&Token{}).
		Where("user_id = ? AND status = ?", userID, common.TokenStatusEnabled).
		Where("expired_time = ? OR expired_time > ?", -1, common.GetTimestamp()).
		Where("unlimited_quota = ? OR remain_quota > ?", true, 0).
		Count(&count).Error
	return count, err
}

type LowBalanceQQUser struct {
	QQ        string
	Quota     int
	Threshold int
}

// GetLowBalanceQQUsers lists enabled, QQ-bound users whose wallet is below
// their reminder threshold. Users with an active subscription do not depend on
// the wallet and are left out.
func GetLowBalanceQQUsers() ([]LowBalanceQQUser, error) {
	low := make([]LowBalanceQQUser, 0)
	if !common.QuotaRemindEnabled {
		return low, nil
	}
	var bound []struct {
		QQ      string `gorm:"column:qq"`
		Quota   int
		Setting string
	}
	if err := DB.Model(&User{}).
		Select("external_identity_claims.subject AS qq, users.quota, users.setting").
		Joins("JOIN external_identity_claims ON external_identity_claims.user_id = users.id AND external_identity_claims.provider = ?", ExternalIdentityProviderQQ).
		Where("users.status = ?", common.UserStatusEnabled).
		Where("NOT EXISTS (?)", DB.Model(&UserSubscription{}).Select("1").
			Where("user_subscriptions.user_id = users.id AND user_subscriptions.status = ? AND user_subscriptions.end_time > ?", "active", common.GetTimestamp())).
		Order("users.id").Scan(&bound).Error; err != nil {
		return nil, err
	}
	for _, row := range bound {
		// The personal threshold is part of the JSON settings, out of reach of
		// a portable WHERE clause.
		setting := (&User{Setting: row.Setting}).GetSetting()
		threshold := GetQuotaWarningThreshold(setting)
		if row.Quota < threshold && (setting.QuotaWarningEnabled == nil || *setting.QuotaWarningEnabled) {
			low = append(low, LowBalanceQQUser{QQ: row.QQ, Quota: row.Quota, Threshold: threshold})
		}
	}
	return low, nil
}

type ChannelErrors struct {
	ChannelID int   `json:"id"`
	Errors    int64 `json:"errors"`
}

// GetGroupErrors counts the failed attempts of a group's requests in
// [start, end) by channel and by status code, including attempts a retry
// recovered from. Requests the client cancelled are not failures.
func GetGroupErrors(group string, start, end int64) ([]ChannelErrors, map[int]int64, error) {
	rows, err := LOG_DB.Model(&Log{}).Select("channel_id", "other").
		Where("type = ? AND created_at >= ? AND created_at < ?", LogTypeConsume, start, end).
		Where(map[string]any{"group": group}).Rows()
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	type failure struct {
		ChannelID  int    `json:"channel_id"`
		StatusCode int    `json:"status_code"`
		Reason     string `json:"reason"`
	}
	byChannel, statusCodes := make(map[int]int64), make(map[int]int64)
	for rows.Next() {
		var log Log
		if err := LOG_DB.ScanRows(rows, &log); err != nil {
			return nil, nil, err
		}
		var other struct {
			Outcome struct {
				failure
				Status string `json:"status"`
			} `json:"outcome"`
			Admin struct {
				AttemptErrors []failure `json:"attempt_errors"`
			} `json:"admin_info"`
		}
		// A row without readable details has no failure to report.
		_ = common.UnmarshalJsonStr(log.Other, &other)
		failures := other.Admin.AttemptErrors
		if len(failures) == 0 && other.Outcome.Status == "failure" {
			other.Outcome.ChannelID = log.ChannelId
			failures = []failure{other.Outcome.failure}
		}
		for _, failed := range failures {
			if failed.Reason == "client_cancelled" {
				continue
			}
			if failed.ChannelID > 0 {
				byChannel[failed.ChannelID]++
			}
			if failed.StatusCode > 0 {
				statusCodes[failed.StatusCode]++
			}
		}
	}
	channels := make([]ChannelErrors, 0, len(byChannel))
	for id, count := range byChannel {
		channels = append(channels, ChannelErrors{ChannelID: id, Errors: count})
	}
	slices.SortFunc(channels, func(a, b ChannelErrors) int {
		return cmp.Or(cmp.Compare(b.Errors, a.Errors), cmp.Compare(a.ChannelID, b.ChannelID))
	})
	return channels, statusCodes, rows.Err()
}

// siteUsageLogs selects the settled requests in [start, end) without the
// administrators' channel tests. A user's own key may share the tests' name but
// always has an ID.
func siteUsageLogs(start, end int64) *gorm.DB {
	return LOG_DB.Model(&Log{}).
		Where("type = ? AND created_at >= ? AND created_at < ?", LogTypeConsume, start, end).
		Where("NOT (token_id = ? AND token_name = ?)", 0, "Model test")
}

type ModelUsage struct {
	ModelName string
	Requests  int64
	Quota     int64
	Tokens    int64
}

// GetModelUsage sums the whole site's usage per model, most tokens first.
func GetModelUsage(start, end int64) ([]ModelUsage, error) {
	var usage []ModelUsage
	err := siteUsageLogs(start, end).
		Select("model_name, COUNT(*) AS requests, SUM(quota) AS quota, SUM(prompt_tokens) + SUM(completion_tokens) AS tokens").
		Group("model_name").Order("tokens DESC, model_name").Scan(&usage).Error
	return usage, err
}

// CountPayingUsers counts the users charged for at least one request.
func CountPayingUsers(start, end int64) (int64, error) {
	var count int64
	err := siteUsageLogs(start, end).Where("quota > ?", 0).Distinct("user_id").Count(&count).Error
	return count, err
}

func CountNewUsers(start, end int64) (int64, error) {
	var count int64
	err := DB.Model(&User{}).Where("created_at >= ? AND created_at < ?", start, end).Count(&count).Error
	return count, err
}

type TopUpTotal struct {
	PaymentMethod string  `json:"payment_method"`
	Money         float64 `json:"money"`
	Count         int64   `json:"count"`
}

// GetTopUpTotals sums the orders completed in [start, end) per payment method,
// because methods can differ in currency. Paid subscriptions have a top-up
// record too; those bought with balance bring in no money.
func GetTopUpTotals(start, end int64) ([]TopUpTotal, error) {
	totals := make([]TopUpTotal, 0)
	err := DB.Model(&TopUp{}).
		Select("payment_method, SUM(money) AS money, COUNT(*) AS count").
		Where("status = ? AND complete_time >= ? AND complete_time < ? AND payment_method <> ?", common.TopUpStatusSuccess, start, end, PaymentMethodBalance).
		Group("payment_method").Order("payment_method").Scan(&totals).Error
	return totals, err
}

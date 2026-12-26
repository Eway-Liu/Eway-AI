package model

import (
	"errors"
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
// account that submits it.
// shortcut: two simultaneous requests for one QQ can exceed the hourly limit by
// one; lock per QQ if codes are ever issued by more than the bot.
func CreateQQBindCode(qq string) (string, error) {
	now := time.Now()
	var issued int64
	// A code issued within the last hour expires later than 50 minutes ago,
	// and expires_at is the indexed column.
	if err := DB.Model(&AuthFlow{}).
		Where("purpose = ? AND expires_at > ? AND payload = ?", AuthFlowPurposeQQBind, now.Add(qqBindCodeLifetime-time.Hour), qq).
		Count(&issued).Error; err != nil {
		return "", err
	}
	if issued >= qqBindCodeHourly {
		return "", ErrQQBindCodeLimit
	}
	code, _, err := CreateAuthFlow(AuthFlowCreate{
		Purpose: AuthFlowPurposeQQBind, Provider: ExternalIdentityProviderQQ, Intent: AuthFlowIntentBind,
		Payload: qq, ExpiresAt: now.Add(qqBindCodeLifetime),
	})
	return code, err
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

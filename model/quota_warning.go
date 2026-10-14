package model

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// A claim survives process restarts and is removed only on recovery or a
// failed send. Its token prevents a late failure from releasing a newer cycle.
type QuotaWarningState struct {
	UserId int    `gorm:"primaryKey;autoIncrement:false"`
	Claim  string `gorm:"type:varchar(32);not null"`
}

func GetQuotaWarningThreshold(setting dto.UserSetting) int {
	if setting.QuotaWarningThreshold != 0 {
		return int(setting.QuotaWarningThreshold)
	}
	return common.QuotaRemindThreshold
}

// ClaimQuotaWarning allows one sender per low-wallet episode. Locking the user
// also serializes claims with credit cache synchronization and recovery.
func ClaimQuotaWarning(userId, remaining, threshold int) (string, error) {
	if threshold <= 0 || remaining >= threshold {
		return "", nil
	}
	claim := ""
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).Select("id", "quota").First(&user, userId).Error; err != nil {
			return err
		}
		current := user.Quota
		if common.BatchUpdateEnabled {
			current = remaining
		}
		if common.RedisEnabled {
			if cached, err := cacheGetUserBase(userId); err == nil {
				current = cached.Quota
			}
		}
		// Ignore an old low-balance settlement after a credit has recovered
		// the wallet. Exactly at the threshold does not rearm an old claim.
		if current > threshold {
			return tx.Where("user_id = ?", userId).Delete(&QuotaWarningState{}).Error
		}
		if remaining >= threshold || current >= threshold {
			return nil
		}
		candidate := QuotaWarningState{UserId: userId, Claim: common.GetRandomString(32)}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&candidate).Error; err != nil {
			return err
		}
		var saved QuotaWarningState
		if err := tx.First(&saved, userId).Error; err != nil {
			return err
		}
		if saved.Claim == candidate.Claim {
			claim = candidate.Claim
		}
		return nil
	})
	return claim, err
}

func ReleaseQuotaWarning(userId int, claim string) error {
	return DB.Where("user_id = ? AND claim = ?", userId, claim).Delete(&QuotaWarningState{}).Error
}

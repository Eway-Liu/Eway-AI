package model

import (
	"encoding/json"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestWalletLogsFilterPaginateAndHideSecrets(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Exec("DELETE FROM redemptions").Error)
	t.Cleanup(func() { DB.Exec("DELETE FROM redemptions") })
	require.NoError(t, DB.Create(&TopUp{UserId: 1, Amount: 3, Money: 5, TradeNo: "wallet-order", PaymentMethod: "alipay", Status: "success", CreateTime: 100000}).Error)
	r := Redemption{Key: "wallet-secret-code", UsedUserId: 1, Quota: 250000, RedeemedTime: 100100, Status: 3}
	require.NoError(t, DB.Create(&r).Error)
	require.NoError(t, DB.Delete(&r).Error) // history must survive soft deletion
	require.NoError(t, DB.Create(&Redemption{Key: "other-user", UsedUserId: 2, Quota: 900000, RedeemedTime: 100200, Status: 3}).Error)
	rows, more, err := GetWalletLogs(1, 57600, 230400, "all", 1, 1)
	require.NoError(t, err)
	require.True(t, more)
	require.Len(t, rows, 1)
	require.Equal(t, "redemption", rows[0].Kind)
	encoded, err := json.Marshal(rows)
	require.NoError(t, err)
	require.NotContains(t, string(encoded), "wallet-secret-code")
	rows, more, err = GetWalletLogs(1, 57600, 230400, "all", 2, 1)
	require.NoError(t, err)
	require.False(t, more)
	require.Equal(t, "topup", rows[0].Kind)
	require.EqualValues(t, 1500000, rows[0].Quota)
	rows, _, err = GetWalletLogs(1, 100101, 230400, "redemption", 1, 20)
	require.NoError(t, err)
	require.Empty(t, rows)
}

func TestWalletDailyConsumptionUsesBeijingDaysAndUserScope(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	for _, row := range []QuotaData{
		{UserID: 1, CreatedAt: 140400, Quota: 10, Count: 1}, // 23:00 Beijing
		{UserID: 1, CreatedAt: 144000, Quota: 20, Count: 2}, // next midnight
		{UserID: 1, CreatedAt: 147600, Quota: 30, Count: 3},
		{UserID: 2, CreatedAt: 144000, Quota: 999, Count: 9},
	} {
		require.NoError(t, DB.Create(&row).Error)
	}
	rows, more, err := GetWalletLogs(1, 57600, 230400, "consumption", 1, 20)
	require.NoError(t, err)
	require.False(t, more)
	require.Len(t, rows, 2)
	require.EqualValues(t, 144000, rows[0].CreatedAt)
	require.EqualValues(t, 50, rows[0].Quota)
	require.EqualValues(t, 5, rows[0].Count)
	require.EqualValues(t, 57600, rows[1].CreatedAt)
	require.EqualValues(t, 10, rows[1].Quota)
}

func TestWalletOnlineQuotaMatchesProviderSettlement(t *testing.T) {
	truncateTables(t)
	for _, row := range []TopUp{
		{UserId: 1, Amount: 300, Money: 3, TradeNo: "wallet-stripe", PaymentMethod: "stripe", PaymentProvider: "stripe", CreateTime: 100000},
		{UserId: 1, Amount: 750000, Money: 2, TradeNo: "wallet-creem", PaymentMethod: "creem", PaymentProvider: "creem", CreateTime: 100001},
	} {
		require.NoError(t, DB.Create(&row).Error)
	}
	rows, _, err := GetWalletLogs(1, 57600, 230400, "topup", 1, 20)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.EqualValues(t, 750000, rows[0].Quota)
	require.EqualValues(t, 1500000, rows[1].Quota)
}

func TestWalletStripeFractionalMoneyMatchesSettlementRounding(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.Create(&TopUp{UserId: 1, Amount: 201, Money: 2.01, TradeNo: "wallet-fraction", PaymentMethod: "stripe", PaymentProvider: "stripe", CreateTime: 100000}).Error)
	rows, _, err := GetWalletLogs(1, 57600, 230400, "topup", 1, 20)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.EqualValues(t, 1005000, rows[0].Quota)
}

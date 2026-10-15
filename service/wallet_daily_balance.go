package service

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"time"
)

func StartWalletDailyBalanceSnapshots() {
	if !common.IsMasterNode {
		return
	}
	go func() {
		for {
			next := model.NextWalletDailyBalanceSnapshot(time.Now())
			time.Sleep(time.Until(next))
			for time.Now().Before(next.Add(2 * time.Minute)) {
				if err := model.RecordWalletDailyBalanceSnapshots(time.Now()); err == nil {
					break
				} else {
					common.SysError("wallet daily balance snapshot: " + err.Error())
				}
				time.Sleep(10 * time.Second)
			}
		}
	}()
}

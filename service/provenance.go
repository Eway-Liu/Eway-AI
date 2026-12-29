package service

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

const (
	provenanceCacheTTL     = 15 * time.Second
	provenanceFetchTimeout = 10 * time.Second
	provenanceMaxBody      = 16 << 20
)

type ProvenanceQuota struct {
	Percent float64 `json:"percent"`
	ResetAt string  `json:"reset_at"`
}

type ProvenanceAccount struct {
	ID          int64                      `json:"id"`
	Name        string                     `json:"name"`
	Plan        string                     `json:"plan"`
	Status      string                     `json:"status"`
	Email       string                     `json:"email"`
	BannedToday bool                       `json:"banned_today"`
	CreatedAt   string                     `json:"created_at"`
	Quotas      map[string]ProvenanceQuota `json:"quotas"`
}

// ProvenanceAccounts lists only the upstream fields users may see, so a field
// the upstream adds later is not published by itself.
type ProvenanceAccounts struct {
	AccountsAt string `json:"accounts_at"`
	Stale      bool   `json:"stale"`
	Summary    struct {
		Total    int `json:"total"`
		Normal   int `json:"normal"`
		Limited  int `json:"limited"`
		Banned   int `json:"banned"`
		Error    int `json:"error"`
		Disabled int `json:"disabled"`
		Other    int `json:"other"`
	} `json:"summary"`
	BanStats struct {
		TodayBanned int     `json:"today_banned"`
		TodayRate   float64 `json:"today_rate"`
	} `json:"ban_stats"`
	Accounts []ProvenanceAccount `json:"accounts"`
}

var provenanceCache struct {
	sync.Mutex
	setting   operation_setting.ProvenanceSetting
	fetchedAt time.Time
	data      *ProvenanceAccounts
	err       error
}

// GetProvenanceAccounts returns the upstream account pool. All viewers share
// one upstream request per TTL, failures included; after a failure the last
// good list is served and marked stale.
func GetProvenanceAccounts(setting operation_setting.ProvenanceSetting) (*ProvenanceAccounts, error) {
	provenanceCache.Lock()
	defer provenanceCache.Unlock()
	if provenanceCache.setting != setting {
		provenanceCache.setting = setting
		provenanceCache.fetchedAt = time.Time{}
		provenanceCache.data = nil
	}
	if time.Since(provenanceCache.fetchedAt) < provenanceCacheTTL {
		return provenanceCache.data, provenanceCache.err
	}

	data, err := fetchProvenanceAccounts(setting)
	provenanceCache.fetchedAt = time.Now()
	if err != nil {
		common.SysError(common.LogText("failed to fetch provenance accounts") + ": " + err.Error())
		if provenanceCache.data != nil {
			stale := *provenanceCache.data
			stale.Stale = true
			data, err = &stale, nil
		}
	}
	provenanceCache.data, provenanceCache.err = data, err
	return data, err
}

func fetchProvenanceAccounts(setting operation_setting.ProvenanceSetting) (*ProvenanceAccounts, error) {
	// The result is shared, so one viewer leaving must not cancel the request.
	ctx, cancel := context.WithTimeout(context.Background(), provenanceFetchTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, setting.BaseURL+"/accounts", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+setting.APIKey)
	resp, err := GetHttpClient().Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("upstream returned status %d", resp.StatusCode)
	}
	var body struct {
		Code int                 `json:"code"`
		Data *ProvenanceAccounts `json:"data"`
	}
	if err := common.DecodeJson(io.LimitReader(resp.Body, provenanceMaxBody), &body); err != nil {
		return nil, err
	}
	if body.Code != 0 || body.Data == nil {
		return nil, fmt.Errorf("upstream returned code %d", body.Code)
	}
	for i := range body.Data.Accounts {
		account := &body.Data.Accounts[i]
		if account.Email != "" && !strings.Contains(account.Email, "*") {
			account.Email = common.MaskEmail(account.Email)
		}
	}
	return body.Data, nil
}

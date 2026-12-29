package operation_setting

import (
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

// ProvenanceSetting connects one group to the upstream account pool behind it.
type ProvenanceSetting struct {
	Group string `json:"group"`
	// BaseURL holds the upstream group id, such as
	// https://host/api/v1/provenance-access/45
	BaseURL string `json:"base_url"`
	APIKey  string `json:"api_key"`
}

var provenanceSetting ProvenanceSetting

func init() {
	config.GlobalConfig.Register("provenance_setting", &provenanceSetting)
}

func GetProvenanceSetting() ProvenanceSetting {
	return ProvenanceSetting{
		Group:   strings.TrimSpace(provenanceSetting.Group),
		BaseURL: strings.TrimRight(strings.TrimSpace(provenanceSetting.BaseURL), "/"),
		APIKey:  strings.TrimSpace(provenanceSetting.APIKey),
	}
}

func (s ProvenanceSetting) Configured() bool {
	return s.Group != "" && s.BaseURL != "" && s.APIKey != ""
}

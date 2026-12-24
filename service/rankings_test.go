package service

import (
	"testing"

	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBuildRankedVendorsMarksVendorsWithoutEarlierUsageAsNew(t *testing.T) {
	meta := map[string]rankingModelMeta{
		"steady":   {vendor: "Steady"},
		"newcomer": {vendor: "Newcomer"},
	}
	current := []model.RankingQuotaTotal{
		{ModelName: "steady", TotalTokens: 200},
		{ModelName: "newcomer", TotalTokens: 50},
	}
	previous := []model.RankingQuotaTotal{{ModelName: "steady", TotalTokens: 100}}

	rows := buildRankedVendors(current, previous, 250, meta, true)

	require.Len(t, rows, 2)
	assert.Equal(t, "Steady", rows[0].Vendor)
	assert.False(t, rows[0].IsNew)
	assert.Equal(t, 100.0, rows[0].GrowthPct)
	assert.Equal(t, "Newcomer", rows[1].Vendor)
	assert.True(t, rows[1].IsNew)
}

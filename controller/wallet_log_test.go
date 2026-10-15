package controller

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"testing"
)

func TestWalletLogRejectsUnboundedOrInvalidFilters(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, query := range []string{
		"", "start_date=2026-01-01&end_date=2026-02-01", "start_date=2026-02-01&end_date=2026-01-01",
		"start_date=2026-02-30&end_date=2026-03-01", "start_date=2026-01-01&end_date=2026-01-02&kind=invalid",
		"start_date=2026-01-01&end_date=2026-01-02&page=501", "start_date=2026-01-01&end_date=2026-01-02&page=-1",
	} {
		t.Run(query, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest("GET", "/api/user/wallet/logs?"+query, nil)
			c.Set("id", 1)
			GetWalletLogs(c)
			var body map[string]any
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
			require.Equal(t, false, body["success"])
		})
	}
}

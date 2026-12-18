package middleware

import (
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"
)

// Middleware rejections write usage log rows; these tests run without a log
// database.
func TestMain(m *testing.M) {
	common.LogConsumeEnabled = false
	os.Exit(m.Run())
}

package controller

import (
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func configureProvenanceTest(t *testing.T, group string, baseURL string) {
	t.Helper()
	target := config.GlobalConfig.Get("provenance_setting")
	original := operation_setting.GetProvenanceSetting()
	apply := func(group, baseURL, key string) {
		require.NoError(t, config.UpdateConfigFromMap(target, map[string]string{
			"group": group, "base_url": baseURL, "api_key": key,
		}))
	}
	apply(group, baseURL, "sk-upstream-secret")
	t.Cleanup(func() { apply(original.Group, original.BaseURL, original.APIKey) })
}

func requestProvenance(t *testing.T, userID int) *httptest.ResponseRecorder {
	t.Helper()
	ctx, recorder := newAuthenticatedContext(t, http.MethodGet, "/api/group-status/provenance", nil, userID)
	GetGroupProvenance(ctx)
	return recorder
}

func TestGroupProvenanceSharesOneFetchAndPublishesOnlyKnownFields(t *testing.T) {
	user := setupTokenAutoGroupsControllerTest(t)
	service.InitHttpClient()
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		assert.Equal(t, "/provenance-access/45/accounts", r.URL.Path)
		assert.Equal(t, "Bearer sk-upstream-secret", r.Header.Get("Authorization"))
		_, _ = w.Write([]byte(`{"code":0,"data":{"accounts_at":"2026-12-29T05:12:27Z","summary":{"total":2,"normal":1,"banned":1},
			"ban_stats":{"today_banned":1,"today_rate":50},"accounts":[
			{"id":1,"name":"A","status":"normal","email":"nm***@gmail.com","token":"leak","quotas":{"seven_day":{"percent":12.7,"reset_at":"2027-01-05T04:07:30Z"}}},
			{"id":2,"name":"B","status":"banned","email":"plain@gmail.com","quotas":{}}]}}`))
	}))
	defer upstream.Close()
	configureProvenanceTest(t, "default", upstream.URL+"/provenance-access/45/")

	first := requestProvenance(t, user.Id)
	second := requestProvenance(t, user.Id)

	require.Equal(t, http.StatusOK, first.Code)
	assert.Equal(t, first.Body.String(), second.Body.String())
	assert.EqualValues(t, 1, calls.Load())
	assert.Contains(t, first.Body.String(), `"email":"nm***@gmail.com"`)
	assert.Contains(t, first.Body.String(), `"percent":12.7`)
	for _, secret := range []string{"plain@", "leak", "sk-upstream-secret", upstream.URL} {
		assert.NotContains(t, first.Body.String(), secret)
	}
}

func TestGroupProvenanceIsHiddenFromUsersOutsideTheGroup(t *testing.T) {
	user := setupTokenAutoGroupsControllerTest(t)
	originalUsableGroups := setting.UserUsableGroups2JSONString()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
	t.Cleanup(func() { require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(originalUsableGroups)) })
	upstream := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		t.Error("the upstream must not be asked")
	}))
	defer upstream.Close()

	configureProvenanceTest(t, "Claude-Pro", upstream.URL)

	assert.Equal(t, http.StatusNotFound, requestProvenance(t, user.Id).Code)
}

func TestGroupProvenanceReportsAnUpstreamFailureOncePerWindow(t *testing.T) {
	user := setupTokenAutoGroupsControllerTest(t)
	service.InitHttpClient()
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer upstream.Close()
	configureProvenanceTest(t, "default", upstream.URL)

	for range 2 {
		recorder := requestProvenance(t, user.Id)
		assert.Equal(t, http.StatusBadGateway, recorder.Code)
		assert.NotContains(t, recorder.Body.String(), upstream.URL)
	}
	assert.EqualValues(t, 1, calls.Load())
}

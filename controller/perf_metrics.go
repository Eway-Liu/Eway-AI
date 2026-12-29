package controller

import (
	"net/http"
	"slices"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/samber/lo"
)

func usablePerfMetricGroups(c *gin.Context) []string {
	userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	usableGroups := service.GetUserUsableGroups(userGroup)
	// A non-nil empty list restricts the metrics query to zero groups.
	groups := make([]string, 0, len(usableGroups))
	for group := range usableGroups {
		if group == "auto" || ratio_setting.ContainsGroupRatio(group) {
			groups = append(groups, group)
		}
	}
	return groups
}

func GetPerfMetricsSummary(c *gin.Context) {
	getPerfMetricsSummary(c, usablePerfMetricGroups(c))
}

func GetDashboardPerfMetricsSummary(c *gin.Context) {
	getPerfMetricsSummary(c, append(lo.Keys(ratio_setting.GetGroupRatioCopy()), "auto"))
}

func getPerfMetricsSummary(c *gin.Context, groups []string) {
	hours := 24
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil {
			hours = parsed
		}
	}

	recentModels := c.QueryArray("recent_model")
	if len(recentModels) > perfmetrics.MaxRecentModels {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
		return
	}
	result, err := perfmetrics.QuerySummaryAll(hours, groups, recentModels...)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}

func GetPerfMetrics(c *gin.Context) {
	modelName := c.Query("model")
	if modelName == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "model is required",
		})
		return
	}

	hours := 24
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil {
			hours = parsed
		}
	}

	result, err := perfmetrics.Query(perfmetrics.QueryParams{
		Model:         modelName,
		Group:         c.Query("group"),
		Hours:         hours,
		AllowedGroups: usablePerfMetricGroups(c),
	})
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}

func GetGroupStatus(c *gin.Context) {
	hours := 24 * 30
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil {
			hours = parsed
		}
	}
	userGroup, _ := model.GetUserGroup(c.GetInt("id"), false)
	usableGroups := service.GetUserUsableGroups(userGroup)
	activeGroups := ratio_setting.GetGroupRatioCopy()
	// "auto" is a routing mode: its requests are sampled under the group they
	// resolve to, so it never has history of its own.
	groups := make([]string, 0, len(usableGroups))
	for group := range usableGroups {
		if _, ok := activeGroups[group]; !ok || group == "auto" {
			continue
		}
		// Hide a group only when every channel in it was disabled by hand;
		// channels the health check disabled may come back on their own.
		serving, err := model.GroupHasServingChannel(group)
		if err != nil {
			common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to retrieve performance statistics"))
			return
		}
		if serving {
			groups = append(groups, group)
		}
	}
	result, err := perfmetrics.QueryGroupStatus(hours, groups)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to retrieve performance statistics"))
		return
	}
	provenanceGroup := ""
	if provenance := operation_setting.GetProvenanceSetting(); provenance.Configured() && slices.Contains(groups, provenance.Group) {
		provenanceGroup = provenance.Group
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": struct {
		perfmetrics.GroupStatusResult
		ProvenanceGroup string `json:"provenance_group,omitempty"`
	}{result, provenanceGroup}})
}

// GetGroupProvenance lists the upstream accounts behind the connected group,
// for users who may use that group.
func GetGroupProvenance(c *gin.Context) {
	provenance := operation_setting.GetProvenanceSetting()
	userGroup, _ := model.GetUserGroup(c.GetInt("id"), false)
	if _, usable := service.GetUserUsableGroups(userGroup)[provenance.Group]; !usable || !provenance.Configured() {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Provenance is not available"))
		return
	}
	accounts, err := service.GetProvenanceAccounts(provenance)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusBadGateway, common.NewMessage("Provenance data could not be loaded."))
		return
	}
	common.ApiSuccess(c, struct {
		Group string `json:"group"`
		*service.ProvenanceAccounts
	}{provenance.Group, accounts})
}

// GetChannelPerformance reports how each channel serves each model. It names
// channels, so it is only routed for administrators who may read them.
func GetChannelPerformance(c *gin.Context) {
	hours, _ := strconv.Atoi(c.DefaultQuery("hours", "24"))
	statuses, windowEnd, err := perfmetrics.QueryChannelStatus(hours)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, err)
		return
	}
	ids := lo.Uniq(lo.Map(statuses, func(status perfmetrics.ChannelStatus, _ int) int { return status.ChannelID }))
	channels, err := model.GetChannelsByIds(ids)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, err)
		return
	}
	byID := lo.KeyBy(channels, func(channel *model.Channel) int { return channel.Id })
	type channelPerformance struct {
		perfmetrics.ChannelStatus
		service.ChannelRoutingStatus
		ChannelName string `json:"channel_name"`
		Priority    int64  `json:"priority"`
	}
	items := make([]channelPerformance, 0, len(statuses))
	for _, status := range statuses {
		// The statistics of a deleted channel help nobody choose.
		channel := byID[status.ChannelID]
		if channel == nil {
			continue
		}
		items = append(items, channelPerformance{
			ChannelStatus: status, ChannelRoutingStatus: service.GetChannelRoutingStatus(status.ChannelID, status.Model),
			ChannelName: channel.Name, Priority: channel.GetPriority(),
		})
	}
	common.ApiSuccess(c, gin.H{
		"window_end": windowEnd, "routing_mode": operation_setting.GetChannelRoutingSetting().Mode, "items": items,
	})
}

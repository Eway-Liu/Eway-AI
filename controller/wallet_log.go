package controller

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"net/http"
	"strconv"
	"time"
)

func GetWalletLogs(c *gin.Context) {
	start, err1 := time.Parse("2006-01-02", c.Query("start_date"))
	last, err2 := time.Parse("2006-01-02", c.Query("end_date"))
	days := int(last.Sub(start).Hours()/24) + 1
	kind := c.DefaultQuery("kind", "all")
	page, err3 := strconv.Atoi(c.DefaultQuery("page", "1"))
	if err1 != nil || err2 != nil || days < 1 || days > 31 || start.Year() < 1970 || err3 != nil || page < 1 || page > 500 || (kind != "all" && kind != "topup" && kind != "redemption" && kind != "consumption" && kind != "adjustment") {
		common.ApiErrorMsg(c, "Invalid wallet log filters")
		return
	}
	// Date inputs always mean Beijing calendar dates, independent of server timezone.
	rows, more, err := model.GetWalletLogs(c.GetInt("id"), start.Unix()-28800, last.AddDate(0, 0, 1).Unix()-28800, kind, page, 20)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "private, no-store")
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "", "data": gin.H{"items": rows, "has_more": more}})
}

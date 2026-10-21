package model

import (
	"errors"
	"fmt"

	"github.com/QuantumNous/new-api/common"
	"sort"
)

type FlowQuotaData struct {
	UserID      int    `json:"user_id,omitempty" gorm:"column:user_id"`
	Username    string `json:"username,omitempty" gorm:"column:username"`
	NodeName    string `json:"node_name,omitempty" gorm:"column:node_name"`
	TokenID     int    `json:"token_id,omitempty" gorm:"column:token_id"`
	TokenName   string `json:"token_name,omitempty" gorm:"-"`
	UseGroup    string `json:"use_group" gorm:"column:use_group"`
	ChannelID   int    `json:"channel_id,omitempty" gorm:"column:channel_id"`
	ChannelName string `json:"channel_name,omitempty" gorm:"-"`
	ModelName   string `json:"model_name" gorm:"column:model_name"`
	TokenUsed   int    `json:"token_used" gorm:"column:token_used"`
	Count       int    `json:"count" gorm:"column:count"`
	Quota       int    `json:"quota" gorm:"column:quota"`
}

func GetFlowQuotaData(startTime int64, endTime int64, username string, userID int, role int) ([]*FlowQuotaData, error) {
	if role < common.RoleAdminUser {
		if userID <= 0 {
			return nil, errors.New("invalid user id")
		}
		username = ""
	} else {
		userID = 0
	}
	facts, err := usageStatisticsRows(startTime, endTime, username, userID)
	if err != nil {
		return nil, err
	}
	type key struct {
		userID, tokenID, channelID   int
		username, node, group, model string
	}
	byFlow := make(map[key]*FlowQuotaData)
	rows := make([]*FlowQuotaData, 0)
	for _, fact := range facts {
		if fact.UseGroup == "" {
			continue
		}
		k := key{group: fact.UseGroup, model: fact.ModelName}
		if role >= common.RoleAdminUser {
			k.userID, k.username, k.channelID = fact.UserID, fact.Username, fact.ChannelID
		}
		if role < common.RoleAdminUser || role >= common.RoleRootUser {
			k.tokenID = fact.TokenID
		}
		if role >= common.RoleRootUser {
			k.node = fact.NodeName
		}
		row := byFlow[k]
		if row == nil {
			row = &FlowQuotaData{UserID: k.userID, Username: k.username, TokenID: k.tokenID, ChannelID: k.channelID, NodeName: k.node, UseGroup: k.group, ModelName: k.model}
			byFlow[k] = row
			rows = append(rows, row)
		}
		row.Count += fact.Count
		row.Quota += fact.Quota
		row.TokenUsed += fact.TokenUsed
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Quota > rows[j].Quota })
	if role < common.RoleAdminUser || role >= common.RoleRootUser {
		if err := fillFlowTokenNames(rows); err != nil {
			return nil, err
		}
	}
	if role >= common.RoleAdminUser {
		if err := fillFlowChannelNames(rows); err != nil {
			return nil, err
		}
	}
	return rows, nil
}

func fillFlowTokenNames(rows []*FlowQuotaData) error {
	tokenIDSet := make(map[int]struct{})
	tokenIDs := make([]int, 0)
	for _, row := range rows {
		if row.TokenID == 0 {
			continue
		}
		if _, ok := tokenIDSet[row.TokenID]; ok {
			continue
		}
		tokenIDSet[row.TokenID] = struct{}{}
		tokenIDs = append(tokenIDs, row.TokenID)
	}
	if len(tokenIDs) == 0 {
		return nil
	}

	var tokens []struct {
		Id   int    `gorm:"column:id"`
		Name string `gorm:"column:name"`
	}
	if err := DB.Model(&Token{}).Select("id, name").Where("id IN ?", tokenIDs).Find(&tokens).Error; err != nil {
		return err
	}
	tokenNameByID := make(map[int]string, len(tokens))
	for _, token := range tokens {
		tokenNameByID[token.Id] = token.Name
	}
	// Deleted tokens are intentionally not resolved here: leave TokenName empty
	// so the frontend can render a localized "deleted (id)" label instead.
	for _, row := range rows {
		if name := tokenNameByID[row.TokenID]; name != "" {
			row.TokenName = name
		}
	}
	return nil
}

func fillFlowChannelNames(rows []*FlowQuotaData) error {
	channelIDSet := make(map[int]struct{})
	channelIDs := make([]int, 0)
	for _, row := range rows {
		if row.ChannelID == 0 {
			continue
		}
		if _, ok := channelIDSet[row.ChannelID]; ok {
			continue
		}
		channelIDSet[row.ChannelID] = struct{}{}
		channelIDs = append(channelIDs, row.ChannelID)
	}
	if len(channelIDs) == 0 {
		return nil
	}

	channelNameByID := make(map[int]string, len(channelIDs))
	if common.MemoryCacheEnabled {
		for _, channelID := range channelIDs {
			if channel, err := CacheGetChannel(channelID); err == nil {
				channelNameByID[channelID] = channel.Name
			}
		}
	} else {
		var channels []struct {
			Id   int    `gorm:"column:id"`
			Name string `gorm:"column:name"`
		}
		if err := DB.Table("channels").Select("id, name").Where("id IN ?", channelIDs).Find(&channels).Error; err != nil {
			return err
		}
		for _, channel := range channels {
			channelNameByID[channel.Id] = channel.Name
		}
	}
	for _, row := range rows {
		if name := channelNameByID[row.ChannelID]; name != "" {
			row.ChannelName = name
			continue
		}
		if row.ChannelID > 0 {
			row.ChannelName = fmt.Sprintf("channel-%d", row.ChannelID)
		}
	}
	return nil
}

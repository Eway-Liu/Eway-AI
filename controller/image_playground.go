package controller

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
)

const imagePlaygroundGroup = "gpt-image"

var imagePlaygroundFilter = dto.ChannelFilter{Kind: dto.FilterImageGeneration, RequestPath: "/v1/images/generations"}

func RequireImagePlayground(c *gin.Context) {
	if _, ok := middleware.GetSessionAuthIdentity(c); !ok {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("A dashboard login session is required"))
		c.Abort()
		return
	}

	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap["SidebarModulesAdmin"]
	common.OptionMapRWMutex.RUnlock()
	var modules struct {
		Chat struct {
			Enabled         *bool `json:"enabled"`
			ImageGeneration bool  `json:"imageGeneration"`
		} `json:"chat"`
	}
	if common.UnmarshalJsonStr(raw, &modules) != nil || !modules.Chat.ImageGeneration ||
		(modules.Chat.Enabled != nil && !*modules.Chat.Enabled) {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Image generation is disabled"))
		c.Abort()
		return
	}
	group := imagePlaygroundGroup
	if !ratio_setting.ContainsGroupRatio(group) {
		group = ""
		for configuredGroup := range ratio_setting.GetGroupRatioCopy() {
			if !strings.EqualFold(configuredGroup, imagePlaygroundGroup) {
				continue
			}
			if group != "" {
				group = ""
				break
			}
			group = configuredGroup
		}
	}
	if !service.IsUserSelectableGroup(common.GetContextKeyString(c, constant.ContextKeyUserGroup), group) {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("You do not have access to the image generation group"))
		c.Abort()
		return
	}
	common.SetContextKey(c, constant.ContextKeyUsingGroup, group)
	c.Next()
}

type imagePlaygroundParameters struct {
	Sizes     []string `json:"sizes"`
	Qualities []string `json:"qualities"`
}

func imageParametersForModel(modelName string) imagePlaygroundParameters {
	if !strings.HasPrefix(modelName, "gpt-image-") {
		return imagePlaygroundParameters{}
	}
	parameters := imagePlaygroundParameters{
		Sizes:     []string{"auto", "1024x1024", "1536x1024", "1024x1536"},
		Qualities: []string{"auto", "low", "medium", "high"},
	}
	if strings.HasPrefix(modelName, "gpt-image-2.5-") || strings.HasPrefix(modelName, "gpt-image-2.6-") {
		parameters.Qualities = append(parameters.Qualities, "xhigh", "max")
	}
	return parameters
}

func ImagePlaygroundModels(c *gin.Context) {
	group := common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	models := make([]string, 0)
	parameters := make(map[string]imagePlaygroundParameters)
	for _, name := range model.GetGroupEnabledModels(group) {
		channel, err := model.GetRandomSatisfiedChannel(group, name, 0, []dto.ChannelFilter{imagePlaygroundFilter})
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if channel != nil {
			models = append(models, name)
			if options := imageParametersForModel(name); len(options.Sizes) > 0 {
				parameters[name] = options
			}
		}
	}
	slices.Sort(models)
	c.JSON(http.StatusOK, gin.H{
		"success":    true,
		"message":    "",
		"data":       models,
		"parameters": parameters,
	})
}

func PrepareImagePlayground(c *gin.Context) {
	var fields map[string]json.RawMessage
	var modelName, prompt string
	if c.ContentType() != gin.MIMEJSON {
		common.ApiErrorStatus(c, http.StatusUnsupportedMediaType, common.NewMessage("Unsupported content type"))
		c.Abort()
		return
	}
	if err := common.UnmarshalBodyReusable(c, &fields); err != nil {
		status := http.StatusBadRequest
		if common.IsRequestBodyTooLargeError(err) {
			status = http.StatusRequestEntityTooLarge
		}
		common.ApiErrorStatus(c, status, common.NewMessage("Invalid image generation request"))
		c.Abort()
		return
	}
	if common.Unmarshal(fields["model"], &modelName) != nil ||
		common.Unmarshal(fields["prompt"], &prompt) != nil || strings.TrimSpace(modelName) != modelName ||
		modelName == "" || strings.TrimSpace(prompt) == "" || utf8.RuneCountInString(prompt) > 32000 {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid image generation request"))
		c.Abort()
		return
	}
	parameters := imageParametersForModel(modelName)
	for field, raw := range fields {
		var allowed []string
		switch field {
		case "model", "prompt":
			continue
		case "size":
			allowed = parameters.Sizes
		case "quality":
			allowed = parameters.Qualities
		}
		var value string
		if len(allowed) == 0 || common.Unmarshal(raw, &value) != nil || !slices.Contains(allowed, value) {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid image generation request"))
			c.Abort()
			return
		}
	}
	group := common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	_ = middleware.SetupContextForToken(c, &model.Token{
		UserId: c.GetInt("id"),
		Name:   "playground-" + group,
		Group:  group,
	})
	service.GetChannelConstraints(c).AddFilter(imagePlaygroundFilter)

	// Use the same protocol path for selection, conversion and retries while
	// Gin's matched route still identifies the dashboard entry point.
	request := c.Request
	relayRequest := *request
	relayURL := *request.URL
	relayURL.Path = imagePlaygroundFilter.RequestPath
	relayURL.RawPath = ""
	relayRequest.URL = &relayURL
	c.Request = &relayRequest
	defer func() { c.Request = request }()
	c.Next()
}

func ImagePlayground(c *gin.Context) {
	Relay(c, types.RelayFormatOpenAIImage)
}

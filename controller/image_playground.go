package controller

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"io"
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

const (
	imagePlaygroundGroup   = "gpt-image"
	maxImageReferences     = 16
	maxImageReferenceBytes = 12 << 20
)

var imagePlaygroundFilter = dto.ChannelFilter{Kind: dto.FilterImageGeneration, RequestPath: "/v1/images/generations"}

var imageEditFilter = dto.ChannelFilter{Kind: dto.FilterImageGeneration, RequestPath: "/v1/images/edits"}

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
	Sizes             []string `json:"sizes"`
	Qualities         []string `json:"qualities"`
	Complexities      []string `json:"complexities,omitempty"`
	Backgrounds       []string `json:"backgrounds,omitempty"`
	OutputFormats     []string `json:"output_formats,omitempty"`
	MaxReferences     int      `json:"max_references,omitempty"`
	MaxReferenceBytes int      `json:"max_reference_bytes,omitempty"`
}

func imageParametersForModel(modelName string) imagePlaygroundParameters {
	if !strings.HasPrefix(modelName, "gpt-image-") {
		return imagePlaygroundParameters{}
	}
	parameters := imagePlaygroundParameters{
		Sizes:     []string{"auto", "1024x1024", "1536x1024", "1024x1536"},
		Qualities: []string{"auto", "low", "medium", "high"},
	}
	// The dashboard also lists the unqualified family names as channel aliases.
	is26 := modelName == "gpt-image-2.6" || strings.HasPrefix(modelName, "gpt-image-2.6-")
	if is26 {
		parameters.Complexities = []string{"low", "medium", "high"}
	}
	is25 := modelName == "gpt-image-2.5" || strings.HasPrefix(modelName, "gpt-image-2.5-")
	if is26 || is25 {
		parameters.Qualities = append(parameters.Qualities, "xhigh", "max")
	}
	if modelName == "gpt-image-2" || strings.HasPrefix(modelName, "gpt-image-2-") || is26 || is25 {
		parameters.Backgrounds = []string{"auto", "opaque", "transparent"}
		parameters.OutputFormats = []string{"png", "jpeg", "webp"}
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
		if channel == nil {
			continue
		}
		models = append(models, name)
		options := imageParametersForModel(name)
		if len(options.Sizes) == 0 {
			continue
		}
		editor, err := model.GetRandomSatisfiedChannel(group, name, 0, []dto.ChannelFilter{imageEditFilter})
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if editor != nil {
			options.MaxReferences = maxImageReferences
			options.MaxReferenceBytes = maxImageReferenceBytes
		}
		parameters[name] = options
	}
	slices.Sort(models)
	c.JSON(http.StatusOK, gin.H{
		"success":    true,
		"message":    "",
		"data":       models,
		"parameters": parameters,
	})
}

// Only locally supplied raster images are accepted. Do not forward arbitrary
// remote URLs, file IDs or extra provider options from the dashboard.
func validImageReferences(refs []map[string]string) bool {
	if len(refs) == 0 || len(refs) > maxImageReferences {
		return false
	}
	remaining := maxImageReferenceBytes
	for _, ref := range refs {
		prefix, encoded, ok := strings.Cut(ref["image_url"], ",")
		if !ok || len(ref) != 1 || len(encoded) > base64.StdEncoding.EncodedLen(remaining) {
			return false
		}
		switch prefix {
		case "data:image/png;base64", "data:image/jpeg;base64", "data:image/webp;base64":
		default:
			return false
		}
		raw, err := base64.StdEncoding.Strict().DecodeString(encoded)
		if err != nil || len(raw) > remaining {
			return false
		}
		config, format, err := image.DecodeConfig(bytes.NewReader(raw))
		if err != nil || config.Width <= 0 || config.Height <= 0 || prefix != "data:image/"+format+";base64" {
			return false
		}
		remaining -= len(raw)
	}
	return true
}

func PrepareImagePlayground(c *gin.Context) {
	// Allow room for the encoded images and the escaped prompt.
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, int64(base64.StdEncoding.EncodedLen(maxImageReferenceBytes)+(1<<20)))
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
	filter := imagePlaygroundFilter
	validated := map[string]any{"model": modelName, "prompt": prompt}
	for field, raw := range fields {
		var allowed []string
		switch field {
		case "model", "prompt":
			continue
		case "size":
			allowed = parameters.Sizes
		case "quality":
			allowed = parameters.Qualities
		case "complexity":
			allowed = parameters.Complexities
		case "background":
			allowed = parameters.Backgrounds
		case "output_format":
			allowed = parameters.OutputFormats
		case "images":
			var refs []map[string]string
			if len(parameters.Sizes) == 0 || common.Unmarshal(raw, &refs) != nil || !validImageReferences(refs) {
				common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid image generation request"))
				c.Abort()
				return
			}
			validated[field] = refs
			filter = imageEditFilter
			continue
		}
		var value string
		if len(allowed) == 0 || common.Unmarshal(raw, &value) != nil || !slices.Contains(allowed, value) {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid image generation request"))
			c.Abort()
			return
		}
		validated[field] = value
	}
	if validated["background"] == "transparent" && validated["output_format"] == "jpeg" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid image generation request"))
		c.Abort()
		return
	}
	if validated["images"] != nil {
		// Only forward the validated references, including on passthrough channels.
		body, err := common.Marshal(validated)
		if err != nil {
			common.ApiError(c, err)
			c.Abort()
			return
		}
		storage, err := common.CreateBodyStorage(body)
		if err != nil {
			common.ApiError(c, err)
			c.Abort()
			return
		}
		common.CleanupBodyStorage(c)
		c.Set(common.KeyBodyStorage, storage)
		c.Set(common.KeyRequestBody, nil)
		c.Request.Body = io.NopCloser(storage)
		c.Request.ContentLength = int64(len(body))
	}
	group := common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	_ = middleware.SetupContextForToken(c, &model.Token{
		UserId: c.GetInt("id"),
		Name:   "playground-" + group,
		Group:  group,
	})
	service.GetChannelConstraints(c).AddFilter(filter)

	// Use the same protocol path for selection, conversion and retries while
	// Gin's matched route still identifies the dashboard entry point.
	request := c.Request
	relayRequest := *request
	relayURL := *request.URL
	relayURL.Path = filter.RequestPath
	relayURL.RawPath = ""
	relayRequest.URL = &relayURL
	c.Request = &relayRequest
	defer func() { c.Request = request }()
	c.Next()
}

func ImagePlayground(c *gin.Context) {
	Relay(c, types.RelayFormatOpenAIImage)
}

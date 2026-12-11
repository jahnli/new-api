package controller

import (
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"

	"github.com/gin-gonic/gin"
)

func Playground(c *gin.Context) {
	playgroundRelay(c, types.RelayFormatOpenAI)
}

func PlaygroundImage(c *gin.Context) {
	playgroundRelay(c, types.RelayFormatOpenAIImage)
}

func PlaygroundGemini(c *gin.Context) {
	if strings.EqualFold(c.GetString("original_model"), "gemini-nano-banana-3") {
		storage, err := common.GetBodyStorage(c)
		if err != nil {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
			return
		}
		// The studio sends inline references, whose documented total request limit is 20 MB.
		if storage.Size() >= 20_000_000 {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Gemini image requests must be smaller than 20 MB, including reference images."))
			return
		}
		var request dto.GeminiChatRequest
		if err := common.UnmarshalBodyReusableNoCopy(c, &request); err != nil {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
			return
		}
		var imageConfig map[string]string
		if len(request.GenerationConfig.ImageConfig) > 0 {
			if err := common.Unmarshal(request.GenerationConfig.ImageConfig, &imageConfig); err != nil {
				common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
				return
			}
		}
		for _, key := range []string{"imageSize", "image_size"} {
			if size, exists := imageConfig[key]; exists && !slices.Contains([]string{"1K", "2K", "4K", "8K"}, size) {
				common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
				return
			}
		}
		for _, key := range []string{"aspectRatio", "aspect_ratio"} {
			if ratio, exists := imageConfig[key]; exists && !slices.Contains([]string{"1:1", "1:4", "1:8", "2:3", "3:2", "3:4", "4:1", "4:3", "4:5", "5:4", "8:1", "9:16", "16:9", "21:9"}, ratio) {
				common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
				return
			}
		}
		if len(request.Requests) != 0 || request.GenerationConfig.CandidateCount != nil || request.GenerationConfig.MaxOutputTokens != nil {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
			return
		}
		referenceCount := 0
		for _, content := range request.Contents {
			for _, part := range content.Parts {
				if part.InlineData != nil || part.FileData != nil {
					referenceCount++
				}
			}
		}
		if referenceCount > 14 {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("At most {{count}} reference images", map[string]any{"count": 14}))
			return
		}
	}
	playgroundRelay(c, types.RelayFormatGemini)
}

func playgroundRelay(c *gin.Context, relayFormat types.RelayFormat) {
	var AIGatewayError *types.AIGatewayError

	defer func() {
		if AIGatewayError != nil {
			c.JSON(AIGatewayError.StatusCode, gin.H{
				"error": AIGatewayError.ToOpenAIError(common.UpstreamAddresses(c)...),
			})
		}
	}()

	useAccessToken := c.GetBool("use_access_token")
	if useAccessToken {
		AIGatewayError = types.NewError(errors.New(i18n.T(c, i18n.MsgRelayAccessTokenUnsupported)), types.ErrorCodeAccessDenied, types.ErrOptionWithSkipRetry())
		return
	}

	relayInfo, err := relaycommon.GenRelayInfo(c, relayFormat, nil, nil)
	if err != nil {
		AIGatewayError = types.NewError(err, types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
		return
	}

	userId := c.GetInt("id")

	// Write user context to ensure acceptUnsetRatio is available
	userCache, err := model.GetUserCache(userId)
	if err != nil {
		AIGatewayError = types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
		return
	}
	userCache.WriteContext(c)

	tempToken := &model.Token{
		UserId: userId,
		Name:   fmt.Sprintf("playground-%s", relayInfo.UsingGroup),
		Group:  relayInfo.UsingGroup,
	}
	_ = middleware.SetupContextForToken(c, tempToken)

	Relay(c, relayFormat)
}

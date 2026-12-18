package controller

import (
	"context"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

// 单次批量查询的 request_id 数量上限，与日志页最大分页大小对齐
const maxRequestMessageBatchSize = 100

type requestMessagesBatchRequest struct {
	RequestIds []string `json:"request_ids"`
}

type notifyRequestMessageViolationRequest struct {
	NotificationType string `json:"notification_type"`
	TargetVendorId   int    `json:"target_vendor_id"`
	RequestSize      int64  `json:"request_size"`
	Language         string `json:"language"`
	Client           string `json:"client"`
	RequestPath      string `json:"request_path"`
	RelayFormat      string `json:"relay_format"`
	RequestId        string `json:"request_id"`
	UserId           int    `json:"user_id"`
	ModelName        string `json:"model_name"`
	CreatedAt        int64  `json:"created_at"`
}

func parseRequestIds(c *gin.Context) []string {
	raw := strings.Split(c.Query("request_ids"), ",")
	requestIds := make([]string, 0, len(raw))
	for _, id := range raw {
		if id = strings.TrimSpace(id); id != "" {
			requestIds = append(requestIds, id)
		}
	}
	if len(requestIds) > maxRequestMessageBatchSize {
		requestIds = requestIds[:maxRequestMessageBatchSize]
	}
	return requestIds
}

func parseRequestIdsFromBody(c *gin.Context) ([]string, error) {
	var request requestMessagesBatchRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		return nil, err
	}

	requestIds := make([]string, 0, len(request.RequestIds))
	for _, requestId := range request.RequestIds {
		requestId = strings.TrimSpace(requestId)
		if requestId != "" {
			requestIds = append(requestIds, requestId)
		}
	}
	if len(requestIds) > maxRequestMessageBatchSize {
		requestIds = requestIds[:maxRequestMessageBatchSize]
	}
	return requestIds, nil
}

func GetRequestMessages(c *gin.Context) {
	messages, err := model.GetRequestMessagesByRequestIds(parseRequestIds(c), 0)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, messages)
}

func GetRequestMessagesBatch(c *gin.Context) {
	requestIds, err := parseRequestIdsFromBody(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	messages, err := model.GetRequestMessagesByRequestIds(requestIds, 0)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, messages)
}

func GetUserRequestMessages(c *gin.Context) {
	messages, err := model.GetRequestMessagesByRequestIds(parseRequestIds(c), c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, messages)
}

func GetUserRequestMessagesBatch(c *gin.Context) {
	requestIds, err := parseRequestIdsFromBody(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	messages, err := model.GetRequestMessagesByRequestIds(requestIds, c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, messages)
}

func NotifyRequestMessageViolation(c *gin.Context) {
	requestMessageNotice(c, false)
}

func PreviewRequestMessageNotice(c *gin.Context) {
	requestMessageNotice(c, true)
}

func requestMessageNotice(c *gin.Context, previewOnly bool) {
	var request notifyRequestMessageViolationRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiError(c, err)
		return
	}

	request.RequestId = strings.TrimSpace(request.RequestId)
	if request.RequestId == "" || request.UserId <= 0 {
		common.ApiErrorMsg(c, "request_id and user_id are required")
		return
	}
	switch request.NotificationType {
	case "", service.RequestNoticeNonWorkContent, service.RequestNoticeSecurityRisk, service.RequestNoticeFrequentRequests,
		service.RequestNoticeClientModelMismatch, service.RequestNoticeOpenAIResponses, service.RequestNoticeClientProtocolMismatch,
		service.RequestNoticeBodyTooLarge:
	case service.RequestNoticeModelSwitch:
		if request.TargetVendorId <= 0 {
			common.ApiErrorT(c, "Select a target model series")
			return
		}
	default:
		common.ApiErrorT(c, "Invalid notification type")
		return
	}

	options := service.RequestNoticeOptions{
		RequestPath: request.RequestPath,
		RelayFormat: request.RelayFormat,
		RequestSize: request.RequestSize,
	}
	if request.NotificationType == service.RequestNoticeModelSwitch {
		vendor, err := model.GetVendorByID(request.TargetVendorId)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if vendor.Status != 1 || vendor.ModelCount == 0 {
			common.ApiErrorT(c, "The selected vendor has no available model series")
			return
		}
		options.TargetVendorName = vendor.Name
	}

	user, err := model.GetUserById(request.UserId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}

	requestTime := "-"
	if request.CreatedAt > 0 {
		requestTime = time.Unix(request.CreatedAt, 0).Local().Format("2006-01-02 15:04:05")
	}

	lang := strings.TrimSpace(request.Language)
	if lang == "" {
		lang = i18n.StatedLang(c)
	}
	preview, err := service.BuildRequestNoticePreview(requestTime, request.RequestId, request.ModelName, request.NotificationType, request.Client, lang, options)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if previewOnly {
		common.ApiSuccess(c, preview)
		return
	}
	message, err := service.PrepareUserRequestNotice(user, preview)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 90*time.Second)
	defer cancel()
	ctx = common.WithSMTPAudit(ctx, common.SMTPAuditMetadata{Purpose: "request_notice", UserID: user.Id})
	if err := service.SendRequestNotice(ctx, message, preview, request.NotificationType); err != nil {
		common.ApiError(c, err)
		return
	}

	common.ApiSuccess(c, nil)
}

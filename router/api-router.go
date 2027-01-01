package router

import (
	"net/http"

	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/service/authz"

	// Import oauth package to register providers via init()
	_ "github.com/QuantumNous/new-api/oauth"

	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"
)

// registerDashboardWrite keeps existing clients on the same handler chain as
// consoles behind CDNs that forward POST but reject PATCH or DELETE.
func registerDashboardWrite(group *gin.RouterGroup, method, path, postPath string, handlers ...gin.HandlerFunc) {
	middleware.DeclareDashboardPostAlias(method, joinPaths(group.BasePath(), path), joinPaths(group.BasePath(), postPath))
	group.Handle(method, path, handlers...)
	group.POST(postPath, handlers...)
}

func SetApiRouter(router *gin.Engine) {
	apiRouter := router.Group("/api")
	apiRouter.Use(middleware.RouteTag("api"))
	apiRouter.Use(gzip.Gzip(gzip.DefaultCompression))
	apiRouter.Use(middleware.AccessTokenAudit())
	apiRouter.Use(middleware.BodyStorageCleanup()) // 清理请求体存储
	apiRouter.Use(middleware.GlobalAPIRateLimit())
	anonymousRequestBodyLimit := middleware.AnonymousRequestBodyLimit()
	{
		internalReportNotifyRoute := apiRouter.Group("/internal/report-notify")
		internalReportNotifyRoute.Use(middleware.ReportNotifySignatureAuth())
		{
			internalReportNotifyRoute.POST("/user-reports", controller.GetReportNotifyUserReports)
		}
		apiRouter.GET("/setup", controller.GetSetup)
		apiRouter.POST("/setup", anonymousRequestBodyLimit, controller.PostSetup)
		apiRouter.GET("/status", controller.GetStatus)
		apiRouter.GET("/uptime/status", controller.GetUptimeKumaStatus)
		apiRouter.GET("/models", middleware.UserAuth(), controller.DashboardListModels)
		apiRouter.GET("/status/test", middleware.AdminAuth(), controller.TestStatus)
		apiRouter.GET("/notice", controller.GetNotice)
		apiRouter.GET("/user-agreement", controller.GetUserAgreement)
		apiRouter.GET("/privacy-policy", controller.GetPrivacyPolicy)
		apiRouter.GET("/about", controller.GetAbout)
		//apiRouter.GET("/midjourney", controller.GetMidjourney)
		apiRouter.GET("/home_page_content", controller.GetHomePageContent)
		apiRouter.GET("/pricing", middleware.DisableCache(), middleware.HeaderNavModuleAuth("pricing"), controller.GetPricing)
		perfMetricsRoute := apiRouter.Group("/perf-metrics")
		perfMetricsRoute.Use(middleware.DisableCache(), middleware.HeaderNavModulePublicOrUserAuth("pricing"))
		{
			perfMetricsRoute.GET("/summary", controller.GetPerfMetricsSummary)
			perfMetricsRoute.GET("", controller.GetPerfMetrics)
		}
		apiRouter.GET("/rankings", middleware.HeaderNavModuleAuth("rankings"), controller.GetRankings)
		smtpAuditRoute := apiRouter.Group("/smtp_audit")
		smtpAuditRoute.Use(middleware.DisableCache(), middleware.RootAuth())
		{
			smtpAuditRoute.GET("", controller.ListSMTPAudits)
			smtpAuditRoute.GET("/:id", controller.GetSMTPAudit)
		}
		apiRouter.GET("/image-studio/assets/*path", controller.GetImageStudioImage)
		notificationRoute := apiRouter.Group("/notification")
		notificationRoute.Use(middleware.UserAuth(), middleware.RequirePermission(authz.NotificationView), middleware.DisableCache())
		{
			notificationRoute.GET("/config", controller.GetNotificationConfig)
			notificationRoute.GET("/messages/:id/images/:image", controller.GetNotificationImage)
			notificationRoute.GET("/audience", middleware.AdminAuth(), middleware.RequirePermission(authz.NotificationSend), controller.GetNotificationAudience)
			notificationRoute.POST("/test", middleware.UserCriticalRateLimit("notification-test"), controller.SendNotification)
			notificationRoute.POST("/send", middleware.AdminAuth(), middleware.RequirePermission(authz.NotificationSend), middleware.UserCriticalRateLimit("notification-send"), controller.SendNotification)
			notificationRoute.GET("/records", controller.ListNotificationRecords)
			notificationRoute.DELETE("/records", controller.DeleteNotificationRecords)
			notificationRoute.GET("/records/export", middleware.AdminAuth(), controller.ExportNotificationRecords)
			notificationRoute.GET("/records/:id", controller.GetNotificationRecord)
			notificationRoute.GET("/records/:id/deliveries", controller.ListNotificationRecordDeliveries)
			notificationRoute.POST("/records/:id/retry", middleware.UserCriticalRateLimit("notification-retry"), controller.RetryNotificationRecord)
			notificationRoute.POST("/records/retry", middleware.UserCriticalRateLimit("notification-retry"), controller.RetryNotificationRecords)
			notificationRoute.GET("/templates", controller.ListNotificationSaved)
			notificationRoute.GET("/templates/:id", controller.GetNotificationSaved)
			notificationRoute.POST("/templates", middleware.UserCriticalRateLimit("notification-save"), controller.SaveNotificationMessage)
			notificationRoute.PUT("/templates/:id", middleware.UserCriticalRateLimit("notification-save"), controller.SaveNotificationMessage)
			notificationRoute.DELETE("/templates/:id", controller.DeleteNotificationSaved)
		}
		imageStudioRoute := apiRouter.Group("/image-studio")
		imageStudioRoute.Use(middleware.UserAuth())
		{
			imageStudioRoute.GET("/setting", controller.GetImageStudioSetting)
			imageStudioRoute.GET("/generations", controller.ListImageStudioGenerations)
			imageStudioRoute.POST("/generations", controller.StoreImageStudioImages)
			imageStudioRoute.POST("/generations/:id/images", controller.AppendImageStudioGenerationImage)
			imageStudioRoute.PATCH("/generations/:id/favorite", controller.UpdateImageStudioGenerationFavorite)
			imageStudioRoute.PATCH("/generations/:id/usage", controller.UpdateImageStudioGenerationUsage)
			imageStudioRoute.DELETE("/generations/:id", controller.DeleteImageStudioGeneration)
			imageStudioRoute.DELETE("/generations", controller.ClearImageStudioGenerations)
		}
		apiRouter.GET("/verification", middleware.DisableCache(), middleware.EmailVerificationRateLimit(), middleware.TurnstileCheck(), controller.SendEmailVerification)
		// OAuth routes - specific routes must come before :provider wildcard
		apiRouter.POST("/oauth/oidc/backchannel-logout", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.OIDCBackchannelLogout)
		apiRouter.POST("/oauth/oidc/silent", middleware.BrowserOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.CompleteSilentOIDCLogin)
		apiRouter.POST("/oauth/state", middleware.CriticalRateLimit(), middleware.DisableCache(), middleware.TryUserAuth(), anonymousRequestBodyLimit, controller.GenerateOAuthCode)
		apiRouter.POST("/oauth/email/bind/start", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.EmailVerificationRateLimit(), middleware.DisableCache(), controller.EmailBindStart)
		apiRouter.POST("/oauth/email/bind/resend", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.EmailVerificationRateLimit(), middleware.DisableCache(), controller.EmailBindResend)
		apiRouter.POST("/oauth/email/bind", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.DisableCache(), controller.EmailBind)
		// WeChat uses its existing authorization-code service.
		apiRouter.GET("/oauth/wechat", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.WeChatAuth)
		apiRouter.POST("/oauth/wechat/bind", middleware.UserAuth(), middleware.CriticalRateLimit(), controller.WeChatBind)
		// Registered OAuth providers use the unified route.
		apiRouter.GET("/oauth/:provider", middleware.CriticalRateLimit(), middleware.DisableCache(), middleware.TryUserAuth(), controller.HandleOAuth)
		apiRouter.GET("/ratio_config", middleware.CriticalRateLimit(), controller.GetRatioConfig)

		apiRouter.POST("/stripe/webhook", anonymousRequestBodyLimit, controller.StripeWebhook)
		apiRouter.POST("/creem/webhook", anonymousRequestBodyLimit, controller.CreemWebhook)
		apiRouter.POST("/waffo/webhook", anonymousRequestBodyLimit, controller.WaffoWebhook)
		// :env separates test vs prod URLs so the operator can register each
		// in Pancake's matching webhook slot; handler enforces env match.
		apiRouter.POST("/waffo-pancake/webhook/:env", anonymousRequestBodyLimit, controller.WaffoPancakeWebhook)

		// Universal secure verification routes
		apiRouter.GET("/verify/methods", middleware.UserAuth(), middleware.DisableCache(), controller.GetVerificationMethods)
		apiRouter.POST("/verify", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.UniversalVerify)

		userRoute := apiRouter.Group("/user")
		{
			userRoute.POST("/auth/refresh", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.RefreshAuth)
			userRoute.POST("/auth/logout", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.AuthLogout)
			userRoute.POST("/register", middleware.CriticalRateLimit(), anonymousRequestBodyLimit, middleware.TurnstileCheck(), controller.Register)
			userRoute.GET("/login/encryption-key", middleware.DisableCache(), controller.GetPasswordEncryptionKey)
			userRoute.POST("/login", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, middleware.TurnstileCheck(), controller.Login)
			userRoute.POST("/login/2fa", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.Verify2FALogin)
			userRoute.POST("/login/verify", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.VerifyLogin)
			userRoute.POST("/login/passkey/begin", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.LoginPasskeyBegin)
			userRoute.POST("/login/passkey/finish", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.LoginPasskeyFinish)
			userRoute.POST("/passkey/login/begin", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.PasskeyLoginBegin)
			userRoute.POST("/passkey/login/finish", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.PasskeyLoginFinish)
			//userRoute.POST("/tokenlog", middleware.CriticalRateLimit(), controller.TokenLog)
			userRoute.POST("/epay/notify", anonymousRequestBodyLimit, controller.EpayNotify)
			userRoute.GET("/epay/notify", controller.EpayNotify)
			userRoute.GET("/groups", controller.GetUserGroups)

			selfRoute := userRoute.Group("/")
			selfRoute.Use(middleware.DisableCache(), middleware.UserAuth())
			{
				selfRoute.GET("/sessions", middleware.DisableCache(), controller.GetLoginSessions)
				registerDashboardWrite(selfRoute, http.MethodDelete, "/sessions/:sid", "/sessions/:sid/revoke", middleware.DisableCache(), controller.DeleteLoginSession)
				selfRoute.POST("/sessions/revoke-others", middleware.DisableCache(), controller.RevokeOtherLoginSessions)
				selfRoute.GET("/self/groups", controller.GetUserGroups)
				selfRoute.GET("/self/profile-card", controller.GetSelfProfileCard)
				selfRoute.GET("/self", controller.GetSelf)
				selfRoute.GET("/models", controller.GetUserModels)
				selfRoute.PUT("/self", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.UpdateSelf)
				registerDashboardWrite(selfRoute, http.MethodDelete, "/self", "/self/close", middleware.DisableCache(), controller.DeleteSelf)
				accessTokenRoute := selfRoute.Group("/access_tokens")
				accessTokenRoute.Use(middleware.DisableCache())
				{
					accessTokenRoute.GET("", controller.ListAccessTokens)
					accessTokenRoute.GET("/catalog", controller.GetAccessTokenCatalog)
					accessTokenRoute.GET("/scopes", controller.GetAccessTokenScopes)
					accessTokenRoute.POST("", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.CreateAccessToken)
					registerDashboardWrite(accessTokenRoute, http.MethodPatch, "/:id", "/:id/update", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.UpdateAccessToken)
					registerDashboardWrite(accessTokenRoute, http.MethodDelete, "/:id", "/:id/delete", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.DeleteAccessToken)
					registerDashboardWrite(accessTokenRoute, http.MethodDelete, "/legacy", "/legacy/revoke", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.RevokeLegacyAccessToken)
				}
				selfRoute.GET("/passkey", controller.PasskeyStatus)
				selfRoute.POST("/passkey/register/begin", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyRegisterBegin)
				selfRoute.POST("/passkey/register/finish", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyRegisterFinish)
				selfRoute.POST("/passkey/verify/begin", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyVerifyBegin)
				selfRoute.POST("/passkey/verify/finish", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyVerifyFinish)
				registerDashboardWrite(selfRoute, http.MethodDelete, "/passkey", "/passkey/remove", middleware.DisableCache(), controller.PasskeyDelete)
				selfRoute.GET("/topup/info", controller.GetTopUpInfo)
				selfRoute.GET("/topup/self", controller.GetUserTopUps)
				selfRoute.POST("/pay", middleware.CriticalRateLimit(), controller.RequestEpay)
				selfRoute.POST("/amount", controller.RequestAmount)
				selfRoute.POST("/stripe/pay", middleware.CriticalRateLimit(), controller.RequestStripePay)
				selfRoute.POST("/stripe/amount", controller.RequestStripeAmount)
				selfRoute.POST("/creem/pay", middleware.CriticalRateLimit(), controller.RequestCreemPay)
				selfRoute.POST("/waffo/amount", controller.RequestWaffoAmount)
				selfRoute.POST("/waffo/pay", middleware.CriticalRateLimit(), controller.RequestWaffoPay)
				selfRoute.POST("/waffo-pancake/amount", controller.RequestWaffoPancakeAmount)
				selfRoute.POST("/waffo-pancake/pay", middleware.CriticalRateLimit(), controller.RequestWaffoPancakePay)
				selfRoute.PUT("/setting", controller.UpdateUserSetting)

				// 2FA routes
				selfRoute.GET("/2fa/status", controller.Get2FAStatus)
				selfRoute.POST("/2fa/setup", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.Setup2FA)
				selfRoute.POST("/2fa/enable", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.Enable2FA)
				selfRoute.POST("/2fa/disable", middleware.DisableCache(), controller.Disable2FA)
				selfRoute.POST("/2fa/backup_codes", middleware.DisableCache(), controller.RegenerateBackupCodes)

				// Custom OAuth bindings
				selfRoute.GET("/oauth/bindings", controller.GetUserOAuthBindings)
				registerDashboardWrite(selfRoute, http.MethodDelete, "/oauth/bindings/:provider_id", "/oauth/bindings/:provider_id/unbind", controller.UnbindCustomOAuth)
			}

			adminRoute := userRoute.Group("/")
			adminRoute.Use(middleware.AdminAuth())
			{
				adminRoute.GET("/", controller.GetAllUsers)
				adminRoute.GET("/companies", controller.GetUserCompanies)
				adminRoute.GET("/sales", controller.GetSalesUsers)
				adminRoute.GET("/topup", controller.GetAllTopUps)
				adminRoute.POST("/topup/complete", controller.AdminCompleteTopUp)
				adminRoute.GET("/search", controller.SearchUsers)
				adminRoute.GET("/:id/oauth/bindings", controller.GetUserOAuthBindingsByAdmin)
				registerDashboardWrite(adminRoute, http.MethodDelete, "/:id/oauth/bindings/:provider_id", "/:id/oauth/bindings/:provider_id/unbind", controller.UnbindCustomOAuthByAdmin)
				registerDashboardWrite(adminRoute, http.MethodDelete, "/:id/bindings/:binding_type", "/:id/bindings/:binding_type/clear", controller.AdminClearUserBinding)
				adminRoute.GET("/:id", controller.GetUser)
				adminRoute.POST("/", controller.CreateUser)
				adminRoute.POST("/manage", controller.ManageUser)
				adminRoute.PUT("/", controller.UpdateUser)
				registerDashboardWrite(adminRoute, http.MethodDelete, "/:id", "/:id/delete", controller.DeleteUser)
				registerDashboardWrite(adminRoute, http.MethodDelete, "/:id/reset_passkey", "/:id/reset_passkey", controller.AdminResetPasskey)

				// Admin 2FA routes
				adminRoute.GET("/2fa/stats", controller.Admin2FAStats)
				registerDashboardWrite(adminRoute, http.MethodDelete, "/:id/2fa", "/:id/2fa/disable", controller.AdminDisable2FA)
			}
		}

		// Subscription billing (plans, purchase, admin management)
		subscriptionRoute := apiRouter.Group("/subscription")
		subscriptionRoute.Use(middleware.UserAuth())
		{
			subscriptionRoute.GET("/plans", controller.GetSubscriptionPlans)
			subscriptionRoute.GET("/self", controller.GetSubscriptionSelf)
			subscriptionRoute.GET("/premium-models", controller.GetSubscriptionPremiumModels)
			subscriptionRoute.PUT("/self/preference", controller.UpdateSubscriptionPreference)
			subscriptionRoute.POST("/balance/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestBalancePay)
			subscriptionRoute.POST("/epay/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestEpay)
			subscriptionRoute.POST("/stripe/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestStripePay)
			subscriptionRoute.POST("/creem/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestCreemPay)
			subscriptionRoute.POST("/waffo-pancake/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestWaffoPancakePay)
		}
		subscriptionAdminRoute := apiRouter.Group("/subscription/admin")
		subscriptionAdminRoute.Use(middleware.AdminAuth())
		{
			subscriptionAdminRoute.GET("/premium-policy", controller.GetSubscriptionPremiumPolicy)
			subscriptionAdminRoute.PUT("/premium-policy", controller.UpdateSubscriptionPremiumPolicy)
			subscriptionAdminRoute.GET("/premium-model-options", controller.GetSubscriptionPremiumModelOptions)
			subscriptionAdminRoute.GET("/users/:id/premium-policy", controller.GetUserSubscriptionPremiumPolicy)
			subscriptionAdminRoute.PUT("/users/:id/premium-policy", controller.UpdateUserSubscriptionPremiumPolicy)
			subscriptionAdminRoute.GET("/company-options", controller.AdminListSubscriptionCompanyOptions)
			subscriptionAdminRoute.GET("/plans", controller.AdminListSubscriptionPlans)
			subscriptionAdminRoute.POST("/plans", controller.AdminCreateSubscriptionPlan)
			subscriptionAdminRoute.PUT("/plans/:id", controller.AdminUpdateSubscriptionPlan)
			registerDashboardWrite(subscriptionAdminRoute, http.MethodPatch, "/plans/:id", "/plans/:id/status", controller.AdminUpdateSubscriptionPlanStatus)
			subscriptionAdminRoute.POST("/plans/:id/subscribe-all", controller.AdminSubscribeAllUsersToPlan)
			subscriptionAdminRoute.POST("/bind", controller.AdminBindSubscription)
			subscriptionAdminRoute.POST("/plans/:id/subscriptions/reset", controller.AdminResetPlanSubscriptions)

			// User subscription management (admin)
			subscriptionAdminRoute.GET("/users/:id/subscriptions", controller.AdminListUserSubscriptions)
			subscriptionAdminRoute.POST("/users/:id/subscriptions", controller.AdminCreateUserSubscription)
			subscriptionAdminRoute.POST("/user_subscriptions/:id/increase-quota", controller.AdminIncreaseUserSubscriptionQuota)
			subscriptionAdminRoute.POST("/user_subscriptions/:id/decrease-quota", controller.AdminDecreaseUserSubscriptionQuota)
			subscriptionAdminRoute.POST("/users/:id/subscriptions/reset", controller.AdminResetUserSubscriptionsByPlan)
			subscriptionAdminRoute.POST("/user_subscriptions/:id/invalidate", controller.AdminInvalidateUserSubscription)
			registerDashboardWrite(subscriptionAdminRoute, http.MethodDelete, "/user_subscriptions/:id", "/user_subscriptions/:id/delete", controller.AdminDeleteUserSubscription)
		}

		// Subscription payment callbacks (no auth)
		apiRouter.POST("/subscription/epay/notify", anonymousRequestBodyLimit, controller.SubscriptionEpayNotify)
		apiRouter.GET("/subscription/epay/notify", controller.SubscriptionEpayNotify)
		apiRouter.GET("/subscription/epay/return", controller.SubscriptionEpayReturn)
		apiRouter.POST("/subscription/epay/return", anonymousRequestBodyLimit, controller.SubscriptionEpayReturn)
		modelSquareRoute := apiRouter.Group("/model-square")
		modelSquareRoute.Use(func(c *gin.Context) { c.Header("Cache-Control", "no-store") }, middleware.RootAuth())
		{
			modelSquareRoute.GET("/config", controller.GetModelSquareConfig)
			modelSquareRoute.PUT("/config", controller.UpdateModelSquareConfig)
		}
		optionRoute := apiRouter.Group("/option")
		optionRoute.Use(middleware.RootAuth())
		{
			optionRoute.GET("/", controller.GetOptions)
			optionRoute.GET("/request_policy", controller.GetRequestPolicy)
			registerDashboardWrite(optionRoute, http.MethodPatch, "/request_policy", "/request_policy", controller.UpdateRequestPolicy)
			optionRoute.PUT("/", controller.UpdateOption)
			optionRoute.PUT("/passkey/domains", controller.UpdatePasskeyDomains)
			optionRoute.GET("/model_pricing", controller.GetModelPricingConfig)
			optionRoute.GET("/model_pricing/issues", controller.GetModelPricingIssues)
			registerDashboardWrite(optionRoute, http.MethodPatch, "/model_pricing", "/model_pricing", controller.UpdateModelPricingConfig)
			optionRoute.POST("/model_pricing/convert", controller.PreviewModelPricingConversion)
			optionRoute.POST("/model_pricing/preview", controller.PreviewModelPricing)
			optionRoute.POST("/payment_compliance", controller.ConfirmPaymentCompliance)
			optionRoute.POST("/epay/probe", controller.ProbeEpaySettings)
			optionRoute.GET("/channel_affinity_cache", controller.GetChannelAffinityCacheStats)
			registerDashboardWrite(optionRoute, http.MethodDelete, "/channel_affinity_cache", "/channel_affinity_cache/clear", controller.ClearChannelAffinityCache)
			optionRoute.POST("/rest_model_ratio", controller.ResetModelRatio)
			optionRoute.GET("/waffo-pancake/catalog", controller.ListWaffoPancakeCatalog)
			optionRoute.POST("/waffo-pancake/pair", controller.CreateWaffoPancakePair)
			optionRoute.POST("/waffo-pancake/save", controller.SaveWaffoPancake)
			optionRoute.POST("/waffo-pancake/subscription-product", controller.CreateWaffoPancakeSubscriptionProduct)
			optionRoute.GET("/waffo-pancake/subscription-product-options", controller.ListWaffoPancakeSubscriptionProductOptions)
		}

		// Custom OAuth provider management (root only)
		customOAuthRoute := apiRouter.Group("/custom-oauth-provider")
		customOAuthRoute.Use(middleware.RootAuth())
		{
			customOAuthRoute.POST("/discovery", controller.FetchCustomOAuthDiscovery)
			customOAuthRoute.GET("/", controller.GetCustomOAuthProviders)
			customOAuthRoute.GET("/:id", controller.GetCustomOAuthProvider)
			customOAuthRoute.POST("/", controller.CreateCustomOAuthProvider)
			customOAuthRoute.PUT("/:id", controller.UpdateCustomOAuthProvider)
			registerDashboardWrite(customOAuthRoute, http.MethodDelete, "/:id", "/:id/delete", controller.DeleteCustomOAuthProvider)
		}
		companyRoute := apiRouter.Group("/company")
		companyRoute.Use(middleware.RootAuth())
		{
			companyRoute.GET("/", controller.ListCompanies)
			companyRoute.POST("/", controller.CreateCompany)
			companyRoute.GET("/:id", controller.GetCompany)
			companyRoute.PUT("/:id", controller.UpdateCompany)
			companyRoute.PATCH("/:id/status", controller.SetCompanyStatus)
			companyRoute.POST("/:id/test", controller.TestCompanyConnection)
		}
		performanceRoute := apiRouter.Group("/performance")
		performanceRoute.Use(middleware.RootAuth())
		{
			performanceRoute.GET("/stats", controller.GetPerformanceStats)
			registerDashboardWrite(performanceRoute, http.MethodDelete, "/disk_cache", "/disk_cache/clear", controller.ClearDiskCache)
			performanceRoute.POST("/reset_stats", controller.ResetPerformanceStats)
			performanceRoute.POST("/gc", controller.ForceGC)
			performanceRoute.GET("/logs", controller.GetLogFiles)
			registerDashboardWrite(performanceRoute, http.MethodDelete, "/logs", "/logs/clear", controller.CleanupLogFiles)
		}
		ratioSyncRoute := apiRouter.Group("/ratio_sync")
		ratioSyncRoute.Use(middleware.RootAuth())
		{
			ratioSyncRoute.GET("/channels", controller.GetSyncableChannels)
			ratioSyncRoute.POST("/fetch", controller.FetchUpstreamRatios)
		}
		taskPluginRoute := apiRouter.Group("/plugin/task")
		taskPluginRoute.Use(middleware.RootAuth())
		{
			taskPluginRoute.GET("", controller.ListTaskPlugins)
			taskPluginRoute.POST("", controller.UploadTaskPlugin)
			taskPluginRoute.PUT("", controller.UploadTaskPlugin)
			taskPluginRoute.GET("/runtime/status", controller.GetTaskPluginRuntime)
			taskPluginRoute.GET("/marketplace/sources", controller.GetTaskPluginMarketplaceSources)
			taskPluginRoute.PUT("/marketplace/sources", controller.UpdateTaskPluginMarketplaceSources)
			taskPluginRoute.GET("/:key", controller.GetTaskPlugin)
			taskPluginRoute.GET("/:key/icon", controller.GetTaskPluginIcon)
			taskPluginRoute.GET("/:key/versions", controller.GetTaskPluginVersions)
			taskPluginRoute.POST("/:key/activate", controller.ActivateTaskPlugin)
			taskPluginRoute.POST("/:key/status", controller.SetTaskPluginStatus)
			taskPluginRoute.POST("/:key/dryrun", controller.DryRunTaskPlugin)
			registerDashboardWrite(taskPluginRoute, http.MethodDelete, "/:key/versions/:version", "/:key/versions/:version/delete", controller.DeleteTaskPluginVersion)
		}
		handlePermissionRoute(apiRouter.Group("", middleware.AdminAuth()), http.MethodGet, "/task_plugin_options", authz.TaskPluginBind, controller.GetTaskPluginOptions)
		// Channel editors read the instances to bind them; changing them is
		// plugin management, as installing a plugin is.
		handlePermissionRoute(apiRouter.Group("", middleware.AdminAuth()), http.MethodGet, "/request_plugin/instances", authz.TaskPluginBind, controller.GetRequestPluginInstances)
		requestPluginRoute := apiRouter.Group("/request_plugin")
		requestPluginRoute.Use(middleware.RootAuth())
		{
			requestPluginRoute.PUT("/instances", controller.UpdateRequestPluginInstances)
			requestPluginRoute.POST("/dry_run", controller.DryRunRequestPlugins)
		}
		registerChannelRoutes(apiRouter)
		registerAuthzRoutes(apiRouter)
		departmentRoute := apiRouter.Group("/department")
		departmentRoute.Use(middleware.UserAuth(), middleware.DataOverviewAccessCheck())
		{
			departmentRoute.GET("/tree", controller.GetDepartmentTree)
			departmentRoute.GET("/company-subtree", controller.GetCompanyDepartmentSubtree)
			departmentRoute.POST("/overview", controller.GetDepartmentOverview)
			departmentRoute.POST("/stats", controller.GetDepartmentStats)
			departmentRoute.POST("/sub-stats", controller.GetSubDepartmentStats)
			departmentRoute.POST("/usage-analysis", controller.GetUsageAnalysis)
			departmentRoute.POST("/logs", controller.GetDepartmentLogs)
			departmentRoute.POST("/user-logs", controller.GetDepartmentUserLogs)
			departmentRoute.POST("/users", controller.GetDepartmentUsers)
			departmentRoute.POST("/user-rankings", controller.GetDepartmentUserRankings)
			departmentRoute.POST("/user-usage-analysis", controller.GetUserUsageAnalysis)
		}
		adminDepartmentRoute := apiRouter.Group("/department")
		adminDepartmentRoute.Use(middleware.AdminAuth())
		{
			adminDepartmentRoute.GET("/full-tree", controller.GetFullDepartmentTreeForAdmin)
		}
		reportNotifyRoute := apiRouter.Group("/report-notify-setting")
		reportNotifyRoute.Use(middleware.UserAuth(), middleware.DataOverviewAccessCheck())
		{
			reportNotifyRoute.GET("/self", controller.GetReportNotifySetting)
			reportNotifyRoute.PUT("/self", controller.UpdateReportNotifySetting)
		}
		tokenRoute := apiRouter.Group("/token")
		tokenRoute.Use(middleware.UserAuth())
		tokenRoute.Use(middleware.TokenOperationAudit())
		{
			tokenRoute.GET("/", controller.GetAllTokens)
			tokenRoute.GET("/search", middleware.SearchRateLimit(), controller.SearchTokens)
			tokenRoute.GET("/auto-groups", controller.GetTokenAutoGroups)
			tokenRoute.GET("/:id", controller.GetToken)
			tokenRoute.POST("/:id/key", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.GetTokenKey)
			tokenRoute.POST("/", controller.AddToken)
			tokenRoute.PUT("/", controller.UpdateToken)
			registerDashboardWrite(tokenRoute, http.MethodDelete, "/:id", "/:id/delete", controller.DeleteToken)
			tokenRoute.POST("/batch", controller.DeleteTokenBatch)
			tokenRoute.POST("/batch/keys", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.GetTokenKeysBatch)
		}

		usageRoute := apiRouter.Group("/usage")
		usageRoute.Use(middleware.CORS(), middleware.CriticalRateLimit())
		{
			tokenUsageRoute := usageRoute.Group("/token")
			tokenUsageRoute.Use(middleware.TokenAuthReadOnly())
			{
				tokenUsageRoute.GET("/", controller.GetTokenUsage)
			}
		}
		handlePermissionRoute(
			apiRouter.Group("", middleware.DisableCache(), middleware.AdminAuth()),
			http.MethodGet,
			"/audit",
			authz.AuditRead,
			controller.GetAuditLogs,
		)
		apiRouter.GET("/audit/self", middleware.DisableCache(), middleware.UserAuth(), controller.GetAuditLogs)
		logRoute := apiRouter.Group("/log")
		logRoute.GET("/", middleware.AdminAuth(), controller.GetAllLogs)
		logRoute.GET("/export", middleware.DisableCache(), middleware.RootAuth(), controller.ExportLogs)
		logRoute.GET("/self/export", middleware.DisableCache(), middleware.RootAuth(), controller.ExportSelfLogs)
		logRoute.GET("/key-names", middleware.AdminAuth(), middleware.SearchRateLimit(), controller.GetLogKeySuggestions)
		logRoute.GET("/self/key-names", middleware.UserAuth(), middleware.SearchRateLimit(), controller.GetSelfLogKeySuggestions)
		logRoute.GET("/stat", middleware.AdminAuth(), controller.GetLogsStat)
		logRoute.GET("/self/stat", middleware.UserAuth(), controller.GetLogsSelfStat)
		logRoute.GET("/channel_affinity_usage_cache", middleware.AdminAuth(), controller.GetChannelAffinityUsageCacheStats)
		logRoute.GET("/search", middleware.AdminAuth(), controller.SearchAllLogs)
		logRoute.GET("/self", middleware.UserAuth(), controller.GetUserLogs)
		logRoute.GET("/self/search", middleware.UserAuth(), middleware.SearchRateLimit(), controller.SearchUserLogs)

		requestMessageRoute := apiRouter.Group("/request_message")
		requestMessageRoute.GET("/", middleware.RootAuth(), controller.GetRequestMessages)
		requestMessageRoute.POST("/batch", middleware.RootAuth(), controller.GetRequestMessagesBatch)
		requestMessageRoute.POST("/notify-violation", middleware.RootAuth(), controller.NotifyRequestMessageViolation)
		requestMessageRoute.POST("/notice-preview", middleware.RootAuth(), controller.PreviewRequestMessageNotice)
		requestMessageRoute.GET("/self", middleware.UserAuth(), controller.GetUserRequestMessages)
		requestMessageRoute.POST("/self/batch", middleware.UserAuth(), controller.GetUserRequestMessagesBatch)

		systemTaskRoute := apiRouter.Group("/system-task")
		systemTaskRoute.Use(middleware.RootAuth())
		{
			systemTaskRoute.POST("/log-cleanup", controller.CreateLogCleanupSystemTask)
			systemTaskRoute.GET("/list", controller.ListSystemTasks)
			registerDashboardWrite(systemTaskRoute, http.MethodDelete, "/history", "/history/clear", controller.DeleteSystemTaskHistory)
			systemTaskRoute.GET("/current", controller.GetCurrentSystemTask)
			systemTaskRoute.GET("/:task_id", controller.GetSystemTask)
		}
		systemInfoRoute := apiRouter.Group("/system-info")
		systemInfoRoute.Use(middleware.RootAuth())
		{
			systemInfoRoute.GET("/instances", controller.ListSystemInstances)
			systemInfoRoute.GET("/sync", controller.GetNodeSync)
			registerDashboardWrite(systemInfoRoute, http.MethodDelete, "/stale-instances", "/stale-instances/clear", controller.DeleteStaleSystemInstances)
			registerDashboardWrite(systemInfoRoute, http.MethodDelete, "/instances/:node_name", "/instances/:node_name/delete", controller.DeleteStaleSystemInstance)
		}

		dataRoute := apiRouter.Group("/data")
		dataRoute.GET("/perf-metrics/summary", middleware.DisableCache(), middleware.AdminAuth(), controller.GetDashboardPerfMetricsSummary)
		dataRoute.GET("/", middleware.AdminAuth(), controller.GetAllQuotaDates)
		dataRoute.GET("/users", middleware.AdminAuth(), controller.GetQuotaDatesByUser)
		dataRoute.GET("/self", middleware.UserAuth(), controller.GetUserQuotaDates)
		dataRoute.GET("/flow", middleware.AdminAuth(), controller.GetAllFlowQuotaDates)
		dataRoute.GET("/flow/self", middleware.UserAuth(), controller.GetUserFlowQuotaDates)

		securityAuditRoute := apiRouter.Group("/security_audit")
		securityAuditRoute.Use(middleware.RootAuth())
		{
			securityAuditRoute.GET("/setting", controller.GetSecurityAuditSetting)
			securityAuditRoute.GET("/off_hours", controller.GetOffHoursUsage)
			securityAuditRoute.POST("/off_hours/notify-violation", controller.NotifyOffHoursViolation)
			securityAuditRoute.POST("/off_hours/notice-preview", controller.PreviewOffHoursViolationNotice)
			securityAuditRoute.GET("/image_studio", controller.GetImageStudioAudit)
			securityAuditRoute.DELETE("/image_studio/:id", controller.DeleteImageStudioAudit)
		}

		logRoute.Use(middleware.CORS(), middleware.CriticalRateLimit())
		{
			logRoute.GET("/token", middleware.TokenAuthReadOnly(), controller.GetLogByKey)
		}
		groupRoute := apiRouter.Group("/group")
		groupRoute.Use(middleware.AdminAuth())
		{
			groupRoute.GET("/", controller.GetGroups)
		}

		prefillGroupRoute := apiRouter.Group("/prefill_group")
		prefillGroupRoute.Use(middleware.AdminAuth())
		{
			prefillGroupRoute.GET("/", controller.GetPrefillGroups)
			prefillGroupRoute.POST("/", controller.CreatePrefillGroup)
			prefillGroupRoute.PUT("/", controller.UpdatePrefillGroup)
			registerDashboardWrite(prefillGroupRoute, http.MethodDelete, "/:id", "/:id/delete", controller.DeletePrefillGroup)
		}

		mjRoute := apiRouter.Group("/mj")
		mjRoute.GET("/self", middleware.UserAuth(), controller.GetUserMidjourney)
		mjRoute.GET("/", middleware.AdminAuth(), controller.GetAllMidjourney)

		taskRoute := apiRouter.Group("/task")
		{
			taskRoute.GET("/self", middleware.UserAuth(), controller.GetUserTask)
			taskRoute.GET("", middleware.AdminAuth(), controller.GetAllTask)
			taskRoute.GET("/:task_id/artifacts", middleware.UserAuth(), controller.GetDashboardTaskArtifacts)
		}

		vendorRoute := apiRouter.Group("/vendors")
		vendorRoute.Use(middleware.RootAuth())
		{
			vendorRoute.POST("/operations/preview", controller.PreviewVendorOperation)
			vendorRoute.POST("/operations", controller.ApplyVendorOperation)
			vendorRoute.GET("/", controller.GetAllVendors)
			vendorRoute.GET("/search", controller.SearchVendors)
			vendorRoute.GET("/:id", controller.GetVendorMeta)
			vendorRoute.POST("/", controller.CreateVendorMeta)
			vendorRoute.PUT("/", controller.UpdateVendorMeta)
			registerDashboardWrite(vendorRoute, http.MethodDelete, "/:id", "/:id/delete", controller.DeleteVendorMeta)
		}

		modelsRoute := apiRouter.Group("/models")
		modelsRoute.Use(middleware.RootAuth())
		{
			modelsRoute.GET("/sync_upstream/preview", controller.SyncUpstreamPreview)
			modelsRoute.POST("/sync_upstream", controller.SyncUpstreamModels)
			modelsRoute.POST("/delete", controller.BatchDeleteModelMeta)
			modelsRoute.GET("/missing", controller.GetMissingModels)
			modelsRoute.GET("/square_usage", controller.GetModelSquareUsage)
			modelsRoute.GET("/", controller.GetAllModelsMeta)
			modelsRoute.GET("/search", controller.SearchModelsMeta)
			modelsRoute.GET("/:id", controller.GetModelMeta)
			modelsRoute.POST("/", controller.CreateModelMeta)
			modelsRoute.PUT("/", controller.UpdateModelMeta)
			registerDashboardWrite(modelsRoute, http.MethodDelete, "/:id", "/:id/delete", controller.DeleteModelMeta)
		}

		// Deployments (model deployment management)
		deploymentsRoute := apiRouter.Group("/deployments")
		deploymentsRoute.Use(middleware.RootAuth())
		{
			deploymentsRoute.GET("/settings", controller.GetModelDeploymentSettings)
			deploymentsRoute.POST("/settings/test-connection", controller.TestIoNetConnection)
			deploymentsRoute.GET("/", controller.GetAllDeployments)
			deploymentsRoute.GET("/search", controller.SearchDeployments)
			deploymentsRoute.POST("/test-connection", controller.TestIoNetConnection)
			deploymentsRoute.GET("/hardware-types", controller.GetHardwareTypes)
			deploymentsRoute.GET("/locations", controller.GetLocations)
			deploymentsRoute.GET("/available-replicas", controller.GetAvailableReplicas)
			deploymentsRoute.POST("/price-estimation", controller.GetPriceEstimation)
			deploymentsRoute.GET("/check-name", controller.CheckClusterNameAvailability)
			deploymentsRoute.POST("/", controller.CreateDeployment)

			deploymentsRoute.GET("/:id", controller.GetDeployment)
			deploymentsRoute.GET("/:id/logs", controller.GetDeploymentLogs)
			deploymentsRoute.GET("/:id/containers", controller.ListDeploymentContainers)
			deploymentsRoute.GET("/:id/containers/:container_id", controller.GetContainerDetails)
			deploymentsRoute.PUT("/:id", controller.UpdateDeployment)
			deploymentsRoute.PUT("/:id/name", controller.UpdateDeploymentName)
			deploymentsRoute.POST("/:id/extend", controller.ExtendDeployment)
			registerDashboardWrite(deploymentsRoute, http.MethodDelete, "/:id", "/:id/delete", controller.DeleteDeployment)
		}
	}
}

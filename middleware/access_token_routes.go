package middleware

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/authz"
)

type accessTokenRuleKind int

const (
	// accessTokenRuleScope requires the token to carry scope.
	accessTokenRuleScope accessTokenRuleKind = iota + 1
	// accessTokenRuleAny accepts every valid scoped token; the handler applies
	// its own checks.
	accessTokenRuleAny
	// accessTokenRuleSession rejects every access token, legacy ones included.
	accessTokenRuleSession
)

type accessTokenRouteRule struct {
	kind  accessTokenRuleKind
	scope string
}

var (
	accessTokenAnyRule     = accessTokenRouteRule{kind: accessTokenRuleAny}
	accessTokenSessionRule = accessTokenRouteRule{kind: accessTokenRuleSession}
)

func accessTokenScopeRule(scope string) accessTokenRouteRule {
	return accessTokenRouteRule{kind: accessTokenRuleScope, scope: scope}
}

// accessTokenRouteRules declares the token rule of every dashboard route that
// is not guarded by RequirePermission, keyed by method and gin full path.
// Casbin-guarded routes declare themselves through
// DeclareAccessTokenPermissionRoute when they are registered.
var accessTokenRouteRules = map[string]accessTokenRouteRule{
	// router/api-router.go: top level
	"GET /api/models":                   accessTokenScopeRule("profile:read"),
	"GET /api/status/test":              accessTokenScopeRule("log:read"),
	"GET /api/pricing":                  accessTokenAnyRule,
	"GET /api/perf-metrics/summary":     accessTokenAnyRule,
	"GET /api/perf-metrics":             accessTokenAnyRule,
	"GET /api/rankings":                 accessTokenAnyRule,
	"GET /api/smtp_audit":               accessTokenSessionRule,
	"GET /api/smtp_audit/:id":           accessTokenSessionRule,
	"POST /api/oauth/state":             accessTokenSessionRule,
	"POST /api/oauth/email/bind/start":  accessTokenScopeRule("account_security:write"),
	"POST /api/oauth/email/bind/resend": accessTokenScopeRule("account_security:write"),
	"POST /api/oauth/email/bind":        accessTokenScopeRule("account_security:write"),
	"POST /api/oauth/wechat/bind":       accessTokenScopeRule("account_security:write"),
	"GET /api/oauth/:provider":          accessTokenSessionRule,
	"GET /api/verify/methods":           accessTokenAnyRule,
	"POST /api/verify":                  accessTokenAnyRule,

	// router/api-router.go: /api/user (self)
	"GET /api/user/sessions":                       accessTokenSessionRule,
	"DELETE /api/user/sessions/:sid":               accessTokenSessionRule,
	"POST /api/user/sessions/revoke-others":        accessTokenSessionRule,
	"GET /api/user/self/groups":                    accessTokenScopeRule("profile:read"),
	"GET /api/user/self":                           accessTokenScopeRule("profile:read"),
	"GET /api/user/models":                         accessTokenScopeRule("profile:read"),
	"PUT /api/user/self":                           accessTokenScopeRule("profile:write"),
	"DELETE /api/user/self":                        accessTokenScopeRule("account_security:write"),
	"GET /api/user/access_tokens":                  accessTokenSessionRule,
	"GET /api/user/access_tokens/catalog":          accessTokenSessionRule,
	"GET /api/user/access_tokens/scopes":           accessTokenSessionRule,
	"POST /api/user/access_tokens":                 accessTokenSessionRule,
	"PATCH /api/user/access_tokens/:id":            accessTokenSessionRule,
	"DELETE /api/user/access_tokens/:id":           accessTokenSessionRule,
	"DELETE /api/user/access_tokens/legacy":        accessTokenSessionRule,
	"GET /api/user/passkey":                        accessTokenScopeRule("account_security:read"),
	"POST /api/user/passkey/register/begin":        accessTokenScopeRule("account_security:write"),
	"POST /api/user/passkey/register/finish":       accessTokenScopeRule("account_security:write"),
	"POST /api/user/passkey/verify/begin":          accessTokenAnyRule,
	"POST /api/user/passkey/verify/finish":         accessTokenAnyRule,
	"DELETE /api/user/passkey":                     accessTokenScopeRule("account_security:write"),
	"GET /api/user/topup/info":                     accessTokenScopeRule("wallet:read"),
	"GET /api/user/topup/self":                     accessTokenScopeRule("wallet:read"),
	"POST /api/user/pay":                           accessTokenScopeRule("wallet:write"),
	"POST /api/user/amount":                        accessTokenScopeRule("wallet:read"),
	"POST /api/user/stripe/pay":                    accessTokenScopeRule("wallet:write"),
	"POST /api/user/stripe/amount":                 accessTokenScopeRule("wallet:read"),
	"POST /api/user/creem/pay":                     accessTokenScopeRule("wallet:write"),
	"POST /api/user/waffo/amount":                  accessTokenScopeRule("wallet:read"),
	"POST /api/user/waffo/pay":                     accessTokenScopeRule("wallet:write"),
	"POST /api/user/waffo-pancake/amount":          accessTokenScopeRule("wallet:read"),
	"POST /api/user/waffo-pancake/pay":             accessTokenScopeRule("wallet:write"),
	"PUT /api/user/setting":                        accessTokenScopeRule("profile:write"),
	"GET /api/user/2fa/status":                     accessTokenScopeRule("account_security:read"),
	"POST /api/user/2fa/setup":                     accessTokenScopeRule("account_security:write"),
	"POST /api/user/2fa/enable":                    accessTokenScopeRule("account_security:write"),
	"POST /api/user/2fa/disable":                   accessTokenScopeRule("account_security:write"),
	"POST /api/user/2fa/backup_codes":              accessTokenScopeRule("account_security:write"),
	"GET /api/user/oauth/bindings":                 accessTokenScopeRule("account_security:read"),
	"DELETE /api/user/oauth/bindings/:provider_id": accessTokenScopeRule("account_security:write"),

	// router/api-router.go: /api/user (admin)
	"GET /api/user/":                                   accessTokenScopeRule("user:read"),
	"GET /api/user/topup":                              accessTokenScopeRule("billing:read"),
	"POST /api/user/topup/complete":                    accessTokenScopeRule("billing:write"),
	"GET /api/user/search":                             accessTokenScopeRule("user:read"),
	"GET /api/user/:id/oauth/bindings":                 accessTokenScopeRule("user:read"),
	"DELETE /api/user/:id/oauth/bindings/:provider_id": accessTokenScopeRule("user:write"),
	"DELETE /api/user/:id/bindings/:binding_type":      accessTokenScopeRule("user:write"),
	"GET /api/user/:id":                                accessTokenScopeRule("user:read"),
	"POST /api/user/":                                  accessTokenScopeRule("user:write"),
	"POST /api/user/manage":                            accessTokenScopeRule("user:write"),
	"PUT /api/user/":                                   accessTokenScopeRule("user:write"),
	"DELETE /api/user/:id":                             accessTokenScopeRule("user:write"),
	"DELETE /api/user/:id/reset_passkey":               accessTokenScopeRule("user:write"),
	"GET /api/user/2fa/stats":                          accessTokenScopeRule("user:read"),
	"DELETE /api/user/:id/2fa":                         accessTokenScopeRule("user:write"),

	// router/api-router.go: /api/subscription
	"GET /api/subscription/plans":                                    accessTokenScopeRule("wallet:read"),
	"GET /api/subscription/self":                                     accessTokenScopeRule("wallet:read"),
	"PUT /api/subscription/self/preference":                          accessTokenScopeRule("wallet:write"),
	"POST /api/subscription/balance/pay":                             accessTokenScopeRule("wallet:write"),
	"POST /api/subscription/epay/pay":                                accessTokenScopeRule("wallet:write"),
	"POST /api/subscription/stripe/pay":                              accessTokenScopeRule("wallet:write"),
	"POST /api/subscription/creem/pay":                               accessTokenScopeRule("wallet:write"),
	"POST /api/subscription/waffo-pancake/pay":                       accessTokenScopeRule("wallet:write"),
	"GET /api/subscription/admin/plans":                              accessTokenScopeRule("billing:read"),
	"POST /api/subscription/admin/plans":                             accessTokenScopeRule("billing:write"),
	"PUT /api/subscription/admin/plans/:id":                          accessTokenScopeRule("billing:write"),
	"PATCH /api/subscription/admin/plans/:id":                        accessTokenScopeRule("billing:write"),
	"POST /api/subscription/admin/bind":                              accessTokenScopeRule("billing:write"),
	"POST /api/subscription/admin/plans/:id/subscriptions/reset":     accessTokenScopeRule("billing:write"),
	"GET /api/subscription/admin/users/:id/subscriptions":            accessTokenScopeRule("billing:read"),
	"POST /api/subscription/admin/users/:id/subscriptions":           accessTokenScopeRule("billing:write"),
	"POST /api/subscription/admin/users/:id/subscriptions/reset":     accessTokenScopeRule("billing:write"),
	"POST /api/subscription/admin/user_subscriptions/:id/invalidate": accessTokenScopeRule("billing:write"),
	"DELETE /api/subscription/admin/user_subscriptions/:id":          accessTokenScopeRule("billing:write"),

	// router/api-router.go: /api/option
	"GET /api/option/":                                           accessTokenScopeRule("option:read"),
	"GET /api/option/request_policy":                             accessTokenScopeRule("option:read"),
	"PATCH /api/option/request_policy":                           accessTokenScopeRule("option:write"),
	"PUT /api/option/":                                           accessTokenScopeRule("option:write"),
	"PUT /api/option/passkey/domains":                            accessTokenScopeRule("option:write"),
	"GET /api/option/model_pricing":                              accessTokenScopeRule("option:read"),
	"GET /api/option/model_pricing/issues":                       accessTokenScopeRule("option:read"),
	"PATCH /api/option/model_pricing":                            accessTokenScopeRule("option:write"),
	"POST /api/option/model_pricing/convert":                     accessTokenScopeRule("option:read"),
	"POST /api/option/model_pricing/preview":                     accessTokenScopeRule("option:read"),
	"POST /api/option/payment_compliance":                        accessTokenSessionRule,
	"POST /api/option/epay/probe":                                accessTokenScopeRule("option:write"),
	"GET /api/option/channel_affinity_cache":                     accessTokenScopeRule("option:read"),
	"DELETE /api/option/channel_affinity_cache":                  accessTokenScopeRule("option:write"),
	"POST /api/option/rest_model_ratio":                          accessTokenScopeRule("option:write"),
	"GET /api/option/waffo-pancake/catalog":                      accessTokenScopeRule("option:read"),
	"POST /api/option/waffo-pancake/pair":                        accessTokenScopeRule("option:write"),
	"POST /api/option/waffo-pancake/save":                        accessTokenScopeRule("option:write"),
	"POST /api/option/waffo-pancake/subscription-product":        accessTokenScopeRule("option:write"),
	"GET /api/option/waffo-pancake/subscription-product-options": accessTokenScopeRule("option:read"),

	// router/api-router.go: /api/custom-oauth-provider, /api/ratio_sync
	"POST /api/custom-oauth-provider/discovery": accessTokenScopeRule("option:write"),
	"GET /api/custom-oauth-provider/":           accessTokenScopeRule("option:read"),
	"GET /api/custom-oauth-provider/:id":        accessTokenScopeRule("option:read"),
	"POST /api/custom-oauth-provider/":          accessTokenScopeRule("option:write"),
	"PUT /api/custom-oauth-provider/:id":        accessTokenScopeRule("option:write"),
	"DELETE /api/custom-oauth-provider/:id":     accessTokenScopeRule("option:write"),
	"GET /api/ratio_sync/channels":              accessTokenScopeRule("option:read"),
	"POST /api/ratio_sync/fetch":                accessTokenScopeRule("option:write"),

	// router/api-router.go: /api/performance, /api/system-task, /api/system-info
	"GET /api/performance/stats":                   accessTokenScopeRule("ops:read"),
	"DELETE /api/performance/disk_cache":           accessTokenScopeRule("ops:write"),
	"POST /api/performance/reset_stats":            accessTokenScopeRule("ops:write"),
	"POST /api/performance/gc":                     accessTokenScopeRule("ops:write"),
	"GET /api/performance/logs":                    accessTokenScopeRule("ops:read"),
	"DELETE /api/performance/logs":                 accessTokenScopeRule("ops:write"),
	"POST /api/system-task/log-cleanup":            accessTokenScopeRule("ops:write"),
	"GET /api/system-task/list":                    accessTokenScopeRule("ops:read"),
	"DELETE /api/system-task/history":              accessTokenScopeRule("ops:write"),
	"GET /api/system-task/current":                 accessTokenScopeRule("ops:read"),
	"GET /api/system-task/:task_id":                accessTokenScopeRule("ops:read"),
	"GET /api/system-info/instances":               accessTokenScopeRule("ops:read"),
	"GET /api/system-info/sync":                    accessTokenScopeRule("ops:read"),
	"DELETE /api/system-info/stale-instances":      accessTokenScopeRule("ops:write"),
	"DELETE /api/system-info/instances/:node_name": accessTokenScopeRule("ops:write"),

	// router/api-router.go: /api/plugin/task
	"GET /api/plugin/task":                           accessTokenScopeRule("plugin:read"),
	"POST /api/plugin/task":                          accessTokenScopeRule("plugin:write"),
	"PUT /api/plugin/task":                           accessTokenScopeRule("plugin:write"),
	"GET /api/plugin/task/runtime/status":            accessTokenScopeRule("plugin:read"),
	"GET /api/plugin/task/marketplace/sources":       accessTokenScopeRule("plugin:read"),
	"PUT /api/plugin/task/marketplace/sources":       accessTokenScopeRule("plugin:write"),
	"GET /api/plugin/task/:key":                      accessTokenScopeRule("plugin:read"),
	"GET /api/plugin/task/:key/icon":                 accessTokenScopeRule("plugin:read"),
	"GET /api/plugin/task/:key/versions":             accessTokenScopeRule("plugin:read"),
	"POST /api/plugin/task/:key/activate":            accessTokenScopeRule("plugin:write"),
	"POST /api/plugin/task/:key/status":              accessTokenScopeRule("plugin:write"),
	"POST /api/plugin/task/:key/dryrun":              accessTokenScopeRule("plugin:write"),
	"DELETE /api/plugin/task/:key/versions/:version": accessTokenScopeRule("plugin:write"),
	// router/api-router.go: /api/request_plugin
	"PUT /api/request_plugin/instances": accessTokenScopeRule("plugin:write"),
	"POST /api/request_plugin/dry_run":  accessTokenScopeRule("plugin:write"),

	// router/channel-router.go: the key route is RootAuth, not Casbin-guarded.
	"POST /api/channel/:id/key": accessTokenScopeRule(service.AccessTokenScopeOf(authz.ChannelSecretView)),

	// router/authz-router.go
	"GET /api/authz/catalog": accessTokenScopeRule("user:read"),

	// router/api-router.go: /api/token
	"GET /api/token/":            accessTokenScopeRule("api_key:read"),
	"GET /api/token/search":      accessTokenScopeRule("api_key:read"),
	"GET /api/token/auto-groups": accessTokenScopeRule("api_key:read"),
	"GET /api/token/:id":         accessTokenScopeRule("api_key:read"),
	"POST /api/token/:id/key":    accessTokenScopeRule("api_key:reveal"),
	"POST /api/token/":           accessTokenScopeRule("api_key:write"),
	"PUT /api/token/":            accessTokenScopeRule("api_key:write"),
	"DELETE /api/token/:id":      accessTokenScopeRule("api_key:write"),
	"POST /api/token/batch":      accessTokenScopeRule("api_key:write"),
	"POST /api/token/batch/keys": accessTokenScopeRule("api_key:reveal"),

	// router/api-router.go: /api/audit, /api/log, /api/data
	"GET /api/audit/self":                       accessTokenScopeRule("usage:read"),
	"GET /api/log/":                             accessTokenScopeRule("log:read"),
	"GET /api/log/key-names":                    accessTokenScopeRule("log:read"),
	"GET /api/log/self/key-names":               accessTokenScopeRule("usage:read"),
	"GET /api/log/stat":                         accessTokenScopeRule("log:read"),
	"GET /api/log/self/stat":                    accessTokenScopeRule("usage:read"),
	"GET /api/log/channel_affinity_usage_cache": accessTokenScopeRule("log:read"),
	"GET /api/log/search":                       accessTokenScopeRule("log:read"),
	"GET /api/log/self":                         accessTokenScopeRule("usage:read"),
	"GET /api/log/self/search":                  accessTokenScopeRule("usage:read"),
	"GET /api/log/export":                       accessTokenScopeRule("log:read"),
	"GET /api/log/self/export":                  accessTokenScopeRule("usage:read"),
	"GET /api/data/":                            accessTokenScopeRule("log:read"),
	"GET /api/data/perf-metrics/summary":        accessTokenScopeRule("log:read"),
	"GET /api/data/users":                       accessTokenScopeRule("log:read"),
	"GET /api/data/self":                        accessTokenScopeRule("usage:read"),
	"GET /api/data/flow":                        accessTokenScopeRule("log:read"),
	"GET /api/data/flow/self":                   accessTokenScopeRule("usage:read"),

	// router/api-router.go: /api/group, /api/prefill_group
	"GET /api/group/":               accessTokenScopeRule("group:read"),
	"GET /api/prefill_group/":       accessTokenScopeRule("group:read"),
	"POST /api/prefill_group/":      accessTokenScopeRule("group:write"),
	"PUT /api/prefill_group/":       accessTokenScopeRule("group:write"),
	"DELETE /api/prefill_group/:id": accessTokenScopeRule("group:write"),

	// router/api-router.go: /api/mj, /api/task
	"GET /api/mj/self":                 accessTokenScopeRule("usage:read"),
	"GET /api/mj/":                     accessTokenScopeRule("log:read"),
	"GET /api/task/self":               accessTokenScopeRule("usage:read"),
	"GET /api/task":                    accessTokenScopeRule("log:read"),
	"GET /api/task/:task_id/artifacts": accessTokenScopeRule("usage:read"),

	// router/api-router.go: /api/vendors, /api/models (admin)
	"POST /api/vendors/operations/preview":  accessTokenScopeRule("model:read"),
	"POST /api/vendors/operations":          accessTokenScopeRule("model:write"),
	"GET /api/vendors/":                     accessTokenScopeRule("model:read"),
	"GET /api/vendors/search":               accessTokenScopeRule("model:read"),
	"GET /api/vendors/:id":                  accessTokenScopeRule("model:read"),
	"POST /api/vendors/":                    accessTokenScopeRule("model:write"),
	"PUT /api/vendors/":                     accessTokenScopeRule("model:write"),
	"DELETE /api/vendors/:id":               accessTokenScopeRule("model:write"),
	"GET /api/models/sync_upstream/preview": accessTokenScopeRule("model:read"),
	"POST /api/models/sync_upstream":        accessTokenScopeRule("model:write"),
	"POST /api/models/delete":               accessTokenScopeRule("model:write"),
	"GET /api/models/missing":               accessTokenScopeRule("model:read"),
	"GET /api/models/square_usage":          accessTokenScopeRule("log:read"),
	"GET /api/models/":                      accessTokenScopeRule("model:read"),
	"GET /api/models/search":                accessTokenScopeRule("model:read"),
	"GET /api/models/:id":                   accessTokenScopeRule("model:read"),
	"POST /api/models/":                     accessTokenScopeRule("model:write"),
	"PUT /api/models/":                      accessTokenScopeRule("model:write"),
	"DELETE /api/models/:id":                accessTokenScopeRule("model:write"),

	// router/api-router.go: /api/deployments
	"GET /api/deployments/settings":                     accessTokenScopeRule("deployment:read"),
	"POST /api/deployments/settings/test-connection":    accessTokenScopeRule("deployment:write"),
	"GET /api/deployments/":                             accessTokenScopeRule("deployment:read"),
	"GET /api/deployments/search":                       accessTokenScopeRule("deployment:read"),
	"POST /api/deployments/test-connection":             accessTokenScopeRule("deployment:write"),
	"GET /api/deployments/hardware-types":               accessTokenScopeRule("deployment:read"),
	"GET /api/deployments/locations":                    accessTokenScopeRule("deployment:read"),
	"GET /api/deployments/available-replicas":           accessTokenScopeRule("deployment:read"),
	"POST /api/deployments/price-estimation":            accessTokenScopeRule("deployment:read"),
	"GET /api/deployments/check-name":                   accessTokenScopeRule("deployment:read"),
	"POST /api/deployments/":                            accessTokenScopeRule("deployment:write"),
	"GET /api/deployments/:id":                          accessTokenScopeRule("deployment:read"),
	"GET /api/deployments/:id/logs":                     accessTokenScopeRule("deployment:read"),
	"GET /api/deployments/:id/containers":               accessTokenScopeRule("deployment:read"),
	"GET /api/deployments/:id/containers/:container_id": accessTokenScopeRule("deployment:read"),
	"PUT /api/deployments/:id":                          accessTokenScopeRule("deployment:write"),
	"PUT /api/deployments/:id/name":                     accessTokenScopeRule("deployment:write"),
	"POST /api/deployments/:id/extend":                  accessTokenScopeRule("deployment:write"),
	"DELETE /api/deployments/:id":                       accessTokenScopeRule("deployment:write"),

	// router/relay-router.go
	"POST /pg/chat/completions": accessTokenSessionRule,
	"POST /pg/systemone":        accessTokenSessionRule,

	// Local dashboard extensions retain their role, department and ownership
	// checks; token scopes are an additional restriction, never a replacement.
	"GET /api/user/companies":                                            accessTokenScopeRule("user:read"),
	"GET /api/user/sales":                                                accessTokenScopeRule("user:read"),
	"GET /api/department/tree":                                           accessTokenScopeRule("usage:read"),
	"GET /api/department/company-subtree":                                accessTokenScopeRule("usage:read"),
	"GET /api/department/full-tree":                                      accessTokenScopeRule("user:read"),
	"POST /api/department/overview":                                      accessTokenScopeRule("usage:read"),
	"POST /api/department/stats":                                         accessTokenScopeRule("usage:read"),
	"POST /api/department/sub-stats":                                     accessTokenScopeRule("usage:read"),
	"POST /api/department/usage-analysis":                                accessTokenScopeRule("usage:read"),
	"POST /api/department/logs":                                          accessTokenScopeRule("usage:read"),
	"POST /api/department/user-logs":                                     accessTokenScopeRule("usage:read"),
	"POST /api/department/users":                                         accessTokenScopeRule("usage:read"),
	"POST /api/department/user-rankings":                                 accessTokenScopeRule("usage:read"),
	"POST /api/department/user-usage-analysis":                           accessTokenScopeRule("usage:read"),
	"GET /api/report-notify-setting/self":                                accessTokenScopeRule("profile:read"),
	"PUT /api/report-notify-setting/self":                                accessTokenScopeRule("profile:write"),
	"GET /api/image-studio/setting":                                      accessTokenScopeRule("image_studio:read"),
	"GET /api/image-studio/generations":                                  accessTokenScopeRule("image_studio:read"),
	"POST /api/image-studio/generations":                                 accessTokenScopeRule("image_studio:write"),
	"POST /api/image-studio/generations/:id/images":                      accessTokenScopeRule("image_studio:write"),
	"PATCH /api/image-studio/generations/:id/favorite":                   accessTokenScopeRule("image_studio:write"),
	"PATCH /api/image-studio/generations/:id/usage":                      accessTokenScopeRule("image_studio:write"),
	"DELETE /api/image-studio/generations/:id":                           accessTokenScopeRule("image_studio:write"),
	"DELETE /api/image-studio/generations":                               accessTokenScopeRule("image_studio:write"),
	"GET /api/company/":                                                  accessTokenScopeRule("option:read"),
	"POST /api/company/":                                                 accessTokenScopeRule("option:write"),
	"GET /api/company/:id":                                               accessTokenScopeRule("option:read"),
	"PUT /api/company/:id":                                               accessTokenScopeRule("option:write"),
	"PATCH /api/company/:id/status":                                      accessTokenScopeRule("option:write"),
	"POST /api/company/:id/test":                                         accessTokenScopeRule("option:write"),
	"GET /api/model-square/config":                                       accessTokenScopeRule("option:read"),
	"PUT /api/model-square/config":                                       accessTokenScopeRule("option:write"),
	"GET /api/subscription/premium-models":                               accessTokenScopeRule("wallet:read"),
	"GET /api/subscription/admin/premium-policy":                         accessTokenScopeRule("billing:read"),
	"PUT /api/subscription/admin/premium-policy":                         accessTokenScopeRule("billing:write"),
	"GET /api/subscription/admin/premium-model-options":                  accessTokenScopeRule("billing:read"),
	"GET /api/subscription/admin/users/:id/premium-policy":               accessTokenScopeRule("billing:read"),
	"PUT /api/subscription/admin/users/:id/premium-policy":               accessTokenScopeRule("billing:write"),
	"GET /api/subscription/admin/company-options":                        accessTokenScopeRule("billing:read"),
	"POST /api/subscription/admin/plans/:id/subscribe-all":               accessTokenScopeRule("billing:write"),
	"POST /api/subscription/admin/user_subscriptions/:id/increase-quota": accessTokenScopeRule("billing:write"),
	"POST /api/subscription/admin/user_subscriptions/:id/decrease-quota": accessTokenScopeRule("billing:write"),
	"GET /api/request_message/":                                          accessTokenScopeRule("log:read"),
	"POST /api/request_message/batch":                                    accessTokenScopeRule("log:read"),
	"POST /api/request_message/notify-violation":                         accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"GET /api/request_message/self":                                      accessTokenScopeRule("usage:read"),
	"POST /api/request_message/self/batch":                               accessTokenScopeRule("usage:read"),
	"GET /api/security_audit/setting":                                    accessTokenScopeRule("option:read"),
	"GET /api/security_audit/off_hours":                                  accessTokenScopeRule("log:read"),
	"POST /api/security_audit/off_hours/notify-violation":                accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"GET /api/security_audit/image_studio":                               accessTokenScopeRule("log:read"),
	"GET /api/notification/config":                                       accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationView)),
	"GET /api/notification/messages/:id/images/:image":                   accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationView)),
	"GET /api/notification/audience":                                     accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"POST /api/notification/test":                                        accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"POST /api/notification/send":                                        accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"GET /api/notification/records":                                      accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationView)),
	"DELETE /api/notification/records":                                   accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"GET /api/notification/records/export":                               accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationView)),
	"GET /api/notification/records/:id":                                  accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationView)),
	"POST /api/notification/records/:id/retry":                           accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"POST /api/notification/records/retry":                               accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"GET /api/notification/templates":                                    accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationView)),
	"GET /api/notification/templates/:id":                                accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationView)),
	"POST /api/notification/templates":                                   accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"PUT /api/notification/templates/:id":                                accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
	"DELETE /api/notification/templates/:id":                             accessTokenScopeRule(service.AccessTokenScopeOf(authz.NotificationSend)),
}

var (
	dashboardRoutesMu    sync.RWMutex
	permissionRouteRules = map[string]accessTokenRouteRule{}
	dashboardPostAliases = map[string]string{}
)

// DeclareDashboardPostAlias binds a POST route to the original operation for
// authorization and audit actions. The actual request method and path remain
// unchanged in the audit log.
func DeclareDashboardPostAlias(method, path, postPath string) {
	original, alias := method+" "+path, "POST "+postPath
	if _, ok := accessTokenRouteRules[original]; !ok {
		panic("missing access token rule for " + original)
	}
	if _, ok := accessTokenRouteRules[alias]; ok {
		panic("duplicate dashboard route " + alias)
	}
	dashboardRoutesMu.Lock()
	defer dashboardRoutesMu.Unlock()
	if existing, ok := dashboardPostAliases[alias]; ok && existing != original {
		panic("conflicting dashboard alias " + alias)
	}
	dashboardPostAliases[alias] = original
}

func dashboardOperation(key string) string {
	if !strings.HasPrefix(key, "POST ") {
		return key
	}
	dashboardRoutesMu.RLock()
	original, ok := dashboardPostAliases[key]
	dashboardRoutesMu.RUnlock()
	if ok {
		return original
	}
	return key
}

// DeclareAccessTokenPermissionRoute records that the Casbin permission guarding
// a route is also the token scope it requires. It runs while routes are
// registered and panics on conflicting declarations.
func DeclareAccessTokenPermissionRoute(method, fullPath string, permission authz.Permission) {
	key := method + " " + fullPath
	rule := accessTokenScopeRule(service.AccessTokenScopeOf(permission))
	if _, ok := accessTokenRouteRules[key]; ok {
		panic(fmt.Sprintf("access token route %s is declared twice", key))
	}
	dashboardRoutesMu.Lock()
	defer dashboardRoutesMu.Unlock()
	if existing, ok := permissionRouteRules[key]; ok && existing != rule {
		panic(fmt.Sprintf("access token route %s is declared with %s and %s", key, existing.scope, rule.scope))
	}
	permissionRouteRules[key] = rule
}

// AccessTokenRouteRule returns the rule for "METHOD /full/path".
func AccessTokenRouteRule(key string) (accessTokenRouteRule, bool) {
	if rule, ok := accessTokenRouteRules[dashboardOperation(key)]; ok {
		return rule, true
	}
	dashboardRoutesMu.RLock()
	defer dashboardRoutesMu.RUnlock()
	rule, ok := permissionRouteRules[key]
	return rule, ok
}

// AccessTokenRouteRuleKeys lists every declared route key, sorted.
func AccessTokenRouteRuleKeys() []string {
	dashboardRoutesMu.RLock()
	keys := slices.Collect(maps.Keys(permissionRouteRules))
	keys = slices.AppendSeq(keys, maps.Keys(dashboardPostAliases))
	dashboardRoutesMu.RUnlock()
	keys = slices.AppendSeq(keys, maps.Keys(accessTokenRouteRules))
	slices.Sort(keys)
	return keys
}

// Scope returns the token scope the rule requires, or "" for any/session rules.
func (rule accessTokenRouteRule) Scope() string {
	return rule.scope
}

// Kind names the rule category: "scope", "any" or "session".
func (rule accessTokenRouteRule) Kind() string {
	switch rule.kind {
	case accessTokenRuleScope:
		return "scope"
	case accessTokenRuleAny:
		return "any"
	case accessTokenRuleSession:
		return "session"
	}
	return ""
}

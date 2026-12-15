package system_setting

import (
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

// ClientID and AgentID identify an application, not the employer of a staff ID.
var dingTalkCorpIDs = sync.OnceValue(func() map[string]string {
	raw := strings.TrimSpace(common.GetEnvOrDefaultString("DINGTALK_CORP_IDS", ""))
	if raw == "" {
		return nil
	}
	var ids map[string]string
	if err := common.UnmarshalJsonStr(raw, &ids); err != nil {
		common.SysError(common.LogText("Invalid DINGTALK_CORP_IDS, expected a JSON object mapping company names to corporation IDs"))
		return nil
	}
	return ids
})

func DingTalkCorpID(company string) string {
	company = strings.TrimSpace(company)
	if company == "" {
		return ""
	}
	return strings.TrimSpace(dingTalkCorpIDs()[company])
}

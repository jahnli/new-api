package common

import "time"

// StartupTimer records sequential startup stages. Use one timer per function
// and defer End so early returns also record elapsed time. An elapsed log is
// a timing measurement, not a success indication; errors are logged by callers.
// Stage names must be static identifiers, never connection strings or secrets.
// A timer must only be used by one goroutine.
type StartupTimer struct {
	stage   string
	started time.Time
}

func (t *StartupTimer) Start(stage string) {
	t.End()
	t.stage = stage
	t.started = time.Now()
	SysLog(LogText("[startup] %s started", stage))
}

func (t *StartupTimer) End() {
	if t.stage == "" {
		return
	}
	SysLog(LogText("[startup] %s elapsed=%s", t.stage, time.Since(t.started)))
	t.stage = ""
}

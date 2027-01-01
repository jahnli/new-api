package model

import (
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// created_at is part of both MergeTree keys. Changing the stored units in
// place would invalidate the sort order and partition metadata. Run this
// upgrade on a single master with all other writers stopped.
func migrateClickHouseCreatedAt(table string) error {
	if table != "logs" && table != "audit_logs" {
		return fmt.Errorf("unexpected ClickHouse log table %q", table)
	}
	var columnType string
	if err := LOG_DB.Raw(`SELECT type FROM system.columns
		WHERE database = currentDatabase() AND table = ? AND name = 'created_at'`, table).Scan(&columnType).Error; err != nil {
		return err
	}
	switch strings.ReplaceAll(columnType, " ", "") {
	case "DateTime64(3,'UTC')":
		return nil
	case "Int64":
		return rebuildClickHouseLogTable(LOG_DB, table)
	default:
		return fmt.Errorf("unsupported ClickHouse %s.created_at type %q", table, columnType)
	}
}

func rebuildClickHouseLogTable(db *gorm.DB, table string) error {
	// Preserve column order, defaults, indexes, constraints, keys and settings.
	// Refuse to clone a replicated table with its existing coordination path.
	var ddl string
	if err := db.Raw(`SELECT create_table_query FROM system.tables
		WHERE database = currentDatabase() AND name = ? AND engine = 'MergeTree'
		AND empty(dependencies_table)
		AND database IN (SELECT name FROM system.databases WHERE engine IN ('Atomic', 'Shared'))`, table).Scan(&ddl).Error; err != nil {
		return err
	}
	const legacy = "`created_at` Int64"
	_, body, ok := strings.Cut(ddl, "(")
	if !ok || strings.Count(body, legacy) != 1 {
		return fmt.Errorf("cannot safely exchange ClickHouse %s, migrate created_at manually to DateTime64(3, 'UTC')", table)
	}
	body = strings.Replace(body, legacy, "`created_at` DateTime64(3, 'UTC')", 1)
	backup := fmt.Sprintf("%s_legacy_%d", table, time.Now().UnixNano())
	if err := db.Exec("CREATE TABLE " + backup + " (" + body).Error; err != nil {
		return fmt.Errorf("prepare ClickHouse %s migration: %w", table, err)
	}
	// Once EXCHANGE is attempted the temporary name may already refer to the
	// original rows, even if the client did not receive the response.
	exchangeStarted := false
	defer func() {
		if !exchangeStarted {
			if err := db.Exec("DROP TABLE " + backup).Error; err != nil {
				common.SysError(common.LogText("failed to remove incomplete ClickHouse copy %s: %v", backup, err))
			}
		}
	}()
	// The usage retention policy is applied by syncClickHouseLogTTL after the
	// exchange. Never let a merge expire copied rows during verification.
	if table == "logs" && clickHouseCreateTableHasTTL(ddl) {
		if err := db.Exec("ALTER TABLE " + backup + " REMOVE TTL").Error; err != nil {
			return err
		}
	}

	// Block stray inserts while copying. ADD CONSTRAINT does not revalidate
	// existing rows. An interrupted copy may have left the guard in the DDL.
	const guard = "gateway_created_at_migration"
	if strings.Contains(ddl, guard) {
		if err := db.Exec("ALTER TABLE " + backup + " DROP CONSTRAINT " + guard).Error; err != nil {
			return err
		}
	}
	protected := table
	defer func() {
		if err := db.Exec("ALTER TABLE " + protected + " DROP CONSTRAINT IF EXISTS " + guard).Error; err != nil {
			common.SysError(common.LogText("failed to release ClickHouse migration guard for %s: %v", protected, err))
		}
	}()
	if err := db.Exec("ALTER TABLE " + table + " ADD CONSTRAINT IF NOT EXISTS " + guard + " CHECK 0").Error; err != nil {
		return err
	}

	// Legacy partitions and their TTL use toDateTime, whose valid input is
	// UInt32 seconds. Do not silently wrap an invalid value when scaling it.
	var source struct {
		Total   int64
		Invalid int64
	}
	if err := db.Table(table).Select("count() AS total, countIf(created_at < 0 OR created_at > 4294967295) AS invalid").Scan(&source).Error; err != nil {
		return err
	}
	if source.Invalid != 0 {
		return fmt.Errorf("ClickHouse %s has %d timestamps outside the legacy DateTime range", table, source.Invalid)
	}

	// Pin only non-idempotent statements to prevent database/sql replay.
	// Release failed connections before cleaning up via the pool, even when
	// SQL_MAX_OPEN_CONNS is one and the bulk copy loses its connection.
	if err := db.Connection(func(conn *gorm.DB) error {
		return conn.Exec("INSERT INTO " + backup +
			" SELECT * REPLACE (fromUnixTimestamp64Milli(created_at * 1000, 'UTC') AS created_at) FROM " + table).Error
	}); err != nil {
		return fmt.Errorf("copy ClickHouse %s timestamps: %w", table, err)
	}
	var copied, remaining int64
	if err := db.Table(backup).Count(&copied).Error; err != nil {
		return err
	}
	if err := db.Table(table).Count(&remaining).Error; err != nil {
		return err
	}
	if copied != source.Total || remaining != source.Total {
		return fmt.Errorf("ClickHouse %s changed during migration (before %d, copied %d, after %d)", table, source.Total, copied, remaining)
	}
	if err := db.Connection(func(conn *gorm.DB) error {
		exchangeStarted = true
		return conn.Exec("EXCHANGE TABLES " + table + " AND " + backup).Error
	}); err != nil {
		return fmt.Errorf("exchange ClickHouse %s and %s: %w", table, backup, err)
	}
	protected = backup
	common.SysLog(common.LogText("converted %d ClickHouse %s timestamps, previous rows kept in %s", copied, table, backup))
	return nil
}

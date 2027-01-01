package model

import (
	"fmt"

	"github.com/QuantumNous/new-api/common"
)

// Keep range predicates on the indexed time columns. Only convert to Unix
// seconds for arithmetic and integer result fields. Column names are static.
func unixSecondsExpr(dbType common.DatabaseType, column string) string {
	switch dbType {
	case common.DatabaseTypeMySQL:
		// DATETIME stores UTC civil time. UNIX_TIMESTAMP would reinterpret
		// it in the session time zone and has a narrower range on MySQL 5.7.
		return "TIMESTAMPDIFF(SECOND, '1970-01-01 00:00:00', " + column + ")"
	case common.DatabaseTypePostgreSQL:
		return "CAST(FLOOR(EXTRACT(EPOCH FROM " + column + ")) AS BIGINT)"
	case common.DatabaseTypeClickHouse:
		return "intDiv(toUnixTimestamp64Milli(" + column + "), 1000)"
	default:
		return "CAST(strftime('%s', " + column + ") AS INTEGER)"
	}
}

func timeBucketExpr(column string, seconds int64) string {
	epoch := unixSecondsExpr(common.MainDatabaseType(), column)
	if common.UsingMainDatabase(common.DatabaseTypeMySQL) {
		return fmt.Sprintf("(%s DIV %d) * %d", epoch, seconds, seconds)
	}
	return fmt.Sprintf("(%s / %d) * %d", epoch, seconds, seconds)
}

func quotaDayExpr() string {
	switch common.MainDatabaseType() {
	case common.DatabaseTypeMySQL:
		return "DATE_FORMAT(created_at, '%Y-%m-%d')"
	case common.DatabaseTypePostgreSQL:
		return "TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')"
	default:
		return "DATE(created_at)"
	}
}

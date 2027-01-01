package model

import (
	"fmt"
	"strings"

	"gorm.io/gorm"
)

// MySQL 5.7 implicitly commits ALTER TABLE and cannot specify a conversion
// expression in MODIFY COLUMN. Both the old integers and their UTC text
// representations fit in the intermediate type. Each step can be repeated
// after interruption without renaming columns or detaching their indexes.
func migrateMySQLTimes(db *gorm.DB, table string, columns []legacyTimeColumn) error {
	if len(columns) == 0 {
		return nil
	}
	const epoch = "CAST('1970-01-01 00:00:00' AS DATETIME(3))"
	quotedTable := db.Statement.Quote(table)
	var staging, final, invalid, assignments, pending, unconverted []string
	for _, column := range columns {
		name := db.Statement.Quote(column.Name)
		nullable := " NULL"
		if column.NotNull {
			nullable = " NOT NULL"
		}
		staging = append(staging, "MODIFY COLUMN "+name+" VARCHAR(32) CHARACTER SET ascii"+nullable)
		final = append(final, "MODIFY COLUMN "+name+" DATETIME(3)"+nullable)

		// Check the DATETIME range before multiplying in signed arithmetic.
		// DATETIME supports pre-epoch sentinels (-1) and dates beyond 2038.
		lower, upper := timestampBounds(column.Millis)
		value := "CAST(" + name + " AS SIGNED)"
		micros := value + " * 1000000"
		converted := "TIMESTAMPADD(SECOND, " + value + ", " + epoch + ")"
		if column.Millis {
			micros = value + " * 1000"
			converted = "TIMESTAMPADD(MICROSECOND, (" + value + " % 1000) * 1000, TIMESTAMPADD(SECOND, " +
				value + " DIV 1000, " + epoch + "))"
		}
		numeric := "CAST(" + name + " AS CHAR) REGEXP '^-?[0-9]+$'"
		invalid = append(invalid, fmt.Sprintf(
			"(CASE WHEN %s THEN CAST(%s AS DECIMAL(32,0)) NOT BETWEEN %d AND %d ELSE 0 END)",
			numeric, name, lower, upper))

		// Neither FROM_UNIXTIME nor UNIX_TIMESTAMP is safe here: both use
		// the session time zone. Verify each conversion before replacing it.
		converted = "CAST(" + converted + " AS DATETIME(3))"
		roundTrip := "TIMESTAMPDIFF(MICROSECOND, " + epoch + ", " + converted + ") = " + micros
		pending = append(pending, numeric)
		assignments = append(assignments, name+" = CASE WHEN "+numeric+" THEN IF("+roundTrip+
			", CAST("+converted+" AS CHAR CHARACTER SET ascii), "+name+") ELSE "+name+" END")
		// An interrupted UPDATE can leave converted and unconverted values
		// together. Only canonical UTC text and NULL may enter the final ALTER.
		unconverted = append(unconverted, "("+name+" IS NOT NULL AND NOT ("+
			"CAST(CAST("+name+" AS DATETIME(3)) AS CHAR CHARACTER SET ascii) <=> "+name+"))")
	}
	var bad bool
	if err := db.Raw("SELECT EXISTS(SELECT 1 FROM " + quotedTable + " WHERE " + strings.Join(invalid, " OR ") + ")").Scan(&bad).Error; err != nil {
		return err
	}
	if bad {
		return fmt.Errorf("MySQL %s contains timestamps outside the DATETIME(3) range", table)
	}
	alter := "ALTER TABLE " + quotedTable + " "
	if err := db.Exec(alter + strings.Join(staging, ", ")).Error; err != nil {
		return fmt.Errorf("stage MySQL %s timestamps: %w", table, err)
	}
	if err := db.Exec("UPDATE " + quotedTable + " SET " + strings.Join(assignments, ", ") +
		" WHERE " + strings.Join(pending, " OR ")).Error; err != nil {
		return fmt.Errorf("convert MySQL %s timestamps: %w", table, err)
	}
	if err := db.Raw("SELECT EXISTS(SELECT 1 FROM " + quotedTable + " WHERE " + strings.Join(unconverted, " OR ") + ")").Scan(&bad).Error; err != nil {
		return err
	}
	if bad {
		return fmt.Errorf("MySQL %s timestamp conversion failed verification", table)
	}
	return db.Exec(alter + strings.Join(final, ", ")).Error
}

package model

import (
	"fmt"
	"strings"

	"gorm.io/gorm"
)

type legacyTimeColumn struct {
	Name    string
	Millis  bool
	NotNull bool
}

type timeColumnInfo struct {
	Name     string
	Kind     string
	Required bool
}

// Only columns with an explicit unit on the persistent model are converted.
// Inspect the catalog before AutoMigrate can attempt an implicit numeric cast.
// A missing table or column is created by the normal schema migration.
func migrateTimeColumns(db *gorm.DB, models ...any) error {
	for _, model := range models {
		stmt := &gorm.Statement{DB: db}
		if err := stmt.Parse(model); err != nil {
			return err
		}
		table := stmt.Schema.Table
		var columns []legacyTimeColumn
		for _, name := range stmt.Schema.DBNames {
			unit, ok := stmt.Schema.FieldsByDBName[name].Serializer.(unixTimeSerializer)
			if ok {
				columns = append(columns, legacyTimeColumn{Name: name, Millis: unit.millis})
			}
		}
		if len(columns) == 0 {
			continue
		}
		var meta []timeColumnInfo
		var query *gorm.DB
		switch db.Name() {
		case "sqlite":
			query = db.Raw(`SELECT name, lower(type) AS kind, "notnull" AS required FROM pragma_table_info(?)`, table)
		case "mysql":
			query = db.Raw(`SELECT column_name AS name, CASE WHEN data_type = 'varchar' AND character_maximum_length = 32 AND character_set_name = 'ascii'
                THEN 'staged' ELSE data_type END AS kind, is_nullable = 'NO' AS required
                FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?`, table)
		case "postgres":
			query = db.Raw(`SELECT a.attname AS name, t.typname AS kind, a.attnotnull AS required
                FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_type t ON a.atttypid = t.oid
                WHERE a.attrelid = to_regclass(?) AND a.attnum > 0 AND NOT a.attisdropped`, stmt.Quote(table))
		default:
			return fmt.Errorf("unsupported time migration dialect %q", db.Name())
		}
		if err := query.Scan(&meta).Error; err != nil {
			return fmt.Errorf("inspect %s timestamps: %w", table, err)
		}
		catalog := make(map[string]timeColumnInfo, len(meta))
		for _, info := range meta {
			catalog[info.Name] = info
		}
		var old []legacyTimeColumn
		for _, col := range columns {
			info, exists := catalog[col.Name]
			if !exists {
				continue
			}
			switch info.Kind {
			case "bigint", "integer", "int", "int8", "int4", "staged":
				col.NotNull = info.Required
				old = append(old, col)
			case "datetime", "timestamptz":
				// Already converted.
			default:
				return fmt.Errorf("unexpected timestamp type %q on %s.%s", info.Kind, table, col.Name)
			}
		}
		if len(old) == 0 {
			continue
		}
		var err error
		switch db.Name() {
		case "sqlite":
			err = migrateSQLiteTimes(db, table, old)
		case "mysql":
			err = migrateMySQLTimes(db, table, old)
		case "postgres":
			err = migratePostgresTimes(db, table, old)
		}
		if err != nil {
			return fmt.Errorf("migrate %s timestamps: %w", table, err)
		}
	}
	return nil
}

// One atomic ALTER per table retains the indexes, constraints and NULL values.
// Split milliseconds before scaling to avoid rounding large dates in float8.
func migratePostgresTimes(db *gorm.DB, table string, columns []legacyTimeColumn) error {
	var alterations, invalid []string
	for _, col := range columns {
		name := db.Statement.Quote(col.Name)
		lower, upper := timestampBounds(col.Millis)
		invalid = append(invalid, fmt.Sprintf("%s NOT BETWEEN %d AND %d", name, lower, upper))
		offset := name + " * INTERVAL '1 second'"
		if col.Millis {
			offset = "(" + name + " / 1000) * INTERVAL '1 second' + (" + name + " % 1000) * INTERVAL '1 millisecond'"
		}
		alterations = append(alterations, "ALTER COLUMN "+name+" DROP DEFAULT",
			"ALTER COLUMN "+name+" TYPE timestamptz(3) USING (TIMESTAMPTZ '1970-01-01 00:00:00+00' + "+offset+")")
	}
	quoted := db.Statement.Quote(table)
	var bad bool
	if err := db.Raw("SELECT EXISTS(SELECT 1 FROM " + quoted + " WHERE " + strings.Join(invalid, " OR ") + ")").Scan(&bad).Error; err != nil {
		return err
	}
	if bad {
		return fmt.Errorf("PostgreSQL %s contains timestamps outside the supported range", table)
	}
	return db.Exec("ALTER TABLE " + quoted + " " + strings.Join(alterations, ", ")).Error
}

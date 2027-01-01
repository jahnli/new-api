package model

import (
	"errors"
	"fmt"
	"regexp"
	"strings"

	"gorm.io/gorm"
)

// The table definition may contain quoted commas, CHECK expressions, generated
// columns and table constraints. Only edit tokens in the affected columns.
var sqliteDDLToken = regexp.MustCompile(`(?s)'(?:''|[^'])*'|"(?:""|[^"])*"|\x60(?:\x60\x60|[^\x60])*\x60|\[[^\]]*\]|--[^\n]*|/\*.*?\*/|[\w$]+|[^\s]`)

func sqliteTimeDDL(ddl string, columns []legacyTimeColumn) (string, error) {
	pending := make(map[string]bool, len(columns))
	for _, col := range columns {
		pending[col.Name] = true
	}
	var result strings.Builder
	var depth, start, defaultStart int
	var first, changeType, changing bool
	for _, pos := range sqliteDDLToken.FindAllStringIndex(ddl, -1) {
		token := ddl[pos[0]:pos[1]]
		if strings.HasPrefix(token, "--") || strings.HasPrefix(token, "/*") {
			continue
		}
		if token == "(" {
			depth++
			if depth == 1 {
				first = true
				start = pos[0]
			}
			continue
		}
		if token == ")" {
			depth--
			if defaultStart == 0 {
				continue
			}
		}
		if depth != 1 {
			continue
		}
		if token == "," {
			first, changing = true, false
			continue
		}
		if first {
			first = false
			name := strings.Trim(token, "\"'\x60[]")
			changeType = pending[name]
			delete(pending, name)
			continue
		}
		if changeType {
			switch strings.ToLower(strings.Trim(token, "\"'\x60[]")) {
			case "integer", "int", "bigint", "int4", "int8":
				result.WriteString(ddl[start:pos[0]])
				result.WriteString("datetime")
				start = pos[1]
				changeType, changing = false, true
			default:
				return "", fmt.Errorf("unexpected SQLite time type %q", token)
			}
		} else if defaultStart != 0 {
			if token == "-" || token == "+" {
				continue
			}
			literal := strings.Trim(ddl[defaultStart:pos[1]], " \t\r\n()\"'")
			switch strings.ToLower(literal) {
			case "0", "-1", "null":
				start = pos[1]
				defaultStart = 0
			default:
				return "", fmt.Errorf("unexpected SQLite time default %q", literal)
			}
		} else if changing && strings.EqualFold(token, "default") {
			result.WriteString(ddl[start:pos[0]])
			defaultStart = pos[1]
		}
	}
	if start == 0 || len(pending) != 0 || defaultStart != 0 || changeType {
		return "", errors.New("cannot rewrite SQLite time columns")
	}
	result.WriteString(ddl[start:])
	return result.String(), nil
}

func sqliteTimeExpression(name string, millis bool) string {
	// Match the glebarez UTC encoding, including its omission of trailing
	// fractional zeros, so comparisons with parameters work at exact bounds.
	if millis {
		return "rtrim(rtrim(strftime('%Y-%m-%d %H:%M:%f', " + name + " / 1000.0, 'unixepoch'), '0'), '.') || '+00:00'"
	}
	return "datetime(" + name + ", 'unixepoch') || '+00:00'"
}

func migrateSQLiteTimes(db *gorm.DB, table string, columns []legacyTimeColumn) error {
	// Both PRAGMAs are connection-local. Foreign key enforcement has to be
	// disabled before BEGIN to prevent DROP TABLE from cascading deletes.
	return db.Connection(func(conn *gorm.DB) (err error) {
		conn = conn.Session(&gorm.Session{NewDB: true})
		var foreignKeys, legacyAlter int
		if err := conn.Raw("PRAGMA foreign_keys").Row().Scan(&foreignKeys); err != nil {
			return reportDirectDatabaseError(conn, err)
		}
		if err := conn.Raw("PRAGMA legacy_alter_table").Row().Scan(&legacyAlter); err != nil {
			return reportDirectDatabaseError(conn, err)
		}
		if foreignKeys != 0 {
			if err := conn.Exec("PRAGMA foreign_keys = OFF").Error; err != nil {
				return err
			}
			defer func() { err = errors.Join(err, conn.Exec("PRAGMA foreign_keys = ON").Error) }()
		}
		// Views and triggers on other tables still reference the original name
		// between DROP TABLE and the rename.
		if legacyAlter == 0 {
			if err := conn.Exec("PRAGMA legacy_alter_table = ON").Error; err != nil {
				return err
			}
			defer func() { err = errors.Join(err, conn.Exec("PRAGMA legacy_alter_table = OFF").Error) }()
		}
		return conn.Transaction(func(tx *gorm.DB) error {
			var ddl string
			if err := tx.Raw("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", table).Row().Scan(&ddl); err != nil {
				return reportDirectDatabaseError(tx, err)
			}
			definition, err := sqliteTimeDDL(ddl, columns)
			if err != nil {
				return err
			}
			var objects, names []string
			if err := tx.Raw("SELECT sql FROM sqlite_master WHERE tbl_name = ? AND type IN ('index','trigger') AND sql IS NOT NULL ORDER BY type, rowid", table).Scan(&objects).Error; err != nil {
				return err
			}
			// Generated columns are computed on insertion. Also preserve the
			// implicit rowid when the primary key is not an INTEGER alias.
			if err := tx.Raw(`WITH cols AS (SELECT * FROM pragma_table_xinfo(?))
				SELECT name FROM cols WHERE hidden = 0
				UNION ALL SELECT '_rowid_' FROM pragma_table_list
				WHERE schema = 'main' AND name = ? AND wr = 0
				  AND NOT EXISTS (SELECT 1 FROM cols WHERE lower(name) = '_rowid_')
				  AND (NOT EXISTS (SELECT 1 FROM cols WHERE pk > 0)
				       OR EXISTS (SELECT 1 FROM pragma_index_list(?) WHERE origin = 'pk'))`, table, table, table).Scan(&names).Error; err != nil {
				return err
			}
			tmp := table + "__time_migration"
			source, target := tx.Statement.Quote(table), tx.Statement.Quote(tmp)
			if err := tx.Exec("CREATE TABLE " + target + " " + definition).Error; err != nil {
				return err
			}
			var fields, values, invalid []string
			for _, name := range names {
				field := `"` + strings.ReplaceAll(name, `"`, `""`) + `"`
				value := field
				for _, col := range columns {
					if name == col.Name {
						value = sqliteTimeExpression(field, col.Millis)
						lower, upper := timestampBounds(col.Millis)
						invalid = append(invalid, fmt.Sprintf(
							"(%[1]s IS NOT NULL AND (typeof(%[1]s) <> 'integer' OR %[1]s NOT BETWEEN %[2]d AND %[3]d OR (%[4]s) IS NULL))",
							field, lower, upper, value))
						break
					}
				}
				fields = append(fields, field)
				values = append(values, value)
			}
			var bad bool
			if err := tx.Raw("SELECT EXISTS(SELECT 1 FROM " + source + " WHERE " + strings.Join(invalid, " OR ") + ")").Row().Scan(&bad); err != nil {
				return reportDirectDatabaseError(tx, err)
			}
			if bad {
				return errors.New("invalid or out-of-range SQLite timestamp")
			}
			if err := tx.Exec("INSERT OR ABORT INTO " + target + " (" + strings.Join(fields, ", ") + ") SELECT " + strings.Join(values, ", ") + " FROM " + source).Error; err != nil {
				return err
			}
			// The high-water mark can be larger than MAX(id) after deletions.
			if strings.Contains(strings.ToUpper(ddl), "AUTOINCREMENT") {
				if err := tx.Exec("UPDATE sqlite_sequence SET seq = max(seq, coalesce((SELECT seq FROM sqlite_sequence WHERE name = ?), 0)) WHERE name = ?", table, tmp).Error; err != nil {
					return err
				}
				if err := tx.Exec("INSERT INTO sqlite_sequence (name, seq) SELECT ?, seq FROM sqlite_sequence WHERE name = ? AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = ?)", tmp, table, tmp).Error; err != nil {
					return err
				}
			}
			if err := tx.Exec("DROP TABLE " + source).Error; err != nil {
				return err
			}
			if err := tx.Exec("ALTER TABLE " + target + " RENAME TO " + source).Error; err != nil {
				return err
			}
			for _, sql := range objects {
				if err := tx.Exec(sql).Error; err != nil {
					return err
				}
			}
			var broken bool
			if err := tx.Raw(`SELECT EXISTS(SELECT 1 FROM pragma_foreign_key_check WHERE "table" = ? OR parent = ?)`, table, table).Row().Scan(&broken); err != nil {
				return reportDirectDatabaseError(tx, err)
			}
			if broken {
				return errors.New("SQLite foreign key check failed")
			}
			return nil
		})
	})
}

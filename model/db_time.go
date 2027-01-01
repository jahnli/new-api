package model

import (
	"context"
	"fmt"
	"reflect"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

// GORM serializes model fields, but predicates and map updates bypass the
// serializer. Use the same UTC instant for all three paths, including 0 and -1.
func unixTime(seconds int64) time.Time  { return time.Unix(seconds, 0).UTC() }
func unixMillis(millis int64) time.Time { return time.UnixMilli(millis).UTC() }

// Use the common range of all three primary databases. SQLite otherwise
// accepts five-digit years that its driver cannot parse on the next read.
const (
	minUnixSecond int64 = -30610224000 // 1000-01-01 00:00:00 UTC
	maxUnixSecond int64 = 253402300799 // 9999-12-31 23:59:59 UTC
)

func timestampBounds(millis bool) (int64, int64) {
	if millis {
		return minUnixSecond * 1000, maxUnixSecond*1000 + 999
	}
	return minUnixSecond, maxUnixSecond
}

func init() {
	schema.RegisterSerializer("unixseconds", unixTimeSerializer{})
	schema.RegisterSerializer("unixmillis", unixTimeSerializer{millis: true})
}

type unixTimeSerializer struct {
	millis bool
}

func (s unixTimeSerializer) Scan(ctx context.Context, field *schema.Field, dst reflect.Value, dbValue any) error {
	// Clear the previous value when reloading a model after a nullable
	// timestamp (such as users.disable_at) has been removed.
	if dbValue == nil {
		return field.Set(ctx, dst, nil)
	}
	var t time.Time
	switch v := dbValue.(type) {
	case time.Time:
		t = v
	case string:
		// SQLite can return text for a projected date without a declared type.
		parsed, err := time.Parse("2006-01-02 15:04:05.999999999-07:00", v)
		if err != nil {
			return fmt.Errorf("invalid SQLite date/time for %s", field.DBName)
		}
		t = parsed
	default:
		return fmt.Errorf("expected a date/time for %s, got %T", field.DBName, dbValue)
	}
	if s.millis {
		return field.Set(ctx, dst, t.UnixMilli())
	}
	return field.Set(ctx, dst, t.Unix())
}

func (s unixTimeSerializer) Value(_ context.Context, field *schema.Field, _ reflect.Value, value any) (any, error) {
	return s.databaseTime(field.DBName, value)
}

func (s unixTimeSerializer) databaseTime(column string, value any) (any, error) {
	var n int64
	switch v := value.(type) {
	case nil:
		return nil, nil
	case *int64:
		if v == nil {
			return nil, nil
		}
		n = *v
	case int64:
		n = v
	case int:
		n = int64(v)
	case time.Time:
		if v.UTC().Year() < 1000 || v.UTC().Year() > 9999 {
			return nil, fmt.Errorf("timestamp outside database range for %s", column)
		}
		if s.millis {
			return v.UTC().Truncate(time.Millisecond), nil
		}
		return v.UTC().Truncate(time.Second), nil
	default:
		return nil, fmt.Errorf("expected an integer timestamp for %s, got %T", column, value)
	}
	if lower, upper := timestampBounds(s.millis); n < lower || n > upper {
		return nil, fmt.Errorf("timestamp outside database range for %s", column)
	}
	if s.millis {
		return unixMillis(n), nil
	}
	return unixTime(n), nil
}

// GORM's automatic update assignment bypasses field serializers.
func touchUpdatedAt(tx *gorm.DB, updatedAt *int64) {
	now := tx.NowFunc().Unix()
	if changes, ok := tx.Statement.Dest.(map[string]any); ok {
		if _, exists := changes["updated_at"]; exists {
			return
		}
		changes["updated_at"] = unixTime(now)
	}
	*updatedAt = now
}

// GetDBTimestamp returns a UNIX timestamp from database time.
// Falls back to application time on error.
func GetDBTimestamp() int64 {
	var ts int64
	var err error
	switch {
	case common.UsingMainDatabase(common.DatabaseTypePostgreSQL):
		err = DB.Raw("SELECT EXTRACT(EPOCH FROM NOW())::bigint").Scan(&ts).Error
	case common.UsingMainDatabase(common.DatabaseTypeSQLite):
		err = DB.Raw("SELECT strftime('%s','now')").Scan(&ts).Error
	default:
		err = DB.Raw("SELECT UNIX_TIMESTAMP()").Scan(&ts).Error
	}
	if err != nil || ts <= 0 {
		return common.GetTimestamp()
	}
	return ts
}

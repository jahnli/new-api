package model

import (
	"time"

	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm"
)

// lockUserForDisable rechecks both accounts after step-up verification.
func lockUserForDisable(tx *gorm.DB, target *User, id, actorID int) error {
	var actor User
	if err := lockForUpdate(tx).Select("id", "role", "status").First(target, id).Error; err != nil {
		return err
	}
	if err := lockForUpdate(tx).Select("role", "status").First(&actor, actorID).Error; err != nil {
		return err
	}
	activeAdmin := actor.Status == common.UserStatusEnabled && actor.Role >= common.RoleAdminUser
	canManage := actor.Role == common.RoleRootUser || actor.Role > target.Role
	if !activeAdmin || !canManage || target.Role == common.RoleRootUser {
		return common.NewMessage("No permission to update users of same or higher permission level")
	}
	return nil
}

// DisableUserByAdmin applies the disable immediately and clears any pending schedule.
func DisableUserByAdmin(id, actorID int) error {
	var target User
	changed := false
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockUserForDisable(tx, &target, id, actorID); err != nil {
			return err
		}
		changed = target.Status != common.UserStatusDisabled
		if err := tx.Model(&target).UpdateColumn("disable_at", nil).Error; err != nil {
			return err
		}
		if !changed {
			return nil
		}
		target = User{Id: id, Status: common.UserStatusDisabled}
		return target.UpdateWithTx(tx, false)
	})
	if err != nil {
		return err
	}
	if err := PublishUserAuthCache(id); err != nil {
		return err
	}
	if changed {
		_, err = RevokeAllUserSessions(id, "user_security_changed")
	}
	return err
}

// SetUserDisableTime records the time consumed by the external disable job.
func SetUserDisableTime(id, actorID int, action string, disableAt int64) (*int64, error) {
	var scheduled *int64
	err := DB.Transaction(func(tx *gorm.DB) error {
		var target User
		if err := lockUserForDisable(tx, &target, id, actorID); err != nil {
			return err
		}
		if action == "cancel_disable" {
			return tx.Model(&target).UpdateColumn("disable_at", nil).Error
		}
		if action != "schedule_disable" || target.Status != common.UserStatusEnabled || disableAt > maxUnixSecond {
			return common.NewMessage("Invalid parameters")
		}
		if disableAt <= time.Now().Unix() {
			return common.NewMessage("Select a future date")
		}
		scheduled = &disableAt
		return tx.Model(&target).UpdateColumn("disable_at", gorm.Expr("?", unixTime(disableAt))).Error
	})
	return scheduled, err
}

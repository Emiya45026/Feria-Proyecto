// CEJJAS Monitor — Normalización automática de identificadores de colecciones SQLite heredadas
// Autor: Cesar Valenzuela
package main

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

var legacySystemIDMap = map[string]string{
	"obc_4275539003": "pbc_4275539003", // _authOrigins
	"obc_2281828961": "pbc_2281828961", // _externalAuths
	"obc_2279338944": "pbc_2279338944", // _mfas
	"obc_1638494021": "pbc_1638494021", // _otps
	"obc_3142635823": "pbc_3142635823", // _superusers
	"obc_1279123430": "pbc_1279123430", // business_assets
}

// normalizeLegacySystemCollections rewrites legacy obc_* collection IDs to standard pbc_* IDs
// so existing SQLite databases open seamlessly on official PocketBase releases.
func normalizeLegacySystemCollections(dataDir string) error {
	dbPath := filepath.Join(dataDir, "data.db")
	if _, err := os.Stat(dbPath); err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}

	db, err := sql.Open("sqlite", dbPath+"?_pragma=busy_timeout(10000)")
	if err != nil {
		return err
	}
	defer db.Close()

	var tableExists int
	if err := db.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='_collections'`).Scan(&tableExists); err != nil || tableExists == 0 {
		return err
	}

	var legacyCount int
	if err := db.QueryRow(`SELECT COUNT(*) FROM _collections WHERE id LIKE 'obc_%'`).Scan(&legacyCount); err != nil || legacyCount == 0 {
		return err
	}

	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer func() {
		_ = tx.Rollback()
	}()

	for oldID, newID := range legacySystemIDMap {
		if _, err := tx.Exec(`UPDATE _collections SET id = ?, indexes = REPLACE(indexes, ?, ?) WHERE id = ?`, newID, oldID, newID, oldID); err != nil {
			return fmt.Errorf("update _collections %s: %w", oldID, err)
		}
		for _, table := range []string{"_authOrigins", "_mfas", "_otps", "_externalAuths"} {
			var tbl int
			if scanErr := tx.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?`, table).Scan(&tbl); scanErr == nil && tbl > 0 {
				query := fmt.Sprintf(`UPDATE "%s" SET collectionRef = ? WHERE collectionRef = ?`, table)
				if _, execErr := tx.Exec(query, newID, oldID); execErr != nil {
					return fmt.Errorf("update %s: %w", table, execErr)
				}
			}
		}
	}

	// Recreate any SQLite indexes whose names still reference obc_* prefixes.
	rows, err := tx.Query(`SELECT name, sql FROM sqlite_master WHERE type='index' AND name LIKE '%obc_%' AND sql IS NOT NULL`)
	if err != nil {
		return err
	}
	type idxStmt struct {
		name string
		sql  string
	}
	var toRecreate []idxStmt
	for rows.Next() {
		var s idxStmt
		if scanErr := rows.Scan(&s.name, &s.sql); scanErr != nil {
			_ = rows.Close()
			return scanErr
		}
		toRecreate = append(toRecreate, s)
	}
	_ = rows.Close()

	for _, idx := range toRecreate {
		newSQL := idx.sql
		for oldID, newID := range legacySystemIDMap {
			newSQL = strings.ReplaceAll(newSQL, oldID, newID)
		}
		if _, err := tx.Exec(fmt.Sprintf(`DROP INDEX IF EXISTS "%s"`, idx.name)); err != nil {
			return err
		}
		if _, err := tx.Exec(newSQL); err != nil {
			return err
		}
	}

	return tx.Commit()
}

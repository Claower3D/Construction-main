package database

import (
	"database/sql"
	"errors"
)

// StudioDoc — общий документ кабинета аналитика «Студия»: сессии планера, задачи,
// события календаря и команда. Один документ на компанию, с версией против затирания чужих правок.
type StudioDoc struct {
	Version   int
	Data      []byte
	UpdatedBy string
	UpdatedAt string
}

func runStudioMigrations() error {
	_, err := DB.Exec(`CREATE TABLE IF NOT EXISTS studio_docs (
		id TEXT PRIMARY KEY,
		data JSONB NOT NULL,
		version INTEGER NOT NULL DEFAULT 1,
		updated_by TEXT NOT NULL DEFAULT '',
		updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
	)`)
	return err
}

// GetStudioDoc возвращает документ или nil, если его ещё не сохраняли
func GetStudioDoc(id string) (*StudioDoc, error) {
	d := &StudioDoc{}
	err := DB.QueryRow(`SELECT version, data, updated_by, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
		FROM studio_docs WHERE id=$1`, id).Scan(&d.Version, &d.Data, &d.UpdatedBy, &d.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return d, nil
}

// SaveStudioDoc сохраняет документ, если на сервере всё ещё версия expect (0 — документа не было).
// Иначе ErrVersionConflict: кто-то успел сохранить раньше.
func SaveStudioDoc(id string, data []byte, expect int, by string) (int, error) {
	if expect == 0 {
		res, err := DB.Exec(`INSERT INTO studio_docs (id, data, updated_by) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING`, id, data, by)
		if err != nil {
			return 0, err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return 0, ErrVersionConflict
		}
		return 1, nil
	}
	var v int
	err := DB.QueryRow(`UPDATE studio_docs SET data=$2, version=version+1, updated_by=$3, updated_at=now()
		WHERE id=$1 AND version=$4 RETURNING version`, id, data, by, expect).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrVersionConflict
	}
	return v, err
}

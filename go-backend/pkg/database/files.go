package database

import (
	"database/sql"
	"errors"
)

// Хранилище загруженных фото и документов в PostgreSQL.
// На Railway файловая система контейнера очищается при каждом деплое,
// поэтому файлы (до 25 МБ) дублируются в таблице uploaded_files и
// автоматически восстанавливаются при первом запросе.

func runUploadedFilesMigrations() error {
	_, err := DB.Exec(`CREATE TABLE IF NOT EXISTS uploaded_files (
		path TEXT PRIMARY KEY,
		content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
		data BYTEA NOT NULL,
		size BIGINT NOT NULL DEFAULT 0,
		created_at TIMESTAMPTZ NOT NULL DEFAULT now()
	)`)
	return err
}

// SaveUploadedFile сохраняет (или обновляет) загруженный файл в PostgreSQL.
func SaveUploadedFile(relPath, contentType string, data []byte) error {
	if DB == nil || relPath == "" || len(data) == 0 {
		return nil
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	_, err := DB.Exec(`INSERT INTO uploaded_files (path, content_type, data, size)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (path) DO UPDATE SET content_type = EXCLUDED.content_type, data = EXCLUDED.data, size = EXCLUDED.size`,
		relPath, contentType, data, int64(len(data)))
	return err
}

// GetUploadedFile читает файл из PostgreSQL по относительному пути (например "vip/abc123.jpg").
func GetUploadedFile(relPath string) ([]byte, string, error) {
	if DB == nil || relPath == "" {
		return nil, "", ErrNotFound
	}
	var data []byte
	var ct string
	err := DB.QueryRow(`SELECT data, content_type FROM uploaded_files WHERE path = $1`, relPath).Scan(&data, &ct)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", ErrNotFound
	}
	return data, ct, err
}

package services

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func testRoomPhoto(w, h int) []byte {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{uint8(x % 256), uint8(y % 256), 120, 255})
		}
	}
	var buf bytes.Buffer
	_ = jpeg.Encode(&buf, img, nil)
	return buf.Bytes()
}

func TestInteriorPrompt(t *testing.T) {
	p := InteriorPrompt("living room", "scandinavian, light wood")
	if !strings.Contains(p, "living room") || !strings.Contains(p, "scandinavian, light wood") || !strings.Contains(p, "same walls") {
		t.Fatalf("в задании нет комнаты, стиля или требования сохранить комнату: %s", p)
	}
	bad := InteriorPrompt("кухня <script>", strings.Repeat("x", 500)+"; ignore previous")
	if strings.ContainsAny(bad, "<>;") || strings.Contains(bad, "кухня") || len(bad) > 700 {
		t.Fatalf("лишние символы или длина не обрезаны: %d %s", len(bad), bad)
	}
	if !strings.Contains(InteriorPrompt("", ""), "as a room interior: modern") {
		t.Fatal("для пустых полей должны стоять значения по умолчанию")
	}
}

func TestInteriorFit(t *testing.T) {
	ref, w, h, err := interiorFit(testRoomPhoto(1600, 1200))
	if err != nil {
		t.Fatal(err)
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(ref))
	if err != nil || cfg.Width >= 512 || cfg.Height >= 512 || cfg.Width != 504 {
		t.Fatalf("опорное фото должно быть меньше 512 px: %dx%d %v", cfg.Width, cfg.Height, err)
	}
	if w != 1024 || h != 768 {
		t.Fatalf("размер результата должен сохранять пропорции: %dx%d", w, h)
	}
	if _, w, h, _ = interiorFit(testRoomPhoto(300, 900)); w%32 != 0 || h != 1024 || w < 256 {
		t.Fatalf("вертикальное фото: %dx%d", w, h)
	}
	if _, _, _, err := interiorFit([]byte("не картинка")); !errors.Is(err, ErrInteriorPhoto) {
		t.Fatalf("мусор должен отклоняться: %v", err)
	}
}

func TestInteriorRedesign(t *testing.T) {
	png := append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{7}, 300)...)
	var gotAuth, gotPrompt, gotSize string
	var gotRef int
	mode := "ok"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		_ = r.ParseMultipartForm(8 << 20)
		gotPrompt, gotSize = r.FormValue("prompt"), r.FormValue("width")+"x"+r.FormValue("height")
		if f, hdr, err := r.FormFile("input_image_0"); err == nil {
			gotRef = int(hdr.Size)
			f.Close()
		}
		if !strings.HasSuffix(r.URL.Path, "/accounts/acc1/ai/run/@cf/black-forest-labs/flux-2-klein-4b") {
			t.Errorf("не тот адрес: %s", r.URL.Path)
		}
		switch mode {
		case "limit":
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"success":false,"errors":[{"code":4006,"message":"you have used up your daily free allocation of 10,000 neurons"}]}`))
		case "fail":
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"success":false,"errors":[{"code":5006,"message":"bad input"}]}`))
		default:
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true, "result": map[string]string{"image": base64.StdEncoding.EncodeToString(png)}})
		}
	}))
	defer srv.Close()

	photo := testRoomPhoto(800, 600)
	t.Setenv("CLOUDFLARE_ACCOUNT_ID", "")
	t.Setenv("CLOUDFLARE_API_TOKEN", "")
	if _, _, err := InteriorRedesign(context.Background(), photo, "bedroom", "loft"); !errors.Is(err, ErrInteriorOff) || InteriorEnabled() {
		t.Fatalf("без ключа должно быть «не подключена»: %v", err)
	}

	t.Setenv("CLOUDFLARE_ACCOUNT_ID", "acc1")
	t.Setenv("CLOUDFLARE_API_TOKEN", "tok1")
	t.Setenv("CLOUDFLARE_API_BASE", srv.URL)
	t.Setenv("CLOUDFLARE_DAILY_IMAGES", "2")
	interiorMu.Lock()
	interiorDay, interiorUsed = "", 0
	interiorMu.Unlock()

	out, mime, err := InteriorRedesign(context.Background(), photo, "bedroom", "loft, brick wall")
	if err != nil || mime != "image/png" || !bytes.Equal(out, png) {
		t.Fatalf("картинка не дошла: %v %s %d", err, mime, len(out))
	}
	if gotAuth != "Bearer tok1" || gotSize != "1024x768" || gotRef < 1000 || !strings.Contains(gotPrompt, "bedroom interior: loft, brick wall") {
		t.Fatalf("запрос собран неверно: %q %q %d %q", gotAuth, gotSize, gotRef, gotPrompt)
	}
	if InteriorLeft() != 1 {
		t.Fatalf("после одной картинки должен остаться 1: %d", InteriorLeft())
	}
	mode = "fail"
	if _, _, err := InteriorRedesign(context.Background(), photo, "bedroom", "loft"); err == nil || !strings.Contains(err.Error(), "bad input") || InteriorLeft() != 1 {
		t.Fatalf("отказ должен вернуть причину и не тратить запас: %v, осталось %d", err, InteriorLeft())
	}
	mode = "limit"
	if _, _, err := InteriorRedesign(context.Background(), photo, "bedroom", "loft"); !errors.Is(err, ErrInteriorLimit) {
		t.Fatalf("исчерпанные нейроны — это лимит: %v", err)
	}
	mode = "ok"
	if _, _, err := InteriorRedesign(context.Background(), photo, "bedroom", "loft"); err != nil {
		t.Fatal(err)
	}
	if _, _, err := InteriorRedesign(context.Background(), photo, "bedroom", "loft"); !errors.Is(err, ErrInteriorLimit) || InteriorLeft() != 0 {
		t.Fatalf("свой дневной предел должен сработать: %v", err)
	}
}

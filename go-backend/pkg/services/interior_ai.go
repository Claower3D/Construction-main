package services

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	_ "image/png" // фото комнаты может прийти и в PNG
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Редизайн комнаты по фото: бесплатный тариф Cloudflare Workers AI (модель FLUX.2 klein).
// Ключ и номер аккаунта — в переменных CLOUDFLARE_API_TOKEN и CLOUDFLARE_ACCOUNT_ID.

const (
	interiorModelDefault = "@cf/black-forest-labs/flux-2-klein-4b"
	interiorRefSide      = 504 // опорное фото модель принимает меньше 512 × 512
	interiorOutSide      = 1024
)

var (
	// ErrInteriorOff — ключ Cloudflare на сервере не задан.
	ErrInteriorOff = errors.New("генерация по фото не подключена")
	// ErrInteriorLimit — дневной запас бесплатных картинок израсходован.
	ErrInteriorLimit = errors.New("дневной запас картинок израсходован")
	// ErrInteriorPhoto — присланное не читается как фото.
	ErrInteriorPhoto = errors.New("фото не читается")

	interiorWords = regexp.MustCompile(`[^a-zA-Z0-9 ,.'-]+`)
	interiorMu    sync.Mutex
	interiorDay   string
	interiorUsed  int
)

func interiorEnv() (account, token, model, base string) {
	account = strings.TrimSpace(os.Getenv("CLOUDFLARE_ACCOUNT_ID"))
	token = strings.TrimSpace(os.Getenv("CLOUDFLARE_API_TOKEN"))
	model = strings.TrimSpace(os.Getenv("CLOUDFLARE_IMAGE_MODEL"))
	if model == "" {
		model = interiorModelDefault
	}
	base = strings.TrimRight(strings.TrimSpace(os.Getenv("CLOUDFLARE_API_BASE")), "/")
	if base == "" {
		base = "https://api.cloudflare.com/client/v4"
	}
	return
}

// InteriorEnabled — заданы ли ключ и номер аккаунта.
func InteriorEnabled() bool {
	a, t, _, _ := interiorEnv()
	return a != "" && t != ""
}

func interiorDailyCap() int {
	n := 60 // бесплатно 10 000 «нейронов» в день; с запасом на картинку 1024 px с опорным фото
	if v := strings.TrimSpace(os.Getenv("CLOUDFLARE_DAILY_IMAGES")); v != "" {
		fmt.Sscanf(v, "%d", &n)
	}
	if n < 0 {
		n = 0
	}
	return n
}

// InteriorLeft — сколько картинок осталось на сегодня (сутки считаются по UTC, как у Cloudflare).
func InteriorLeft() int {
	interiorMu.Lock()
	defer interiorMu.Unlock()
	if day := time.Now().UTC().Format("2006-01-02"); day != interiorDay {
		interiorDay, interiorUsed = day, 0
	}
	if left := interiorDailyCap() - interiorUsed; left > 0 {
		return left
	}
	return 0
}

func interiorTake() bool {
	interiorMu.Lock()
	defer interiorMu.Unlock()
	if day := time.Now().UTC().Format("2006-01-02"); day != interiorDay {
		interiorDay, interiorUsed = day, 0
	}
	if interiorUsed >= interiorDailyCap() {
		return false
	}
	interiorUsed++
	return true
}

func interiorGiveBack() {
	interiorMu.Lock()
	if interiorUsed > 0 {
		interiorUsed--
	}
	interiorMu.Unlock()
}

// InteriorPrompt собирает задание модели из типа комнаты и стиля. В текст попадают только
// латинские буквы, цифры и простая пунктуация: адрес не должен стать рисовалкой чего угодно.
func InteriorPrompt(room, style string) string {
	clean := func(s string, max int) string {
		s = strings.Join(strings.Fields(interiorWords.ReplaceAllString(s, " ")), " ")
		if len(s) > max {
			s = s[:max]
		}
		return strings.TrimSpace(s)
	}
	room, style = clean(room, 60), clean(style, 240)
	if room == "" {
		room = "room"
	}
	if style == "" {
		style = "modern"
	}
	return fmt.Sprintf("Redesign the room in the reference photo as a %s interior: %s. Keep the same room: the same walls, windows, doors, ceiling height and camera angle. Replace finishes, furniture, lighting and decor. Realistic interior photograph, natural light, no people, no text.", room, style)
}

// interiorFit уменьшает фото до опорного размера и считает размер результата с теми же пропорциями.
func interiorFit(raw []byte) (ref []byte, outW, outH int, err error) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil || cfg.Width < 64 || cfg.Height < 64 || cfg.Width*cfg.Height > 40_000_000 {
		return nil, 0, 0, ErrInteriorPhoto
	}
	src, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, 0, 0, ErrInteriorPhoto
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	scale := float64(interiorRefSide) / float64(max(w, h))
	if scale > 1 {
		scale = 1
	}
	nw, nh := max(1, int(float64(w)*scale)), max(1, int(float64(h)*scale))
	dst := image.NewRGBA(image.Rect(0, 0, nw, nh))
	for y := 0; y < nh; y++ { // усреднение по площади: без «лесенок» при сильном уменьшении
		y0, y1 := b.Min.Y+y*h/nh, b.Min.Y+(y+1)*h/nh
		if y1 <= y0 {
			y1 = y0 + 1
		}
		for x := 0; x < nw; x++ {
			x0, x1 := b.Min.X+x*w/nw, b.Min.X+(x+1)*w/nw
			if x1 <= x0 {
				x1 = x0 + 1
			}
			var r, g, bl, n uint64
			for yy := y0; yy < y1; yy++ {
				for xx := x0; xx < x1; xx++ {
					cr, cg, cb, _ := src.At(xx, yy).RGBA()
					r, g, bl, n = r+uint64(cr), g+uint64(cg), bl+uint64(cb), n+1
				}
			}
			i := dst.PixOffset(x, y)
			dst.Pix[i], dst.Pix[i+1], dst.Pix[i+2], dst.Pix[i+3] = uint8(r/n>>8), uint8(g/n>>8), uint8(bl/n>>8), 255
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 88}); err != nil {
		return nil, 0, 0, ErrInteriorPhoto
	}
	k := float64(interiorOutSide) / float64(max(w, h))
	round := func(v float64) int { // кратно 32, в пределах 256–1920
		n := int(v/32+0.5) * 32
		return min(1920, max(256, n))
	}
	return buf.Bytes(), round(float64(w) * k), round(float64(h) * k), nil
}

// InteriorRedesign рисует комнату с фото в заданном стиле. Возвращает картинку и её тип.
func InteriorRedesign(ctx context.Context, photo []byte, room, style string) ([]byte, string, error) {
	account, token, model, base := interiorEnv()
	if account == "" || token == "" {
		return nil, "", ErrInteriorOff
	}
	ref, w, h, err := interiorFit(photo)
	if err != nil {
		return nil, "", err
	}
	if !interiorTake() {
		return nil, "", ErrInteriorLimit
	}
	out, mime, err := interiorCall(ctx, fmt.Sprintf("%s/accounts/%s/ai/run/%s", base, account, model), token, ref, InteriorPrompt(room, style), w, h)
	if err != nil {
		interiorGiveBack() // неудачная попытка запас не тратит
	}
	return out, mime, err
}

func interiorCall(ctx context.Context, url, token string, ref []byte, prompt string, w, h int) ([]byte, string, error) {
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	_ = form.WriteField("prompt", prompt)
	_ = form.WriteField("width", fmt.Sprint(w))
	_ = form.WriteField("height", fmt.Sprint(h))
	part, err := form.CreateFormFile("input_image_0", "room.jpg")
	if err != nil {
		return nil, "", err
	}
	_, _ = part.Write(ref)
	_ = form.Close()

	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, &body)
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", form.FormDataContentType())
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, "", fmt.Errorf("нет связи с Cloudflare: %w", err)
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, 24<<20))
	if err != nil {
		return nil, "", fmt.Errorf("ответ Cloudflare оборвался: %w", err)
	}
	if strings.HasPrefix(res.Header.Get("Content-Type"), "image/") && res.StatusCode == http.StatusOK {
		return data, interiorMime(data), nil
	}
	var reply struct {
		Result struct {
			Image string `json:"image"`
		} `json:"result"`
		Errors []struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"errors"`
	}
	_ = json.Unmarshal(data, &reply)
	if res.StatusCode != http.StatusOK || reply.Result.Image == "" {
		msg := fmt.Sprintf("код %d", res.StatusCode)
		if len(reply.Errors) > 0 {
			msg = fmt.Sprintf("код %d: %s", res.StatusCode, reply.Errors[0].Message)
		}
		if res.StatusCode == http.StatusTooManyRequests || strings.Contains(strings.ToLower(msg), "neuron") {
			return nil, "", ErrInteriorLimit
		}
		return nil, "", fmt.Errorf("Cloudflare отказал (%s)", msg)
	}
	img, err := base64.StdEncoding.DecodeString(reply.Result.Image)
	if err != nil || len(img) < 100 {
		return nil, "", errors.New("Cloudflare вернул не картинку")
	}
	return img, interiorMime(img), nil
}

func interiorMime(b []byte) string {
	if len(b) > 8 && string(b[1:4]) == "PNG" {
		return "image/png"
	}
	if len(b) > 12 && string(b[8:12]) == "WEBP" {
		return "image/webp"
	}
	return "image/jpeg"
}

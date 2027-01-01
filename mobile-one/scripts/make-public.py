"""Картинки сайта для приложения: те же имена и папки, но ужатые под экран телефона.
Запуск из mobile-one: python3 scripts/make-public.py   (нужен Pillow)
Файлы, которых здесь нет, приложение само берёт с сайта (src/native.js)."""
import io, shutil
from pathlib import Path
from PIL import Image
here = Path(__file__).resolve().parent.parent
src, out = here.parent / 'frontend/public', here / 'public'
SKIP_DIRS = {'downloads', 'download', 'models'}
SKIP = {'sso.html'}
HERO = {'hero-house.webp', 'cat_roof.jpg', 'cat_foundation.jpg', 'cat_other.jpg', 'cat_windows.jpg', 'cat_interior.jpg', 'cat_design.jpg', 'liebherr_tower_crane.jpg', 'city_archviz_panorama.jpg'}
shutil.rmtree(out, ignore_errors=True)
for f in src.rglob('*'):
    rel = f.relative_to(src)
    if f.is_dir() or rel.parts[0] in SKIP_DIRS or f.name in SKIP or f.name.startswith('media__'): continue
    to = out / rel; to.parent.mkdir(parents=True, exist_ok=True)
    data = f.read_bytes()
    if f.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp') and len(data) > 60_000:
        im = Image.open(f); im.load()
        side = 1200 if f.name in HERO and rel.parts[-2] != 'categories' else 720  # сцены главного экрана — во всю ширину телефона
        im.thumbnail((side, side), Image.LANCZOS)
        buf = io.BytesIO()
        alpha = im.mode in ('RGBA', 'LA', 'P') and im.convert('RGBA').getextrema()[3][0] < 255
        # Android определяет картинку по содержимому, поэтому имя файла остаётся прежним, а внутри — WebP
        im.convert('RGBA' if alpha else 'RGB').save(buf, 'WEBP', quality=74, method=5)
        if buf.tell() < len(data): data = buf.getvalue()
    to.write_bytes(data)
print(round(sum(p.stat().st_size for p in out.rglob('*') if p.is_file()) / 1e6, 1), 'MB')

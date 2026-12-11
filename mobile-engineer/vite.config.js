import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.resolve(here, '../frontend/public');

function copyMarketIconsPlugin() {
  let outDir = path.resolve(here, 'dist');
  return {
    name: 'copy-market-icons',
    configResolved(cfg) { outDir = path.resolve(here, cfg.build.outDir); },
    closeBundle() {
      for (const dir of ['material-icons', 'equipment-icons']) {
        const src = path.join(pub, dir);
        if (existsSync(src)) cpSync(src, path.join(outDir, dir), { recursive: true });
      }
      const roleSrc = path.join(pub, 'role-icons/executor.webp');
      if (existsSync(roleSrc)) {
        mkdirSync(path.join(outDir, 'role-icons'), { recursive: true });
        cpSync(roleSrc, path.join(outDir, 'role-icons/executor.webp'));
      }
      const inspectSrc = path.join(pub, 'vip-icons/inspect.webp');
      if (existsSync(inspectSrc)) {
        mkdirSync(path.join(outDir, 'vip-icons'), { recursive: true });
        cpSync(inspectSrc, path.join(outDir, 'vip-icons/inspect.webp'));
      }
      const prodImgsSrc = path.join(pub, 'images/products');
      if (existsSync(prodImgsSrc)) {
        cpSync(prodImgsSrc, path.join(outDir, 'images/products'), { recursive: true });
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), copyMarketIconsPlugin()],
  resolve: {
    alias: { '@world-marketplaces': path.resolve(here, '../frontend/src/data/marketplaces.js') }
  },
  base: './',
  // распознавание трещин работает в отдельном потоке и подгружает onnxruntime динамическим импортом — нужен ES-формат
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5176,
    host: true,
    // модель трещин лежит в папке сайта (../frontend/public/models) — разрешаем dev-серверу её отдавать
    fs: { allow: ['..'] },
  }
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { cpSync } from 'node:fs';

// Экраны модулей берутся прямо из ../frontend/src (псевдоним @site): сайт и приложение не расходятся.
const here = path.dirname(fileURLToPath(import.meta.url));
// Сервер приложения. Для проверки на своём компьютере: VITE_API_HOST=http://localhost:8080 npm run build
const API_HOST = process.env.VITE_API_HOST || 'https://construction-main-production.up.railway.app';

// Модель распознавания трещин (10 МБ) вторую копию в репозитории не держим — берём из сайта при сборке
let outDir = 'dist';
const copyModel = {
  name: 'copy-model',
  configResolved(c) { outDir = path.resolve(here, c.build.outDir); },
  closeBundle() { cpSync(path.resolve(here, '../frontend/public/models/qazgost-defects-n.onnx'), path.join(outDir, 'models/qazgost-defects-n.onnx')); },
};

export default defineConfig({
  plugins: [react(), copyModel],
  worker: { format: 'es' },
  define: { 'import.meta.env.VITE_API_HOST': JSON.stringify(API_HOST) },
  resolve: {
    alias: [{ find: '@site', replacement: path.resolve(here, '../frontend/src') }],
    // библиотеки — только из этой папки, даже для файлов сайта: иначе в сборку попали бы две копии React
    dedupe: ['react', 'react-dom', 'three', 'lucide-react', 'onnxruntime-web', 'pdfjs-dist', 'xlsx', '@fontsource/manrope', '@fontsource/unbounded'],
  },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1200, target: 'es2020' },
  server: { port: 5190, host: true, fs: { allow: ['..'] } },
});

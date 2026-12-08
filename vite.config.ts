import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/** GitHub Pages 用の base パスを解決する（dev 時は "/"、build / preview 時は "/<リポジトリ名>/"） */
function resolveBasePath(
  command: 'serve' | 'build',
  isPreview: boolean,
  mode: string,
): string {
  if (command === 'serve' && !isPreview) {
    return '/';
  }
  const env = loadEnv(mode, '.', '');
  if (env.VITE_BASE_PATH) {
    const raw = env.VITE_BASE_PATH.trim();
    return raw.endsWith('/') ? raw : `${raw}/`;
  }
  if (env.GITHUB_REPOSITORY) {
    const repoName = env.GITHUB_REPOSITORY.split('/')[1];
    if (repoName) {
      return `/${repoName}/`;
    }
  }
  return '/wallet_base/';
}

// Vite / Vitest / PWA 共通設定
export default defineConfig(({ command, mode, isPreview }) => {
  const base = resolveBasePath(command, Boolean(isPreview), mode);

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icons/icon-192.png', 'icons/icon-512.png'],
        manifest: {
          name: 'TURF & WAVE — 競馬・競艇 収支トラッカー',
          short_name: 'TURF & WAVE',
          description: '片手で直感的に入力・照合できる競馬・競艇の収支管理 PWA アプリ',
          lang: 'ja',
          theme_color: '#4F46E5',
          background_color: '#F8FAFC',
          display: 'standalone',
          orientation: 'portrait',
          scope: base,
          start_url: base,
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    test: {
      globals: true,
      environment: 'node',
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    },
  };
});

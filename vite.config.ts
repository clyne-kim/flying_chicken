import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const page = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  // 상대 경로: GitHub Pages(하위 경로)와 Capacitor(file 스킴) 모두에서 동작
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    // 스테이지 에디터(/editor/)는 웹 배포에만 넣는다 (docs/plans/stage-editor.md)
    ...(process.env.VITE_PLATFORM !== 'app' && {
      rolldownOptions: { input: { main: page('./index.html'), editor: page('./editor/index.html'), play: page('./editor/play.html') } },
    }),
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

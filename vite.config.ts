import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 상대 경로: GitHub Pages(하위 경로)와 Capacitor(file 스킴) 모두에서 동작
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

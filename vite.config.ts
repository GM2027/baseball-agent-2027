import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 상대 경로('./')로 빌드하므로 저장소 이름과 관계없이 GitHub Pages에서 동작한다.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: { include: ['tests/**/*.test.ts'], testTimeout: 240_000 },
});
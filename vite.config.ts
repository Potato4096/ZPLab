import { defineConfig } from 'vitest/config';

// 使用相对 base，使构建产物可以部署到任意子路径（如 GitHub Pages 的 /zplab/）
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

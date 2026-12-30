import { defineConfig } from 'vite';
import { MODULES } from './src/data/modules.ts';

// 使用相对 base，使构建产物可以部署到任意子路径（如 GitHub Pages 的 /zplab/）。
// 多页应用：主页与每个板块各自一份 HTML 入口，入口路径由模块清单统一收集。
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: {
        home: 'index.html',
        ...Object.fromEntries(MODULES.map((module) => [module.id, module.page])),
      },
    },
  },
});

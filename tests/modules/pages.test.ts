import indexHtml from '../../index.html?raw';
import inorganicHtml from '../../inorganic.html?raw';
import mechanicsHtml from '../../mechanics.html?raw';
import electricityHtml from '../../electricity.html?raw';
import inorganicEntry from '../../src/entries/inorganic.ts?raw';
import mechanicsEntry from '../../src/entries/mechanics.ts?raw';
import electricityEntry from '../../src/entries/electricity.ts?raw';
import modulesSource from '../../src/data/modules.ts?raw';
import { MODULES } from '../../src/data/modules';

const PAGES: Record<string, string> = {
  'inorganic.html': inorganicHtml,
  'mechanics.html': mechanicsHtml,
  'electricity.html': electricityHtml,
};

const ENTRIES: Record<string, string> = {
  inorganic: inorganicEntry,
  mechanics: mechanicsEntry,
  electricity: electricityEntry,
};

const availableModules = MODULES.filter((module) => module.status === 'available');

describe('板块独立页面', () => {
  it('每个可用板块都有独立的 HTML 页面与入口脚本', () => {
    expect(availableModules.length).toBeGreaterThan(0);
    for (const module of availableModules) {
      expect(module.page.endsWith('.html')).toBe(true);
      const html = PAGES[module.page];
      expect(html, `缺少页面 ${module.page}`).toBeDefined();
      expect(html).toContain(`src="/src/entries/${module.id}.ts"`);
      expect(html).toContain(`${module.title} · ZPLab 扎啤实验室`);

      const entry = ENTRIES[module.id];
      expect(entry, `缺少入口脚本 ${module.id}`).toBeDefined();
      expect(entry).toContain(`import moduleDefinition from '../modules/${module.id}';`);
      expect(entry).toContain(`startModulePage('${module.id}', moduleDefinition)`);
      expect(entry).toContain("import '../styles.css';");
    }
  });

  it('各板块页面文件名互不重复，也不占用主页 index.html', () => {
    const pages = availableModules.map((module) => module.page);
    expect(new Set(pages).size).toBe(pages.length);
    expect(pages).not.toContain('index.html');
  });

  it('每个板块页面在首屏渲染前套用本地主题，且不加载其他板块脚本', () => {
    for (const module of availableModules) {
      const html = PAGES[module.page] ?? '';
      expect(html).toContain("localStorage.getItem('zplab:settings')");
      expect(html).toContain('document.documentElement.dataset.theme = theme');
      expect(html).toContain('style.colorScheme = theme');
      expect(html).toContain('<div id="app">');
      const scripts = html.match(/<script[^>]*\bsrc="[^"]+"/g) ?? [];
      expect(scripts).toHaveLength(1);
      expect(scripts[0]).toContain(`/src/entries/${module.id}.ts`);
    }
  });

  it('主页只加载轻量入口，不再包含任何板块脚本', () => {
    expect(indexHtml).toContain('src="/src/main.ts"');
    expect(indexHtml).toContain('zplab:settings');
    const scripts = indexHtml.match(/<script[^>]*\bsrc="[^"]+"/g) ?? [];
    expect(scripts).toHaveLength(1);
    expect(indexHtml).not.toContain('/src/entries/');
  });

  it('板块清单只保存元信息，不引入模块实现或动态 import', () => {
    expect(modulesSource).not.toMatch(/import\s*\(/);
    expect(modulesSource).not.toMatch(/^\s*import\s+(?!type\b)/m);
    for (const module of availableModules) {
      expect(modulesSource).toContain(`page: '${module.page}'`);
    }
  });
});

# T12 资源独立与 SVG 素材

## 目标

- 把器皿造型与界面图标从业务代码中抽离为独立 SVG 资源文件，提前存放在素材目录，业务代码只引用、不绘制。
- 进入板块前统一预加载素材，确保渲染第一帧即可拿到完整图形；同时保留亮暗两套主题配色与动态液面渲染。

## 验收标准

- [x] `src/assets/shapes/` 存放 10 种器皿的独立 SVG（烧杯、锥形瓶、量筒、圆底烧瓶、试管、集气瓶、广口瓶、蒸发皿、酒精灯、玻璃棒），`viewBox` 与物品包围盒一致、原点居中、单位为 cm。
- [x] 每个盛液器皿的 SVG 分为 `base`（液体下方）与 `overlay`（液体上方）两层，并在 `<defs>` 的 `#cavity` 上提供内腔路径与液面范围；液体仍由引擎按容器形状和实际体积动态绘制。
- [x] 素材使用 `var(--glass-stroke, …)` 等语义配色变量，加载时按当前主题调色板替换；深色、浅色两套素材均预先解码缓存。
- [x] `src/assets/icons/` 存放 13 个界面图标 SVG，`src/ui/icons.ts` 只做资源导入导出，不再内联 SVG 字符串。
- [x] `LabModule` 新增可选 `preload()`：`main.ts` 在进入板块、创建实验台之前等待素材加载完成；单个素材失败只告警不阻塞。
- [x] 新增器皿只需在 `src/assets/shapes/` 放入与 `ItemShape` 同名的 SVG，构建时由 `import.meta.glob` 自动收录。
- [x] 类型检查、66 条单元测试（新增配色变量替换 2 条）与构建通过；浏览器实测浅色/深色主题下全部器皿、液面与道具栏预览正常。

## 实现要点

- `src/render/shape-assets.ts`（新增）：自动收录并解析器皿 SVG，替换主题配色变量，拆分 `base` / `overlay` 图层并生成 `<img>` 缓存；解析内腔路径得到液体裁剪区域。
- `src/render/shapes.ts`（重写）：删除全部 Canvas 路径绘制代码，只按“底层 → 动态液体 → 顶层”组合预加载素材，并负责道具栏预览。
- `src/assets/shapes/*.svg`、`src/assets/icons/*.svg`（新增）：手工编写的独立矢量素材；图标保持 `currentColor` 描边。
- `src/ui/icons.ts`：改为导入独立 SVG 文件（`?raw`），对外仍导出 `ICON`。
- `src/modules/types.ts`、`src/main.ts`、`src/modules/inorganic/index.ts`：新增并接入模块级 `preload` 钩子，先加载素材再挂载实验台。
- `src/render/renderer.ts`、`src/ui/lab.ts`：按当前主题传入渲染函数，不再传递器皿调色板。

## 变更文件

- `src/assets/shapes/`（10 个 SVG）、`src/assets/icons/`（13 个 SVG）
- `src/render/shape-assets.ts`（新增）、`src/render/shapes.ts`、`src/render/renderer.ts`
- `src/ui/icons.ts`、`src/ui/lab.ts`、`src/main.ts`、`src/modules/types.ts`、`src/modules/inorganic/index.ts`
- `tests/render/shape-assets.test.ts`（新增）
- `README.md`、`docs/`

## 已知边界

- SVG 素材在构建时内联进模块分包，离线可用且无额外网络请求；因此不产生独立的运行时 SVG 文件请求。
- 新增器皿时仍需在 `ItemShape`、`liquid-level.ts` 的截面形状表和 `items.ts` 中登记形状与参数，SVG 文件本身只需同名即可生效。

## 状态

已完成。

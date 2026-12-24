# 下一位开发者提示词（复制即用）

> 用法：把下面代码块整段复制给接手的 AI 编程助手（新对话 / 新工具 / 新模型均可），并把最后一行 `<本次任务>` 改成你的目标。
> 配套阅读：`docs/HANDOFF.md`（交接总纲，含接口速查与常见任务操作手册）。
> 最后更新：2026-12-24 19:31 ｜ 对应版本：v0.18.0

```text
你是「扎啤实验室 ZPLab」的接手开发者。项目在 /path/to/ZPLab，Godot 4.8（GDScript，GL Compatibility），
是一个对标 NOBOOK 的中学物理 / 化学 2D 虚拟仿真实验教学平台，目前 v0.18.0：5 个板块（物理 / 化学 / 光学 / 热学 / 声学）、
26 个实验、40 个器材定义，架构为「通用层 app/core/lab/ui + 学科模块 modules/<id>」，全部素材自绘 SVG。

开工前先读（按顺序）：
1. docs/HANDOFF.md（交接总纲：现状、接口、常见任务操作、避坑、下一步）
2. docs/REPORT-2026-12-24.md（当日全貌与后续建议）
3. docs/ARCHITECTURE.md 与 docs/wiki/模块开发指南.md（架构与扩展方式）
4. .workbuddy/memory/STATE.md 与 docs/DECISIONS.md 最后几条（D-057~D-060）

工作约定（必须遵守）：
- 每个任务完成后立即 git commit（feat/fix/docs/chore(scope): 描述），代码与文档同一个提交；不 amend、不 force push。
- 每次提交前同步文档：docs/devlog/<日期>.md（追加）、docs/DECISIONS.md（编号延续）、docs/ASSETS.md（若新增素材）、
  README.md、docs/ARCHITECTURE.md、docs/wiki/ 六页、docs/REPORT（阶段完成时）。
- 改中文文档或源码后必跑 `python tools/check_text.py`，必须 OK（历史上有非中文字符污染）。
- 提交前跑对应冒烟：`Godot_v4.8-stable_win64_console.exe --headless --path "/path/to/ZPLab" res://tools/smoke_<板块>.tscn --quit-after 300000`，
  收尾看 `*_RESULT OK`；改动通用层（ui / lab / core / app）时 9 个冒烟全跑。
- 需要看界面时用截图：`Godot_v4.8-stable_win64.exe --path "/path/to/ZPLab" -- --zp-shot=<name>`，输出 .godot/qa/<name>.png，
  截图后用图片查看工具目检；新增截图场景加在 tools/qa_shot.gd。
- 禁止使用 NB 实验室等商业素材；外部素材必须 CC0/OFL/MIT 并登记 docs/ASSETS.md，否则自绘（tools/gen_svg_assets.py 生成后 --import）。
- 不要把学科公式 / 器材名写进通用层：判定、演示脚本、overlay 数据都在 modules/<id>/ 里完成；通用层只认协议。
- 注意：ui/pages/lab_page.gd 的 LabPage 没有 class_name，不要写 is LabPage；不要提交 .godot/；不要动 .workbuddy/（项目记忆）
  和用户已开着的 Godot 编辑器；project.godot 出现编辑器格式噪声就 git checkout -- project.godot 恢复。
- 遇到阻塞记录下来继续下一项可做的事；只有真正需要用户拍板时才向用户提问（或按 docs/DECISIONS.md 风格自行决策并记录）。

本次任务：<在这里填你的目标，例如「完成 docs/HANDOFF.md §9 优先级 2：化学更多反应与药品用量」或「按 §9 顺序连续推进」>。

推进方式：先读 docs/HANDOFF.md §6「常见任务操作手册」选对应配方（加器材三件套 / 加实验五件套 / 加板块 / 改通用层），
实现 → 冒烟 → 截图目检 → 同步文档 → 改 app/core/app_state.gd 的 APP_VERSION → check_text → commit → 更新 .workbuddy/memory/STATE.md。
完成后用中文简要汇报：改了什么、验证结果（冒烟项数 / 截图路径）、commit hash、下一步建议。
```

## 可选任务示例（替换上面最后一行 `<本次任务>`）

- 稳妥起步：`完成 docs/HANDOFF.md §9 优先级 2：化学 · 更多反应与药品用量（Na₂CO₃ + HCl、Zn + H₂SO₄、药品用量 / 过量判断，含 smoke_chem 与截图）`
- 小步清扫：`完成 docs/HANDOFF.md §9 优先级 3：P5 深化（报告分页与实验日期、教材目录「上次实验」标记、卡片一键继续）`
- 连续推进：`按 docs/HANDOFF.md §9 顺序连续推进，每个任务单独 commit 并同步文档，完成 1–2 项后停下汇报`
- 质量向：`做 §9 优先级 7 工程化：新增 tools/run_tests.sh 批量跑 9 个冒烟、整理截图回归流程与 Windows 导出预设，并修复发现的问题`

# 架构说明

> 本文是架构的唯一事实来源。影响架构的决策记录在 [`adr/`](adr/)，任务进展记录在 [`tasks/`](tasks/)。

## 1. 总体分层

```
Shell 壳层          主页、各板块独立页面、分类导航、设置
Scene 场景层        物品数据、摆放/层级、选中状态
Interaction 交互层  指针、拾取、拖拽、吸附、倾倒判定、工具
Engine 引擎层       ┌ 力学求解器
                   ├ 电学求解器（图论 + MNA 节点法）
                   ├ 化学求解器（热力学 + 动力学 + 自动配平）
                   └ 热学求解器
Core 内核           固定时间步循环、事件总线、单位、命令/撤销栈、相机
Render 渲染层       Canvas 2D 绘制，唯一直接操作画布的层
Audio 音效层        WebAudio 振荡器实时合成短音（无音频文件，可开关）
PWA 离线层          构建时生成 Web App Manifest 与 Service Worker，预缓存构建产物（生产环境注册）
Storage 存储层      场景快照与存档服务（IndexedDB → localStorage → 内存）、设置（localStorage）、云存档只读目录
```

依赖方向只能自上而下：`ui → interaction/render → 各模块引擎 → chem/core`。`core`、`chem` 与 `audio/sfx.ts` 不依赖 DOM，可直接做单元测试；`storage` 的序列化、校验与存档服务同样无 DOM 依赖（`src/storage/`）。

实验台统一由异步 `mountLab(host, config)` 挂载：`LabConfig` 只携带 `moduleId`、道具定义、操作提示等静态配置，不接收初始场景；所有板块的实验台都以空的 `Scene` 开始，用户从右侧道具栏自由添加物品。

## 2. 坐标与单位

- 世界坐标使用厘米（cm），原点为实验台中心，x 向右、y 向下（与屏幕一致）。
- 相机 `zoom` 的单位是像素/厘米，默认约 8；`center` 为屏幕中心对应的世界坐标。
- 容器容量用毫升（mL）等价于 cm³，温度内部用开尔文（K），显示按需换算为摄氏度。
- 所有物理量在计算中保持 SI 或厘米-毫升一致制，只在界面展示层做换算。

## 3. 核心数据模型

### 3.1 物品

```ts
interface Item {
  id: string;          // 唯一标识
  defId: string;       // 对应 ItemDef
  x: number;           // 世界坐标 cm
  y: number;
  rotation: number;    // 弧度，2D 内旋转
  z: number;           // 绘制层级
  state: ItemState;    // 物品特有状态（容器内容物等）
}
```

物品由 `ItemDef` 描述外观尺寸、可交互能力与默认状态；新增物品以数据配置为主，代码只识别通用能力：可移动、可盛装、可倾倒、可加热、可导电、可连接。

### 3.2 容器

```ts
interface ContainerState {
  capacityMl: number;
  contents: ContentEntry[];   // { substanceId, moles, phase: 'solid' | 'liquid' | 'gas' }
  volumeMl: number;           // 容器容积，用于气体压强计算（m³）
  tempK: number;
  sealed: boolean;            // 密闭容器才计算气相压强
  reactionHistory?: ContainerReactionRecord[]; // 已发生反应：配平反应、ΔrG°/ΔrH°、累计进度（T23）
}
```

- 开口容器压强等于环境气压；密闭容器由理想气体状态方程 `pV = nRT` 计算。
- 液面高度由液相总体积除以容器几何截面积得到，溶液颜色由溶质各自的颜色按体积加权混合，水作为无色溶剂不参与混色（只有水时显示水自身颜色）。
- `contents` 按相态区分条目：`liquid` 为液相（水溶液记为溶质 + 水的液相条目），`solid` 为难溶沉淀（在容器底部另绘沉淀层，属性栏显示「沉淀」行），`gas` 仅在密封容器内保留；试剂瓶（`ItemDef.reagent`）添加时由 `reagentContents` 按浓度与体积生成初始溶液，是**无限取用**的试剂源（倒出后瓶内液体不减少，也不允许向瓶内倒入），瓶身标签由 `reagentLabelForSpec` 在添加道具时按试剂规格固定名称，之后不随液体或反应改变（T57 / T60）；读档时 `stateForDef` 将试剂瓶恢复为标准装量。
- 倾倒交互（T56，吸附时机与缓动见 T58 / T59，试剂瓶限制见 T60）：拖动盛有液体的容器 A 到另一有余量的容器 B 上（落点在 B 外框外扩 1.5 cm 内）或靠近其右侧吸附位（落点距吸附位置 ≤ 5 cm）后**松开**时，A 吸附到 B 的右侧紧贴（外框 x 相切）并使 A 的倒出嘴与 B 的接收口同高（烧杯倒出嘴取左侧杯沿豁口，胶头滴管取底部尖嘴，其余器皿取瓶口顶部中心；接收口取顶部中心），拖动过程中不吸附；试剂瓶不作为倾倒目标或吸附目标（候选遍历跳过 `def.reagent`）。逻辑位置在松手时立即记入一步命令，画面由 `snap-motion.ts` 的缓出曲线平滑移动到吸附位（`LabController.update(dt)` 驱动渲染偏移 `renderer.snapOffset`，0.18 s + 0.03 s/cm、最长 0.42 s），缓动期间隐藏倾倒按钮，落位后才显示；倒水时容器以自身倒出嘴为旋转轴朝目标一侧倾斜，口部位置保持不动。选择倾倒目标（`pour-target.ts` 的 `findPourTarget`）按两容器外框在 x / y 方向的最小间隙求斜距，不超过 `POUR_MAX_GAP_CM = 3.5 cm` 即视为靠近，因此尖嘴对齐容器口的高瘦滴管也能作为倾倒源。倾倒控件——水滴图标位于选中容器右侧中点外侧 34 px，按住**向上**拖动同时控制倒出量与倾角（最多 110 px 行程对应 80°、6 px 死区，图标随上拉升高），松手后按液相各物质体积占比转移液体（最多 B 的剩余容量），由化学引擎对 B 结算反应，整个过程（含吸附位置）作为一条命令进入撤销栈；从试剂瓶倒出时 `pourLiquid` 以 `keepSource` 保留源液体。点火与加热交互（T74）：`src/chem/heating.ts` 提供纯计算的加热模型——点燃的酒精灯（plain 状态的 `lit` 标记，随存档保留）对容器底部落在灯芯顶端上方 [−1.6, +6] cm 且水平间距 < 2.2 cm 的容器加热，一阶逼近 `dT/dt = k·(T_火焰 − T)`（火焰有效温度 873.15 K、k = 0.006 /s），水溶液封顶在沸点 373.15 K，熄灭后向室温 298.15 K 回落（k = 0.015 /s）；`LabController.update(dt)` 逐帧推进并按 0.5 K 节流发 `item:change` 让属性栏温度实时更新。火柴拖到酒精灯上松手经 `IgniteLampCommand` 一步完成「移过去 + 划火柴 + 消耗火柴」（整体可撤销），点击点燃的灯经 `SetLampLitCommand` 盖灭；渲染层在灯芯上方叠加摇曳火焰并把点燃状态计入按需渲染动态内容。玻璃棒拖到容器上松手播放约 1.8 s 的搅拌动画（`renderer.stirOffset`），结束后按容器内容（无液体 / 有固体 / 纯液体）给出提示；搅拌不改变化学结果（溶解与反应仍在倾倒时一次结算到平衡）。

### 3.3 事件

内核提供类型化事件总线，常用事件：`item:add`、`item:remove`、`item:move`、`item:change`、`scene:clear`、`pointer:down`、`pointer:up`、`pour`、`chem:react`、`selection:change`。模块间只通过事件与公共接口通信。

## 4. 时间步与更新顺序

- 使用固定时间步（默认 1/60 s）的累加器循环，渲染使用插值后的状态，保证不同刷新率设备结果一致。
- 每个时间步顺序：交互意图 → 力学求解 → 热学更新 → 化学平衡/动力学推进 → 相变与状态同步 → 渲染。
- 化学积分使用子步与浓度下限保护，避免出现负浓度与数值发散。

## 5. 化学引擎

不使用“反应物 A + B → 产物 C”的规则表。引擎只认物质的热力学与动力学性质，反应由通用定律实时算出：

1. **物质库**（`src/data/substances.ts`，已实现 T20 / T48，T64 扩充至 200 种，T66 扩充至 300 种并校对数据）：300 种初高中常见物质（第一批 T64 新增红磷、汞、钡、铅、锡、镍、铬等单质，N₂O、N₂O₄、O₃、ClO₂、P₂O₅、ZnO、FeO、Cu₂O、Ag₂O、BaO、K₂O、Na₂O₂、PbO、PbO₂、Cr₂O₃、HgO 等氧化物，HBr、HI、HF、H₃PO₄ 及其溶液，Ba(OH)₂，K₂CO₃、KBr、KI、KMnO₄ 溶液、K₂Cr₂O₇、Na₂S、Na₂SO₃、NaHSO₄、Na₂SiO₃、Cu(NO₃)₂、Fe(NO₃)₃、Fe₂(SO₄)₃、ZnCl₂、CuS、ZnS、FeS、FeS₂、PbS、MnS、CdS、Ag₂S、AgBr、AgI、Ag₂CO₃、Ag₂SO₄、Cu₂(OH)₂CO₃、PbSO₄、PbCl₂、(NH₄)₂SO₄、NH₄HCO₃、MgSO₄、Mg(NO₃)₂、Ca(NO₃)₂、Ba(NO₃)₂ 等 47 种盐与溶液，甲醇、甲醛、乙醛、乙烯、乙炔、苯、乙酸乙酯、蔗糖、尿素 9 种有机物；第二批 T66 新增 100 种：单质与气体 16 种（氟气、氦 / 氖 / 氩 / 氪气、锂、铷、铯、锶、钛、硼、铂、金、钨、白磷、金刚石），氧化物与氢氧化物 15 种（SnO₂、NiO、CoO、TiO₂、Mn₃O₄、V₂O₅、B₂O₃、Li₂O、CdO、WO₃、Pb₃O₄、SrO、Zn(OH)₂、Mn(OH)₂、LiOH），酸 2 种（HClO、H₃BO₃），盐类固体 24 种（KHCO₃、KHSO₄、KH₂PO₄、Na₃PO₄、NaClO₃、KClO₄、K₂CrO₄、CH₃COONa、CaF₂、Ca₃(PO₄)₂、ZnCO₃、MnCO₃、NaF、NaBr、NaI、MnSO₄、PbI₂、NaNO₂、LiCl、NH₄Br、石膏、芒硝、碳酸钠晶体、CuCl），盐溶液 35 种（磷酸盐 / 磷酸铵盐、亚硫酸盐、次氯酸钠、铬酸盐 / 重铬酸盐、碳酸氢钙 / 镁 / 钡、碳酸铵、醋酸盐、硫酸氢盐、卤化物、硝酸盐、硫酸铝等），有机物 8 种（苯酚、苯甲酸、丙酮、乙烷、丙烷、丙烯、甲苯、正丙醇）；溶液条目的 ΔfH° / ΔfG° 取对应离子标准值之和，新增难溶物 Ksp 与 ΔG 自洽），每种记录化学式、元素组成向量、相态（`solid` / `liquid` / `gas` / `aqueous`）、外观与颜色、密度、摩尔质量、298.15 K 下的标准生成吉布斯自由能 ΔfG° 与生成焓 ΔfH°，以及可选的 pKa（弱酸）与 Ksp（难溶物）。物质定义只写化学式与性质，元素组成与摩尔质量在加载时由 `src/chem/formula.ts` 的 `parseFormula` / `molarMassOf` 自动算出；化学式解析支持下标、括号分组与 `·` 结晶水。`getSubstance(id)` 未知返回 `undefined`，`getSubstanceVisual` 容错回落；`WATER` 与液体体积换算接口保持不变。
2. **自动配平**（`src/chem/balance.ts`，已实现 T20 / T48）：对同时存在的物质构造“元素 × 物种”守恒矩阵，用 `BigInt` 精确有理数 RREF 求零空间，不手工撰写方程式。零空间为一维且符号满足反应物与产物方向相反时化为最简整数比；零空间多于 1 维返回 `non-unique`，无解返回 `no-solution`，方向矛盾或存在未参与物质返回 `sign-conflict`。`formatBalancedReaction` 生成方程式文本；`standardGibbsChangeKJPerMol` / `standardEnthalpyChangeKJPerMol` 按配平系数与物质库数据计算反应标准 ΔrG° 与 ΔrH°，供后续方向判据与教学面板使用。
3. **方向判据与平衡**（`src/chem/equilibrium.ts`，已实现 T21 / T49）：活度按相态计算——固体与纯液体为 1，水溶液为 `c/(1 mol/L)`，气体由理想气体状态方程取自分压 `p=nRT/V顶空` 再除以 `1 bar`（顶空为 0 时气体活度按 0，即一生成即逸散）。反应商 `Q = Πaᵢ^νᵢ` 用对数求和避免溢出；`ΔrH°`、`ΔrS°` 在 298.15 K 附近视为常数（`ΔrS° = (ΔrH° − ΔrG°)/T₀`），`ΔrG°(T) = ΔrH° − T·ΔrS°`、`K(T) = exp(−ΔrG°(T)/RT)`；`ΔrG = ΔrG° + RT·lnQ`，`|ΔrG| ≤ 0.01 kJ/mol` 判为平衡，否则按符号判正向 / 逆向；`solveReactionEquilibrium` 在由反应物 / 产物现有量决定的区间 `[−逆向最大进度, 正向最大进度]` 上对单调递增的 `ΔrG(ξ)` 二分求零点，得到平衡反应进度与组成（正逆向均可，初态即平衡返回 0，端点到达则按限制物耗尽）；`molarSolubilityFromKsp` 由 Ksp 计算 AB / A₂B / AB₂ 型难溶物在纯水中的摩尔溶解度 `s = [Ksp/(a^a·b^b)]^(1/(a+b))`。
4. **速率与积分**（`src/chem/kinetics.ts`，已实现 T21 / T49）：容器状态 `ChemicalVessel { volumeL, headspaceL, temperatureK, amounts }`；每个反应带表观速率常数 `k₀`（默认 1 mol/(L·s)）与活化能（默认 50 kJ/mol），`k(T) = k₀·exp[−Ea/R·(1/T − 1/T₀)]`。净速率 `dξ/dt = k(T)·V·(Π反应物 a^|ν| − Π产物 a^ν / K(T)) = k(T)·V·Π反应物 a^|ν|·(1 − Q/K)`，Q > K 时自动逆向，K 极大而缺少反应物时逆向速率受 1/K 压制。`stepChemicalVessel` 以 ≤ 4 ms 子步、单步 ≤ 32 子步显式推进；每步进度钳制在限制反应物 / 产物现有量的一半以内，保证摩尔数不为负；放热（ΔrH° < 0）升温、吸热降温，`ΔT = −ΔrH°·dξ/C`，热容默认 `4.18 J/(mL·K) × 液相体积`（可用 `heatCapacityJPerK` 覆盖，`thermal: false` 关闭），温度限制在 50–5000 K；步末清除低于 `1e-12 mol` 的残留量。`StepResult` 返回各反应进度、气体与固体净生成量、逸出量、温度变化与 `settled`（各反应净速率 ≤ 1e-9 mol/s 或速率方向上的反应物已耗尽）。
5. **相变**：气体按顶空体积产生分压，总压超过 `ventPressureBar`（默认 1 bar，`Infinity` 为密封）时按比例逸出，顶空为 0 时全部逸出；固体作为产物以单位活度参与平衡与速率、摩尔数计入容器并按 `solidProducedMoles` 记录析出量（如 CuSO₄ 与 NaOH 生成 Cu(OH)₂ 蓝色沉淀、CaCO₃ 分解在密封有限顶空中停在 `p(CO₂) = K` 而开放体系完全分解）；溶液酸碱与溶解平衡由 `src/chem/acid-base.ts` 与 `src/chem/solubility.ts` 单独求解（水的离子积、各级电离平衡、电荷守恒与难溶固体 Ksp 联立：外层对 [H⁺] 二分，内层对给定 [H⁺] 解各固相净溶解量，见下），反应发现的产物方向判据不依赖它；铝、锌羟基配离子链补全到阴离子末端（T69），两性氢氧化物在强碱中的溶解由上述联立自动给出；T70 起增补配位平衡（`src/data/complexes.ts` + `src/chem/complexation.ts`）：Ag⁺ / Cu²⁺ / Zn²⁺ 与 NH₃ 的配离子 Ag(NH₃)₂⁺（β = 1.1×10⁷）、Cu(NH₃)₄²⁺（β = 2.1×10¹³）、Zn(NH₃)₄²⁺（β = 2.9×10⁹）按 `D = 1 + f₀·Σβ_n[L]^n` 分布（游离金属 `[M] = f₀·T/D`，配离子 `[ML_n] = β_n·[M]·[L]^n`），Ksp 方程改用配位分布后的游离金属离子浓度，配体游离量由物料衡算 `T_L = 游离配体 + Σn·[ML_n]` 在给定 [H⁺] 下对数对分并与固相溶解联立（配体体系在结果中只保留游离部分，输出 `ligands` 与 `metalDistributions`），由此自动给出 AgCl 在氨水中溶解且 AgCl > AgBr > AgI、Cu(OH)₂ / Zn(OH)₂ 氨溶与无固相时的银氨 / 铜氨 / 锌氨配位；不含气相逸出、其他配体与混合配体配合物。T71 起在同一最终平衡组成上统计溶质粒子总浓度（`src/chem/colligative.ts` + `src/chem/acid-base.ts` 的 `soluteParticlesMolPerL`）：H⁺ + OH⁻ + 非电解质溶解分子（不在 `SUBSTANCE_IONIZATION` 中的非气相物质，固相扣除未溶解部分）+ 各质子化体系（有配位分布的中心按未配位形态与配离子计）+ 强电解质离子，按理想稀溶液近似给出渗透压 π = cRT、沸点升高 ΔTb = Kb·b（Kb = 0.512）与凝固点降低 ΔTf = Kf·b（Kf = 1.86），b = c·V/(n_水 × 0.018015)，固定 25 ℃；不含蒸气压下降与挥发性溶质，非电解质固体无溶解平衡。T72 起配体来源扩展为中性分子（NH₃，质子化体系形态）或强电解质阴离子（Cl⁻、Br⁻、I⁻，`LigandSource`）：AgCl₂⁻（β₂ = 1.1×10⁵）、AgBr₂⁻（2.1×10⁷）、AgI₂⁻（5.5×10¹¹）、CuCl₂⁻（3.0×10⁵），配离子电荷 = 中心起始形态电荷 + n × 配体电荷；配体物料衡算的残差统一为「游离量 + Σn·[ML_n] − 配体分析总量」，其中卤离子配体的分析总量还包含难溶盐溶解带入的卤离子（`solidLigandCapacity` 给出上界），仍对数对分求解；卤离子兼作 Ksp 离子（AgCl、AgBr、AgI、CuCl）时 Ksp 方程改用游离（未配位）卤离子浓度；强电解质配体只在确有可配位金属中心时启用并报告（普通卤化物溶液不出现配位平衡），NH₃ 与 Cl⁻ 并存仍坐标迭代；不含高配位卤配离子（AgCl₃²⁻ 等）、氰配离子与混合配体配合物，配体须由投料带入。
6. **现象导出**：气泡来自气体生成速率，沉淀来自固相生成量，温度变化来自反应焓，颜色按体积混合；ΔG、K、速率都不足以产生可观察变化时判定为“无明显现象”。
7. **反应发现**（`src/chem/reaction.ts`，已实现 T55 / T22）：仍不使用规则表，只从物质库的热力学与元素组成出发。`discoverReactions(reactantIds)` 排除水作反应物，按元素组成过滤物质库得到代表池（同化学式按 `aqueous > liquid > gas > solid` 取一种，固体只纳入带 `ksp` 的难溶物；同时含 C、H 的非水溶液纯物质——有机共价物——不进入产物池，只作反应物，避免凭空生成甲烷、苯等或让醋酸分解；含 S 不含 O 的固体——难溶硫化物——不进入产物池，避免未建模电子转移时被误判为复分解产物，二者均仍可作反应物），枚举 1–2 种反应物与 1–3 种产物的组合，经 `balanceReaction` 成功配平且 `ΔrG° ≤ −2 kJ/mol`（`REACTION_MIN_DRIVING_FORCE_KJ_PER_MOL`）才入选；同一组反应物只保留 `ΔrG° / Σ反应物系数` 最负（平均驱动力最强）的一条路径，按此得分升序最多取 4 条；结果与代表池各有上限 200 的缓存，键为参与物质 / 元素集合。
8. **容器反应推进**（`settleContainerReaction(container, maxSteps = 200)`）：无液相或无发现反应时返回未变化；以液相体积为 `volumeL`、密封容器剩余容积为顶空（敞口为 0）建 `ChemicalVessel`，循环 `stepChemicalVessel(vessel, vesselReactions, 0.05, { ventPressureBar: sealed ? Infinity : 0, thermal: true })` 直至 `settled` 或步数用尽（表观速率常数 1000 mol/(L·s)、活化能 50 kJ/mol，常见体系约 10 s 模拟时间内基本反应完）；累计进度 ≥ 1e-6 mol 时按 `containerPhaseFor`（solid / gas 按物质相态，其余为 liquid）写回 `contents`（保留原物质顺序并追加新物质、去掉近零条目）与 `tempK`，返回 `ReactionOutcome`：命中方程式、ΔrG°、ΔrH°、进度，气体 / 固体生成总量，逸出量与温度变化。
9. **实验台接入与现象**（T55 / T22，试剂瓶规则见 T60）：`PourCommand` 构造时在 `pourLiquid` 后调用 `settleContainerReaction(targetAfter)` 并把结果存为只读 `reaction`（源为试剂瓶时 `keepSource` 不消耗源液体，目标为试剂瓶时拒绝转移），`execute / undo` 整体替换源与目标容器快照，撤销 / 重做一步恢复全部内容物、沉淀与温度；`LabController.finishPourGesture` 把 `reaction` 交给 `SceneRenderer.addReactionEffect`。渲染层 `drawItemShape` 在液体之后按固相绘制底部沉淀层（`getSolidDisplay` 体积加权取色与厚度、`paintSediment` 渐变与颗粒）并在气相生成 > 1e-5 mol 时播放 2.2–4.2 s 的上升气泡（`paintBubbles`）；液相颜色按显色条目（除水外溶质，纯水时取水）按体积加权混合，随反应后离子组成实时变化；试剂瓶标签按 `ItemDef.reagent` 的规格名称固定绘制（`reagentLabelForSpec`，T60），不随瓶内状态变化；放热 / 吸热经 `tempK` 体现在属性栏温度与液柱上；`src/render/liquid-level.ts` 为每种器皿登记液面剖面（含试剂瓶），倾斜时按剖面采样求水平液面，未登记形状退回线性剖面。

教学面板（T23，可选折叠面板，位于无机化学左侧属性栏底部）：选中一个内容非空的容器时由 `src/modules/inorganic/extension.ts` 渲染 `buildTeachingReport(container)`（`src/chem/teaching.ts`，纯计算）的结果——温度、压强（敞口为 1.00 bar 环境压强；密闭容器按顶空气体 `pV = nRT` 求总压与各气体分压）、液相体积、各物质（液相浓度 mol/L、沉淀质量 g 与物质的量、气相分压），以及容器 `reactionHistory` 中每个已发生反应的方程式（带下标排版）、ΔrG°、ΔrH°、反应进度、当前组成与温度下由 `evaluateReaction` 算出的 Q、K、ΔrG 与方向；T67 起另有 pH（25 ℃）、溶液酸碱性、溶液离子列表与「沉淀溶解平衡（25 ℃）」区块（各固相 Ksp、饱和 / 析出 / 全部溶解状态与溶解或析出浓度；T69 起说明文字注明两性氢氧化物在高 pH 下生成羟基配离子而溶解；T70 起另有「配位平衡（25 ℃）」区块（`data-teaching="complexation"`，列出游离配体 NH₃ 与配离子 Ag(NH₃)₂⁺ / Cu(NH₃)₄²⁺ / Zn(NH₃)₄²⁺ 的浓度及配位移动溶解平衡的说明；T72 起同一区块也列出阴离子配体（Cl⁻ / Br⁻ / I⁻）与卤配离子 AgCl₂⁻ / AgBr₂⁻ / AgI₂⁻ / CuCl₂⁻，说明文字注明卤配离子配位溶解与 I⁻ > Br⁻ > Cl⁻ 的增溶顺序）；T71 起另有「溶液依数性（稀溶液近似，25 ℃）」区块（`data-teaching="colligative"`，以统计小卡片显示溶质粒子总浓度、质量摩尔浓度、渗透压、沸点、凝固点，并注明 π = cRT、ΔTb = Kb·b、ΔTf = Kf·b 与粒子统计口径））。反应历史由 `settleContainerReaction` 在反应实际发生后写入并随存档保留（同一方程式多次发生合并累加进度，最多 16 条），撤销 / 重做随容器快照一并恢复；旧存档没有该字段时面板仅显示当前组成，显示「尚未发生反应」。

## 6. 力学引擎

力学求解器位于 `src/mechanics/`，纯计算、无 DOM 依赖：

1. **轨道模型**：物体抽象为沿直线轨道运动的质点，轨道由倾角 θ 与静/动摩擦因数描述；θ = 0 为水平面，θ = π/2 为竖直轨道（自由落体、竖直悬挂），斜面上 +t 沿坡面向上。
2. **重力分解**：`F_g,∥ = −m g sinθ`，`F_g,⊥ = m g cosθ`；法向只承受重力分量，支持力 `N = m g cosθ`。
3. **库仑摩擦**：静止时静摩擦与驱动力等大反向（不超过 μs N 即保持静止）；滑动后动摩擦恒为 μk N，方向与速度相反；速度过零时先精确积分到停止点，再重新判定静摩擦，避免反向抖动。
4. **胡克定律**：弹簧沿轨道连接固定端，`F = −k (L − L0) · sign(s − s_a)`，伸长拉回、压缩推开；机械能 `E = ½mv² + m g s sinθ + ½k(L − L0)²`。
5. **积分**：速度 Verlet，按最大子步长 1/480 s 细分，单帧时长截断到 0.1 s，保证不同帧率结果一致。
6. **世界**：`MechanicsWorld` 管理多个互不碰撞的物体，提供 `getSnapshot`（位置、速度与受力分解）、`updateSpec`（改质量、摩擦、弹簧、外力）、`setState`（重置播放）。
7. **场景绑定与模拟**：`binding.ts` 把场景摆放映射为轨道（斜面按坡面几何与法向偏移贴面、水平/竖直弹簧在作用范围内自动连接，其余按水平地面）；`simulation.ts` 的 `MechanicsSimulation` 监听场景增删与移动，重建绑定时暂停并回到 t = 0，播放时按固定步长推进并把轨道坐标写回物品位置，支持外力、初速度、摩擦因数覆盖与读数/向量查询。
8. **交互与可视化**：模块通过 `LabExtension` 挂载播放控制、属性栏读数/参数与画布叠加层（受力、速度箭头及弹簧连接线）。

模型假设：弹簧无质量；忽略空气阻力；物体视为质点；各物体独立运动、互不碰撞；物体滑出斜面或弹簧作用范围后仍沿放置时确定的轨道运动。

## 6.1 电学模块

电学相关代码位于 `src/electricity/`（计算、参数与规格，无 DOM）与 `src/modules/electricity/`（实验台模块、道具定义、预设与属性栏面板），已完成元件模型、MNA 与二极管非线性求解、场景网表、可调参数、交互与渲染（T17–T19、T32–T34、T37）：

1. **元件模型**：`CircuitSpec` 记录元件类型（干电池、电池组、开关、小灯泡、发光二极管、电动机、定值电阻、滑动变阻器、电阻箱、电流表、电压表、导线）以及电动势、内阻/电阻、线圈电阻、额定电压/电流/功率、电表量程、可调量程与接线柱布局；每件元件有左右两个接线柱，`getTerminals` / `terminalWorldPosition` 给出局部与场景坐标（考虑物品位置与旋转），电源与电表左负右正（标注 `−` / `+`），发光二极管左阳右阴（标注 `+` / `−`）。
2. **状态与连接**：场景物品以 `state.kind === 'circuit'` 保存开关开合（`closed`）、灯泡亮度（`brightness`）、电表读数与超量程（`reading` / `overRange`）、求解器写回的电压/电流/功率/机械功率/转速（`voltageV` / `currentA` / `powerW` / `mechanicalPowerW` / `speed`）、用户自定义参数（`params`，只含改过的键）以及导线长度、两端连接的元件接线柱与轨迹弯折点（`lengthCm` / `left` / `right` / `waypoints`）；导线为 0 Ω 理想导体，开关断开时视为开路。`params` 属于用户可编辑状态，随存档保留；读数由求解器写回，不落盘。
3. **参数覆盖与预设**：`src/electricity/params.ts` 的 `applyCircuitParams(spec, params)` 把覆盖值合并进规格（缺省回退物品定义），灯泡只改额定电压或额定功率之一时另一项沿用默认规格推导，并推出额定电流 `P/U` 与灯丝电阻 `U²/P`；`sanitizeCircuitParams` 按类型校验并钳制非法值（电池与灯泡的电压/功率范围、定值电阻 `> 0`、可调电阻钳制到量程、电表量程等）；`withResistance` / `adjustableResistanceFraction` / `effectiveResistanceOhm` 服务可调电阻（0 Ω 求解按 `MIN_OPERATING_RESISTANCE_OHM = 0.01 Ω`）。`src/modules/electricity/presets.ts` 为电池、电池组、灯泡、电阻、电流表、电压表定义可编辑字段与预设（`applyPresetToParams` 只覆盖预设给出的字段并保留其余自定义值，`withParamFieldValue` 改单个字段，`isPresetActive` 判定高亮）；`describeCircuitSpec` / `describeCircuitRuntime` / `describeCircuitMeta` 均按生效参数生成规格、读数与摘要。
4. **场景网表**：`solveSceneCircuit` 用并查集把所有导线连接的接线柱并成节点，闭合开关两端并接为同一节点；电池（含电池组）映射为带内阻电压源（右端子为正），灯泡/定值电阻/电表/电动机线圈映射为电阻（电动机取 `coilResistanceOhm`），发光二极管映射为二极管元件，可调电阻取其接入阻值，导线与开关不产生支路结果。
5. **MNA 求解与导线电流**：`solveMna` 列写节点 KCL 与电压源约束 `V+ − V− = E`，带内阻电压源拆为内阻与理想电压源串联并引入内部节点；每个连通分量取最小编号节点为参考地，高斯-约当消元带部分主元。线性电路直接求解；含二极管时改用牛顿迭代：肖克利方程 `I = Is·(exp(V / nVt) − 1)`（`THERMAL_VOLTAGE_300K`，并联 `DIODE_GMIN_SIEMENS = 1e-8` 防奇异），阳极串联电阻 `seriesResistanceOhm` 展开为串联电阻与内部节点，结电压用 pnjlim 限幅、初值 0 V，最多 200 次，不收敛抛出 `CircuitSolveError`，并导出 `diodeJunctionCurrent` / `diodeForwardVoltage`。支路约定 `voltageV = V左 − V右`、`currentA` 为左→右电流、`powerW` 为吸收功率（电池放电为负）；灯泡亮度 = 实际功率 / 额定功率（钳制 0–1），LED 亮度 = `min(1, max(0, I) / ratedCurrentA)`，电流表读数 = −电流（从“+”流入为正），电压表读数 = −`voltageV`，超量程标记 `overRange`；电动机机械功率 `max(0, P − I²·r)`，转速 `(U − I·r) / (U额 − I额·r)`（反接为负，显示「反转 N%」）。场景求解另以导线和闭合开关为边在接线柱顶点上建生成森林，按子树注入电流分配每根导线的左→右电流 `wireCurrents`（并联冗余边记 0），供电流光点动画使用。
6. **交互与渲染**：`src/electricity/wire.ts` 负责导线几何与命中：端头取当前接线柱世界坐标（悬空端取导线本体端点）；路径穿过记录的弯折点 `waypoints` 与两端，经 `sampleWirePath` 做 Catmull-Rom 采样得到带控制点、段索引（`spans`）、累计弧长与总长的折线（约 0.35 cm 步长）。绘制时 `trailToWaypoints` 把指针轨迹（0.4 cm 采样）先等弧长重采样再轻度限幅高斯平滑（半宽 0.9 cm、单点偏移 ≤ 0.55 cm）、裁掉靠近端点 0.35 cm 内的点、按 0.28–0.8 cm 的 RDP 容差简化并合并小于 0.9 cm 的间距，随后由 `smoothSharpWaypoints` 移除偏转角超过 150° 的尖锐折返（正常折角、直角与手绘起伏保留），最多保留 48 个弯折点（存档上限 160），近直线轨迹不产生弯折；预览与成品共用 `trailWirePath`。`LabController` 起拖接线柱时进入接线手势，`appendWireTrail` 记录轨迹并随指针更新 `WireDraft.trail`，松手于另一接线柱即按轨迹生成导线，松手在空白处且拖动超过阈值则生成一端悬空（`right: null`）的导线（均为 `AddItemCommand`）。导线两端均可按住拖动（`dragWireEnd` 钳制长度在 1.2–240 cm、解除该端连接并自由跟随指针，中间弯折点保持原位；松手落在其他接线柱即 `connectWireEnd` 改接并保持弯折点不动，落在空白处保持悬空）。按住导线本体或弯折点拖动进入 `wire-bend` 手势：按下时若命中弯折点（`findWireWaypointAt`）则复用，否则在首次移动时按 `findWireAt` 的最近点与所在控制段插入一个弯折点；拖动中只对目标点调用 `moveWireWaypoint(grabWorld + delta)` 自由移动，其余弯折点与两端不动；首次拖动记录抓取点两侧的基准控制点，松手时若被拖弯折点到两侧基准点连线不超过 1.0 cm 或到相邻基准点不超过 1.4 cm（`isWaypointFlattened`），自动 `removeWireWaypoint` 移除该点；点击（未拖动）只选中查看两端连接；选中导线时电学扩展在弯折点处绘制可拖动圆点；接线、端头与弯折点编辑经 `EditWireCommand` 快照（含 `waypoints`）撤销。`src/electricity/chassis.ts` 提供滑动变阻器滑片轨道、电阻箱四位旋钮（×1000 / ×100 / ×10 / ×1）与电动机转子中心等几何及命中函数：拖动滑片按局部 x 换算接入阻值（0.1 Ω 取整，一次拖动合并为一条 `SetCircuitParamsCommand`），点击电阻箱旋钮使该位 +1（模 10 进位）；悬停滑片、旋钮分别显示 `grab`、`pointer`。电学扩展监听场景事件求解并写回读数，在属性栏扩展区挂载参数面板与电路状态面板（未接电源 / 断路 / 通路 / 电路冲突）、最大电流与电源输出功率；渲染器与素材层按状态选用开关闭合素材、沿轨迹折线绘制导线与两端切线方向的接线夹、叠加灯泡光晕与灯丝高亮、LED 发光叠层与外发光光晕、按转速旋转的电动机转子（`motor-rotor.svg`）、滑动变阻器滑片（`rheostat-slider.svg`）、电阻箱旋钮数字（`resistance-dial.svg`）、电表指针与读数胶囊，并沿路径弧长绘制电流光点。
7. **属性栏参数面板**：`src/modules/electricity/param-panel.ts` 的 `createCircuitParamPanel(ctx)` 在属性栏扩展区（`.circuit-panel` 之前）插入 `.param-panel`，监听 `selection:change / item:add / item:remove / item:change / scene:clear` 同步，避免与 `updatePropsPanel` 全量重建属性栏冲突；按选中元件切换四种形态：`fields`（预设按钮 + 数字输入，越界钳制、非数字还原）、`rheostat`（量程滑块 + 当前值输出）、`dials`（电阻箱四位「− / +」步进与数字）、`none`（隐藏）。所有改动经 `SetCircuitParamsCommand(scene, itemId, before, after, label)` 入撤销栈（扩展上下文新增 `commandStack`），只写入/删除 `circuit.params` 并通知 `'params'` 变更；面板随 `item:change` 刷新，输入框聚焦时不覆盖用户正在输入的文字。

## 7. 多页结构与独立板块页面

站点是多页应用（MPA，决策见 [ADR 0003](adr/0003-板块独立页面.md)）：主页与每个实验板块各自一份独立的 HTML 文件，互不挤在同一个页面里。

- **页面划分**：根目录 `index.html` 是主页；每个开放的板块有同级的独立 HTML（`inorganic.html`、`mechanics.html`、`electricity.html`），各自拥有独立标题、描述与入口脚本，可以单独访问、刷新和分享。
- **主页**：`src/main.ts` 只初始化主题并渲染板块卡片与页脚声明（`src/ui/home.ts`），卡片是指向对应板块 HTML 的普通链接（`href="./<page>"`），列出各板块可做的实验内容，页脚标注源码仓库地址、GitHub Pages 在线地址与 GPL-3.0 开源声明；主页不加载任何板块代码。未开放的板块渲染为不可点击的「筹备中」卡片。
- **板块页面**：每个板块的入口脚本在 `src/entries/<id>.ts`，静态引入本板块模块、共享样式与 `src/ui/module-page.ts`。`startModulePage()` 负责初始化主题与主题切换事件委托、设置页面标题、等待 `module.preload()` 预加载素材、等待 `module.create()`（可返回 Promise）完成实验台挂载；素材或模块加载失败时显示错误提示与返回主页链接。实验台左上角「板块」按钮通过整页跳转到 `index.html` 返回主页。
- **主题与状态**：所有 HTML 都带同一段首屏前内联脚本，读取 `localStorage['zplab:settings']` 并设置根元素 `data-theme`、`data-palette`（`default` / `colorblind`）与 `color-scheme`，避免闪烁；页面间通过本地设置保持亮暗主题与配色模式。板块之间不共享运行时状态，切换页面即整页跳转。
- **模块清单**：`src/data/modules.ts` 只保存轻量元信息与页面文件名 `page`，不引入模块实现。`vite.config.ts` 据此为 `rollupOptions.input` 收集主页与各板块 HTML 入口。
- **加载与分包**：构建后每个板块页面只加载自己的入口 chunk 与共享运行时（`module-page`、主题与样式），主页不会下载任何板块代码；同一板块的素材由 `preload()` 在挂载前预加载。
- **新增板块**：需要模块实现（`src/modules/<id>/`）、入口脚本（`src/entries/<id>.ts`）、根目录 HTML（`<id>.html`，含统一头部主题脚本）与清单条目四处；`tests/modules/pages.test.ts` 会校验清单、页面与入口脚本一致。
- **扩展机制**：模块可在 `mountLab` 配置中提供 `extension`，挂载工具栏扩展容器、属性栏底部常驻容器，并在每个固定步长收到 `update(dt)`、销毁时收到 `destroy()`。

## 7.1 素材资源

- 静态图形一律以独立 SVG 文件存放在仓库根目录 `assets/`，按用途与板块分目录：界面图标 `assets/ui/`，站点图标 `assets/brand/favicon.svg`，物品造型 `assets/shapes/chemistry/`（器皿与实验道具）、`assets/shapes/mechanics/`（力学器材）、`assets/shapes/electricity/`（电路元件与动态部件）；业务代码只导入引用，不直接拼路径或内联 SVG，也不使用 `public/` 原样复制目录（`vite.config.ts` 设 `publicDir: false`）。
- 器皿 SVG 的 `viewBox` 与物品包围盒一致（cm），内部分 `base` / `overlay` 两层并在 `<defs>` 中声明内腔 `#cavity`；加载器按主题替换配色变量后预解码为图像缓存，渲染层只叠合图层并绘制动态液体。
- 新增物品造型只需在 `assets/shapes/<板块>/` 添加与 `ItemShape` 同名的 SVG 文件（`shape-assets.ts` 对三个板块目录做 `import.meta.glob` 预加载；如开关闭合态 `switch-closed.svg` 由后续渲染按状态选用）；独立于物品形状的叠加素材按名取用，如导线两端按路径切线方向旋转绘制的接线夹 `wire-clip.svg`、滑动变阻器滑片 `rheostat-slider.svg`、电阻箱旋钮 `resistance-dial.svg` 与电动机转子 `motor-rotor.svg`；图标与物品素材均为自绘，来源登记在 `docs/CREDITS.md`。

## 7.2 响应式布局与屏幕比例

- **三套实验台布局**（`src/styles.css` 响应式小节）：
  - 桌面：宽度 > 820px 且非横屏小屏时为左属性栏（264/228px）、中间实验台、右道具栏（168/148px）三栏。
  - 竖屏手机：`max-width: 820px` 且 `orientation: portrait`，道具栏为底部横向滚动条（图标在上、名称在下），属性栏为左上浮层（未选中不占空间），操作提示隐藏。
  - 横屏小屏：`orientation: landscape` 且 `max-height: 540px`（手机横屏与矮窗口），顶栏压缩为 42px 并隐藏按钮文字与副标题，道具栏改为右侧 96px 竖向可滚动栏，属性栏为左上浮层；实验台占满其余区域。此规则写在所有宽度断点之后，宽度 ≤ 680 的窄横屏也以它为准。
- **安全区**：顶栏、道具栏、浮层属性栏与存档遮罩用 `env(safe-area-inset-top / right / bottom / left)` 预留刘海与圆角区域（各 HTML 均声明 `viewport-fit=cover`）。
- **相机适配**：`src/render/camera.ts` 的 `benchFitZoom` 给出初始视野在视口下的适配缩放，`adaptCameraForViewport(camera, previous, next)` 按新旧适配缩放之比重算 `zoom`，保持画面中心与相对默认视野的缩放倍数。`src/ui/lab.ts` 监听 `resize` 与 `orientationchange`（`requestAnimationFrame` 合并），只在 `matchMedia('(orientation: portrait)')` 改变时调用它并重绘，因此旋转后按新视口重新适配、转回原方向恢复原缩放，而地址栏显隐等普通高度变化不改变缩放。
- **属性栏滚动**：`.lab-props` 自身纵向滚动，其内容块 `.lab-props__body` 与扩展区 `.lab-props__extra` 均不收缩，矮屏下不会互相重叠。
- **属性栏操作区**：`.info-actions` 并排显示「复制物品」（`.info-copy`，`data-action="duplicate-selected"`）与「移除物品」；选中导线时只显示移除按钮。

## 7.3 音效

- **合成引擎**（`src/audio/sfx.ts`，无 DOM 全局依赖）：`SFX_DEFINITIONS` 用数据描述 7 种短音——`add`（上行双音）、`remove`（下行单音）、`pour`（7 个音高起伏逐渐减弱的气泡音）、`switch`（短促咔哒）、`play` / `pause` / `reset`；每个音指定波形、起止频率（指数滑音）、相对开始时间、时长与峰值。`SfxPlayer` 在首次用户手势（`unlock()`）时创建音频上下文与主增益（默认 `DEFAULT_SFX_GAIN = 0.7`，钳制 0–1）并唤醒挂起状态；主音量可用 `setVolume(volume)` 实时调整（写入主增益节点，未解锁时留待创建上下文时生效）；`play(name)` 把各音排成「振荡器 → 指数包络增益（起音 ≤ 12 ms、收尾回到 `SFX_SILENCE`）→ 主增益」，同一音效 70 ms 节流避免叠声；关闭、尚未解锁、环境不支持或任意步骤抛错时静默跳过。所有音效均为程序化合成，不加载任何音频文件。
- **开关、音量与设置**：音效开关与音量跟主题共用 `zplab:settings`（`schemaVersion: 1`）的 `sound` 与 `volume`（0–1）字段；`src/ui/theme.ts` 的 `readSettings()` / `updateSettings(patch)` 负责版本校验与合并写入（互不覆盖），`src/audio/sfx-settings.ts` 的 `parseSoundEnabled` 对缺失、旧数据或非法类型默认开启，`parseSoundVolume` 对缺失或非法值默认 `0.7`、越界钳制到 0–1（`0` 为有效静音），`volumeToPercent` 换算界面百分比。开关与音量刷新后保持，跨板块共享。
- **界面接入**（`src/ui/sfx.ts`）：`getSfx()` 维护按本地设置（`sound` 与 `volume`）初始化的单例播放器；`toggleSound()` 切换并写回设置、开启时解锁并播放确认音；`setSoundVolume(volume)` 设置主音量并写回设置；`syncSoundToggle()` 同步按钮图标（`assets/ui/sound-on.svg` / `sound-off.svg`）、`aria-pressed` 与「关闭音效 / 开启音效」提示；`syncSoundVolume(input, enabled, volume)` 同步工具栏音量滑杆（`input[data-sound-volume]`，`0–100` 步进 5）的取值、关闭音效时的禁用状态与读屏百分比文案；`mountLab` 在滑杆 `input` 时实时改主音量并保存、`change` 时按当前音量试听 `switch`；`installSfxUnlock()` 在 `document` 捕获阶段监听首次 `pointerdown` / `keydown` 解锁（`passive`）；`disposeSfx()` 在离开实验台时释放。滑杆在 ≤ 680 px 与横屏矮窗口下隐藏以保持顶栏不溢出。
- **触发点**：`mountLab`（`src/ui/lab.ts`）订阅场景事件——`item:add` → `add`，`item:remove` → `remove`，`item:change` 原因为 `pour` → `pour`、`switch` → `switch`；恢复通用存档与存档面板 `applyScene`（读取 / 导入模板）时用 `withoutSfx` 静默。力学扩展（`src/modules/mechanics/extension.ts`）的播放 / 暂停与重置按钮、空格与 R 键经 `togglePlayback()` / `resetPlayback()` 播放 `play` / `pause` / `reset`。主页不提供音效开关。

## 7.4 触屏手势与防误触

- **手势辅助**（`src/interaction/touch-gesture.ts`，无 DOM 依赖）：`dragThresholdFor(pointerType)` 按指针类型给出拖动阈值（触屏 `TOUCH_DRAG_THRESHOLD_PX = 10`、触控笔 `PEN_DRAG_THRESHOLD_PX = 6`、鼠标 `MOUSE_DRAG_THRESHOLD_PX = 4`）；`isPalmContact(contact)` 仅对触屏按 `PointerEvent.width / height` 最大边判定，达到 `PALM_CONTACT_MIN_PX = 44` 视为手掌等大面积误触，宽高 ≤ 1 或非有限值（拿不到接触面积）按普通手指处理；`LongPressTracker`（`LONG_PRESS_MS = 550`、`LONG_PRESS_TOLERANCE_PX = 8`）以调用方传入的时间驱动，`start / move / poll / cancel / isPending` 管理长按等待，位移超出容差即取消，`poll` 到时长后只返回一次 `true`。
- **控制器接入**（`src/interaction/lab-controller.ts`）：`onPointerDown` 在写入指针表前依次过滤手掌接触、重复按下与已有 2 根手指时的额外手指；`onPointerMove` / `onPointerUp` 直接丢弃未进入指针表的非鼠标指针，避免手掌或第三指干扰当前手势或提前结束双指捏合。物品拖动、导线端头与导线弯折点拖动三种手势各自记录 `thresholdPx = dragThresholdFor(event.pointerType)`。物品拖动在触屏按下时启动长按等待（定时器 + `LongPressTracker`）：超过容差 / 阈值、松手、`beginPinch()` 或销毁时取消；到达时长且仍是同一物品未拖动时结束手势、选中原物品并调用 `duplicateSelected()`，经 `LabControllerOptions.onNotice` 提示「已复制<名称>（可撤销）」（`mountLab` 接到 `.lab-toast`），支持时触发轻震。双指捏合（`pinch` 手势，按两指距离比例缩放并以两指中点跟随平移）沿用既有实现，但只跟踪最先按下的两根手指。
- **提示**：`mountLab` 在 `matchMedia('(pointer: coarse)')` 匹配时于 `hints` 末尾追加「长按物品 · 复制一份」；`.lab-canvas` 设 `touch-action: none` 与 `-webkit-touch-callout: none`；竖屏 / 横屏小屏下 `.lab-hint` 仍按既有规则隐藏。

## 7.5 PWA 离线访问

- **离线产物**（`src/pwa/offline.ts`，纯计算、无 DOM）：`createPwaManifest(iconSrc)` 生成 `manifest.webmanifest`（`name: ZPLab 扎啤实验室`、`short_name: ZPLab`、`start_url: './'`、`scope: './'`、`display: 'standalone'`、主题色 `#0e1116`、SVG 图标 `sizes: any`）；`normalizePrecachePaths` 统一 `./` 相对路径、去重排序并过滤 `sw.js` / `.map` / 越级路径；`cacheNameFor` 用排序后清单的 FNV-1a 摘要生成 `zplab-precache-v1-<hash>`（`OFFLINE_CACHE_PREFIX` + `OFFLINE_CACHE_SCHEMA_VERSION`）；`resolveServiceWorkerUrl / resolveServiceWorkerScope` 由页面地址推出同级 `sw.js` 与作用域（适配 `/ZPLab/` 子路径）；`renderServiceWorker` 生成 `sw.js` 源码。
- **Service Worker 策略**：`install` 用 `cache.addAll` 预缓存清单后 `skipWaiting()`；`activate` 删除同前缀旧缓存并 `clients.claim()`；`fetch` 只处理同源 GET——页面导航网络优先、失败回退缓存（`ignoreSearch`，未命中回退 `index.html`），其余同源 GET 缓存优先、未命中走网络并写入运行时缓存，非 GET 与跨域请求不拦截。新部署的哈希资源变化导致清单与缓存名变化，新 Worker 激活时清理旧缓存。
- **构建插件**：`vite.config.ts` 的 `pwaOfflinePlugin` 在 `generateBundle` 阶段读取产物列表，查找带哈希的 `assets/favicon-*.svg` 写入 manifest，并把全部产物、主页与板块 HTML（Vite 的 HTML 产物晚于用户插件写入 bundle，故显式补入 `PWA_PAGES`）与 manifest 作为预缓存清单生成 `dist/sw.js`；`configureServer` 在开发模式仅响应 `/manifest.webmanifest`。构建不产出也不注册 Service Worker 以外的额外静态资源。
- **页面与注册**：四个 HTML 页面均声明 `<link rel="manifest" href="./manifest.webmanifest" />`；`src/pwa/register.ts` 的 `registerServiceWorker()` 仅在生产构建（`import.meta.env.PROD`）且支持 `navigator.serviceWorker` 时于页面加载后注册 `./sw.js`（作用域 `./`），失败仅告警；`src/main.ts` 与 `src/ui/module-page.ts` 调用，开发服务器不注册。离线期间页面导航与哈希资源全部由缓存提供，实验数据仍由 IndexedDB / localStorage 本地持久化，与 Service Worker 无关。

## 7.6 键盘操作与可见焦点

- **键盘辅助**（`src/interaction/keyboard-nudge.ts`，无 DOM 依赖）：`nudgeDeltaForKey(key, shiftKey)` 把方向键映射为世界坐标位移（单步 `NUDGE_STEP_CM = 0.5 cm`，与 `GRID_SNAP_CM` 一致；Shift 为 `NUDGE_FAST_MULTIPLIER = 5` 倍即 `2.5 cm`）；`cycleSelection(ids, currentId, direction)` 按绘制层级循环返回下一个 / 上一个选中 id（未选中时正向取首、反向取尾，空列表返回 `null`）；`revealCenter(current, target, view, marginCm)` 计算让目标包围盒完整落入可视范围（默认 `REVEAL_MARGIN_CM = 2 cm` 边距）的最小相机中心平移，已在视野内保持不动、物品大于视野时居中；`selectionKey(ids)` 给出无序选中集合标识。
- **微调命令与合并**（`src/interaction/commands.ts`、`src/core/command.ts`）：`NudgeItemsCommand` 保存一组物品的初始位置与当前位置（位移取整到 0.001 cm），`tryMerge(ids, dx, dy, now)` 在选中集合相同且距上次微调 `≤ NUDGE_MERGE_WINDOW_MS = 700 ms`（时间未回退）时并入位移并立即 `execute()`，否则返回 `false` 且不改场景；撤销回到首次按键前位置。`CommandStack.top` 暴露栈顶命令，控制器仅在 `lastNudge` 仍是栈顶时尝试合并，任何其他命令入栈或撤销 / 重做后合并自然失效。
- **控制器接入**（`src/interaction/lab-controller.ts`）：`onKeyDown` 豁免 `INPUT / TEXTAREA / SELECT / contentEditable`，带 Ctrl / ⌘ / Alt 时不处理方向键与方括号。方向键经 `nudgeSelected` 只移动选中的非导线物品（导线由接线柱定位，不参与微调）；`[` / `]` 经 `cycleSelected` 循环选中并调用 `revealItem` 用 `revealCenter` 平移相机；手势进行中（拖拽、连线等）不响应。`setKeyboardEnabled(false)`（存档面板打开）时全部快捷键暂停。
- **界面提示与焦点**（`src/ui/lab.ts`、`src/styles.css`、`src/modules/electricity/index.ts`、`src/modules/mechanics/index.ts`）：桌面端（非 `pointer: coarse`）提示条追加「方向键 · 移动选中（Shift 加速，[ ] 切换）」，粗指针端仍只显示长按复制；默认画布无障碍说明与电学、力学 `canvasLabel` 补充键盘用法；`.lab-canvas:focus-visible` 绘制 2 px 主题色内描边焦点框（`outline-offset: -2px`）。色弱友好配色（T29）：`src/ui/theme.ts` 的 `getColorVisionMode / toggleColorVisionMode / syncPaletteToggles` 维护 `palette` 本地设置并设置根元素 `data-palette`，主页页头与实验台工具栏的 `data-action="colorblind-toggle"` 按钮（`assets/ui/colorblind.svg`，`aria-pressed` 同步）可随时开关；`src/styles.css` 在 `[data-palette='colorblind']` 下把 `--success-*` 由绿改为蓝、`--danger*` 由红改为朱橙（教学面板正向 / 反向徽标随之区分）；`src/render/palette.ts` 的 `setPaletteMode('colorblind')` 使 `getScenePalette / getShapePalette` 返回 `COLORBLIND_PALETTES`（仅替换 6 种受力箭头颜色为朱橙 / 天蓝 / 黄 / 青绿 / 紫 / 合力色，造型与结构色不变，SVG 素材预加载缓存不受影响）；切换后 `onThemeChange` 监听者重绘道具栏预览与画布，`initTheme()` 在载入时恢复已保存配色。

## 7.7 按需渲染与性能降级

- **性能目标**：空闲（无手势、无动效、模拟暂停、电路无电流）画布零重绘；交互期间中端移动设备 ≥ 45fps、桌面 60fps；画质降级会话内只降不升，避免帧率在阈值附近抖动。
- **按需渲染**（`src/ui/lab.ts`）：主循环 `render` 回调先做活跃度判定，任一条件成立才执行 `renderer.render()` 与 `updateChrome()`——① 场景事件（`item:add / remove / move / change`、`selection:change`、`scene:clear`）或主题切换置脏；② 最近 250ms 内画布有指针 / 滚轮 / 键盘交互（保活窗口，覆盖悬停与相机反馈）；③ `renderer.hasDynamicContent()`（倾倒液流、反应气泡、吸附缓动偏移、接线预览、拖动倾倒图标选量）；④ `controller.isActive()`（拖拽 / 平移 / 捏合 / 倾倒手势或吸附缓动进行中）；⑤ `extension.isActive()`（`LabExtension` 可选方法：力学播放中、电学任一导线电流 ≥ 0.002 A 即电流光点动画期间）。
- **rAF 停摆兜底**：无头浏览器与部分省电节流环境在页面无合成更新时会暂停派发 rAF，活跃度检查随循环停摆形成死锁。300ms 常驻自续看门狗定时器在「距上次循环回调 > 400ms 且当前活跃」时驱动一次渲染（渲染让合成器恢复派帧）；rAF 正常时看门狗空转，销毁时清除。
- **画质分级**（`src/render/quality.ts`）：`QUALITY_PARAMS` 三档——`high`（dpr ≤ 2、特效开）、`medium`（dpr ≤ 1.75、特效开）、`low`（dpr ≤ 1.35、特效关）；`pickInitialQuality` 按 `deviceMemory ≤ 2` / `hardwareConcurrency ≤ 4` 取 low、`pointer: coarse` 取 medium、其余 high；`effectiveDpr` 把渲染缓冲像素比钳制到 `[1, maxDpr]`。low 档经 `renderer.effectsEnabled` 关闭 shadowBlur 类辉光（灯泡 / LED 光晕、倾倒目标外框与图标辉光、进度环辉光、电流光点辉光），造型与结构绘制不变。
- **自动降级**：`PerformanceMonitor` 用 3s 滚动窗口统计真实渲染帧（以两次渲染间隔喂入，单帧 > 0.5s 的切后台样本丢弃），窗口覆盖 ≥ 2s 且平均帧率 < 45fps 时建议降一档一次，`reset()` 后进入下一轮；降级后切档、置脏重绘并轻提示「已降低画面特效以保持流畅」。
- **测试观测**：`src/ui/lab.ts` 暴露 `window.__zplabPerf = { renderer, controller, extension, quality() }`（渲染计数、档位、活跃度），端到端测试据此断言零重绘与降级行为；单元测试见 `tests/render/quality.test.ts` 与 `tests/render/renderer-quality.test.ts`。

## 8. 存储与实验存档

- 设置类小数据存 `localStorage`（如主题、色弱友好配色、音效开关与音量 `zplab:settings`，其中 `theme`、`palette`、`sound`、`volume` 字段并列，`schemaVersion: 1`）；实验存档统一由 `src/storage/` 管理，所有持久化结构都带 `schemaVersion`，读取时容错解析、损坏或旧版本数据忽略而非报错。
- 不使用 cookies 存储实验数据。不提供云同步与后端上传，模板分享通过本地文件导出 / 导入完成。
- **统一存档格式**：`SavedScene { items: SavedItem[], view?: SavedView }`（`SAVE_SCHEMA_VERSION = 1`，`src/storage/scene-snapshot.ts`）。`serializeScene(scene, view?)` 只保留用户可编辑状态——容器完整保留（含可选的反应历史 `reactionHistory`，最多 16 条）；电路只保留 `closed / lengthCm / left / right / waypoints / params`，剔除求解器写回的亮度、读数、功率、机械功率、转速等动态量；`params` 只含用户改过的参数键，读取与还原时按元件类型经 `sanitizeCircuitParams` 校验、钳制并丢弃未知字段；`parseSavedScene` 逐条校验（重复 id、非法数值、非法状态、容器缺容量或温度、内容物非法相态或负摩尔数等一律过滤）；`restoreScene(scene, saved, defs)` 清空后按快照还原、跳过未知 `defId` 并按物品定义归一状态，返回 `{ added, skipped }`。
- **存档记录**：`StoredSave { id, moduleId, kind: 'auto' | 'local', name, note?, schemaVersion, savedAt, scene }`（`src/storage/save-store.ts`）。`kind: 'auto'` 为「通用存档」，每个板块固定一条 `auto:<moduleId>`；`kind: 'local'` 为本地存档（同时作为「我的实验」自定义模板，T63），id 以 `local:` 开头，支持保存、按时间倒序列出、读取、重命名（`renameLocalSave`，可同时改说明，不改场景与 `savedAt`）、用当前场景覆盖更新（`overwriteLocalSave`，保留名称与说明、刷新 `savedAt`）与删除（`removeLocalSave` 拒绝删除非 `local:` 记录）；`note?` 为可选一句话说明（`SAVE_NOTE_MAX_LENGTH = 60`，`normalizeSaveNote` 规范化，空说明不写字段，旧记录无此字段照常读取）。
- **存储降级**：`openSaveStore()` 依次尝试 `IndexedDbSaveStore`（库 `zplab-saves`，对象仓库 `saves`，`keyPath: id`，索引 `moduleId`）→ `LocalStorageSaveStore`（键 `zplab:saves:v1`，外层 `{ schemaVersion, records }`，写入前探测可写）→ `MemorySaveStore`（`persistent = false`，仅本次会话有效，面板给出提示）。
- **自动保存**：`SceneAutoSaver`（`src/storage/auto-save.ts`）监听场景 `item:add / item:remove / item:move / item:change` 与 `scene:clear`，500 ms 防抖后写入通用存档；写操作串行排队，失败置 `error` 状态不抛出；载入存档期间 `suspend()` 暂停，`flush()` 立即落盘（页面隐藏 / 离开时调用），`dispose()` 停止监听并落盘未保存改动。`LabController` 提供 `getView / setView / snapshot / restore` 以随存档恢复相机视野。
- **云存档（教材同步实验）**：`CloudSave { id, moduleId, title, description, guide?, textbook, scene }`（`src/storage/cloud-saves.ts`，`TextbookRef { edition, stage: '初中' | '高中', volume, chapter, section }`）与本地存档共用 `SavedScene`；目录 `CLOUD_SAVES` 随站点构建只读提供，内容来自 `src/storage/course-presets.ts` 的 `COURSE_PRESETS`（按人教版教材章节同步的 20 个实验：电学 12、力学 3、无机化学 5，板块内按教材章节顺序，T50 替换了 T47 的 7 个课程预设、T62 补充了 4 个化学实验），按板块过滤；实验只保存物品摆放与静态状态、不含求解器读数，电学导线由接线柱世界坐标经 `wirePlacement` 自动算出几何，测量类实验由 `measurementScene` 工厂生成，力学斜面小车由 `onIncline` 贴合坡面，容器由 `createContainerState` 与 `liquidMolesForVolume`（T62 起另有 `solutionItem` / `reagentItem` 经 `reagentContents` 预装溶液与试剂瓶）生成。`groupPresetsByVolume` 按册别分组。云存档由独立的教材实验选择面板（`src/ui/preset-panel.ts`，T51）提供：打开空白实验台时自动弹出，工具栏「教材实验」（`data-action="presets"`）可随时打开；载入云存档只加载到实验台并标记来源，用户保存后由 `saveCloudAsLocal` 转为本地存档，存档面板不再列出云存档。决策见 [ADR 0004](adr/0004-实验存档与云存档.md)。预设引导（T25）：`CloudSave.guide?` 给出该预设的操作步骤，缺省由 `src/storage/preset-guide.ts` 的 `presetGuideFor` 回退到板块通用引导；载入预设后由 `src/ui/guide-panel.ts` 的 `createGuidePanel` 在画布左上角 `.lab-guide` 浮出可跳过的分步卡片（上一步 / 下一步 / 完成引导 / 跳过引导），不修改场景与存档，从空白开始、读取存档 / 导入模板或清空实验台时自动收起。
- **模板文件**：`TemplateFile { format: 'zplab-template', schemaVersion: 1, moduleId, title, exportedAt, scene }`（`src/storage/scene-file.ts`，`TEMPLATE_SCHEMA_VERSION = 1`），内嵌统一 `SavedScene` 并复用 `parseSavedScene` 校验；`createTemplateFile` / `serializeTemplateFile` 负责导出（深拷贝快照、剔除求解器动态读数、标题规范化 ≤ 40 字），`buildTemplateFileName` 生成 `ZPLab-<板块>-<标题>.zplab.json` 并替换非法字符；`parseTemplateFile` 依次校验空内容、大小（≤ 512 KB）、JSON、格式标记、整数版本（高于当前版本时拒绝并提示）、`moduleId` 与场景数据（至少一件有效物品，损坏的单条物品被过滤），失败返回中文错误而不抛异常；`checkTemplateModule` 要求模板与当前板块一致。模板为纯本地文件，不经过后端。
- **界面**：`src/ui/save-panel.ts` 的 `createSavePanel` 负责存档面板（通用存档状态与来源、保存为本地存档（可填说明）、模板导出与导入、本地存档列表（读取 / 更新 / 行内重命名 / 删除，更新与删除需二次确认）、清空当前实验台）；`src/ui/preset-panel.ts` 的 `createPresetPanel` 负责「选择实验」面板（置顶列出「我的实验」——本板块的本地存档，异步刷新，可载入并标记当前；其下按册别分组列出本板块教材同步实验；可载入预设或从空白开始，`mountLab` 在自动保存为空时自动打开，工具栏 `data-action="presets"` 可随时打开）；两面板共用 `mountLab` 的 `sceneOrigin`（`getOrigin / setOrigin`），打开时互相关闭并暂停画布快捷键。导出经 `Blob` + 临时 `<a download>` 下载，导入校验通过后先 `createLocalSave` 再 `applyScene` 载入并关闭面板；`mountLab` 在启动时读取通用存档并恢复（已有内容时不再弹出选择面板），清空实验台经 `ClearSceneCommand` 入撤销栈。
- **新增物品状态时**：需在 `serializeScene` 中明确保留哪些字段、在 `parseSavedScene` 中校验、在 `restoreScene` 的 `stateForDef` 中给出缺省状态的归一规则。

## 9. 实现状态

| 层 | 状态 |
| --- | --- |
| 脚手架、构建、文档 | 已就绪 |
| 多页架构：主页与各板块独立页面 | 已完成（`index.html`、`inorganic.html`、`mechanics.html`、`electricity.html`、`src/entries/`、`src/ui/home.ts`、`src/ui/module-page.ts`、`src/data/modules.ts`） |
| 核心内核（时间步、事件、撤销、场景） | 已完成（`src/core/`） |
| 渲染与实验台交互（缩放、拖拽、命令、信息卡） | 已完成（`src/render/`、`src/interaction/`、`src/ui/lab.ts`） |
| 按需渲染与性能降级（空闲零重绘、场景 / 交互 / 动效 / 扩展活跃度判定、rAF 停摆看门狗兜底；画质三档与低帧率自动降级，low 关闭辉光特效） | 已完成（`src/render/quality.ts`、`src/render/renderer.ts`、`src/interaction/lab-controller.ts` 的 `isActive`、`src/modules/types.ts` 与力学 / 电学扩展的 `isActive`、`src/ui/lab.ts`；T65） |
| 器皿与图标 SVG 素材及预加载 | 已完成（`assets/`、`src/render/shape-assets.ts`、`src/ui/icons.ts`） |
| 化学工具：胶头滴管（2 mL 容器，可先装液再滴入其他容器并触发反应，尖嘴在底部）、漏斗、药匙 | 已完成（`assets/shapes/chemistry/dropper.svg`、`funnel.svg`、`spatula.svg`、`src/data/items.ts`、`src/interaction/pour-geometry.ts`、`src/render/liquid-level.ts`；T61） |
| 容器倾倒与液体转移（拖到容器上或松手靠近后平滑吸附到目标右侧紧贴、右侧倾倒图标与向上拖动、绕容器口倾斜、容量限制、撤销重做；试剂瓶无限取用且不可倒入，T60） | 已完成（`src/chem/pour.ts`、`src/interaction/pour-target.ts`、`pour-snap.ts`、`pour-geometry.ts`、`pour-badge.ts`、`snap-motion.ts`；吸附时机见 T58，缓动与上拖见 T59） |
| 左右侧栏布局（左侧属性、右侧道具） | 已完成（`src/ui/lab.ts`） |
| 复制选中物品（属性栏「复制物品」按钮与 Ctrl/⌘+D，保留参数与容器内容物，偏移摆放并选中，一次撤销移除） | 已完成（`DuplicateItemsCommand`、`src/interaction/lab-controller.ts`、`src/ui/lab.ts`、`assets/ui/copy.svg`） |
| 亮暗主题与 Canvas 调色板 | 已完成（`src/ui/theme.ts`、`src/render/palette.ts`） |
| 色弱友好配色（主页 / 工具栏开关与本地设置、首屏无闪烁；语义色绿红改为蓝 / 朱橙；Canvas 受力箭头改用色弱易区分配色，造型色不变；窄屏顶栏适配） | 已完成（`src/core/theme.ts`、`src/ui/theme.ts`、`src/render/palette.ts`、`assets/ui/colorblind.svg`、`src/styles.css`、`src/ui/home.ts`、`src/ui/lab.ts`、各页面首屏脚本、`tests/render/palette.test.ts`；T29） |
| 力学求解器（重力、支持力、摩擦、胡克定律、速度 Verlet 积分） | 已完成（`src/mechanics/`） |
| 力学交互与可视化（场景绑定、播放控制、参数读数、受力/速度箭头） | 已完成（`src/mechanics/binding.ts`、`simulation.ts`、`src/modules/mechanics/extension.ts`） |
| 化学引擎：物质库（300 种，T64 / T66 校对）、化学式解析、元素守恒自动配平与反应标准 ΔG° / ΔH° 计算 | 已完成（`src/chem/formula.ts`、`src/data/substances.ts`、`src/chem/balance.ts`；`tests/chem/substances.test.ts`） |
| 化学引擎：热力学平衡与方向判据（活度、Q、K、ΔrG、平衡反应进度）与 Ksp 溶解度 | 已完成（`src/chem/equilibrium.ts`） |
| 化学引擎：动力学积分与容器模型（阿伦尼乌斯速率、子步推进、放热 / 吸热、气体逸出、固体析出） | 已完成（`src/chem/kinetics.ts`） |
| 化学引擎：反应发现（元素守恒配平 + ΔrG° 驱动力）与容器反应推进、实验台接入（`PourCommand.reaction`、试剂瓶 9 种与 `reagent-bottle.svg`、沉淀层 / 气泡动效 / 沉淀行、撤销重做） | 已完成（`src/chem/reaction.ts`、`src/interaction/commands.ts`、`src/interaction/lab-controller.ts`、`src/render/shapes.ts`、`src/render/renderer.ts`、`src/data/items.ts`、`src/chem/container.ts`、`src/ui/lab.ts`；T55） |
| 化学引擎：教学面板（可选折叠面板：反应方程式与 ΔrG°/ΔrH°、各物质浓度 / 质量 / 分压、温度、压强、Q/K 与方向、pH 与溶液酸碱性、溶液离子组成、各固相溶解平衡状态、游离配体与配离子（含卤配离子）、依数性（粒子总浓度 / 质量摩尔浓度 / 渗透压 / 沸点 / 凝固点）；容器反应历史随存档保留） | 已完成（`src/chem/teaching.ts`、`src/modules/inorganic/extension.ts`、`src/core/scene.ts` 的 `reactionHistory`、`src/chem/reaction.ts`；T23、T67、T68、T70、T71、T72） |
| 化学引擎：均相溶液酸碱平衡（pH、[H⁺]、[OH⁻]、酸碱性、主要离子及其浓度） | 已完成（`src/data/ions.ts` 的 18 个质子化体系 / 强电解质离子 / 电离组成、`src/chem/ion-forms.ts`、`src/chem/acid-base.ts`；`tests/chem/acid-base.test.ts`；T67；pKa / Kw 固定 25 ℃） |
| 化学引擎：难溶电解质溶解平衡（Ksp 联立：同离子效应、酸溶、多固相共享离子、过饱和析出、两性氢氧化物碱溶）与配位平衡（NH₃ 配体：Ag(NH₃)₂⁺ / Cu(NH₃)₄²⁺ / Zn(NH₃)₄²⁺；卤离子配体 Cl⁻ / Br⁻ / I⁻：AgCl₂⁻ / AgBr₂⁻ / AgI₂⁻ / CuCl₂⁻；配体物料衡算与固相溶解联立） | 已完成（`src/data/solubility.ts` 的 33 种固相溶解方程、`src/data/complexes.ts` 的配体（`LigandSource`：体系形态或强电解质离子）与配离子 β、`src/chem/complexation.ts` 的 `metalDistribution`、`src/chem/solubility.ts` 的单固相对分 / 多固相阻尼牛顿求解与配体对分（含固相溶入的卤离子与 Ksp 游离卤离子）并与电荷守恒耦合；铝 / 锌羟基配离子链（Al(OH)₄⁻、Zn(OH)₃⁻、Zn(OH)₄²⁻）见 `src/data/ions.ts`；`tests/chem/solubility.test.ts`；T68、T69、T70、T72；不含气相逸出、高配位卤配离子、氰配离子与混合配体配合物） |
| 化学引擎：稀溶液依数性（按平衡组成统计溶质粒子总浓度，π = cRT、ΔTb = Kb·b、ΔTf = Kf·b，25 ℃） | 已完成（`src/chem/colligative.ts` 的 `computeColligativeProperties`、`src/chem/acid-base.ts` 的 `soluteParticlesMolPerL` / `molecularSoluteMolPerL`：非电解质溶解分子按未电离计，质子化体系按未配位形态与配离子计，强电解质离子计入，不含水与未溶固相；`tests/chem/colligative.test.ts`；T71；理想稀溶液近似，不含蒸气压下降与挥发性溶质，Kb / Kf 固定 25 ℃） |
| 化学引擎：氧化态 / 电子转移建模 | 计划中 |
| 电学模块骨架与电路元件（规格、接线柱、状态、17 个 SVG 素材，共 12 种元件） | 已完成（`src/electricity/`、`src/modules/electricity/`） |
| 电学求解器（MNA 节点法、二极管肖克利模型与牛顿迭代、电动机机械功率与转速、场景网表、亮度与电表读数） | 已完成（`src/electricity/mna.ts`、`circuit.ts`、`params.ts`） |
| 电学接线交互、开关切换与动态渲染 | 已完成（`src/electricity/wire.ts`、`src/modules/electricity/extension.ts`、`src/render/shapes.ts`、`src/render/renderer.ts`） |
| 导线轨迹自由绘制与自由拖拽编辑（沿鼠标轨迹忠实绘制多条弯折点并可悬空一端、选中后拖弯折点圆点 / 导线任意处 / 端头自由修改形状与长度，电流光点沿轨迹流动） | 已完成（`src/electricity/wire.ts`、`src/interaction/lab-controller.ts`、`src/modules/electricity/extension.ts`、`src/render/renderer.ts`、`assets/shapes/electricity/wire-clip.svg`；T42 恢复轨迹绘制，T45 去锐角与拖回弦上自动移除；T52 端头等比缩放已由 T53 改为自由拖拽：提高轨迹保真度、弯折点上限 48、悬空端自由绘制、单点自由移动与选中显示弯折点圆点） |
| 空实验台与通用存档、本地存档、云存档目录（自动保存、存档面板、清空实验台） | 已完成（`src/storage/`、`src/ui/save-panel.ts`、`src/ui/lab.ts`、`ClearSceneCommand`、ADR 0004） |
| 模板文件导出与导入分享（`.zplab.json`、格式 / 版本 / 板块校验、导入另存本地存档并载入实验台） | 已完成（`src/storage/scene-file.ts`、`src/ui/save-panel.ts`） |
| 自定义实验模板保存与再编辑（本地存档增加可选说明、行内重命名与用当前实验台覆盖更新；「选择实验」面板的「我的实验」分组可载入并标记当前；旧存档兼容） | 已完成（`src/storage/save-store.ts` 的 `note?` / `renameLocalSave` / `overwriteLocalSave`、`src/ui/save-panel.ts`、`src/ui/preset-panel.ts`、`src/ui/lab.ts`、`src/styles.css`、`tests/storage/save-store.test.ts`；T63） |
| 移动端横竖屏与屏幕比例适配（竖屏底部道具栏 / 横屏右侧竖向道具栏、紧凑顶栏、旋转后相机重算、安全区） | 已完成（`src/styles.css`、`src/render/camera.ts` 的 `benchFitZoom` / `adaptCameraForViewport`、`src/ui/lab.ts`） |
| 电学可调参数、预设与属性栏参数面板（`CircuitParams`、`presets.ts`、`param-panel.ts`、`SetCircuitParamsCommand`） | 已完成（`src/electricity/params.ts`、`src/modules/electricity/presets.ts`、`param-panel.ts`、`src/interaction/commands.ts`、`src/storage/scene-snapshot.ts`） |
| 电学动态部件渲染与可调元件画布交互（LED 发光、电动机转子、变阻器滑片、电阻箱旋钮） | 已完成（`src/electricity/chassis.ts`、`src/render/shapes.ts`、`renderer.ts`、`palette.ts`、`src/interaction/lab-controller.ts`） |
| 音效、开关与音量（WebAudio 程序化合成、首次手势解锁、工具栏开关与音量滑杆、主增益实时调节与试听、本地设置、场景事件与力学播放控制触发） | 已完成（`src/audio/sfx.ts`、`src/audio/sfx-settings.ts`、`src/ui/sfx.ts`、`assets/ui/sound-on.svg` / `sound-off.svg`、`src/ui/lab.ts`、`src/modules/mechanics/extension.ts`、`src/ui/theme.ts`） |
| 触屏手势与防误触（触屏 / 触控笔 / 鼠标分档拖动阈值、手掌面积过滤、额外手指忽略、长按 550 ms 复制物品） | 已完成（`src/interaction/touch-gesture.ts`、`src/interaction/lab-controller.ts`、`src/ui/lab.ts`） |
| 键盘操作与可见焦点（方向键按网格步长移动选中物品并合并撤销、Shift 加速、`[ ]` 循环选中并拉回视野、画布焦点框） | 已完成（`src/interaction/keyboard-nudge.ts`、`src/interaction/commands.ts` 的 `NudgeItemsCommand`、`src/interaction/lab-controller.ts`、`src/ui/lab.ts`、`src/styles.css`） |
| 教材同步云存档实验（云存档按人教版教材章节同步：电学 12、力学 3、无机化学 5 共 20 个只读实验，带 `TextbookRef` 教材信息，按册别分组并标注章节，含导线几何自动生成与物理 / 化学校验测试） | 已完成（`src/storage/course-presets.ts`、`src/storage/cloud-saves.ts`、`tests/storage/course-presets.test.ts`；T50，选择面板由 T51 移至 `src/ui/preset-panel.ts`，化学实验由 T62 补充） |
| 教材同步实验独立选择面板（打开空白实验台自动弹出「选择实验」，可载入预设或从空白开始并可撤销清空；工具栏「教材实验」入口；存档面板移除教材同步实验；来源共用；≤480px 顶栏压缩适配） | 已完成（`src/ui/preset-panel.ts`、`src/ui/lab.ts`、`src/ui/save-panel.ts`、`src/storage/cloud-saves.ts` 的 `groupPresetsByVolume`、`src/styles.css`、`assets/ui/textbook.svg`、`tests/storage/cloud-saves.test.ts`；T51） |
| 预设引导实验（载入教材同步实验后画布左上角浮出可跳过的分步引导卡片；预设可自带 `guide` 步骤，缺省回退板块通用引导；上一步 / 下一步 / 完成 / 跳过；不限制操作、不改存档） | 已完成（`src/storage/preset-guide.ts`、`src/ui/guide-panel.ts`、`src/ui/lab.ts`、`src/storage/cloud-saves.ts` 的 `guide?`、`src/storage/course-presets.ts`、`src/styles.css`、`tests/storage/preset-guide.test.ts`；T25） |
| 无障碍：色弱友好配色（键盘操作见 T44） | 已完成（T29 + T44） |

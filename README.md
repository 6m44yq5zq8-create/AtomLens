# AtomLens — 算法驱动高中化学 3D 微观结构与仿真实验室

AtomLens 是一款覆盖中国高中阶段无机化学与有机化学的交互式计算化学仿真平台。系统完全摒弃硬编码反应表与静态坐标查找表，由底层分子图引擎、VSEPR 球面排斥力 3D 求解器、规则反应推演引擎与大整数有理数高斯-若尔当矩阵配平引擎实时驱动全部 3D 结构、成断键动画、反应网络与虚拟实验台，并采用 Apple Liquid Glass（液态玻璃）空间光学界面规范与全局联动侧边详情检查器（Core Inspector）。

---

## 一、软件模块架构与算法数据流

```mermaid
flowchart TD
    UI["4 大工作区模块 + 340px 全局联动 Core Inspector"]
    CTX["AppContext 状态总线 (selectedSubstance / atomId / bondId / activeReaction)"]
    PARSER["统一微粒解析器 (SMILES / 有机简式 / 无机式 / 晶胞)"]
    GRAPH["分子图与电子结构引擎 (杂化 / 氧化态 / 孤对 / 键能 / 极性)"]
    VSEPR["VSEPR 球面排斥与力导向 3D 坐标求解器 + Bravais 晶胞构建器"]
    RULES["规则反应引擎 (无机 E° / pKa / 溶解度 + 有机子图变换)"]
    BAL["BigInt 有理数高斯-若尔当矩阵配平引擎 (A·x = 0)"]
    ANIM["GraphDiff 逐帧 3D 成断键轨迹插值 + 势能面引擎"]
    LAB["虚拟实验台动力学仿真器 (pH / ΔH 测温 / Beer-Lambert 显色)"]
    PROF["SubstanceProfiler 考纲考点与特征检出引擎"]

    UI <--> CTX
    CTX --> PARSER
    PARSER --> GRAPH
    GRAPH --> VSEPR
    VSEPR --> UI
    GRAPH --> PROF --> UI
    UI --> RULES
    RULES --> BAL --> ANIM --> UI
    RULES --> LAB --> UI
```

### 四大核心底层算法引擎

1. **分子图与电子结构引擎（`src/engine/graph/`）**
   - [`parseSubstance`](src/engine/graph/parser.ts)：统一接收 SMILES（如 `c1ccccc1`、`CC(=O)O`）、高中有机结构简式（如 `CH3CH(OH)CH3`、`(CH3)3COH`、`CH3COOCH2CH3`）、无机分子/多原子离子（如 `MnO4-`、`CO3^2-`、`[Cu(NH3)4]2+`）及晶体标识（如 `NaCl[crystal]`）。
   - [`buildInorganicMolecularGraph`](src/engine/graph/inorganicBuilder.ts)：基于中心原子选择与形式电荷最小化（第二周期严格八隅体、第三周期及以上允许 d 轨道扩展并识别 $\Pi_4^6$ / $\Pi_3^4$ 等离域大 $\pi$ 键）实时生成 Lewis 分子图。
   - [`computeElectronicStructure`](src/engine/graph/electronicStructure.ts)：基于 Pauling 电负性逐键分配动态算出各原子氧化态、$\sigma/\pi$ 键数、孤对电子对数、$sp/sp^2/sp^3/sp^3d/sp^3d^2$ 杂化方式（含孤对共轭修正）与 Schomaker-Stevenson 键长/键能。
   - [`detectFunctionalGroups`](src/engine/graph/functionalGroups.ts) & [`generateSubstanceName`](src/engine/graph/nomenclature.ts)：子图匹配识别烯/炔/苯环/伯仲叔醇/酚/卤代烃/醛/酮/羧基/酯基/硝基/氨基及 $\alpha\text{-H}/\beta\text{-H}$，实时合成中文 IUPAC 命名。

2. **VSEPR 球面排斥与力导向 3D 坐标求解器 + 晶胞构建器（`src/engine/geometry/`）**
   - [`solveVseprDirections`](src/engine/geometry/vseprSolver.ts)：在单位球面 $S^2$ 上对价层电子域（孤对电子权重 $>$ 三键 $>$ 双键 $>$ 单键）执行 Fibonacci 球面初始化与梯度投影排斥最小化求解。
   - [`solveMolecular3DGeometry`](src/engine/geometry/forceRelaxer.ts)：检测芳香/环状拓扑后通过 Rodrigues 旋转对接局部 VSEPR 坐标系，结合键长伸缩、键角弯曲、$sp^2$ 共面恢复与非键空间位阻斥力弛豫求解 3D 原子与孤对电子云坐标，并实测分子偶极矩矢量。
   - [`buildCrystalGraph`](src/engine/geometry/crystalBuilder.ts)：基于 Bravais 晶格常数与分数坐标基元构建 `NaCl`、`CsCl`、`CaF2`、`ZnS`、金刚石、$\text{SiO}_2$、石墨、$\text{Cu}/\text{Fe}/\text{Mg}$、干冰与冰等 12 类晶体晶胞，并实时计算晶胞均摊法组成。

3. **规则驱动无机 & 有机反应推演引擎（`src/engine/reactions/`）**
   - [`deduceInorganicReaction`](src/engine/reactions/inorganicRules.ts)：涵盖电解阴/阳极放电顺序、燃烧元素氧化、$E^\circ$ 标准电极电势与 Nernst 浓酸修正、冷浓酸钝化、$pK_a$ 强酸制弱酸与分步反应、两性氢氧化物溶解平衡、离子溶解度矩阵沉淀与互促双水解、及热分解规则。
   - [`deduceOrganicReaction`](src/engine/reactions/organicRules.ts)：通过官能团子图匹配直接对分子图执行断边与成边变换（保留原子 ID 以精确捕获 `ReactionGraphDiff`），覆盖马氏规则加成、扎伊采夫规则消去（并拒绝无 $\beta\text{-H}$ 底物）、醇醛酸氧化还原阶梯（拒绝无 $\alpha\text{-H}$ 叔醇）、酰氧键断裂酯化与皂化、$pK_a$ 酸性阶梯及芳环亲电取代。
   - [`generateReactionNetwork`](src/engine/reactions/networkGenerator.ts)：以任意微粒为种子，自动探测多组试剂与条件生成深度为 2 的转化关系网络图谱。

4. **精确有理数高斯-若尔当矩阵配平引擎（`src/engine/stoichiometry/`）**
   - [`Rational`](src/engine/stoichiometry/rational.ts) & [`balanceStoichiometryMatrix`](src/engine/stoichiometry/matrixBalancer.ts)：构建元素-电荷守恒矩阵 $A$，通过 `BigInt` 精确分数执行高斯-若尔当消元至行最简形（RREF），求解 $A \cdot \vec{x} = \vec{0}$ 最小正整数零空间解并自动生成离子方程式与 Hess 键能反应焓变 $\Delta H$。

---

## 二、五大核心交互模块与视觉规范

- **模块 1 · 微粒微观立体结构引擎** (`StructureStudioView` + `Molecule3DCanvas`)：3D CPK 模型、单/双/三/离域芳香键、可切换孤对电子云瓣与 $sp^2$ $p$ 轨道、分子偶极矢、12 类晶体晶胞均摊法。
- **模块 2 · 反应成断键动态演示** (`BondAnimationView` + `Reaction3DCanvas`)：直接消费分子图 `Diff` 驱动四阶段 3D 断成键动画与电子云迁移弧，同步联动 SVG 势能面曲线。
- **模块 3 · 动态反应推演与方程式图谱** (`ReactionDeductionView`)：任意 1~3 种反应物与条件混合推演、自动配平与离子方程式推导、可展开高斯-若尔当守恒矩阵证明表、以及可交互转化关系网络图谱。
- **模块 4 · 虚拟化学实验台** (`VirtualLabView` + `labSimulator.ts`)：试剂滴加、加热/通电/催化剂/指示剂控制、实时 $\text{pH}$ / 温度 / 反应进度 $\xi$ / 气体体积 / 沉淀质量遥测与双曲线、Beer-Lambert 溶液混色与气泡/沉淀动态玻璃器皿。
- **全局联动侧边详情面板（Core Inspector）** (`CoreInspector.tsx`)：所有板块右侧常驻 `340px` 液态玻璃检查器，点击任意微粒、3D 原子/化学键、反应标签、网络节点或实验器皿内物质即时同步微观参数、理化检验与高中易错考点。

---

## 三、安装、测试与构建

```bash
npm install          # 安装依赖
npm test             # 运行全部 6 套计算化学与仿真测试 (Vitest)
npx tsc --noEmit     # TypeScript 严格类型校验
npm run build        # 构建生产包
npm run dev          # 启动本地开发服务器
```

## 桌面端安装包与三平台 Release (Windows / macOS / Linux)

应用通过 Electron + `electron-builder` 打包，支持三平台桌面安装包与 GitHub Releases 检查更新：

- **Windows**：`AtomLens-Setup-<version>-win-x64.exe`（NSIS 安装程序）
- **macOS**：`AtomLens-<version>-mac-arm64.dmg` / `mac-x64.dmg`（及 `.zip`）
- **Linux**：`AtomLens-<version>-linux-x86_64.AppImage` 与 `AtomLens-<version>-linux-amd64.deb`

**通过 GitHub Actions 生成三平台 Release**

1. **方式一（手动触发生成 Release）**：打开仓库 **Actions** 页 → 选择 **Build & Release** → **Run workflow**，在 `release_tag` 填入版本号（如 `v1.0.1`，留空则仅生成 Artifacts 下载包），运行完成后将在仓库 **Releases** 页面自动发布三平台安装包。
2. **方式二（Tag 推送触发）**：推送 `git tag v1.0.1 && git push origin v1.0.1` 自动构建并生成对应 Release。
3. **应用内检查更新**：点击顶栏右上角下载图标，可自动检测 GitHub 最新 Release、匹配当前操作系统与架构的安装包，并在应用内下载并启动安装。

**本地桌面运行与打包命令**

```bash
npm run electron:dev   # 先 npm run build，再启动 Electron 桌面窗口
npm run dist:win       # 构建 Windows .exe 安装包（输出至 release/）
npm run dist:mac       # 构建 macOS .dmg / .zip（建议在 macOS 上执行）
npm run dist:linux     # 构建 Linux .AppImage 与 .deb
```

安装包未做商业代码签名，Windows SmartScreen 或 macOS Gatekeeper 首次打开时可能出现未签名提示。


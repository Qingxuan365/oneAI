# 目录树三栏工作区与右侧可折叠 CLI 面板实施规划

> 状态：已完成开发、测试适配与 Electron 视觉截图验收（2026-12-08）

## 1. 背景与目标

当前在 OneAI 中打开目录树视图（点击左侧栏项目文件夹名称、按 `Ctrl+Shift+E`，或在目录树抽屉中点击最大化 / 打开音视频、PDF、Office 等分栏预览文件）时，`ProjectTreeDrawer` 会通过 Portal 将 `FileWorkspace` 渲染到 `#workspace-file-slot`，并以 `absolute inset-0 z-20` 整屏盖住 `TerminalViewport`。用户在浏览目录树与预览文件的同时看不到终端输出，也无法直接与 AI CLI 对话。

本次改造将最大化目录树视图升级为对标 Antigravity IDE 的三栏并排布局：

1. **左栏**：项目目录树（`data-tree-pane`，保留 `240`--`500px` 拖拽调宽）。
2. **中栏**：文件预览与编辑主区域（`flex-1`，选中文件时内嵌 `FilePreviewPanel`，未选文件时显示空状态引导）。
3. **右栏**：CLI 终端交互面板（原地复用现有 `TerminalViewport` 实例，支持一键收缩 / 点击展开、拖拽调整宽度，并支持在设置中配置进入目录树时默认收缩）。

## 2. 核心架构约束

1. **严禁双开或卸载重建 `TerminalViewport`**：`TerminalViewport` 内部维护了多任务保活的 xterm 实例池、WebGL 上下文上限管理（`MAX_WEBGL_TERMINALS = 4`）、输入法锚点以及未发送草稿状态。目录树模式下必须通过同级 Flex 布局原地复用同一个 `TerminalViewport`，不得在 `ProjectTreeDrawer` 内挂载第二个 `TerminalViewport`。
2. **Escape 焦点隔离**：`TerminalViewport` 必须位于 `FileWorkspace` 节点外部（同级右侧），不能作为 `FileWorkspace` 的后代节点。这样焦点在右侧 CLI 终端内按 `Escape`（如中断 Codex / Claude Code 输出或退出 Vim 模式）只发给 PTY，不会触发 `FileWorkspace` 的 `onEscape` 误关目录树；焦点在左栏目录树或中栏文件预览时按 `Escape` 照常关闭目录树。
3. **隐藏态零宽保护**：当右侧 CLI 面板处于收缩隐藏状态时，必须向 `TerminalViewport` 传入 `hidden={isDashboardOpen || isCliCollapsedInTree}`（同时外层面板容器 `display: none` 或隐藏），利用 `TerminalViewport` 现有的 `hiddenRef` 跳过 0 宽度 `fitAddon.fit()` 并启用后台 250ms 合并刷帧；展开后 `ResizeObserver` 会自动按右侧栏新宽度重新 `fit()` 并同步 `resizePty`。
4. **避免双预览面板叠压**：当目录树以最大化模式（`isFileTreeOpen && isTreeMaximized`）占据主区域时，主工作区原本由终端路径点击打开的独立右侧 `filePreview`（`App.tsx` 中的非内嵌 `FilePreviewPanel`）应暂停渲染（或自动收起），防止在右侧窄 CLI 面板旁再挤出第四栏预览。

## 3. 交互与状态设计

### 3.1 布局结构（`App.tsx` 主工作区容器）

将 `App.tsx` 中原有的终端与槽位容器（约第 1603--1660 行）调整为左右同级 Flex 容器：

```text
[应用左侧栏 Sidebar] | [主工作区 #workspace-main]
                       ├── Topbar
                       ├── 主内容行 (relative flex min-h-0 flex-1 overflow-hidden)
                       │   ├── #workspace-file-slot (目录树最大化时占据 flex-1 min-w-0，包含：左目录树 + 中预览区)
                       │   └── 右侧终端容器 [data-workspace-cli-pane]
                       │       ├── 普通模式：flex-1 min-w-0（占满全部主区域，右侧可附带独立 filePreview）
                       │       ├── 目录树模式 + 展开：width = cliPaneWidth (默认 420px)，顶部带面板标题栏 + 左边缘拖拽条 + 下方 TerminalViewport
                       │       └── 目录树模式 + 收缩：渲染 32px 右侧折叠停靠窄条（TerminalViewport 容器 display: none 且 hidden=true）
                       └── StatusBar
```

### 3.2 右侧 CLI 面板的收缩与展开交互

- **收缩态（窄条停靠）**：
  - 在工作区最右侧保留 `w-8`（`32px`）竖向停靠条（`border-l border-line/70 bg-surface/55`），不遮挡中间预览区右上角的编辑、分栏、批注、排版和关闭按钮。
  - 窄条顶部放置「展开 CLI 面板」按钮（Lucide `PanelRightOpen` 图标，带 `data-cli-pane-toggle` 与 `aria-expanded="false"`），下方展示当前激活任务的状态圆点（复用 `taskStatus.ts` 的状态色，运行中或等待输入时用户看文档也能感知 CLI 状态）及竖排或简短的 CLI 标识；点击整个窄条或按钮均可展开右侧 CLI 面板。
- **展开态**：
  - 面板宽度持久化到 `localStorage`（键名：`oneai_tree_cli_pane_width`），默认宽度 `420px`，最小宽度 `320px`，最大宽度 `720px`，同时动态限制不超过主内容行总宽度的 `45%`（确保左侧目录树 + 中间文件预览至少保有 `55%` 空间，小窗口下不挤爆中栏）。
  - **面板顶栏**：高度 `h-9`，左侧展示当前激活任务的 CLI 图标、任务名称、运行状态圆点（若当前打开目录树的文件夹下有其他存活任务，支持下拉快速切换当前激活任务而不退出目录树；若当前无激活任务，显示「CLI 终端」）；右侧放置「收起 CLI 面板」按钮（Lucide `PanelRightClose`，`data-cli-pane-toggle`，`aria-expanded="true"`）。
  - **左边缘拖拽调宽条**：参照 `useTreePaneResize.ts` 新增 `useCliPaneResize.ts`（标记 `data-cli-pane-resizer`），注意拖拽方向相反（向左拖增加右侧面板宽度：`drag.width - (event.clientX - drag.x)`），保留 `setPointerCapture` 与 `data-[resizing]:after:fixed data-[resizing]:after:inset-0` 全屏透明遮罩层，防止鼠标划过中间 Markdown / HTML 预览 `iframe` 时丢失指针事件；支持双击或按 `Enter` 恢复默认 `420px`，左右方向键按 `16px` 步进微调。
  - **终端内边距微调**：在右侧窄栏模式下（宽度往往在 `360`--`480px`），可将 `.term-host` 的水平内边距从全屏时的 `px-6` 收窄为 `px-3`，多留出 4--6 列字符宽度给 CLI 输出。

### 3.3 默认收缩设置与联动规则

- **新增设置项**：
  - 在 `AppSettings`（`src/renderer/src/types/index.ts`）新增 `treeCliDefaultCollapsed: boolean`。
  - 在 `src/renderer/src/appSettings.ts` 的 `DEFAULT_SETTINGS` 中设默认值为 `true`（默认开启「查看目录树时默认收起右侧 CLI 面板」），并在 `loadSavedSettings()` 中做布尔值校验（`saved?.treeCliDefaultCollapsed !== false`）。
  - 在 `src/renderer/src/components/settings/TerminalTab.tsx` 的「文件预览」分组下新增开关：
    - 标题：`查看目录树时默认收起右侧 CLI`
    - 说明：`进入目录树与文件预览三栏视图时先将右侧 CLI 面板收成侧边窄条，点击可随时展开`
- **状态生命周期**：
  - `App.tsx` 维护 `isTreeCliCollapsed` 状态，以及目录树当前是否处于最大化嵌入态 `isTreeMaximized`（由 `ProjectTreeDrawer` 通过 `onMaximizedChange?: (maximized: boolean) => void` 回调同步，或受控传入）。
  - 每次目录树由「未最大化嵌入」进入「最大化嵌入」时，将 `isTreeCliCollapsed` 重置为 `settingsRef.current.treeCliDefaultCollapsed`。
  - 目录树保持打开期间，用户手动展开 / 收起的状态在切换预览不同文件时保持不变。
- **自动展开联动**：
  - 当目录树处于最大化三栏视图且右侧 CLI 面板处于收缩态时，若用户触发了「选中内容 / 时间点发送到任务」（`handleSendPreviewPrompt`）或目录树右键 / 按钮「插入路径到终端」（`handleInsertPathToTerminal`），自动执行 `setIsTreeCliCollapsed(false)` 展开右侧 CLI 面板并聚焦终端，方便用户直接查看已填入输入框的内容并回车提交。
- **侧栏导航兼容**：
  - 保持现有侧栏导航语义不变：点击应用最左侧主侧栏中的任务卡片、点击「主页」或从文件夹 `+` 新建任务时，依旧按原逻辑收起目录树切回全宽终端视图（确保既有肌肉记忆与回归测试兼容）；在右侧 CLI 面板顶栏内切换任务则留在三栏视图内，仅切换 `activeTaskId`。

## 4. 分步改动清单

### 步骤 1：设置类型、默认值与设置页开关

- `src/renderer/src/types/index.ts`：`AppSettings` 增加 `treeCliDefaultCollapsed: boolean`。
- `src/renderer/src/appSettings.ts`：`DEFAULT_SETTINGS` 增加 `treeCliDefaultCollapsed: true`；`loadSavedSettings` 增加布尔归一化。
- `src/renderer/src/components/settings/TerminalTab.tsx`：「文件预览」分区增加 `Switch` 控件。

### 步骤 2：右侧 CLI 面板宽度拖拽 Hook 与纯计算函数

- `src/renderer/src/projectTreeModel.ts`（或新建独立纯逻辑模块）：增加 `CLI_PANE_DEFAULT_WIDTH = 420`、`CLI_PANE_MIN_WIDTH = 320`、`CLI_PANE_MAX_WIDTH = 720` 及 `clampCliPaneWidth(width, containerWidth)` 纯函数（上限取 `Math.min(CLI_PANE_MAX_WIDTH, Math.max(CLI_PANE_MIN_WIDTH, Math.floor(containerWidth * 0.45)))`）。
- 新建 `src/renderer/src/hooks/useCliPaneResize.ts`：对齐 `useTreePaneResize.ts` 的指针捕获、失焦清理、键盘方向键与双击重置逻辑（注意左边缘拖拽的增量符号为负）。

### 步骤 3：改造 `FileWorkspace` 与 `ProjectTreeDrawer` 嵌入方式

- `src/renderer/src/components/projectTree/FileWorkspace.tsx`：
  - 将根元素类名从 `absolute inset-0 z-20 flex flex-col overflow-hidden bg-canvas text-fg outline-none` 改为 `relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas text-fg outline-none`（不再绝对定位全屏覆盖，而是在 Flex 主行中占满左栏 + 中栏的 `flex-1` 空间）。
- `src/renderer/src/components/ProjectTreeDrawer.tsx`：
  - 增加 `onMaximizedChange?: (maximized: boolean) => void` 属性，在 `isOpen && maximized` 变化时通知 `App.tsx`，使 `App.tsx` 精确知晓当前 `#workspace-file-slot` 是否激活了嵌入式目录树工作区。
  - 检查 `treePane` 在最大化模式下的 `maxWidth`（建议设为 `45%` 或在 `clampTreePaneWidth` 中保障中栏最小剩余宽度，防止左栏和右栏同时拉到最宽时挤压中间预览区）。

### 步骤 4：改造 `App.tsx` 主区域三栏并排与折叠窄条

- `src/renderer/src/App.tsx`：
  - 将 `<div id="workspace-file-slot" className="contents" />` 移至 `TerminalViewport` 之前。
  - 新增右侧终端外层容器（`data-workspace-cli-pane`）与折叠停靠窄条组件（可抽离为轻量组件 `src/renderer/src/components/WorkspaceCliPane.tsx`，保持 `App.tsx` 简洁）：
    - 非 `isTreeEmbedded` 时：外层为 `relative flex min-h-0 min-w-0 flex-1 overflow-hidden`，渲染 `TerminalViewport` + 独立 `FilePreviewPanel`（行为与改造前完全一致）。
    - `isTreeEmbedded && !isTreeCliCollapsed` 时：外层为固定宽度 `cliPane.width` 的右侧栏，带左边缘拖拽条、36px 面板顶栏（当前任务信息、同项目任务快速切换、收起按钮）与下方 `TerminalViewport`（`compactPadding` 传给 `TerminalViewport` 将 `.term-host` 内边距收为 `px-3`）。
    - `isTreeEmbedded && isTreeCliCollapsed` 时：渲染 `w-8` 折叠停靠条（展开按钮 + 当前任务状态圆点），同时保持 `TerminalViewport` 挂载在 `style={{ display: 'none' }}` 容器中并传 `hidden={true}`（严禁条件卸载 `TerminalViewport`）。
  - `RunningOverview`（运行中总览）若打开，保持覆盖整个主内容行（放在主内容行外层 `absolute inset-0`）或打开时自动收起目录树。
  - 在 `handleSendPreviewPrompt` 与 `handleInsertPathToTerminal` 中补上：若 `isTreeEmbedded && isTreeCliCollapsed`，自动调用 `setIsTreeCliCollapsed(false)`。

### 步骤 5：多语言与内置功能说明同步

- 检查所有新增文案均经 `t()` / `T()` 包装，补齐：
  - `src/shared/en.ts`
  - `src/shared/zh-TW.ts`
- 在 `src/renderer/src/guideContent.ts` 目录树 / 文件预览对应章节补充三栏视图与右侧 CLI 折叠面板说明（同步三语词条）。

## 5. 现有测试适配与新增验收用例

### 5.1 需同步适配的既有测试（`scripts/check-ui.mjs`）

改造 `FileWorkspace` 的定位方式后，`scripts/check-ui.mjs` 中有两处直接检查旧版 `position: absolute` 与全宽几何的断言需要同步更新：

1. `scripts/check-ui.mjs:420-424`（`window.drawFileTree` 测试桩）：
   - `#workspace-main` 需补上 `display: flex`（模拟真实主内容行的 Flex 容器），使 `#workspace-file-slot` 内的 `FileWorkspace`（`flex-1`）能正常撑满测试容器。
2. `scripts/check-ui.mjs:3815-3822`：
   - 第 3821 行原断言 `getComputedStyle(fileWs()).position === 'absolute'` 改为校验 `getComputedStyle(fileWs()).position === 'relative'` 且非弹窗嵌入（`!document.querySelector('[role="dialog"]')`）。
   - 第 3817 行宽度断言在独立 `drawFileTree` 桩（无右侧 CLI 栏）下仍占满 `window.innerWidth - 240`；在完整 `App` 集成测试（第 4794--4822 行）中，默认收缩开启时，主区域由 `FileWorkspace` + 右侧 `32px` 折叠窄条共同占满。

### 5.2 必须新增的自动化回归测试

- **纯逻辑测试（`scripts/check-main.mjs` 或对应单测）**：
  - `clampCliPaneWidth` 在常规窗口、窄窗口（触发 `45%` 容器上限）及异常输入下的边界裁剪。
  - `loadSavedSettings` 对 `treeCliDefaultCollapsed` 缺省值（默认 `true`）、显式 `false` 与非法类型输入的回退校验。
- **Electron 界面与集成测试（`scripts/check-ui.mjs`）**：
  1. **默认收缩验证**：进入目录树最大化视图后，`[data-file-workspace]` 可见，右侧渲染 `[data-cli-pane-toggle][aria-expanded="false"]` 折叠窄条，`TerminalViewport` 实例仍在 DOM 中（未卸载）。
  2. **点击展开与三栏几何验证**：点击 `[data-cli-pane-toggle]` 后，右侧 CLI 面板展开（`aria-expanded="true"`），从左到右满足 `treeRect.right <= previewRect.left` 且 `previewRect.right <= cliPaneRect.left`，三栏均可见且无水平溢出。
  3. **拖拽调宽与双击重置**：拖动 `[data-cli-pane-resizer]`（含跨越 Markdown 预览 `iframe` 场景）可改变右侧 CLI 面板宽度并写入 `localStorage`；双击分隔条恢复 `420px`。
  4. **焦点与 Escape 隔离**：展开右侧 CLI 面板时，在终端内派发 `Escape` 不会关闭目录树；在左侧目录树或中间预览区派发 `Escape` 正常关闭目录树。
  5. **发送内容自动展开**：右侧 CLI 处于收缩态时，从目录树点击「插入路径」或预览区「发送到任务」，右侧 CLI 面板自动展开。
  6. **默认展开设置验证**：在设置中关闭「查看目录树时默认收起右侧 CLI」后重新打开目录树，右侧 CLI 面板直接处于展开态。

### 5.3 验证命令与视觉自检门禁

开发完成后依次执行并通过以下全部检查：

```powershell
npx tsc --noEmit
npm run check:i18n
npm run check:main
node scripts/check-ui.mjs
```

除自动化脚本外，须在真实 Windows Electron 窗口中实际打开目录树与 Markdown / 代码预览，对「右侧 CLI 默认收缩态」与「右侧 CLI 展开三栏并排态（含终端自适应折行与光标输入）」分别截图并人工目视核验布局比例、边框分割线、顶栏按钮对齐与主题色表现，确认无误后再同步更新 `AGENTS.md`、`ROADMAP.md`、`docs/features.md` 与 `docs/features.zh-CN.md`。

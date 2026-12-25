[English](README.md) | **简体中文**

# OneAI

**用 AI CLI 完成编程、视频创作和写作的桌面工作台。**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform: Windows](https://img.shields.io/badge/platform-Windows%2010%2F11-0078d4)
![Electron 31](https://img.shields.io/badge/Electron-31-47848f)

OneAI 把 Codex、Claude Code、Kimi Code、OpenCode 等 AI 编程 CLI 放进同一个窗口并排运行，每个任务都是独立的真实终端。切换任务和文件夹时会话不会中断，额度、用量和账号一目了然。

## 为什么做 OneAI

同时使用多个 AI 编程 CLI，通常意味着一堆终端窗口：分不清哪个还在跑、每个登录的是哪个账号、额度还剩多少。OneAI 把它们放进同一个侧栏，按项目文件夹分组，你在一个任务里工作时，其他终端仍在后台继续运行。

## 亮点

- **学习统计**：在数据面板手动记录学习日期、内容和分钟数，设置每日目标，查看近 7 天／30 天趋势，记录仅保存在本机。
- **三条项目工作流**支持运行开发和质检脚本、新建 Remotion 动画或 OpenChatCut 素材剪辑项目，以及批注 Markdown 稿件。视频项目可选画幅与帧率预设（16:9、9:16、3:4，30 或 60 fps），起始文件按当前界面语言写入，创建后自动打开分镜或剪辑简报；OneAI 也能从目录结构识别视频与写作项目，主页直接提供当前工作流的快捷入口。可审阅视频帧或文本，将确认的意见交给同项目的 AI 任务：Codex 与 Claude Code 自动提交，其他 CLI 则填入输入框由你确认发送。
- **成片与稿件版本对比**支持预览同名成片的历史版本、左右对照静帧或两个视频版本（播放同步、按帧对齐），在当前成片上按时间点或帧号打点批注，以及用改前快照或 Git 版本查看 Markdown 的逐字改动。
- **编辑与导出**支持编辑字幕并修复中文排版、网格浏览与批量插入素材路径，以及 Markdown 并排编辑。复制富文本或导出独立 HTML 时可选三套排版主题（默认极简、技术专栏、人文衬线），项目内本地图片会安全内联，并统计尚未核实的 `[source?]` 标记。

- **文件夹树与多任务**：任务按项目文件夹分组，每个任务有状态灯、Git 分支徽标和会话里最近一条消息。侧栏「运行中」入口用一行两张卡片总览所有运行中的终端（含实时屏幕快照），点卡片直接进入。在 Windows 上，Claude Code、Codex、Antigravity 和 Kimi Code 检测到 Shell 命令仍在执行时，即使终端没有输出也会继续显示「运行中」。
- **工作树并行**：任务可在独立的 Git 工作树和分支里运行，多个 Agent 同时改一个仓库互不覆盖，完成后在任务右键菜单合并回原分支或丢弃。任务行显示相对原分支的改动量、可点击打开的本地服务端口、运行耗时与估算花费，「待我处理」集中列出有新结果或等待输入的任务。
- **分屏与协作**：并排、上下或四宫格显示终端，自定义 Agent 步骤与依赖，手动确认结果。Git 管理可查看任务工作树，从文件差异发起审核、交接或添加协作步骤。
- **保活终端**：基于 xterm.js 与 Windows ConPTY（`node-pty`），切换任务或文件夹时终端继续运行。开启关闭时隐藏到托盘后，隐藏窗口也可保留后台终端。
- **底部两行状态栏**：上行显示任务状态、当前模型、5 小时及每周剩余额度和时钟。下行显示会话 Tokens、缓存命中率、费用、上下文占用，以及 CPU、GPU、内存和网速。
- **多账号**：Codex、Claude Code、Kimi Code、Grok Build 可并行使用多个账号，点「添加账号」即自动建目录并打开浏览器授权登录。账号只是「配置目录 + 环境变量」，OneAI 不读取、不复制你的登录凭据。
- **用量分析数据面板**：侧栏「数据面板」入口（`Ctrl + Shift + D`，英文界面为 Dashboard）提供多时间区间 KPI 卡片、近 12 个月活跃热力图、Token / 费用 / 会话趋势图、Top 5 下钻、Token 构成、多分组实时账号配额与可排序模型明细表（仍保留 `Ctrl + Shift + U` 旧版本周用量面板），全部来自本机会话记录。
- **历史会话**：浏览并恢复 Claude Code、Codex、Kimi Code、Antigravity、OpenCode 的历史会话。
- **项目目录树与文件预览**：顶栏右侧可展开项目目录树抽屉（`Ctrl + Shift + E`）浏览、筛选并向终端插入相对路径；单击文件或在终端按住 Ctrl 单击路径，即可预览文件，支持语法高亮并带代码缩略图；除代码与图片外，还能播放视频和音频，渲染 Markdown、HTML 页面与 CSV 表格，打开 PDF、Excel、PowerPoint 与 Word（.docx），不解压即可查看压缩包内容，超出预览上限的文件会提示并提供「用默认程序打开」；目录树可最大化至右侧工作区，左侧浏览文件、右侧查看内容，HTML、代码和 Markdown 等 UTF-8 文本文件在 1 MB 以内可编辑源码，保存时检查外部修改冲突。Markdown 和 TXT 预览提供中文排版检查与一键修复。预览里选中的文字可连同路径和行号发送到当前任务；视频会自动加载同名字幕，字幕叠加在画面上、列表可点击跳转，当前时间点也能发送给任务。
- **区域截图与长截图**：侧栏底栏「截图」可在 OneAI 窗口内框选区域，复制、另存为 PNG，或直接发送到当前任务及其他运行中的任务；长截图时滚动鼠标滚轮，自动拼接成一张长图。
- **任意 CLI**：按 `PATH` 自动检测已安装的 CLI，其他命令可添加为自定义 CLI。
- **外观与氛围**：macOS Liquid Glass 液态玻璃界面，提供三档玻璃材质、16 个主题（浅色、深色、护眼与编辑器配色）、6 套内置 macOS 风格壁纸 / 自定义本地背景，以及可独立开关的工作区雨雪氛围效果。
- **简体中文、繁体中文与英文**，以及支持一键安装常用 CLI 的简短首次引导。

每项功能的详细行为见 [docs/features.zh-CN.md](docs/features.zh-CN.md)。

## 支持的 CLI

OneAI 支持 9 款 CLI。启动时按你的 `PATH` 查找它们的命令，只提供找到的 CLI。清单在 [`src/main/known-clis.json`](src/main/known-clis.json)，「设置 → CLI 更新」列出本机已安装的那些。

Antigravity、Claude Code、Codex、Grok Build、Kimi Code、MiniMax Code、OpenCode、Qoder、ZCode。

不在清单里的 CLI，可在「设置 → CLI 更新」填写名称和启动命令添加。所有 CLI 都在普通终端里运行，额外功能取决于各 CLI 的本机会话格式：

| | 额度 | 任务摘要 | 历史会话 | 用量统计 | 多账号 |
| --- | :---: | :---: | :---: | :---: | :---: |
| Codex | 支持 | 支持 | 支持 | 支持 | 支持 |
| Claude Code | 支持 | 支持 | 支持 | 支持 | 支持 |
| Kimi Code | 支持 | 支持 | 支持 | 暂不支持 | 支持 |
| Antigravity | 支持 | | 支持 | 支持 | 仅切换 |
| Grok Build | | | | | 支持 |
| MiniMax Code | | | | | |
| OpenCode | | | 支持 | | |
| Qoder | | | | | |
| ZCode | | | | | |
| 自定义 CLI | | | | | |

包装 Claude Code、Codex 或 Kimi Code 的自定义 CLI，可设置「会话格式」来显示任务摘要和状态栏里默认账号的额度。

## 安装

OneAI 目前只支持 **Windows 10 / 11（x64）**，因为依赖 Windows ConPTY 接口。各 AI CLI 本身不随 OneAI 分发：请自行安装需要的 CLI，并确认它们的命令在 `PATH` 中。

- **安装包**：从[最新发布](https://github.com/Qingxuan365/oneAI/releases/latest)下载 `OneAI-Setup-<version>.exe` 并运行。
- **从源码构建**：见下文。

首次启动时，OneAI 会请你选择界面语言，再显示一段简短的引导。之后添加项目文件夹，点文件夹右侧的「+」选择 CLI 即可。

## 从源码构建

需要 Node.js 18 或更高版本。

```bash
npm install
npm run dev              # 开发模式启动工作台
npm run build            # 类型检查并构建
npm run build:win        # 安装版：release/OneAI-Setup-<version>.exe
npm run build:portable   # 便携版（可选）：release/OneAI-Portable-<version>.exe
```

旧产物被占用、无法覆盖时，可将新产物写入独立目录：

```bash
npm run build:win -- --config.directories.output=release/ui-polish
```

### 检查

```bash
npm run check:ui     # 在隐藏的 Electron 窗口里做界面回归检查（主题、布局、键盘、终端、设置、首次引导）
npm run check:main   # 主进程与共享核心逻辑单元测试（PTY、TOML、音乐、摘要、文件预览）
npm run check:i18n   # 每条界面文案都有英文译文
node scripts/check-ambient.mjs  # 雨雪共享时钟：失焦、可见性与减少动态效果
```

检查产物写入 `.tmp/ui-polish/`。

## 技术栈

Electron 31、React 18、TypeScript、Tailwind CSS、Lucide React、`@xterm/xterm`、`node-pty`、Vite 5 与 `vite-plugin-electron`。

## 隐私

OneAI 在本机运行，没有遥测。会话历史、摘要和用量均来自本机的 CLI 会话文件。OneAI 默认在启动时访问 GitHub Releases 检查更新，可在「设置 → 关于」关闭。查询 Kimi Code 额度时，OneAI 使用你的 Kimi Code 登录凭据请求 `api.kimi.com`。添加在线音乐后，OneAI 会连接相应的音频流或歌单进行播放。在终端内启动的各 CLI 会访问各自的服务。

## 参与贡献

欢迎提交 Issue 和 Pull Request。项目约定、目录结构和检查方式见 [AGENTS.md](AGENTS.md)。要点：commit 信息使用英文，所有界面文案都要经过 `t()` 并在 `src/shared/en.ts` 里登记英文，`npm run check:ui`、`npm run check:main` 与 `npm run check:i18n` 应通过。

## 贡献者

- [Claude](https://claude.com/claude-code)（Anthropic）-- AI 结对编程伙伴；项目中大量代码、测试和文档由 Claude Code 协助完成。
- [Codex](https://openai.com/codex)（OpenAI）-- AI 结对编程伙伴；同样参与了代码与文档的编写和审查。
- [Gemini](https://gemini.google.com)（Google）-- AI 结对编程伙伴；通过 Antigravity 参与了功能开发、性能优化、测试与文档编写。

## 许可证

[MIT](LICENSE)

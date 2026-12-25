import type { LucideIcon } from 'lucide-react';
import { Rocket, FolderTree, MonitorPlay, SquareTerminal, Gauge, Users, LayoutDashboard, History, FileSearch, FileText, GitBranch, Scissors, Blocks, Palette, Bell, Info } from 'lucide-react';
import { T } from './i18n';

/** 设置 → 说明：按章节介绍全部功能。文案用 T() 登记，渲染时经 t() 只显示当前界面语言 */
export interface GuideItem {
  title: string;
  desc: string;
  /** 入口位置，没有固定入口时省略 */
  where?: string;
}

export interface GuideChapter {
  id: string;
  title: string;
  icon: LucideIcon;
  items: GuideItem[];
}

export const GUIDE_CHAPTERS: GuideChapter[] = [
  {
    id: 'guide-1',
    title: T('快速上手'),
    icon: Rocket,
    items: [
      { title: T('学习统计'), desc: T('在数据面板的学习统计页手动记录日期、内容和时长，设置每日分钟目标，查看近 7 天或 30 天趋势，并编辑已有记录。数据仅保存在本机。') },
      { title: T('一个窗口管多个 AI CLI'), desc: T('OneAI 把 Claude Code、Codex、Kimi Code、Antigravity 等命令行工具放进同一个侧栏，每个任务是一个真实终端，切换任务时其他终端继续在后台运行。') },
      { title: T('首次引导'), desc: T('第一次启动时选择界面语言，查看本机检测到的 CLI 与默认文件夹；缺少常用 CLI 时可以一键安装（缺 Git 或 Node.js 会先装好）。') },
      { title: T('开始第一个任务'), desc: T('在侧栏「新建项目」打开或创建一个文件夹，再点文件夹右侧的「+」选择 CLI，即可在该目录启动任务；主页也列出各 CLI 的新建按钮与最近会话。'), where: T('侧栏 → 新建项目 / 主页') },
    ],
  },
  {
    id: 'guide-2',
    title: T('项目与任务'),
    icon: FolderTree,
    items: [
      { title: T('项目卡片'), desc: T('每个项目是一张卡片：名称、Git 分支，以及任务数、运行中、启动失败和待查看的数量。拖动左侧手柄排序，图钉可置顶，「全部展开 / 折叠」在「项目」标题右侧。'), where: T('侧栏 → 项目') },
      { title: T('项目类型'), desc: T('新建项目可选编程、视频创作或写作，主页也提供三张入口卡片；视频与写作自带起始文件与目录（视频可选运行 Remotion 脚手架），并在侧栏和「继续上次」显示标记；未手动设置时会自动识别 Remotion 项目，右键文件夹可随时切换类型。'), where: T('主页 / 侧栏 → 新建项目 / 文件夹右键') },
      { title: T('任务行'), desc: T('每个任务显示 CLI 图标、名称和状态灯；第二行是会话里最近一条消息与当前模型，第三行是工作树改动量、运行耗时和估算花费。') },
      { title: T('任务状态'), desc: T('启动中、运行中（绿色空心圆和流光）、空闲、等待输入（绿色实心圆）、已停止与启动失败。后台任务完成一轮后标记「待查看」，并可播放提示音。') },
      { title: T('新建、重命名与关闭'), desc: T('「+」打开 CLI 轮盘快速新建；Ctrl + Shift + T 沿用当前 CLI 新建，Ctrl + Shift + N 可自定义名称、命令与目录。F2 或双击重命名，中键或 Ctrl + Shift + W 关闭。') },
      { title: T('右键菜单'), desc: T('任务右键可一键审核（让另一个 AI 审查当前改动，子菜单底部的「自定义审核」可选审核范围与补充重点）、一键交接（把上下文交给另一个 CLI 继续）、打开历史会话、重启、复制目录或会话 ID，或在资源管理器中打开。') },
    ],
  },
  {
    id: 'guide-3',
    title: T('运行中与待我处理'),
    icon: MonitorPlay,
    items: [
      { title: T('运行中总览'), desc: T('右侧一行两张卡片列出所有存活的终端，带实时屏幕画面、项目与分支、最近消息和模型；点卡片直接进入该终端，Esc 返回。'), where: T('侧栏 → 运行中') },
      { title: T('待我处理'), desc: T('集中列出待查看和等待输入的任务，以及已经等了多久，点一下就能回去处理。'), where: T('侧栏 → 待我处理') },
    ],
  },
  {
    id: 'guide-4',
    title: T('终端'),
    icon: SquareTerminal,
    items: [
      { title: T('分屏与协作'), desc: T('每个窗格需要一个独立任务。点击窗格切换输入目标。'), where: T('顶栏') },
      { title: T('协作流程'), desc: T('勾选前置步骤可传递确认后的结果。无依赖的步骤可在不同任务中并行。'), where: T('分屏与协作') },
      { title: T('Git 管理'), desc: T('审核与交接会在所选任务目录新建会话。加入流程只生成草稿，可另选接收任务。'), where: T('分屏与协作') },
      { title: T('保活终端'), desc: T('切换任务、文件夹或打开数据面板时终端不会结束；关闭窗口时可隐藏到托盘，后台任务继续运行。') },
      { title: T('搜索、清屏与导出'), desc: T('Ctrl + Shift + F 搜索终端内容，Ctrl + Shift + K 清屏；顶栏可复制或保存终端日志，滚动时有「回到顶部 / 底部」按钮。'), where: T('顶栏') },
      { title: T('链接、路径与粘贴'), desc: T('按住 Ctrl 单击终端里的网址或文件路径即可打开或预览；可直接粘贴截图和复制的文件，拖入文件会插入其路径。') },
      { title: T('字号与样式'), desc: T('Ctrl + + / - / 0 调整字号；在「设置 → 终端」可改行高、光标样式、平滑滚动和链接点击方式。'), where: T('设置 → 终端') },
    ],
  },
  {
    id: 'guide-5',
    title: T('状态栏与额度'),
    icon: Gauge,
    items: [
      { title: T('两行状态栏'), desc: T('上行是任务状态、5 小时与每周剩余额度、上下文占用、模型和时钟；下行是会话 Tokens、缓存命中、费用以及 CPU、GPU、内存和网速。') },
      { title: T('切换模型'), desc: T('支持的 CLI 可点状态栏里的模型名，在输入框为空时打开该 CLI 自带的模型选择器。') },
      { title: T('额度用尽接力'), desc: T('某个账号额度用尽时，可一键换成同一 CLI 里剩余额度最多的账号继续，并带上当前进度。') },
    ],
  },
  {
    id: 'guide-6',
    title: T('多账号'),
    icon: Users,
    items: [
      { title: T('并行多个账号'), desc: T('Codex、Claude Code、Kimi Code 和 Grok Build 可以同时使用多个账号。添加账号会自动建立独立配置目录并打开浏览器登录，额度与模型按账号分别显示。'), where: T('设置 → 账号') },
      { title: T('凭据隔离'), desc: T('每个账号的登录凭据保存在自己的目录里，OneAI 不读取、不复制凭据；账号被删除后其任务不会改用默认账号启动。') },
    ],
  },
  {
    id: 'guide-7',
    title: T('数据面板与用量'),
    icon: LayoutDashboard,
    items: [
      { title: T('数据面板'), desc: T('多时间范围的 KPI、近 12 个月活跃热力图、Token / 费用 / 会话趋势、Top 5、Token 构成、各账号实时额度与模型明细，可按 Agent、项目和账号筛选。'), where: T('侧栏 → 数据面板（Ctrl + Shift + D）') },
      { title: T('本周用量'), desc: T('按 CLI、账号和模型分组的本周用量表，以及近 26 周每日请求数方块图。所有数据都来自本机会话记录。'), where: T('Ctrl + Shift + U') },
    ],
  },
  {
    id: 'guide-8',
    title: T('历史会话'),
    icon: History,
    items: [
      { title: T('浏览与恢复'), desc: T('读取 Claude Code、Codex、Kimi Code、Antigravity 和 OpenCode 的本机历史会话，按日期分段，可按 CLI 和当前项目筛选、多关键词搜索，回车即恢复。'), where: T('侧栏 → 历史（Ctrl + Shift + H）') },
      { title: T('项目历史会话'), desc: T('三栏视图中，点击右侧终端标题栏的「历史」即可查看和恢复当前项目的会话。') },
    ],
  },
  {
    id: 'guide-9',
    title: T('目录树与文件预览'),
    icon: FileSearch,
    items: [
      { title: T('项目目录树'), desc: T('浏览、筛选和全项目搜索文件名，查看 Git 变更标记，把相对路径插入终端；可以最大化成文件工作区。'), where: T('顶栏右侧（Ctrl + Shift + E）') },
      { title: T('三栏工作区与 CLI 面板'), desc: T('打开目录树三栏视图时，左侧看目录、中间预览或编辑文件、右侧停靠当前 CLI 终端面板；可在「设置 → 终端」设置默认收起或展开。'), where: T('目录树视图右侧') },
      { title: T('当前打开文件联动'), desc: T('预览文件时，CLI 面板会同步展示当前打开文件胶囊并支持回车自动附带或 MCP 主动读取文件内容；点击预览顶栏文件名、当前文件胶囊或终端里的文件链接可直接定位到文件树。'), where: T('预览顶栏 / CLI 面板') },
      { title: T('文件预览'), desc: T('预览代码（语法高亮、缩略图、跳转定义）、Markdown、HTML、CSV、图片、音视频、PDF、Excel、PPT、Word 和压缩包；预览不了的文件会推荐合适的软件打开。') },
      { title: T('Markdown 代码块'), desc: T('单行代码可直接复制，多行代码显示语言、行数和行号。点击「换行」可单独切换该代码块的自动换行。') },
      { title: T('编辑文件源码'), desc: T('点击铅笔即可编辑 HTML、代码、Markdown 等 UTF-8 文本文件（最多 1 MB）。保存时会检查文件是否被其他程序改过。') },
    ],
  },
  {
    id: 'guide-10',
    title: T('文字与视频处理'),
    icon: FileText,
    items: [
      { title: T('创作工作区'), desc: T('打开视频或写作项目的目录树，点击顶部入口查看分镜稿、剪辑简报、选题本或浏览草稿、定稿、素材与输出目录。仅显示项目根目录中已有的对应项。打开文件后可用「专注预览」隐藏文件树，右侧终端可单独折叠。') },
      { title: T('分镜管理'), desc: T('在视频工作区按镜头记录画面、时长、旁白和素材路径，用箭头排序。保存后按项目存于本机，不改动分镜文件。') },
      { title: T('选题看板'), desc: T('在写作工作区新增选题，填写稿件路径，修改进度后保存，可从灵感收集跟踪到发布。') },
      { title: T('创作任务'), desc: T('在视频或写作工作区登记待办，选择进度并保存，在本机按项目查看完成数量。') },
      { title: T('提示词模板库'), desc: T('保存跨项目模板，用双花括号标记变量。支持单条或按行批量填写变量后预览并填入当前终端，确认后自行发送。') },
      { title: T('选区 AI 改写'), desc: T('编辑写作项目的 Markdown 时选中文字，选择改写方式，填入终端并手动发送。粘贴回复后逐段接受，保存稿件才会写入文件。') },
      { title: T('审片时间轴'), desc: T('在视频项目打开成片，展开时间轴查看缩略图、字幕位置和批注。可读取短片波形，设置入点和出点后循环播放或添加区间批注。清除区间后恢复单点批注。') },
      { title: T('逐帧审片'), desc: T('上一帧和下一帧按固定帧率定位，未识别时请填写 FPS。可变帧率视频的帧号仅供参考。') },
      { title: T('公众号排版与手机预览'), desc: T('在写作项目的 Markdown 工具栏打开手机预览，调整字体、间距和配色。设置保存在本机并应用于富文本复制与 HTML 导出。') },
      { title: T('专注写作'), desc: T('打开专注写作查看实时字数和预计阅读时长。退出后保留编辑草稿，点击保存文件才写入磁盘。') },
      { title: T('发送选中内容到任务'), desc: T('在预览里选中一段文字，点「发送到任务」，带「路径:行号」的引用会插入当前任务的输入框。') },
      { title: T('字幕与视频时间点'), desc: T('视频会自动加载同名的 SRT、VTT 或 ASS 字幕，下方列出字幕并高亮当前句，点击即跳转；「发送时间点」把当前时间和字幕发给任务。') },
      { title: T('批注'), desc: T('写作项目中选中文字即可批注。视频项目中可在播放器获得焦点时按 Ctrl+Shift+M 打点。保存批注后可确认目标和提示词，并在「批注投递」查看进度和复核结果。') },
      { title: T('项目脚本'), desc: T('有可用脚本的项目会在侧栏图钉右边显示入口，脚本在项目目录的新系统终端中运行。Remotion 项目还可打开 Studio、渲染合成和导出静帧。') },
      { title: T('成片库'), desc: T('在视频项目的顶栏打开成片库，查看新产物、直接打点批注，也可将静帧或历史视频左右同步对照。') },
      { title: T('稿件改动对比'), desc: T('发送写作批注时会保存改前快照。点稿件预览中的对比按钮查看逐字或逐词改动。') },
      { title: T('编辑字幕'), desc: T('在字幕列表打开编辑器，修改字幕正文与中文排版。时间轴和样式会随原文件保留。') },
      { title: T('素材网格'), desc: T('右键视频项目中的图片目录打开素材网格，可浏览缩略图并将多张图片路径一起插入任务。') },
      { title: T('并排编辑'), desc: T('写作项目可并排编辑 Markdown 并同步滚动，支持切换排版样式复制富文本（内联本地配图）、导出 HTML 及未核实信源提醒。') },
      { title: T('中文排版检查'), desc: T('编辑 Markdown 或 TXT 时检查中英文间距、全角标点和破折号等问题，可逐条定位，也可一键全部修复；代码、链接和网址不会被改动。') },
    ],
  },
  {
    id: 'guide-11',
    title: T('Git 与工作树'),
    icon: GitBranch,
    items: [
      { title: T('提交历史'), desc: T('在文件工作区的 Git 页签浏览变更和提交历史，选中差异可引用到任务终端。'), where: T('目录树') },
      { title: T('分支与提交'), desc: T('项目卡片显示当前分支。目录树里可以切换本地分支、勾选文件提交和查看合并冲突。单文件文本差异默认并排显示，左侧为修改前，右侧为修改后。'), where: T('目录树') },
      { title: T('独立工作树'), desc: T('新建任务时可选择在独立的 Git 工作树和分支里运行，多个 Agent 同时改一个仓库互不覆盖；完成后在任务右键合并回原分支或丢弃。'), where: T('新建任务弹窗') },
    ],
  },
  {
    id: 'guide-12',
    title: T('截图'),
    icon: Scissors,
    items: [
      { title: T('区域截图与长截图'), desc: T('在 OneAI 窗口内框选区域，复制、另存为 PNG，或直接发送到当前任务及其他运行中的任务；长截图时滚动鼠标滚轮自动拼接。'), where: T('侧栏底栏 → 截图') },
    ],
  },
  {
    id: 'guide-13',
    title: T('CLI 管理'),
    icon: Blocks,
    items: [
      { title: T('自动检测与安装'), desc: T('按 PATH 自动检测本机已安装的 CLI，只显示找到的；常用 CLI 可用官方脚本一键安装。'), where: T('设置 → CLI 更新') },
      { title: T('CLI 更新'), desc: T('查看本机已安装的 CLI，检查新版本，并在新终端任务中更新。'), where: T('设置 → CLI 更新') },
      { title: T('自定义 CLI'), desc: T('任何命令都可以添加为自定义 CLI，作为任务启动；设置「会话格式」后还能显示消息摘要和额度。'), where: T('设置 → CLI 更新') },
    ],
  },
  {
    id: 'guide-14',
    title: T('外观与氛围'),
    icon: Palette,
    items: [
      { title: T('主题与玻璃材质'), desc: T('macOS 液态玻璃风格界面，三档玻璃材质，浅色、深色、护眼与编辑器配色等多种主题，可调界面缩放。'), where: T('设置 → 外观') },
      { title: T('壁纸与氛围'), desc: T('可调整壁纸的可见度和模糊度，也可从春雨、夏萤、秋枫、冬雪中选择一种氛围并调节强度。'), where: T('设置 → 外观') },
    ],
  },
  {
    id: 'guide-15',
    title: T('提醒与音乐'),
    icon: Bell,
    items: [
      { title: T('提示音与休息提醒'), desc: T('任务完成时播放提示音（可只提示后台任务）；连续工作较久时用离线语音提醒休息。'), where: T('设置 → 提醒') },
      { title: T('工作时段与问候语'), desc: T('设置工作时间段后，侧栏顶部按早、中、下午、晚显示不同的问候语，内容可以自定义。'), where: T('设置 → 时间') },
      { title: T('音乐播放器'), desc: T('播放本地音乐目录或自己添加的在线音乐与歌单，迷你播放器在侧栏底部。'), where: T('设置 → 提醒') },
    ],
  },
  {
    id: 'guide-16',
    title: T('更新、语言与排障'),
    icon: Info,
    items: [
      { title: T('软件更新'), desc: T('从 GitHub Releases 检查新版本，应用内下载后重启即可安装；也可以关闭启动时的自动检查。'), where: T('设置 → 关于') },
      { title: T('界面语言'), desc: T('支持简体中文、繁体中文和英文，切换后立即生效，无需重启。'), where: T('设置 → 外观') },
      { title: T('卡顿诊断'), desc: T('界面或主进程卡顿时会自动记录诊断日志和性能采样，方便反馈问题时附上。') },
    ],
  },
];

/** 按关键词过滤（不区分大小写，空格分隔的多个词须全部命中标题、说明或入口）；translate 传入当前语言的 t() */
export function filterGuide(chapters: GuideChapter[], query: string, translate: (s: string) => string): GuideChapter[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return chapters;
  const hit = (item: GuideItem, chapterTitle: string) => {
    const text = [chapterTitle, item.title, item.desc, item.where ?? ''].map(translate).join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  };
  return chapters
    .map((chapter) => ({ ...chapter, items: chapter.items.filter((item) => hit(item, chapter.title)) }))
    .filter((chapter) => chapter.items.length > 0);
}

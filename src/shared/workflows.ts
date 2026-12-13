/**
 * 项目类型（工作流）：编程、视频创作、写作。
 * 只放类型、模板与纯函数，主进程（新建项目、类型识别）与渲染进程（弹窗、侧栏标记）共用。
 */

import type { Language } from './i18n';

export type ProjectWorkflow = 'code' | 'video' | 'writing';
export type VideoWorkflow = 'remotion' | 'openchatcut';
export type VideoAspectRatio = '16:9' | '9:16' | '3:4';
export type VideoFps = 30 | 60;

export const PROJECT_WORKFLOWS: readonly ProjectWorkflow[] = ['code', 'video', 'writing'];
export const VIDEO_ASPECT_RATIOS: readonly VideoAspectRatio[] = ['16:9', '9:16', '3:4'];
export const VIDEO_FPS_OPTIONS: readonly VideoFps[] = [30, 60];

export const VIDEO_ASPECT_SPECS: Record<VideoAspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '3:4': { width: 1080, height: 1440 },
};

export function isProjectWorkflow(value: unknown): value is ProjectWorkflow {
  return typeof value === 'string' && (PROJECT_WORKFLOWS as readonly string[]).includes(value);
}

export function isVideoAspectRatio(value: unknown): value is VideoAspectRatio {
  return typeof value === 'string' && (VIDEO_ASPECT_RATIOS as readonly string[]).includes(value);
}

export function isVideoFps(value: unknown): value is VideoFps {
  return typeof value === 'number' && (VIDEO_FPS_OPTIONS as readonly number[]).includes(value);
}

export function formatVideoSpec(aspectRatio?: VideoAspectRatio, fps?: VideoFps): string {
  const parts: string[] = [];
  if (aspectRatio && isVideoAspectRatio(aspectRatio)) {
    const { width, height } = VIDEO_ASPECT_SPECS[aspectRatio];
    parts.push(`${aspectRatio} (${width}x${height})`);
  }
  if (fps && isVideoFps(fps)) {
    parts.push(`${fps} fps`);
  }
  return parts.join(' · ');
}

/** 文件夹实际生效的类型：手动设置优先，其次是自动识别（视频 / 写作目录特征），都没有时为编程项目 */
export function effectiveWorkflow(explicit: ProjectWorkflow | undefined, detected?: ProjectWorkflow | null): ProjectWorkflow {
  return explicit ?? detected ?? 'code';
}

/** 新建视频或写作项目完成后的第一现场入口文件；编程项目或脚手架模式返回 null */
export function workflowEntryFile(workflow: ProjectWorkflow | undefined, videoWorkflow?: VideoWorkflow): string | null {
  if (workflow === 'video') return videoWorkflow === 'openchatcut' ? 'edit-brief.md' : 'script.md';
  if (workflow === 'writing') return 'ideas.md';
  return null;
}

export interface WorkflowTemplateFile {
  file: string;
  content: (name: string) => string;
}

export interface WorkflowTemplate {
  /** 需要建立的空目录（相对项目根目录） */
  dirs: string[];
  /** 起始文件；包含 AGENTS.md 时替代通用的 AGENTS.md 起始文件 */
  files: WorkflowTemplateFile[];
}

export interface WorkflowTemplateOptions {
  language?: Language;
  aspectRatio?: VideoAspectRatio;
  fps?: VideoFps;
}

const lines = (...rows: string[]) => `${rows.join('\n')}\n`;

const OPENCHATCUT_LAUNCH_COMMAND = [
  "$candidates = @(",
  "  (Join-Path $env:LOCALAPPDATA 'Programs/OpenChatCut/OpenChatCut.exe'),",
  "  (Join-Path $env:ProgramFiles 'OpenChatCut/OpenChatCut.exe'),",
  "  (Join-Path $env:USERPROFILE 'scoop/apps/openchatcut/current/OpenChatCut.exe')",
  ");",
  "$found = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1;",
  "if (-not $found) { $cmd = Get-Command OpenChatCut.exe -ErrorAction SilentlyContinue; if ($cmd) { $found = $cmd.Source } }",
  "if ($found) { Start-Process -FilePath $found } else { Write-Error 'OpenChatCut.exe was not found in common Windows install locations or PATH.' }",
].join(' ');

function buildRemotionTemplate(options?: WorkflowTemplateOptions): WorkflowTemplate {
  const lang = options?.language ?? 'en';
  const spec = formatVideoSpec(options?.aspectRatio, options?.fps);
  if (lang === 'zh-CN') {
    return {
      dirs: ['assets', 'out'],
      files: [
        {
          file: 'AGENTS.md',
          content: (name) => lines(
            `# ${name}`, '',
            '写给参与本视频创作项目的 AI Agent 协作规范。', '',
            '## 目录约定', '',
            '- `script.md`：分镜脚本，每个镜头（Scene）独立一节。',
            '- `assets/`：图片、配音、实拍片段与字体等原始素材。',
            '- `out/`：渲染输出的成片与静帧；严禁手动直接改产物，需修改源码或分镜后重新渲染。', '',
            '## 制作流程', '',
            '1. 在 `script.md` 中明确目标画幅、帧率与各分镜时长、旁白和画面要点。',
            '2. 编写 Remotion 合成组件并在 Studio 中核对时间轴节奏与字幕安全区。',
            '3. 将成片 MP4 输出到 `out/`，在 OneAI 成片库与视频预览中按帧／时间点打点批注并迭代修改。', '',
            '## 常用命令', '',
            '<!-- 预览、渲染、配音与质检命令，例如 `npx remotion studio` 与 `npx remotion render <id> out/<id>.mp4`。 -->', '',
            '## 规格与风格', '',
            spec ? `- 目标画幅与帧率：${spec}` : '<!-- 画幅比例、分辨率、帧率、字体配色、字幕样式、节奏与配音规范。 -->', '',
            '## 审片约定', '',
            '- 审片批注会附带时间点、帧号或字幕片段；修改前先定位对应的 Sequence 与组件，不要盲改无关镜头。',
          ),
        },
        {
          file: 'script.md',
          content: (name) => lines(
            `# ${name}：分镜脚本`, '',
            ...(spec ? [`> 目标规格：${spec}`, ''] : []),
            '## 镜头 1', '',
            '- 时长：',
            '- 旁白：',
            '- 屏幕字幕／花字：',
            '- 画面与动效：',
          ),
        },
      ],
    };
  }
  if (lang === 'zh-TW') {
    return {
      dirs: ['assets', 'out'],
      files: [
        {
          file: 'AGENTS.md',
          content: (name) => lines(
            `# ${name}`, '',
            '寫給參與本影片創作專案的 AI Agent 協作規範。', '',
            '## 目錄約定', '',
            '- `script.md`：分鏡腳本，每個鏡頭（Scene）獨立一節。',
            '- `assets/`：圖片、配音、實拍片段與字體等原始素材。',
            '- `out/`：輸出成片與靜幀；請勿手動修改產物，應修改原始碼或分鏡後重新渲染。', '',
            '## 製作流程', '',
            '1. 在 `script.md` 中明確目標畫幅、幀率與各分鏡時長、旁白和畫面重點。',
            '2. 編寫 Remotion 合成元件並在 Studio 中核對時間軸節奏與字幕安全區。',
            '3. 將成片 MP4 輸出至 `out/`，在 OneAI 成片庫與影片預覽中按幀／時間點打點批註並迭代修改。', '',
            '## 常用命令', '',
            '<!-- 預覽、渲染、配音與質檢命令，例如 `npx remotion studio` 與 `npx remotion render <id> out/<id>.mp4`。 -->', '',
            '## 規格與風格', '',
            spec ? `- 目標畫幅與幀率：${spec}` : '<!-- 畫幅比例、解析度、幀率、字體配色、字幕樣式、節奏與配音規範。 -->', '',
            '## 審片約定', '',
            '- 審片批註會附帶時間點、幀號或字幕片段；修改前先定位對應的 Sequence 與元件，不要盲改無關鏡頭。',
          ),
        },
        {
          file: 'script.md',
          content: (name) => lines(
            `# ${name}：分鏡腳本`, '',
            ...(spec ? [`> 目標規格：${spec}`, ''] : []),
            '## 鏡頭 1', '',
            '- 時長：',
            '- 旁白：',
            '- 畫面字幕：',
            '- 畫面與動效：',
          ),
        },
      ],
    };
  }
  return {
    dirs: ['assets', 'out'],
    files: [
      {
        file: 'AGENTS.md',
        content: (name) => lines(
          `# ${name}`, '',
          'Instructions for AI agents working on this video project.', '',
          '## Layout', '',
          '- `script.md`: the storyboard, one section per scene.',
          '- `assets/`: source media such as images, audio, footage and fonts.',
          '- `out/`: rendered videos and stills. Never edit files here by hand; change the source and render again.', '',
          '## Workflow', '',
          '1. Record the target aspect ratio, frame rate and scene timings in `script.md`.',
          '2. Build the Remotion compositions and check scene timing in Studio.',
          '3. Render a versioned MP4 to `out/`. Review the render in OneAI and use timestamps or frame numbers to locate revisions.', '',
          '## Commands', '',
          '<!-- Preview, render, voice-over and QA commands, e.g. `npx remotion studio` and `npx remotion render <id> out/<id>.mp4`. -->', '',
          '## Style', '',
          spec ? `- Target format: ${spec}` : '<!-- Aspect ratio, resolution and fps, fonts, colors, subtitle style, pacing and voice-over rules. -->', '',
          '## Review notes', '',
          '- Feedback refers to a composition, a frame number or a timestamp. Locate the matching sequence and component before changing code.',
        ),
      },
      {
        file: 'script.md',
        content: (name) => lines(
          `# ${name}: script`, '',
          ...(spec ? [`> Target format: ${spec}`, ''] : []),
          '## Scene 1', '',
          '- Duration:',
          '- Narration:',
          '- On screen text:',
          '- Visuals:',
        ),
      },
    ],
  };
}

function buildWritingTemplate(options?: WorkflowTemplateOptions): WorkflowTemplate {
  const lang = options?.language ?? 'en';
  if (lang === 'zh-CN') {
    return {
      dirs: ['drafts', 'final', 'assets'],
      files: [
        {
          file: 'AGENTS.md',
          content: (name) => lines(
            `# ${name}`, '',
            '写给参与本写作项目的 AI Agent 协作规范。', '',
            '## 目录约定', '',
            '- `ideas.md`：选题灵感、切入角度与原始素材笔记。',
            '- `drafts/`：撰写与改稿中的草稿，每篇一个 Markdown 文件。',
            '- `final/`：审核定稿、可随时发布的终版稿件。',
            '- `assets/`：文中引用的配图与图表素材。', '',
            '## 写作纪律', '',
            '- 延续作者原有的语气、视角与立场；严禁编造事实、引语或第一人称个人经历。',
            '- 尚待核实出处的事实或数据统一标为 `[source?]`，核实后方可移除。',
            '- 收到改稿批注时只改动涉及的段落，并在回复中列出核心修改点。', '',
            '## 风格与平台', '',
            '<!-- 目标读者、行文语气、篇幅字数、结构偏好、中文排版规范与目标发布平台（如公众号）。 -->',
          ),
        },
        {
          file: 'ideas.md',
          content: (name) => lines(`# ${name}：选题与灵感`, '', '- '),
        },
      ],
    };
  }
  if (lang === 'zh-TW') {
    return {
      dirs: ['drafts', 'final', 'assets'],
      files: [
        {
          file: 'AGENTS.md',
          content: (name) => lines(
            `# ${name}`, '',
            '寫給參與本寫作專案的 AI Agent 協作規範。', '',
            '## 目錄約定', '',
            '- `ideas.md`：選題靈感、切入角度與原始素材筆記。',
            '- `drafts/`：撰寫與改稿中的草稿，每篇一個 Markdown 檔案。',
            '- `final/`：審核定稿、可隨時發布的終版稿件。',
            '- `assets/`：文中引用的配圖與圖表素材。', '',
            '## 寫作紀律', '',
            '- 延續作者原有的語氣、視角與立場；嚴禁編造事實、引語或第一人稱個人經歷。',
            '- 尚待核實出處的事實或數據統一標為 `[source?]`，核實後方可移除。',
            '- 收到改稿批註時只改動涉及的段落，並在回覆中列出核心修改點。', '',
            '## 風格與平台', '',
            '<!-- 目標讀者、行文語氣、篇幅字數、結構偏好、中文排版規範與目標發布平台。 -->',
          ),
        },
        {
          file: 'ideas.md',
          content: (name) => lines(`# ${name}：選題與靈感`, '', '- '),
        },
      ],
    };
  }
  return {
    dirs: ['drafts', 'final', 'assets'],
    files: [
      {
        file: 'AGENTS.md',
        content: (name) => lines(
          `# ${name}`, '',
          'Instructions for AI agents helping with this writing project.', '',
          '## Layout', '',
          '- `ideas.md`: topics, angles and raw notes.',
          '- `drafts/`: work in progress, one Markdown file per piece.',
          '- `final/`: approved versions ready to publish.',
          '- `assets/`: images and other media used in the pieces.', '',
          '## Rules', '',
          '- Keep the author\'s voice and stance. Do not invent facts, quotes or personal experiences.',
          '- Mark claims that still need a source with `[source?]` until they are verified.',
          '- When revising, change only what was asked and list the edits afterwards.', '',
          '## Style', '',
          '<!-- Audience, tone, length, structure, typography and the publishing platform. -->',
        ),
      },
      {
        file: 'ideas.md',
        content: () => lines('# Ideas', '', '- '),
      },
    ],
  };
}

function buildOpenChatCutTemplate(options?: WorkflowTemplateOptions): WorkflowTemplate {
  const lang = options?.language ?? 'en';
  const spec = formatVideoSpec(options?.aspectRatio, options?.fps);
  const manifest: WorkflowTemplateFile = {
    file: 'oneai.json',
    content: () => JSON.stringify({ actions: [{ label: 'OpenChatCut', command: OPENCHATCUT_LAUNCH_COMMAND }] }, null, 2) + '\n',
  };
  if (lang === 'zh-CN') {
    return {
      dirs: ['assets', 'out'],
      files: [
        {
          file: 'AGENTS.md',
          content: (name) => lines(
            `# ${name}`, '',
            '剪辑前请先阅读 `edit-brief.md`；将 `assets/` 或简报中列出的文件作为只读源素材使用。', '',
            '1. 通过 OneAI「项目脚本 → OpenChatCut」启动本地编辑器，按 OpenChatCut「设置 → MCP」中的地址与凭据连接（默认端口 5199），调用 `openchatcut_status` 和 `list_projects` 确认连接并定位项目。',
            '2. 在编辑器中打开目标项目，调用 `target_project`、加载对应剪辑技能，并以手动模式执行 `begin_edit_session`；用会话 ID 配合 `read_project` 检查时间线、用 `import_assets` 导入本地素材。',
            '3. 在草稿会话中完成粗剪，核对时长、切点、音频与字幕要求，通过 `review_edit_session` 提交并在确认后检查状态变为 `applied`。',
            '4. 从 OpenChatCut 导出带版本号的 MP4 到 `out/`，在 OneAI 成片库中复核并记录带时间点的下一轮修改意见。', '',
            'OpenChatCut 配置与剪辑参考：https://github.com/0xsline/OpenChatCut/tree/v0.2.17/skills/openchatcut',
          ),
        },
        {
          file: 'edit-brief.md',
          content: (name) => lines(
            `# ${name}：剪辑简报`, '',
            '- OpenChatCut 项目名称或 ID：',
            `- 目标平台、画幅与时长：${spec ? ` ${spec}` : ''}`,
            '- 源素材文件与有效时间段：',
            '- 叙事顺序与必留高光片段：',
            '- 剪辑节奏、字幕与配乐要求：',
            '- 输出文件名：',
          ),
        },
        manifest,
      ],
    };
  }
  if (lang === 'zh-TW') {
    return {
      dirs: ['assets', 'out'],
      files: [
        {
          file: 'AGENTS.md',
          content: (name) => lines(
            `# ${name}`, '',
            '剪輯前請先閱讀 `edit-brief.md`；將 `assets/` 或簡報中列出的檔案作為唯讀來源素材使用。', '',
            '1. 透過 OneAI「專案腳本 → OpenChatCut」啟動本機編輯器，按 OpenChatCut「設定 → MCP」中的位址與憑據連線（預設連接埠 5199），呼叫 `openchatcut_status` 和 `list_projects` 確認連線並定位專案。',
            '2. 在編輯器中打開目標專案，呼叫 `target_project`、載入對應剪輯技能，並以手動模式執行 `begin_edit_session`；用工作階段 ID 配合 `read_project` 檢查時間軸、用 `import_assets` 匯入本機素材。',
            '3. 在草稿工作階段中完成粗剪，核對時長、切點、音訊與字幕要求，透過 `review_edit_session` 提交並在確認後檢查狀態變為 `applied`。',
            '4. 從 OpenChatCut 匯出帶版本號的 MP4 至 `out/`，在 OneAI 成片庫中覆核並記錄帶時間點的下一輪修改意見。', '',
            'OpenChatCut 設定與剪輯參考：https://github.com/0xsline/OpenChatCut/tree/v0.2.17/skills/openchatcut',
          ),
        },
        {
          file: 'edit-brief.md',
          content: (name) => lines(
            `# ${name}：剪輯簡報`, '',
            '- OpenChatCut 專案名稱或 ID：',
            `- 目標平台、畫幅與時長：${spec ? ` ${spec}` : ''}`,
            '- 來源素材檔案與有效時間段：',
            '- 敘事順序與必留高光片段：',
            '- 剪輯節奏、字幕與配樂要求：',
            '- 輸出檔名：',
          ),
        },
        manifest,
      ],
    };
  }
  return {
    dirs: ['assets', 'out'],
    files: [
      {
        file: 'AGENTS.md',
        content: (name) => lines(
          `# ${name}`, '',
          'Read `edit-brief.md` before editing. Use the listed files in `assets/` or the paths named in the brief as read-only sources.', '',
          '1. Start the local editor with the OpenChatCut action in OneAI Project scripts. Connect your Agent using the URL and credentials from OpenChatCut Settings → MCP. The default port is 5199. Run `openchatcut_status` and `list_projects` to verify the connection and identify the project.',
          '2. Open the intended project in the editor. Call `target_project`, load the relevant editing skill from the tool catalog, then call `begin_edit_session` in manual mode. Use the session ID with `read_project` to inspect the timeline and `import_assets` to import the selected local files.',
          '3. Assemble the cut in the draft session. Check durations, cuts, audio and any requested captions. Submit with `review_edit_session` and verify the status is `applied` after approval.',
          '4. Export a versioned MP4 from the OpenChatCut editor to `out/`. Review in OneAI and write down time-coded changes for the next cut.', '',
          'OpenChatCut setup and editing reference: https://github.com/0xsline/OpenChatCut/tree/v0.2.17/skills/openchatcut',
        ),
      },
      {
        file: 'edit-brief.md',
        content: (name) => lines(
          `# ${name}: edit brief`, '',
          '- OpenChatCut project name or ID:',
          `- Target platform, aspect ratio and duration:${spec ? ` ${spec}` : ''}`,
          '- Source files and relevant time ranges:',
          '- Story order and must-keep moments:',
          '- Cut, caption and audio requirements:',
          '- Output filename:',
        ),
      },
      manifest,
    ],
  };
}

/** 视频与写作项目的默认英文起始模板：中性占位内容，不预设个人风格 */
export const WORKFLOW_TEMPLATES: Record<Exclude<ProjectWorkflow, 'code'>, WorkflowTemplate> = {
  video: buildRemotionTemplate(),
  writing: buildWritingTemplate(),
};

export function workflowTemplate(
  workflow: ProjectWorkflow | undefined,
  videoWorkflow?: VideoWorkflow,
  options?: WorkflowTemplateOptions,
): WorkflowTemplate | null {
  if (workflow === 'video') {
    return videoWorkflow === 'openchatcut' ? buildOpenChatCutTemplate(options) : buildRemotionTemplate(options);
  }
  if (workflow === 'writing') return buildWritingTemplate(options);
  return null;
}

/** 在新建项目目录里交给终端运行的 Remotion 脚手架命令（需要联网，由用户在终端里完成交互） */
export const REMOTION_SCAFFOLD_COMMAND = 'npx create-video@latest .';

/** create-video 用文件夹名作为项目名，只接受这些字符（与其 validateName 一致） */
export function isRemotionProjectName(name: string): boolean {
  return /^[a-z0-9@.\-_]+$/i.test(name.trim());
}

const REMOTION_PACKAGES = ['remotion', '@remotion/cli'];

/** 根据 package.json 文本判断是否 Remotion 项目；解析失败或格式不符时为 false */
export function hasRemotionDependency(packageJsonText: string): boolean {
  let pkg: unknown;
  try {
    pkg = JSON.parse(packageJsonText);
  } catch {
    return false;
  }
  if (!pkg || typeof pkg !== 'object') return false;
  return ['dependencies', 'devDependencies'].some((field) => {
    const deps = (pkg as Record<string, unknown>)[field];
    return Boolean(deps && typeof deps === 'object' && REMOTION_PACKAGES.some((name) => Object.prototype.hasOwnProperty.call(deps, name)));
  });
}

/** 根据 oneai.json 文本判断是否为包含 OpenChatCut 动作的剪辑项目 */
export function hasOpenChatCutAction(manifestText: string): boolean {
  let manifest: unknown;
  try {
    manifest = JSON.parse(manifestText);
  } catch {
    return false;
  }
  if (!manifest || typeof manifest !== 'object') return false;
  const actions = (manifest as { actions?: unknown }).actions;
  if (!Array.isArray(actions)) return false;
  return actions.some((item) => {
    if (!item || typeof item !== 'object') return false;
    const { label, command } = item as { label?: unknown; command?: unknown };
    return (typeof label === 'string' && /openchatcut/i.test(label))
      || (typeof command === 'string' && /openchatcut\.exe/i.test(command));
  });
}

/**
 * 项目类型（工作流）：编程、视频创作、写作。
 * 只放类型、模板与纯函数，主进程（新建项目、类型识别）与渲染进程（弹窗、侧栏标记）共用。
 */

export type ProjectWorkflow = 'code' | 'video' | 'writing';
export type VideoWorkflow = 'remotion' | 'openchatcut';

export const PROJECT_WORKFLOWS: readonly ProjectWorkflow[] = ['code', 'video', 'writing'];

export function isProjectWorkflow(value: unknown): value is ProjectWorkflow {
  return typeof value === 'string' && (PROJECT_WORKFLOWS as readonly string[]).includes(value);
}

/** 文件夹实际生效的类型：手动设置优先，其次是自动识别（如 Remotion 依赖），都没有时为编程项目 */
export function effectiveWorkflow(explicit: ProjectWorkflow | undefined, detected?: ProjectWorkflow | null): ProjectWorkflow {
  return explicit ?? detected ?? 'code';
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

const lines = (...rows: string[]) => `${rows.join('\n')}\n`;

/** 视频与写作项目的起始模板：中性占位内容，不预设个人风格 */
export const WORKFLOW_TEMPLATES: Record<Exclude<ProjectWorkflow, 'code'>, WorkflowTemplate> = {
  video: {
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
          '<!-- Aspect ratio, resolution and fps, fonts, colors, subtitle style, pacing and voice-over rules. -->', '',
          '## Review notes', '',
          '- Feedback refers to a composition, a frame number or a timestamp. Locate the matching sequence and component before changing code.',
        ),
      },
      {
        file: 'script.md',
        content: (name) => lines(
          `# ${name}: script`, '',
          '## Scene 1', '',
          '- Duration:',
          '- Narration:',
          '- On screen text:',
          '- Visuals:',
        ),
      },
    ],
  },
  writing: {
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
  },
};

/** 某类型的起始模板；编程项目没有专属模板 */
const openChatCutTemplate: WorkflowTemplate = {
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
        '- Target platform, aspect ratio and duration:',
        '- Source files and relevant time ranges:',
        '- Story order and must-keep moments:',
        '- Cut, caption and audio requirements:',
        '- Output filename:',
      ),
    },
    {
      file: 'oneai.json',
      content: () => JSON.stringify({ actions: [{
        label: 'OpenChatCut',
        command: "$app = Join-Path $env:LOCALAPPDATA 'Programs/OpenChatCut/OpenChatCut.exe'; if (Test-Path -LiteralPath $app -PathType Leaf) { Start-Process -FilePath $app } else { Write-Error 'OpenChatCut.exe was not found at the default Windows install location.' }",
      }] }, null, 2) + '\n',
    },
  ],
};

export function workflowTemplate(workflow: ProjectWorkflow | undefined, videoWorkflow?: VideoWorkflow): WorkflowTemplate | null {
  if (workflow === 'video' && videoWorkflow === 'openchatcut') return openChatCutTemplate;
  return workflow && workflow !== 'code' ? WORKFLOW_TEMPLATES[workflow] : null;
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

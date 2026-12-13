import { execFile } from './exec-worker';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { ipcMain } from 'electron';
import type { CreateProjectOptions, CreateProjectResult, ProjectStarterFile, ValidateWorkspaceDirectoryResult } from '../shared/types';
import { hasOpenChatCutAction, hasRemotionDependency, isProjectWorkflow, isRemotionProjectName, isVideoAspectRatio, isVideoFps, workflowTemplate, type ProjectWorkflow, type WorkflowTemplate, type WorkflowTemplateFile } from '../shared/workflows';
import { resolveConfigDir } from './account-env';
import { getLanguage, t } from './i18n';

const runGit = promisify(execFile);

const INVALID_NAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export type GitInitRunner = (dir: string) => Promise<void>;

/** 起始文件模板：内容保持中性、简短，项目语言未知时不预设技术栈 */
const STARTER_FILES: Record<ProjectStarterFile, { file: string; content: (name: string) => string }> = {
  readme: { file: 'README.md', content: (name) => `# ${name}\n` },
  gitignore: {
    file: '.gitignore',
    content: () => [
      '# Dependencies', 'node_modules/', '.venv/', 'venv/', '__pycache__/', '',
      '# Build output', 'dist/', 'build/', 'out/', 'target/', '',
      '# Environment and secrets', '.env', '.env.*', '!.env.example', '',
      '# Logs and caches', '*.log', '.cache/', '.tmp/', '',
      '# Editors and OS', '.vscode/', '.idea/', '.DS_Store', 'Thumbs.db', '',
    ].join('\n'),
  },
  agents: {
    file: 'AGENTS.md',
    content: (name) => {
      const lang = getLanguage();
      if (lang === 'zh-CN') {
        return [
          `# ${name}`, '',
          '写给在本仓库工作的 AI 编程 CLI（Codex、Claude Code、Kimi Code、OpenCode 等）的协作规范。', '',
          '## 项目概览', '', '<!-- 项目的定位、核心功能与目标用户。 -->', '',
          '## 常用命令', '', '<!-- 依赖安装、本地运行、测试与构建命令。 -->', '',
          '## 开发约定', '', '<!-- 代码风格、目录结构与 Agent 必须遵守的边界规则。 -->', '',
        ].join('\n');
      }
      if (lang === 'zh-TW') {
        return [
          `# ${name}`, '',
          '寫給在本儲存庫工作的 AI 程式開發 CLI（Codex、Claude Code、Kimi Code、OpenCode 等）的協作規範。', '',
          '## 專案概覽', '', '<!-- 專案的定位、核心功能與目標使用者。 -->', '',
          '## 常用命令', '', '<!-- 相依套件安裝、本機執行、測試與建置命令。 -->', '',
          '## 開發約定', '', '<!-- 程式碼風格、目錄結構與 Agent 必須遵守的邊界規則。 -->', '',
        ].join('\n');
      }
      return [
        `# ${name}`, '',
        'Instructions for AI coding agents (Codex, Claude Code, Kimi Code, OpenCode, ...) working in this repository.', '',
        '## Overview', '', '<!-- What this project is and who it is for. -->', '',
        '## Commands', '', '<!-- How to install dependencies, run, test and build. -->', '',
        '## Conventions', '', '<!-- Code style, directory layout and rules agents must follow. -->', '',
      ].join('\n');
    },
  },
};

function normalizeStarterFiles(value: unknown): ProjectStarterFile[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value)].filter((item): item is ProjectStarterFile => typeof item === 'string' && item in STARTER_FILES);
}

/**
 * 写入起始文件：先写项目类型的专属文件与目录，再写勾选的通用起始文件。
 * 专属模板带 AGENTS.md 时跳过通用 AGENTS.md；只新建不覆盖，单个失败不影响项目创建。
 */
async function writeStarterFiles(dir: string, name: string, starters: ProjectStarterFile[], template: WorkflowTemplate | null): Promise<{ created: string[]; failed: string[] }> {
  const files: WorkflowTemplateFile[] = [...(template?.files ?? [])];
  for (const key of starters) {
    const starter = STARTER_FILES[key];
    if (!files.some((item) => item.file === starter.file)) files.push(starter);
  }
  const created: string[] = [];
  const failed: string[] = [];
  for (const folder of template?.dirs ?? []) {
    try {
      await fs.promises.mkdir(path.join(dir, folder));
      created.push(`${folder}/`);
    } catch {
      failed.push(`${folder}/`);
    }
  }
  for (const { file, content } of files) {
    try {
      await fs.promises.writeFile(path.join(dir, file), content(name), { encoding: 'utf8', flag: 'wx' });
      created.push(file);
    } catch {
      failed.push(file);
    }
  }
  return { created, failed };
}

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizedDirKey(dir: string): string {
  return path.resolve(dir).replace(/[\\/]+$/, '').toLowerCase();
}

export function validateProjectName(rawName: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof rawName !== 'string') return { ok: false, error: t('请输入项目名称。') };
  const name = rawName.trim();
  if (!name) return { ok: false, error: t('请输入项目名称。') };
  if (name === '.' || name === '..' || INVALID_NAME_CHARS.test(name)) {
    return { ok: false, error: t('项目名称不能包含路径分隔符或特殊字符（< > : " / \\ | ? *）。') };
  }
  if (name.endsWith('.')) {
    return { ok: false, error: t('项目名称不能以点号结尾。') };
  }
  if (WINDOWS_RESERVED_NAME.test(name)) {
    return { ok: false, error: t('项目名称不能使用系统保留名称。') };
  }
  return { ok: true, name };
}

export async function validateWorkspaceDirectory(dir: unknown): Promise<ValidateWorkspaceDirectoryResult> {
  if (typeof dir !== 'string' || !dir.trim()) {
    return { ok: false, error: t('请选择或输入项目文件夹路径。') };
  }
  const resolved = resolveConfigDir(stripWrappingQuotes(dir));
  if (!resolved) {
    return { ok: false, error: t('请输入有效的绝对路径。') };
  }
  try {
    const stat = await fs.promises.stat(resolved);
    if (!stat.isDirectory()) {
      return { ok: false, error: t('所选路径不是文件夹。') };
    }
    return { ok: true, path: resolved };
  } catch {
    return { ok: false, error: t('文件夹不存在，请重新选择或检查路径。') };
  }
}

async function defaultGitInitRunner(dir: string): Promise<void> {
  await runGit('git', ['init'], { cwd: dir, windowsHide: true, timeout: 10_000 });
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error && 'stderr' in error && typeof error.stderr === 'string' && error.stderr.trim()) {
    return error.stderr.trim();
  }
  return error instanceof Error ? error.message : String(error);
}

export async function createProjectDirectory(
  options: unknown,
  gitInitRunner: GitInitRunner = defaultGitInitRunner,
): Promise<CreateProjectResult> {
  if (!options || typeof options !== 'object') {
    return { ok: false, error: t('创建项目参数无效。') };
  }
  const { parentDir, name: rawName, initGit, starterFiles, workflow: rawWorkflow, videoWorkflow, aspectRatio: rawAspect, fps: rawFps, scaffold: rawScaffold } = options as Partial<CreateProjectOptions>;
  const workflow = isProjectWorkflow(rawWorkflow) ? rawWorkflow : undefined;
  const aspectRatio = workflow === 'video' && isVideoAspectRatio(rawAspect) ? rawAspect : undefined;
  const fps = workflow === 'video' && isVideoFps(rawFps) ? rawFps : undefined;
  // 脚手架只用于视频项目，且 create-video 会把文件夹名当作项目名，提前拦下它不接受的名称
  const scaffold = rawScaffold === true && workflow === 'video' && videoWorkflow !== 'openchatcut';
  if (scaffold && typeof rawName === 'string' && rawName.trim() && !isRemotionProjectName(rawName)) {
    return { ok: false, error: t('使用 Remotion 脚手架时，项目名称只能包含字母、数字和 @ . - _。') };
  }
  const nameCheck = validateProjectName(rawName);
  if (!nameCheck.ok) return { ok: false, error: nameCheck.error };

  const parentCheck = await validateWorkspaceDirectory(parentDir);
  if (!parentCheck.ok || !parentCheck.path) {
    return { ok: false, error: parentCheck.error || t('存放位置不存在，请重新选择。') };
  }

  const targetDir = path.join(parentCheck.path, nameCheck.name);
  if (normalizedDirKey(path.dirname(targetDir)) !== normalizedDirKey(parentCheck.path)) {
    return { ok: false, error: t('项目路径无效，请检查项目名称。') };
  }

  try {
    await fs.promises.lstat(targetDir);
    return { ok: false, error: t('该位置已存在同名文件夹或文件，请更换项目名称，或切换到「打开已有文件夹」。') };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code && code !== 'ENOENT') {
      return { ok: false, error: t('无法访问目标位置：{reason}', { reason: formatErrorMessage(err) }) };
    }
  }

  try {
    await fs.promises.mkdir(targetDir, { recursive: false });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EEXIST') {
      return { ok: false, error: t('该位置已存在同名文件夹或文件，请更换项目名称，或切换到「打开已有文件夹」。') };
    }
    return { ok: false, error: t('创建项目文件夹失败：{reason}', { reason: formatErrorMessage(err) }) };
  }

  // create-video 要求目标目录为空，并自己负责模板文件与 Git 初始化
  if (scaffold) return { ok: true, path: targetDir, gitInitialized: false, scaffold: true };

  const starter = await writeStarterFiles(
    targetDir,
    nameCheck.name,
    normalizeStarterFiles(starterFiles),
    workflowTemplate(workflow, videoWorkflow, { language: getLanguage(), aspectRatio, fps }),
  );
  const createdFiles = starter.created.length ? { createdFiles: starter.created } : {};
  const fileWarning = starter.failed.length
    ? t('以下起始文件未能写入：{files}', { files: starter.failed.join(', ') })
    : '';

  if (initGit) {
    try {
      await gitInitRunner(targetDir);
      return { ok: true, path: targetDir, gitInitialized: true, ...createdFiles, ...(fileWarning ? { gitWarning: fileWarning } : {}) };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      const reason = code === 'ENOENT' ? t('未检测到 Git，请先安装 Git。') : formatErrorMessage(err);
      const gitWarning = t('项目文件夹已创建并加入侧栏，但 Git 初始化失败：{reason}', { reason });
      return {
        ok: true,
        path: targetDir,
        gitInitialized: false,
        ...createdFiles,
        gitWarning: fileWarning ? `${gitWarning}\n${fileWarning}` : gitWarning,
      };
    }
  }

  return { ok: true, path: targetDir, gitInitialized: false, ...createdFiles, ...(fileWarning ? { gitWarning: fileWarning } : {}) };
}

const PACKAGE_JSON_LIMIT = 512 * 1024;
const MANIFEST_JSON_LIMIT = 64 * 1024;

async function isRegularFile(filePath: string): Promise<boolean> {
  try {
    return (await fs.promises.stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function isDirectoryPath(dirPath: string): Promise<boolean> {
  try {
    return (await fs.promises.stat(dirPath)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * 自动识别项目类型：
 * 1) 根目录存在 package.json 时：依赖含 Remotion 为视频项目；其余代码仓库（除非明确有 edit-brief.md）返回 null，避免误判。
 * 2) 无 package.json 时：含 edit-brief.md、OpenChatCut 清单或 script.md + out/ 识别为视频项目；含 drafts/ + (final/ 或 ideas.md) 识别为写作项目。
 */
export async function detectProjectWorkflow(dir: unknown): Promise<ProjectWorkflow | null> {
  if (typeof dir !== 'string' || !dir.trim()) return null;
  const root = resolveConfigDir(stripWrappingQuotes(dir));
  if (!root) return null;
  try {
    const pkgFile = path.join(root, 'package.json');
    try {
      const stat = await fs.promises.stat(pkgFile);
      if (stat.isFile()) {
        if (stat.size <= PACKAGE_JSON_LIMIT && hasRemotionDependency(await fs.promises.readFile(pkgFile, 'utf8'))) {
          return 'video';
        }
        return (await isRegularFile(path.join(root, 'edit-brief.md'))) ? 'video' : null;
      }
    } catch {
      // 没有 package.json：继续检查视频剪辑与写作目录特征
    }

    if (await isRegularFile(path.join(root, 'edit-brief.md'))) return 'video';
    try {
      const manifestFile = path.join(root, 'oneai.json');
      const mStat = await fs.promises.stat(manifestFile);
      if (mStat.isFile() && mStat.size <= MANIFEST_JSON_LIMIT && hasOpenChatCutAction(await fs.promises.readFile(manifestFile, 'utf8'))) {
        return 'video';
      }
    } catch {
      // 无 oneai.json
    }

    const [hasScript, hasOut, hasDrafts, hasFinal, hasIdeas] = await Promise.all([
      isRegularFile(path.join(root, 'script.md')),
      isDirectoryPath(path.join(root, 'out')),
      isDirectoryPath(path.join(root, 'drafts')),
      isDirectoryPath(path.join(root, 'final')),
      isRegularFile(path.join(root, 'ideas.md')),
    ]);
    if (hasScript && hasOut) return 'video';
    if (hasDrafts && (hasFinal || hasIdeas)) return 'writing';
    return null;
  } catch {
    return null;
  }
}

export function setupProjectCreate(): void {
  ipcMain.handle('workspace:create-project', (_event, options: unknown) => createProjectDirectory(options));
  ipcMain.handle('workspace:validate-directory', (_event, dir: unknown) => validateWorkspaceDirectory(dir));
  ipcMain.handle('workspace:detect-workflow', (_event, dir: unknown) => detectProjectWorkflow(dir));
}

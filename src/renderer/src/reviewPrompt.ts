import { t } from './i18n';

export interface ReviewPromptInput {
  taskTitle: string;
  sourceCliName?: string;
  summary?: string | null;
  branch?: string | null;
  changedFiles?: string[];
  /** 工作目录是否为 Git 仓库；为 false 时提示词改用「查看最近修改的文件」，不再要求运行 git 命令 */
  isGitRepo?: boolean;
  /** 交接：原会话已被要求写入的交接文件（相对工作目录），新会话先读它 */
  handoffFile?: string | null;
  /** 交接原因：上下文较长（默认）或账号额度用尽换账号接力 */
  handoffReason?: 'context' | 'quota';
}

const MAX_SUMMARY_CHARS = 120;
const MAX_LISTED_FILES = 8;

function singleLine(text: string): string {
  return text.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function truncateText(text: string, maxChars: number): string {
  const clean = singleLine(text);
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1)}…`;
}

function buildTaskContext(input: ReviewPromptInput): string {
  const sep = t('，');
  const contextParts: string[] = [];
  const cleanTitle = singleLine(input.taskTitle);
  if (cleanTitle) {
    contextParts.push(t('任务「{title}」', { title: cleanTitle }));
  }
  const cleanCli = input.sourceCliName ? singleLine(input.sourceCliName) : '';
  if (cleanCli) {
    contextParts.push(t('由 {cli} 实现', { cli: cleanCli }));
  }
  const cleanSummary = input.summary ? truncateText(input.summary, MAX_SUMMARY_CHARS) : '';
  if (cleanSummary) {
    contextParts.push(t('需求摘要：{summary}', { summary: cleanSummary }));
  }
  const cleanBranch = input.branch ? singleLine(input.branch) : '';
  if (cleanBranch) {
    contextParts.push(t('当前分支：{branch}', { branch: cleanBranch }));
  }
  const files = (input.changedFiles ?? []).map(singleLine).filter(Boolean);
  if (files.length > 0) {
    const listed = files.slice(0, MAX_LISTED_FILES).join(', ');
    const filesLabel = files.length > MAX_LISTED_FILES
      ? t('{files} 等 {n} 个文件', { files: listed, n: files.length })
      : listed;
    // 文件清单取自整个工作区，同目录下其他任务的改动也会出现在这里
    contextParts.push(t('工作区变更文件（可能包含同目录其他任务的改动）：{files}', { files: filesLabel }));
  }
  return contextParts.join(sep) || t('任务「{title}」', { title: 'Task' });
}

/** 生成一键审核任务的侧栏标题；避免重复叠加「审核：」前缀 */
export function buildReviewTaskTitle(sourceTitle: string): string {
  const clean = singleLine(sourceTitle) || 'Task';
  if (/^(?:审核|審核)：|^Review:\s*/i.test(clean)) return clean;
  return t('审核：{title}', { title: clean });
}

/** 生成一键交接任务的侧栏标题；避免重复叠加「交接：」前缀 */
export function buildHandoffTaskTitle(sourceTitle: string): string {
  const clean = singleLine(sourceTitle) || 'Task';
  if (/^(?:交接)：|^Handoff:\s*/i.test(clean)) return clean;
  return t('交接：{title}', { title: clean });
}

/** 构造单行审核提示词，避免在未开启 bracketed paste 的 CLI 中因换行提前拆分提交 */
export function buildReviewPrompt(input: ReviewPromptInput): string {
  const context = buildTaskContext(input);
  if (input.isGitRepo === false) {
    return singleLine(t('请对当前项目中刚完成的功能改动（{context}）进行全面代码审核：该目录不是 Git 仓库，请根据任务摘要定位相关文件，并按修改时间查看最近改动的文件了解实际改动，重点检查正确性、边界条件、安全隐患、性能与回归风险；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context }));
  }
  return singleLine(t('请对当前项目中刚完成的功能改动（{context}）进行全面代码审核：先运行 git status 和 git diff（若改动已提交则查看 git show HEAD）了解实际改动，重点检查正确性、边界条件、安全隐患、性能与回归风险；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context }));
}

/** 构造单行交接提示词，供新任务窗口在干净上下文中接手未完成的功能开发 */
export function buildHandoffPrompt(input: ReviewPromptInput): string {
  const context = buildTaskContext(input);
  const file = input.handoffFile ? singleLine(input.handoffFile) : '';
  const isGitRepo = input.isGitRepo !== false;
  const reason = input.handoffReason === 'quota'
    ? t('原会话所用账号额度已用完，已换另一个账号继续')
    : t('原会话因上下文较长已切换新窗口');
  if (file && isGitRepo) {
    return singleLine(t('请接手当前项目上一个会话（{context}）尚未完成的功能开发（{reason}）：先阅读原会话写好的交接文件 {file}（若文件不存在则跳过），再运行 git status、git diff 和 git log -n 5 --oneline（若存在 ROADMAP.md 也一并阅读）了解已完成改动与当前进度，梳理清楚已完成部分与剩余未完成项，简要说明你的交接理解和下一步计划后，直接继续完成剩余功能并验证。', { context, file, reason }));
  }
  if (file) {
    return singleLine(t('请接手当前项目上一个会话（{context}）尚未完成的功能开发（{reason}）：先阅读原会话写好的交接文件 {file}（若文件不存在则跳过）；该目录不是 Git 仓库，请再查看最近修改的文件（若存在 ROADMAP.md 也一并阅读）了解已完成改动与当前进度，梳理清楚已完成部分与剩余未完成项，简要说明你的交接理解和下一步计划后，直接继续完成剩余功能并验证。', { context, file, reason }));
  }
  if (!isGitRepo) {
    return singleLine(t('请接手当前项目上一个会话（{context}）尚未完成的功能开发（{reason}）：该目录不是 Git 仓库，请先查看最近修改的文件（若存在 .tmp/handoffs/ 或 ROADMAP.md 也一并阅读）了解已完成改动与当前进度，梳理清楚已完成部分与剩余未完成项，简要说明你的交接理解和下一步计划后，直接继续完成剩余功能并验证。', { context, reason }));
  }
  return singleLine(t('请接手当前项目上一个会话（{context}）尚未完成的功能开发（{reason}）：先运行 git status、git diff 和 git log -n 5 --oneline（若存在 .tmp/handoffs/ 或 ROADMAP.md 也一并阅读）了解已完成改动与当前进度，梳理清楚已完成部分与剩余未完成项，简要说明你的交接理解和下一步计划后，直接继续完成剩余功能并验证。', { context, reason }));
}

/** 交接第一步：让原会话把进度写进交接文件，新会话再读取，避免原会话里的计划与结论随上下文丢失 */
export function buildHandoffNotePrompt(file: string): string {
  return singleLine(t('当前上下文较长，即将切换到新窗口继续开发。请把本任务的交接摘要写入 {file}（目录不存在时先创建）：目标、已完成的改动与已验证结论、剩余未完成项、下一步计划、需要注意的坑与关键文件路径。只写这一个文件，不要修改其他文件，写完后简短回复即可。', { file: singleLine(file) }));
}

/** 交接文件路径（相对工作目录）：.tmp/handoffs/YYYYMMDD-HHMM-<标题>.md，标题只保留 ASCII 字母数字 */
export function buildHandoffFilePath(taskTitle: string, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const slug = singleLine(taskTitle).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '') || 'task';
  return `.tmp/handoffs/${stamp}-${slug}.md`;
}

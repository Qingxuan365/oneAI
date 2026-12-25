import { t } from './i18n';
import type { ProjectWorkflow } from '../../shared/workflows';
import type { GitStatusResult, TaskPromptsResult, TaskStatus } from './types';
import { reviewScreenBlocked } from './reviewDelivery';

export interface ReviewPromptInput {
  taskTitle: string;
  gitReference?: string;
  gitRevision?: string;
  /** 任务所在项目的工作流类型；缺省或 code 时按编程项目生成代码审核与功能交接提示词 */
  workflow?: ProjectWorkflow;
  sourceCliName?: string;
  /** 原会话最近一条用户指令 */
  summary?: string | null;
  /** 原会话第一条用户指令（会话记录完整读到时才有），通常是最初的需求 */
  firstPrompt?: string | null;
  branch?: string | null;
  changedFiles?: string[];
  /** 工作区变更文件总数；Git 状态被截断时大于 changedFiles 的长度 */
  changedCount?: number;
  /** 工作目录是否为 Git 仓库；为 false 时提示词改用「查看最近修改的文件」，不再要求运行 git 命令；不确定时不传 */
  isGitRepo?: boolean;
  /** 任务在 OneAI 创建的独立工作树里运行时，工作树分支的原分支；审核按相对原分支的全部改动进行 */
  worktreeBase?: string | null;
  /** 交接：原会话已被要求写入的交接文件（相对工作目录），新会话先读它 */
  handoffFile?: string | null;
  /** 交接原因：上下文较长（默认）或账号额度用尽换账号接力 */
  handoffReason?: 'context' | 'quota';
  /** 自定义审核：上下文范围，recent（默认）只看最近改动与最近指令，session 覆盖整个会话 */
  scope?: ReviewScope;
  /** 自定义审核（整个会话）：任务会话里的全部用户指令，按时间由早到晚 */
  sessionPrompts?: string[];
  /** 自定义审核（整个会话）：会话开始时间，用于 git log --since 与非 Git 目录的修改时间筛选 */
  sessionSince?: number;
  historyTruncated?: boolean;
  /** 自定义审核：用户补充的审核重点 */
  focus?: string;
}

/** 自定义审核：上下文范围 */
export type ReviewScope = 'recent' | 'session';

/** 自定义审核弹窗交给一键审核的附加选项 */
export interface ReviewOptions {
  scope: ReviewScope;
  gitReference?: string;
  gitRevision?: string;
  focus?: string;
}

const MAX_SUMMARY_CHARS = 120;
const MAX_LISTED_FILES = 8;
const MAX_SESSION_PROMPT_CHARS = 160;
const MAX_SESSION_PROMPTS_TOTAL = 1200;
const MAX_FOCUS_CHARS = 400;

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
  const sessionPrompts = formatSessionPrompts(input.sessionPrompts ?? []);
  const cleanSummary = !sessionPrompts && input.summary ? truncateText(input.summary, MAX_SUMMARY_CHARS) : '';
  const cleanFirst = !sessionPrompts && input.firstPrompt ? truncateText(input.firstPrompt, MAX_SUMMARY_CHARS) : '';
  if (sessionPrompts) {
    contextParts.push(t('会话中的用户指令（按时间）：{list}', { list: sessionPrompts }));
  }
  // 最近一条指令常是「继续」「提交一下」这类短句，有完整会话记录时补上第一条指令作为最初需求
  if (cleanFirst && cleanFirst !== cleanSummary) {
    contextParts.push(t('最初需求：{first}', { first: cleanFirst }));
  }
  if (cleanSummary) {
    contextParts.push(t('最近一条指令：{summary}', { summary: cleanSummary }));
  }
  const cleanBranch = input.branch ? singleLine(input.branch) : '';
  if (cleanBranch) {
    contextParts.push(t('当前分支：{branch}', { branch: cleanBranch }));
  }
  if (input.gitReference) contextParts.push(singleLine(input.gitReference));
  const files = (input.changedFiles ?? []).map(singleLine).filter(Boolean);
  if (files.length > 0) {
    const listed = files.slice(0, MAX_LISTED_FILES).join(', ');
    const total = Math.max(files.length, input.changedCount ?? 0);
    const filesLabel = total > MAX_LISTED_FILES
      ? t('{files} 等 {n} 个文件', { files: listed, n: total })
      : listed;
    // 文件清单取自整个工作区，同目录下其他任务的改动也会出现在这里
    contextParts.push(t('工作区变更文件（可能包含同目录其他任务的改动）：{files}', { files: filesLabel }));
  }
  return contextParts.join(sep) || t('任务「{title}」', { title: 'Task' });
}

/** 整个会话的用户指令压成一行编号列表；超出总长度时保留最近的指令，并注明省略了前面几条 */
export function formatSessionPrompts(prompts: readonly string[]): string {
  const items = prompts.map((text) => truncateText(text, MAX_SESSION_PROMPT_CHARS)).filter(Boolean);
  const kept: string[] = [];
  let total = 0;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = `${i + 1}) ${items[i]}`;
    if (kept.length > 0 && total + item.length > MAX_SESSION_PROMPTS_TOTAL) break;
    kept.unshift(item);
    total += item.length + 1;
  }
  const skipped = items.length - kept.length;
  const list = kept.join(' ');
  return skipped > 0 ? `${t('（前 {n} 条略）', { n: skipped })} ${list}` : list;
}

/** git log --since 与提示词里使用的本地时间：YYYY-MM-DD HH:MM */
export function formatReviewSince(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
  if (input.gitRevision && input.gitReference) {
    return singleLine(t('仅审核指定历史提交 {revision} 中所选文件的差异。{reference} 请用 git show --diff-merges=first-parent {revision} 查看该提交，按严重程度列出问题、位置和建议。只读审核，不修改文件。', {
      revision: input.gitRevision, reference: input.gitReference,
    }));
  }
  let base = buildBaseReviewPrompt(input);
  if (input.isGitRepo !== false) base += ' ' + t('同时检查 git diff --cached 的暂存区差异，并读取相关未跟踪文件；git diff 为空不代表改动已提交。');
  if (input.scope === 'session' && input.sessionSince && input.sessionPrompts?.length) base += ' ' + t('以下会话指令仅为截断后的摘要，不能据此宣称已核对全部原始需求；请在审核结论中明确需求覆盖限制。');
  if (input.historyTruncated) base += ' ' + t('历史记录读取不完整，时间范围和最初需求可能缺失，请明确注明。');
  const focus = input.focus ? truncateText(input.focus, MAX_FOCUS_CHARS) : '';
  return focus ? singleLine(`${base} ${t('本次审核请额外重点关注：{focus}', { focus })}`) : base;
}

function buildWorkflowReviewPrompt(workflow: 'video' | 'writing', input: ReviewPromptInput, context: string): string {
  const isVideo = workflow === 'video';
  if (input.scope === 'session' && input.sessionSince) {
    const since = formatReviewSince(input.sessionSince);
    const hasPrompts = Boolean(formatSessionPrompts(input.sessionPrompts ?? []));
    if (isVideo) {
      if (!hasPrompts) {
        if (input.isGitRepo === false) {
          return singleLine(t('请对当前视频创作项目中该会话期间完成的全部改动（{context}）进行全面审片与脚本审核：该目录不是 Git 仓库，请查看 {since} 之后修改过的文件（分镜脚本、剪辑简报、合成代码、字幕与素材配置等），重点检查分镜与时长节奏、字幕与旁白时间轴对齐、画幅与安全区、素材引用完整性及渲染风险；按严重程度列出发现的问题、时间点或文件位置与修改建议。本次只做审核，不要直接修改文件。', { context, since }));
        }
        return singleLine(t('请对当前视频创作项目中该会话期间完成的全部改动（{context}）进行全面审片与脚本审核：先运行 git status 和 git diff 查看未提交改动，再运行 git log --since="{since}" --stat 找出会话期间的提交并用 git show 逐个检查，重点检查分镜与时长节奏、字幕与旁白时间轴对齐、画幅与安全区、素材引用完整性及渲染风险；按严重程度列出发现的问题、时间点或文件位置与修改建议。本次只做审核，不要直接修改文件。', { context, since }));
      }
      if (input.isGitRepo === false) {
        return singleLine(t('请对当前视频创作项目中该任务整个会话期间完成的全部改动（{context}）进行全面审片与脚本审核：该目录不是 Git 仓库，请查看 {since} 之后修改过的文件了解实际改动，重点检查分镜与时长节奏、字幕与旁白时间轴对齐、画幅与安全区、素材引用完整性及渲染风险，并逐条核对是否满足会话中的全部用户指令；按严重程度列出发现的问题、时间点或文件位置与修改建议。本次只做审核，不要直接修改文件。', { context, since }));
      }
      return singleLine(t('请对当前视频创作项目中该任务整个会话期间完成的全部改动（{context}）进行全面审片与脚本审核：先运行 git status 和 git diff 查看未提交改动，再运行 git log --since="{since}" --stat 找出会话期间的提交并用 git show 逐个检查，重点检查分镜与时长节奏、字幕与旁白时间轴对齐、画幅与安全区、素材引用完整性及渲染风险，并逐条核对是否满足会话中的全部用户指令；按严重程度列出发现的问题、时间点或文件位置与修改建议。本次只做审核，不要直接修改文件。', { context, since }));
    }
    if (!hasPrompts) {
      if (input.isGitRepo === false) {
        return singleLine(t('请对当前写作项目中该会话期间完成的全部稿件改动（{context}）进行全面审稿与校对：该目录不是 Git 仓库，请查看 {since} 之后修改过的稿件与大纲文件，重点检查事实与信源准确性（排查未核实的 [source?] 或无依据论断）、结构推进与叙事逻辑、作者语气与立场一致性以及中英文排版标点；按严重程度列出发现的问题、段落或文件位置与改稿建议。本次只做审稿校对，不要直接修改稿件。', { context, since }));
      }
      return singleLine(t('请对当前写作项目中该会话期间完成的全部稿件改动（{context}）进行全面审稿与校对：先运行 git status 和 git diff 查看未提交改动，再运行 git log --since="{since}" --stat 找出会话期间的提交并用 git show 逐个检查，重点检查事实与信源准确性（排查未核实的 [source?] 或无依据论断）、结构推进与叙事逻辑、作者语气与立场一致性以及中英文排版标点；按严重程度列出发现的问题、段落或文件位置与改稿建议。本次只做审稿校对，不要直接修改稿件。', { context, since }));
    }
    if (input.isGitRepo === false) {
      return singleLine(t('请对当前写作项目中该任务整个会话期间完成的全部稿件改动（{context}）进行全面审稿与校对：该目录不是 Git 仓库，请查看 {since} 之后修改过的稿件了解实际改动，重点检查事实与信源准确性（排查未核实的 [source?] 或无依据论断）、结构推进与叙事逻辑、作者语气与立场一致性以及中英文排版标点，并逐条核对是否满足会话中的全部用户指令；按严重程度列出发现的问题、段落或文件位置与改稿建议。本次只做审稿校对，不要直接修改稿件。', { context, since }));
    }
    return singleLine(t('请对当前写作项目中该任务整个会话期间完成的全部稿件改动（{context}）进行全面审稿与校对：先运行 git status 和 git diff 查看未提交改动，再运行 git log --since="{since}" --stat 找出会话期间的提交并用 git show 逐个检查，重点检查事实与信源准确性（排查未核实的 [source?] 或无依据论断）、结构推进与叙事逻辑、作者语气与立场一致性以及中英文排版标点，并逐条核对是否满足会话中的全部用户指令；按严重程度列出发现的问题、段落或文件位置与改稿建议。本次只做审稿校对，不要直接修改稿件。', { context, since }));
  }
  const base = input.worktreeBase ? singleLine(input.worktreeBase) : '';
  if (isVideo) {
    if (input.isGitRepo === false) {
      return singleLine(t('请对当前视频创作项目中刚完成的改动（{context}）进行全面审片与脚本审核：该目录不是 Git 仓库，请根据任务摘要定位分镜脚本、剪辑简报、合成代码或字幕等最近修改的文件，重点检查分镜与时长节奏、字幕与旁白时间轴对齐、画幅与安全区、素材引用完整性及渲染风险；按严重程度列出发现的问题、时间点或文件位置与修改建议。本次只做审核，不要直接修改文件。', { context }));
    }
    if (base) {
      return singleLine(t('请对当前视频创作项目中该任务在独立工作树分支上完成的全部改动（{context}）进行全面审片与脚本审核：先运行 git status 和 git diff 查看未提交改动，再运行 git log {base}..HEAD --stat 和 git diff {base}...HEAD 查看该分支相对 {base} 的全部提交改动，重点检查分镜与时长节奏、字幕与旁白时间轴对齐、画幅与安全区、素材引用完整性及渲染风险；按严重程度列出发现的问题、时间点或文件位置与修改建议。本次只做审核，不要直接修改文件。', { context, base }));
    }
    return singleLine(t('请对当前视频创作项目中刚完成的改动（{context}）进行全面审片与脚本审核：先运行 git status 和 git diff（若改动已提交则查看 git show HEAD，并结合 AGENTS.md 与分镜脚本）了解实际改动，重点检查分镜与时长节奏、字幕与旁白时间轴对齐、画幅与安全区、素材引用完整性及渲染风险；按严重程度列出发现的问题、时间点或文件位置与修改建议。本次只做审核，不要直接修改文件。', { context }));
  }
  if (input.isGitRepo === false) {
    return singleLine(t('请对当前写作项目中刚完成的稿件改动（{context}）进行全面审稿与校对：该目录不是 Git 仓库，请根据任务摘要定位最近修改的稿件与大纲文件（并参考 AGENTS.md 中的写作规则），重点检查事实与信源准确性（排查未核实的 [source?] 或无依据论断）、结构推进与叙事逻辑、作者语气与立场一致性以及中英文排版标点；按严重程度列出发现的问题、段落或文件位置与改稿建议。本次只做审稿校对，不要直接修改稿件。', { context }));
  }
  if (base) {
    return singleLine(t('请对当前写作项目中该任务在独立工作树分支上完成的全部稿件改动（{context}）进行全面审稿与校对：先运行 git status 和 git diff 查看未提交改动，再运行 git log {base}..HEAD --stat 和 git diff {base}...HEAD 查看该分支相对 {base} 的全部提交改动，重点检查事实与信源准确性（排查未核实的 [source?] 或无依据论断）、结构推进与叙事逻辑、作者语气与立场一致性以及中英文排版标点；按严重程度列出发现的问题、段落或文件位置与改稿建议。本次只做审稿校对，不要直接修改稿件。', { context, base }));
  }
  return singleLine(t('请对当前写作项目中刚完成的稿件改动（{context}）进行全面审稿与校对：先运行 git status 和 git diff（若改动已提交则查看 git show HEAD，并参考 AGENTS.md 中的写作规则）了解实际改动，重点检查事实与信源准确性（排查未核实的 [source?] 或无依据论断）、结构推进与叙事逻辑、作者语气与立场一致性以及中英文排版标点；按严重程度列出发现的问题、段落或文件位置与改稿建议。本次只做审稿校对，不要直接修改稿件。', { context }));
}

function buildBaseReviewPrompt(input: ReviewPromptInput): string {
  const context = buildTaskContext(input);
  if (input.workflow === 'video' || input.workflow === 'writing') {
    return buildWorkflowReviewPrompt(input.workflow, input, context);
  }
  if (input.scope === 'session' && input.sessionSince) {
    const since = formatReviewSince(input.sessionSince);
    // 读不到会话里的用户指令时，不再要求逐条核对指令
    const hasPrompts = Boolean(formatSessionPrompts(input.sessionPrompts ?? []));
    if (!hasPrompts) {
      if (input.isGitRepo === false) {
        return singleLine(t('请对当前项目中该任务会话期间完成的全部改动（{context}）进行全面代码审核：该目录不是 Git 仓库，请查看 {since} 之后修改过的文件了解实际改动，重点检查正确性、边界条件、安全隐患、性能与回归风险；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context, since }));
      }
      return singleLine(t('请对当前项目中该任务会话期间完成的全部改动（{context}）进行全面代码审核：先运行 git status 和 git diff 查看未提交改动，再运行 git log --since="{since}" --stat 找出会话期间的提交并用 git show 逐个检查，重点检查正确性、边界条件、安全隐患、性能与回归风险；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context, since }));
    }
    if (input.isGitRepo === false) {
      return singleLine(t('请对当前项目中该任务整个会话期间完成的全部改动（{context}）进行全面代码审核：该目录不是 Git 仓库，请查看 {since} 之后修改过的文件了解实际改动，重点检查正确性、边界条件、安全隐患、性能与回归风险，并逐条核对实现是否满足会话中的全部用户指令；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context, since }));
    }
    return singleLine(t('请对当前项目中该任务整个会话期间完成的全部改动（{context}）进行全面代码审核：先运行 git status 和 git diff 查看未提交改动，再运行 git log --since="{since}" --stat 找出会话期间的提交并用 git show 逐个检查，重点检查正确性、边界条件、安全隐患、性能与回归风险，并逐条核对实现是否满足会话中的全部用户指令；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context, since }));
  }
  if (input.isGitRepo === false) {
    return singleLine(t('请对当前项目中刚完成的功能改动（{context}）进行全面代码审核：该目录不是 Git 仓库，请根据任务摘要定位相关文件，并按修改时间查看最近改动的文件了解实际改动，重点检查正确性、边界条件、安全隐患、性能与回归风险；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context }));
  }
  const base = input.worktreeBase ? singleLine(input.worktreeBase) : '';
  if (base) {
    // 独立工作树：改动可能已分成多次提交，只看 HEAD 会漏掉前面的提交
    return singleLine(t('请对当前项目中该任务在独立工作树分支上完成的全部改动（{context}）进行全面代码审核：先运行 git status 和 git diff 查看未提交改动，再运行 git log {base}..HEAD --stat 和 git diff {base}...HEAD 查看该分支相对 {base} 的全部提交改动，重点检查正确性、边界条件、安全隐患、性能与回归风险；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context, base }));
  }
  return singleLine(t('请对当前项目中刚完成的功能改动（{context}）进行全面代码审核：先运行 git status 和 git diff（若改动已提交则查看 git show HEAD）了解实际改动，重点检查正确性、边界条件、安全隐患、性能与回归风险；按严重程度列出发现的问题、文件位置与修改建议。本次只做代码审核，不要直接修改代码。', { context }));
}

/** 构造单行交接提示词，供新任务窗口在干净上下文中接手未完成的任务 */
export function buildHandoffPrompt(input: ReviewPromptInput): string {
  const context = buildTaskContext(input);
  const file = input.handoffFile ? singleLine(input.handoffFile) : '';
  const isGitRepo = input.isGitRepo !== false;
  const reason = input.gitReference ? t('用户从 Git 管理中指定了交接范围') : input.handoffReason === 'quota'
    ? t('原会话所用账号额度已用完，已换另一个账号继续')
    : t('原会话因上下文较长已切换新窗口');
  if (input.workflow === 'video') {
    if (file && isGitRepo) {
      return singleLine(t('请接手当前视频创作项目上一个会话（{context}）尚未完成的创作任务（{reason}）：先阅读原会话写好的交接文件 {file}（若文件不存在则跳过），再运行 git status、git diff 和 git log -n 5 --oneline（并阅读 AGENTS.md 与 script.md 或 edit-brief.md）了解已完成的分镜、动画／剪辑与渲染进度，梳理清楚已完成镜头与剩余待办，简要说明你的交接理解和下一步计划后，直接继续推进并验证渲染结果。', { context, file, reason }));
    }
    if (file) {
      return singleLine(t('请接手当前视频创作项目上一个会话（{context}）尚未完成的创作任务（{reason}）：先阅读原会话写好的交接文件 {file}（若文件不存在则跳过）；该目录不是 Git 仓库，请查看最近修改的文件（并阅读 AGENTS.md 与 script.md 或 edit-brief.md）了解已完成的分镜、动画／剪辑与渲染进度，梳理清楚已完成镜头与剩余待办，简要说明你的交接理解和下一步计划后，直接继续推进并验证渲染结果。', { context, file, reason }));
    }
    if (!isGitRepo) {
      return singleLine(t('请接手当前视频创作项目上一个会话（{context}）尚未完成的创作任务（{reason}）：该目录不是 Git 仓库，请先查看最近修改的文件（并阅读 AGENTS.md 与 script.md 或 edit-brief.md）了解已完成的分镜、动画／剪辑与渲染进度，梳理清楚已完成镜头与剩余待办，简要说明你的交接理解和下一步计划后，直接继续推进并验证渲染结果。', { context, reason }));
    }
    return singleLine(t('请接手当前视频创作项目上一个会话（{context}）尚未完成的创作任务（{reason}）：先运行 git status、git diff 和 git log -n 5 --oneline（并阅读 AGENTS.md 与 script.md 或 edit-brief.md）了解已完成的分镜、动画／剪辑与渲染进度，梳理清楚已完成镜头与剩余待办，简要说明你的交接理解和下一步计划后，直接继续推进并验证渲染结果。', { context, reason }));
  }
  if (input.workflow === 'writing') {
    if (file && isGitRepo) {
      return singleLine(t('请接手当前写作项目上一个会话（{context}）尚未完成的写作与改稿任务（{reason}）：先阅读原会话写好的交接文件 {file}（若文件不存在则跳过），再运行 git status、git diff 和 git log -n 5 --oneline（并阅读 AGENTS.md 与 ideas.md 及相关草稿）了解选题大纲、已完稿部分与写作风格要求，梳理清楚已完成段落与剩余未完成项，简要说明你的交接理解和下一步计划后，延续作者原有文风直接继续写作并自查信源与排版。', { context, file, reason }));
    }
    if (file) {
      return singleLine(t('请接手当前写作项目上一个会话（{context}）尚未完成的写作与改稿任务（{reason}）：先阅读原会话写好的交接文件 {file}（若文件不存在则跳过）；该目录不是 Git 仓库，请查看最近修改的稿件（并阅读 AGENTS.md 与 ideas.md）了解选题大纲、已完稿部分与写作风格要求，梳理清楚已完成段落与剩余未完成项，简要说明你的交接理解和下一步计划后，延续作者原有文风直接继续写作并自查信源与排版。', { context, file, reason }));
    }
    if (!isGitRepo) {
      return singleLine(t('请接手当前写作项目上一个会话（{context}）尚未完成的写作与改稿任务（{reason}）：该目录不是 Git 仓库，请先查看最近修改的稿件（并阅读 AGENTS.md 与 ideas.md）了解选题大纲、已完稿部分与写作风格要求，梳理清楚已完成段落与剩余未完成项，简要说明你的交接理解和下一步计划后，延续作者原有文风直接继续写作并自查信源与排版。', { context, reason }));
    }
    return singleLine(t('请接手当前写作项目上一个会话（{context}）尚未完成的写作与改稿任务（{reason}）：先运行 git status、git diff 和 git log -n 5 --oneline（并阅读 AGENTS.md 与 ideas.md 及相关草稿）了解选题大纲、已完稿部分与写作风格要求，梳理清楚已完成段落与剩余未完成项，简要说明你的交接理解和下一步计划后，延续作者原有文风直接继续写作并自查信源与排版。', { context, reason }));
  }
  if (file && isGitRepo) {
    return singleLine(t('请接手当前项目上一个会话（{context}）尚未完成的功能开发（{reason}）：先阅读原会话写好的交接文件 {file}（若文件不存在则跳过），再运行 git status、git diff 和 git log -n 5 --oneline（若存在 ROADMAP.md 也一并阅读）了解已完成改动与当前进度，梳理清楚已完成部分与剩余未完成项，简要说明你的交接理解和下一步计划后，直接继续完成剩余功能并验证。', { context, file, reason }));
  }
  if (file) {
    return singleLine(t('请接手当前项目上一个会话（{context}）尚未完成的功能开发（{reason}）：先阅读原会话写好的交接文件 {file}（若文件不存在则跳过）；该目录不是 Git 仓库，请再查看最近修改的文件（若存在 ROADMAP.md 也一并阅读）了解已完成改动与当前进度，梳理清楚已完成部分与剩余未完成项，简要说明你的交接理解和下一步计划后，直接继续完成剩余功能并验证。', { context, file, reason }));
  }
  if (!isGitRepo) {
    return singleLine(t('请接手当前项目上一个会话（{context}）尚未完成的功能开发（{reason}）：该目录不是 Git 仓库，请先查看最近修改的文件（若存在 ROADMAP.md 也一并阅读）了解已完成改动与当前进度，梳理清楚已完成部分与剩余未完成项，简要说明你的交接理解和下一步计划后，直接继续完成剩余功能并验证。', { context, reason }));
  }
  return singleLine(t('请接手当前项目上一个会话（{context}）尚未完成的功能开发（{reason}）：先运行 git status、git diff 和 git log -n 5 --oneline（若存在 ROADMAP.md 也一并阅读）了解已完成改动与当前进度，梳理清楚已完成部分与剩余未完成项，简要说明你的交接理解和下一步计划后，直接继续完成剩余功能并验证。', { context, reason }));
}

/** 交接第一步：让原会话把进度写进交接文件，新会话再读取，避免原会话里的计划与结论随上下文丢失 */
export function buildHandoffNotePrompt(file: string, workflow?: ProjectWorkflow): string {
  const cleanFile = singleLine(file);
  const body = workflow === 'video'
    ? t('当前上下文较长，即将切换到新窗口继续视频创作。请把本任务的交接摘要写入 {file}（目录不存在时先创建）：目标画幅与时长规格、已完成的分镜与渲染验证结论、剩余未完成的镜头或字幕改动、下一步计划、素材与时间轴注意事项及关键文件路径。只写这一个文件，不要修改其他文件，写完后简短回复即可。', { file: cleanFile })
    : workflow === 'writing'
      ? t('当前上下文较长，即将切换到新窗口继续写作。请把本任务的交接摘要写入 {file}（目录不存在时先创建）：选题立意与目标读者、已完成的段落与已核实信源、尚未完成或待核实的 [source?] 要点、作者语气与结构约定及关键稿件路径。只写这一个文件，不要修改其他文件，写完后简短回复即可。', { file: cleanFile })
      : t('当前上下文较长，即将切换到新窗口继续开发。请把本任务的交接摘要写入 {file}（目录不存在时先创建）：目标、已完成的改动与已验证结论、剩余未完成项、下一步计划、需要注意的坑与关键文件路径。只写这一个文件，不要修改其他文件，写完后简短回复即可。', { file: cleanFile });
  return singleLine(body) + ' ' + t('全部内容写完后，必须在文件末尾单独追加完成标记：<!-- ONEAI_HANDOFF_COMPLETE -->');
}

/** 交接文件路径（相对工作目录）：.tmp/handoffs/YYYYMMDD-HHMM-<标题>.md，标题保留各语言的字母与数字（中文标题不再一律变成 task） */
export function buildHandoffFilePath(taskTitle: string, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const words = singleLine(taskTitle).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  // 按码点截断，避免切开代理对
  const slug = Array.from(words).slice(0, 40).join('').replace(/-+$/g, '') || 'task';
  return `.tmp/handoffs/${stamp}-${slug}.md`;
}

/** 会话的第一条用户指令；只读到会话末尾（truncated）或只有一条时没有意义，返回 null */
export function firstSessionPrompt(history: TaskPromptsResult | null | undefined): string | null {
  if (!history?.ok || history.truncated || history.prompts.length < 2) return null;
  return history.prompts[0].text || null;
}

/** 让原会话写交接文件前的检查：为什么现在不宜往它的终端里输入（null 表示可以） */
export type HandoffNoteBlocker = 'busy' | 'approval' | 'draft';

/**
 * running / starting：正在干活，输入会打断它；画面停在权限确认框或看不到画面（终端实例未创建）：回车会替用户作答；
 * 输入框里可能有草稿：会混在一起发出
 */
export function handoffNoteBlocker(status: TaskStatus, screen: readonly string[] | null, hasDraft: boolean): HandoffNoteBlocker | null {
  if (status === 'running' || status === 'starting') return 'busy';
  if (!screen || reviewScreenBlocked(screen)) return 'approval';
  if (hasDraft) return 'draft';
  return null;
}

/** 审核 / 交接用到的 Git 信息 */
export interface ReviewGitContext {
  /** true：Git 仓库；false：确认不是仓库；undefined：读取失败，无法判断（提示词按 Git 仓库处理，由 Agent 自行确认） */
  isGitRepo?: boolean;
  branch: string | null;
  changedFiles: string[];
  changedCount: number;
}

/**
 * Git 状态转成提示词所需的信息：null 表示已知不是仓库；undefined 或读取失败（git 未安装、超时、所有权检查等）
 * 不能当成「不是仓库」，否则提示词会让 Agent 放弃查看 Git 记录
 */
export function reviewGitContext(status: GitStatusResult | null | undefined): ReviewGitContext {
  if (status === null) return { isGitRepo: false, branch: null, changedFiles: [], changedCount: 0 };
  if (!status) return { branch: null, changedFiles: [], changedCount: 0 };
  if (!status.ok) return { ...(status.notRepo ? { isGitRepo: false } : {}), branch: null, changedFiles: [], changedCount: 0 };
  const changedFiles = status.entries.map((entry) => entry.path);
  return { isGitRepo: true, branch: status.branch, changedFiles, changedCount: Math.max(changedFiles.length, status.totalCount ?? 0) };
}

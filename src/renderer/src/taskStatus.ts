import { TaskSession, TaskStatus } from './types';
import type { SessionCreateResult } from '../../shared/types';
import { t } from './i18n';

// 任务状态的统一文案与圆点样式（侧栏任务行使用）。
// 只有启动中用脉冲动画（持续数秒，遵循系统「减少动态效果」）；运行中是绿色空心圆，不做持续动画，
// 否则每个运行中的任务都会让窗口以 60 fps 持续重绘（6 个任务时约占单核 16%）。
// 空闲（还没干过活）是灰色空心圆，等待输入（跑完一轮、输出已静默）是绿色实心圆。
export const TASK_STATUS_META: Record<TaskStatus, { label: string; hint: string; dot: string }> = {
  starting: { get label() { return t('启动中'); }, get hint() { return t('正在启动终端'); }, dot: 'bg-accent motion-safe:animate-pulse' },
  running: { get label() { return t('运行中'); }, get hint() { return t('终端运行中'); }, dot: 'border border-success' },
  idle: { get label() { return t('空闲'); }, get hint() { return t('终端空闲'); }, dot: 'border border-fg-faint' },
  waiting: { get label() { return t('等待输入'); }, get hint() { return t('已完成一轮输出，等待你的输入'); }, dot: 'bg-success' },
  stopped: { get label() { return t('已停止'); }, get hint() { return t('终端已停止'); }, dot: 'bg-fg-faint' },
  error: { get label() { return t('启动失败'); }, get hint() { return t('终端启动失败'); }, dot: 'bg-danger' },
};

// 终端输出是否包含可见字符：光标显隐、标题更新、颜色等纯控制序列和空白不算任务在工作，
// 否则 Claude Code 等 CLI 空闲时的后台刷新会让状态一直停在「运行中」。
const ANSI_SEQUENCE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[@-Z\\-_]|\x1b[ -/]*[0-~]/g;
export const hasVisibleOutput = (data: string) => data.replace(ANSI_SEQUENCE, '').replace(/[\x00-\x20\x7f]/g, '').length > 0;

/** 去掉终端控制序列，得到可供匹配的纯文本；控制序列与控制字符替换成空格，避免光标移动把相邻单词粘在一起 */
export const terminalPlainText = (data: string) => data.replace(ANSI_SEQUENCE, ' ').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/ {2,}/g, ' ');

// CLI 启动后要求确认信任目录或登录的提示。此时自动投递提示词会把回车送进确认框，替用户选中默认选项
const CLI_BLOCKING_PROMPT_RE = /do you trust|trust (?:the (?:files|contents|authors)|this (?:folder|directory|workspace|project))|是否信任|信任(?:此|该|这个)?(?:文件夹|目录|工作区)|select (?:a )?login method|sign in with|not logged in|please (?:log ?in|sign in)|run \/login|authentication required|请(?:先)?登录/i;
export const isCliBlockingPrompt = (text: string) => CLI_BLOCKING_PROMPT_RE.test(text);

// CLI 停在权限 / 操作确认框：Claude Code 的「Do you want to proceed? ❯ 1. Yes」、Codex 的「Would you like to run…」
// 「Press enter to confirm」、通用的 (y/n)。这时往终端输入文字再回车会被当成对确认框的回答
const CLI_APPROVAL_PROMPT_RE = /do you want to (?:proceed|make this edit|create|delete|run|allow|overwrite|apply)|would you like to (?:run|make|apply|allow|proceed)|press enter to (?:confirm|approve)|allow (?:this )?(?:command|edit|action|tool)s?\?|(?:^|\s)(?:[❯›>]\s*)?1[.)]\s*yes\b|\(y\/n\)|\[y\/n\]|是否(?:允许|继续|执行|同意)|允许(?:执行|运行)(?:此|该|这个)?(?:命令|操作)/i;
/** 终端屏幕末尾是否停在权限 / 操作确认框（只看最后 12 行非空内容，避免把会话正文里的字句当成确认框） */
export function isCliApprovalPrompt(screen: readonly string[]): boolean {
  const tail = screen.filter((line) => line.trim()).slice(-12).join('\n');
  return CLI_APPROVAL_PROMPT_RE.test(tail);
}

// CLI 提示账号额度已用尽：Codex 的 You've hit / reached your usage limit、out of credits，
// Claude Code 的 You've hit your (session / weekly) limit、Usage limit reached。临时限流（rate limit）不算
const QUOTA_EXHAUSTED_RE = /you(?:'|\u2019)ve (?:hit|reached) your (?:[a-z-]+ ){0,2}limit|usage limit reached|(?:5-hour|session|weekly) limit reached|out of credits/i;
export const isQuotaExhaustedOutput = (text: string) => QUOTA_EXHAUSTED_RE.test(text);

// xterm.js 在收到 CLI 的终端能力 / 颜色 / 光标位置查询时会自动通过 onData 回传协议应答；
// 这些自动应答不是用户的手动输入，不应递增 inputVersion 导致一键交接 / 审核或模型切换被误取消。
const TERMINAL_PROTOCOL_REPLY_RE = /^(?:\x1b\[[IO]|\x1b\[\??\d+;\d+R|\x1b\[[?>=][\d;]*c|\x1b\[\??[\d;]*n|\x1b\[[?>=]?[\d;]*\$?[uy]|\x1b\]\d+;[^\x07\x1b]*(?:\x07|\x1b\\)|\x1bP[^\x1b]*\x1b\\)+$/;
export const isTerminalProtocolReply = (data: string) => data.length > 0 && TERMINAL_PROTOCOL_REPLY_RE.test(data);

// 进程仍存活的状态（启动中、运行中、空闲、等待输入）
export const isTaskAlive = (status: TaskStatus) => status === 'starting' || status === 'running' || status === 'idle' || status === 'waiting';

export function startOutcome(result?: SessionCreateResult, currentStatus?: TaskStatus): Pick<TaskSession, 'status' | 'errorMessage'> {
  if (!result?.success) return { status: 'error', errorMessage: result?.error || t('终端启动失败') };
  const status = result.reused && (currentStatus === 'running' || currentStatus === 'waiting') ? currentStatus : 'idle';
  return { status, errorMessage: undefined };
}

// 键盘输入或终端尺寸变化后这段时间内的输出视为回显 / 重绘（你打的字、CLI 整屏重画），不算任务在干活，
// 避免在任务里打几个字或拖动窗口就变成「运行中」、4 秒后又转「等待输入」并响提示音。
// 提交后 CLI 的回复会持续好几秒，超过这段时间的输出仍正常计入运行中。
export const USER_ECHO_MS = 1000;
const lastUserActivity = new Map<string, number>();
export const noteUserActivity = (id: string) => { lastUserActivity.set(id, Date.now()); };
export const getLastUserActivityAt = (id: string) => lastUserActivity.get(id) ?? -Infinity;
export const isUserEcho = (id: string, now = Date.now()) => now - (lastUserActivity.get(id) ?? -Infinity) < USER_ECHO_MS;
export const forgetUserActivity = (id: string) => { lastUserActivity.delete(id); };

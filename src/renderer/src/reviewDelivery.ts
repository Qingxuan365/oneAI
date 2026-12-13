import { isCliApprovalPrompt, isCliBlockingPrompt, isQuotaExhaustedOutput } from './taskStatus';
import type { TaskStatus } from './types';

export type ReviewWaitReason = 'busy' | 'approval' | 'draft' | 'unknown';
export type ReviewDeliveryResult = 'submitted' | 'interrupted' | 'retry';

const markers: Record<string, string> = { codex: '›', claude: '❯' };

/** 该 CLI 是否支持按终端输入框提示符核对空草稿与回显后自动回车提交批注 */
export function supportsReviewAutoSubmit(cli: string): boolean {
  return Object.prototype.hasOwnProperty.call(markers, cli);
}

export function reviewComposerText(cli: string, line: string): string | null {
  const marker = markers[cli];
  const text = line.trimStart();
  return marker && (text === marker || text.startsWith(marker + ' ')) ? text.slice(marker.length).trim() : null;
}

export function reviewScreenBlocked(lines: readonly string[]): boolean {
  const tail = lines.filter((line) => line.trim()).slice(-12);
  const text = tail.join('\n');
  return isCliApprovalPrompt(tail) || isCliBlockingPrompt(text) || isQuotaExhaustedOutput(text);
}

export function reviewWaitReason(input: {
  cli: string;
  status: TaskStatus;
  screen: readonly string[] | null;
  cursorLine: string;
  bracketedPaste: boolean;
  hasDraft: boolean;
}): ReviewWaitReason | null {
  if (input.screen && reviewScreenBlocked(input.screen)) return 'approval';
  if (input.hasDraft) return 'draft';
  if (input.status === 'starting' || input.status === 'running') return 'busy';
  if ((input.status !== 'idle' && input.status !== 'waiting') || !input.screen || !input.bracketedPaste) return 'unknown';
  // Require positive evidence of an empty composer at the cursor. Silence or a prompt elsewhere on the screen is insufficient.
  return reviewComposerText(input.cli, input.cursorLine) === '' ? null : 'unknown';
}

export const canSubmitReviewPrompt = (prompt: string) =>
  Boolean(prompt.trim()) && prompt.length <= 60_000 && !/[\x00-\x1f\x7f-\x9f]/.test(prompt);

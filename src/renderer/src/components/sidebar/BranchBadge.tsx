import React from 'react';
import { GitBranch } from 'lucide-react';
import { t } from '../../i18n';

/** 文件夹行与最近任务里的 Git 分支徽标；compact 时只显示图标（分支名留给悬停提示与读屏） */
export const BranchBadge: React.FC<{ branch?: string | null; compact?: boolean }> = ({ branch, compact = false }) => (branch ? (
  <span
    className="flex min-w-0 max-w-[7rem] shrink items-center gap-1 rounded-full bg-violet/10 px-1.5 text-2xs text-violet"
    title={t('Git 分支：{branch}', { branch })}
    data-git-branch
    data-compact={compact ? 'true' : undefined}
  >
    <GitBranch size={10} className="shrink-0" aria-hidden="true" />
    <span className={compact ? 'sr-only' : 'truncate font-mono'}>{branch}</span>
  </span>
) : null);

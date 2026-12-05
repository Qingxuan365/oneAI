import { Clapperboard, CodeXml, PenLine, type LucideIcon } from 'lucide-react';
import type { ProjectWorkflow } from '../../../shared/workflows';
import { t, T } from '../i18n';

export const WORKFLOW_META: Record<ProjectWorkflow, { label: string; hint: string; icon: LucideIcon }> = {
  code: { label: T('编程'), hint: T('多个 AI CLI 并行写代码、审核与交接'), icon: CodeXml },
  video: { label: T('视频创作'), hint: T('Remotion 动画与 OpenChatCut 素材剪辑'), icon: Clapperboard },
  writing: { label: T('写作'), hint: T('选题、草稿与定稿，附写作规则'), icon: PenLine },
};

export const workflowLabel = (workflow: ProjectWorkflow) => t(WORKFLOW_META[workflow].label);

/** 项目类型标记：编程项目是默认类型，不显示；视频与写作显示图标（可带文字） */
export function WorkflowBadge({ workflow, withLabel = false, className = '' }: { workflow: ProjectWorkflow; withLabel?: boolean; className?: string }) {
  if (workflow === 'code') return null;
  const Icon = WORKFLOW_META[workflow].icon;
  const label = workflowLabel(workflow);
  return (
    <span className={`workflow-badge ${className}`} data-workflow-badge={workflow} title={label} aria-label={withLabel ? undefined : label}>
      <Icon size={11} aria-hidden="true" />
      {withLabel && <span>{label}</span>}
    </span>
  );
}

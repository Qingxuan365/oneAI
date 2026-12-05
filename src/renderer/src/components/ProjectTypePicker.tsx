import { Check, Clapperboard, Scissors } from 'lucide-react';
import { PROJECT_WORKFLOWS, REMOTION_SCAFFOLD_COMMAND, type ProjectWorkflow, type VideoWorkflow } from '../../../shared/workflows';
import { WORKFLOW_META } from './WorkflowBadge';
import { t, T } from '../i18n';

const optionCard = (active: boolean) => `hud-item project-option ${active ? 'project-option-on' : ''}`;

/** 新建项目弹窗的「项目类型」三选一：编程、视频创作、写作 */
export function ProjectTypePicker({ value, disabled, onChange }: { value: ProjectWorkflow; disabled?: boolean; onChange: (workflow: ProjectWorkflow) => void }) {
  return (
    <div className="project-type" role="radiogroup" aria-label={t('项目类型')}>
      {PROJECT_WORKFLOWS.map((id) => {
        const { label, hint, icon: Icon } = WORKFLOW_META[id];
        return (
          <button key={id} type="button" role="radio" aria-checked={value === id} disabled={disabled}
            onClick={() => onChange(id)} title={t(hint)}
            className={optionCard(value === id)} data-project-workflow={id}>
            <span className="flex w-full items-center gap-2">
              <span className="project-option-icon h-7 w-7"><Icon size={14} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1 truncate text-ui font-medium text-fg">{t(label)}</span>
              <span className="project-option-check" aria-hidden="true"><Check size={11} /></span>
            </span>
            <span className="line-clamp-2 text-2xs leading-snug text-fg-faint">{t(hint)}</span>
          </button>
        );
      })}
    </div>
  );
}

export const VIDEO_WORKFLOW_LABELS: Record<VideoWorkflow, string> = {
  remotion: T('Remotion 动画'),
  openchatcut: T('OpenChatCut 剪辑'),
};
const VIDEO_WORKFLOW_OPTIONS = [
  { id: 'remotion', icon: Clapperboard, hint: T('用代码制作动画') },
  { id: 'openchatcut', icon: Scissors, hint: T('用多段素材自动剪辑') },
] as const;

export function VideoWorkflowPicker({ value, disabled, onChange }: { value: VideoWorkflow; disabled?: boolean; onChange: (value: VideoWorkflow) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('视频制作方式')}>
      {VIDEO_WORKFLOW_OPTIONS.map(({ id, icon: Icon, hint }) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} disabled={disabled}
          onClick={() => onChange(id)} className={optionCard(value === id)} data-video-workflow={id}>
          <span className="project-option-icon"><Icon size={14} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-ui font-medium text-fg">{t(VIDEO_WORKFLOW_LABELS[id])}</span>
            <span className="block text-2xs text-fg-faint">{t(hint)}</span>
          </span>
          <span className="project-option-check" aria-hidden="true"><Check size={11} /></span>
        </button>
      ))}
    </div>
  );
}

/** 视频项目的「Remotion 脚手架」开关卡片：打开后只建空目录，创建后在终端任务里运行 create-video */
export function RemotionScaffoldOption({ checked, disabled, onToggle }: { checked: boolean; disabled?: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={onToggle} disabled={disabled}
      className={optionCard(checked)} data-project-option="remotion-scaffold" title={REMOTION_SCAFFOLD_COMMAND}>
      <span className="project-option-icon"><Clapperboard size={14} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-ui font-medium text-fg">{t('Remotion 脚手架')}</span>
        <span className="block truncate font-mono text-2xs text-fg-faint">{REMOTION_SCAFFOLD_COMMAND}</span>
      </span>
      <span className="project-option-check" aria-hidden="true"><Check size={11} /></span>
    </button>
  );
}

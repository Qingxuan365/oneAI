import { Check } from 'lucide-react';
import { PROJECT_WORKFLOWS, type ProjectWorkflow } from '../../../../shared/workflows';
import { WORKFLOW_META } from '../WorkflowBadge';
import { t } from '../../i18n';

/** 文件夹右键菜单里的「项目类型」单选组：编程 / 视频创作 / 写作，当前类型打勾 */
export function FolderWorkflowItems({ current, itemClass, onSelect }: { current: ProjectWorkflow; itemClass: string; onSelect: (workflow: ProjectWorkflow) => void }) {
  return (
    <div role="group" aria-label={t('项目类型')} data-folder-workflow-menu>
      <div className="px-2.5 pb-0.5 pt-1 text-footnote font-medium text-fg-faint" aria-hidden="true">{t('项目类型')}</div>
      {PROJECT_WORKFLOWS.map((workflow) => {
        const { label, icon: Icon } = WORKFLOW_META[workflow];
        const checked = workflow === current;
        return (
          <button key={workflow} type="button" role="menuitemradio" aria-checked={checked} className={itemClass}
            data-folder-workflow={workflow} onClick={() => onSelect(workflow)}>
            <Icon size={13} />
            <span className="min-w-0 flex-1 truncate">{t(label)}</span>
            {checked && <Check size={13} className="text-accent" aria-hidden="true" />}
          </button>
        );
      })}
      <div className="my-1 border-t border-line" role="separator" />
    </div>
  );
}

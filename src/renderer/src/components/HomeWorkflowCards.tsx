import { PROJECT_WORKFLOWS, type ProjectWorkflow } from '../../../shared/workflows';
import { WORKFLOW_META } from './WorkflowBadge';
import { t } from '../i18n';

/** 启动页「新建项目」：编程、视频创作、写作三张并排卡片，点击打开预选好类型的新建项目弹窗 */
export function HomeWorkflowCards({ onCreate }: { onCreate: (workflow: ProjectWorkflow) => void }) {
  return (
    <div className="home-workflows mt-2" data-home-workflows>
      {PROJECT_WORKFLOWS.map((workflow) => {
        const { label, hint, icon: Icon } = WORKFLOW_META[workflow];
        return (
          <button key={workflow} type="button" onClick={() => onCreate(workflow)} title={t(hint)}
            className="hud-item home-tile home-workflow group" data-home-workflow={workflow}>
            <span className="home-icon-tile home-icon-tile-lg"><Icon size={17} aria-hidden="true" /></span>
            <span className="block w-full min-w-0">
              <span className="block truncate text-ui font-medium text-fg">{t(label)}</span>
              <span className="mt-0.5 line-clamp-2 block text-2xs leading-snug text-fg-faint">{t(hint)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

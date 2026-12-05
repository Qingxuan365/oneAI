import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck } from 'lucide-react';
import type { Account, CliDef, TaskSession } from '../../types';
import type { ReviewOptions, ReviewScope } from '../../reviewPrompt';
import { BrandIcon } from '../BrandIcon';
import { Modal } from '../Modal';
import { t } from '../../i18n';

interface CustomReviewModalProps {
  task: TaskSession;
  /** 可选的审核 Agent，顺序与一键审核子菜单一致（当前任务的 CLI 排在最后） */
  clis: CliDef[];
  accounts: Account[];
  onClose: () => void;
  onSubmit: (cliId: string, accountId: string | undefined, options: ReviewOptions) => void;
}

/** 一键审核 → 自定义审核：选择审核 Agent（及账号）、上下文范围与补充重点后新建审核任务 */
export function CustomReviewModal({ task, clis, accounts, onClose, onSubmit }: CustomReviewModalProps) {
  const [cliId, setCliId] = useState(() => clis[0]?.id ?? '');
  const [accountId, setAccountId] = useState('');
  const [scope, setScope] = useState<ReviewScope>('recent');
  const [focus, setFocus] = useState('');
  const focusRef = useRef<HTMLInputElement>(null);
  const cliAccounts = useMemo(() => accounts.filter((account) => account.cliId === cliId), [accounts, cliId]);

  const pick = (active: boolean) => `${active ? 'option-active' : 'option'} inline-flex items-center gap-1.5 px-3 py-1.5`;
  const label = 'mb-2 block text-xs font-medium text-fg-muted';

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!cliId) return;
    onSubmit(cliId, accountId || undefined, { scope, focus: focus.trim() || undefined });
  };

  return createPortal(
    <Modal
      isOpen
      onClose={onClose}
      titleId="custom-review-title"
      title={t('自定义审核 · {title}', { title: task.title })}
      icon={<ShieldCheck size={16} className="text-accent" />}
      widthClass="max-w-lg"
      initialFocusRef={focusRef}
      footer={(
        <>
          <button type="button" onClick={onClose} className="btn-secondary">{t('取消')}</button>
          <button type="submit" form="custom-review-form" disabled={!cliId} className="btn-primary" data-custom-review-submit>
            {t('创建审核任务')}
          </button>
        </>
      )}
    >
      <form id="custom-review-form" onSubmit={submit} className="space-y-4" data-custom-review-form>
        <p className="text-xs text-fg-faint">
          {t('根据当前项目的实际改动与任务中的用户指令生成审核指令，在新任务里只输出审核意见，不修改代码。')}
        </p>

        <div>
          <span className={label}>{t('审核 Agent')}</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('审核 Agent')}>
            {clis.map((cli) => (
              <button key={cli.id} type="button" role="radio" aria-checked={cli.id === cliId} data-custom-review-cli={cli.id}
                className={pick(cli.id === cliId)}
                onClick={() => { setCliId(cli.id); setAccountId(''); }}>
                <BrandIcon icon={cli.icon} size={14} />
                <span>{cli.name}</span>
                {cli.id === task.groupId && <span className="text-2xs text-fg-faint">{t('当前')}</span>}
              </button>
            ))}
          </div>
        </div>

        {cliAccounts.length > 0 && (
          <div>
            <span className={label}>{t('账号')}</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('账号')}>
              <button type="button" role="radio" aria-checked={accountId === ''} className={pick(accountId === '')} onClick={() => setAccountId('')}>
                {t('默认账号')}
              </button>
              {cliAccounts.map((account) => (
                <button key={account.id} type="button" role="radio" aria-checked={accountId === account.id} data-custom-review-account={account.id}
                  className={pick(accountId === account.id)} onClick={() => setAccountId(account.id)}>
                  {account.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <span className={label}>{t('上下文范围')}</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('上下文范围')}>
            <button type="button" role="radio" aria-checked={scope === 'recent'} data-custom-review-scope="recent"
              className={pick(scope === 'recent')} onClick={() => setScope('recent')}>
              {t('最近改动与最近指令（推荐）')}
            </button>
            <button type="button" role="radio" aria-checked={scope === 'session'} data-custom-review-scope="session"
              className={pick(scope === 'session')} onClick={() => setScope('session')}>
              {t('整个会话')}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-fg-faint">
            {scope === 'session'
              ? t('附上会话中的全部用户指令，并审核会话期间的所有提交，耗时更长。')
              : t('只审核未提交改动（没有时审最近一次提交）和最近一条指令，上下文更聚焦。')}
          </p>
        </div>

        <div>
          <label htmlFor="custom-review-focus" className={label}>{t('补充审核重点（可选）')}</label>
          <input
            id="custom-review-focus"
            ref={focusRef}
            type="text"
            value={focus}
            maxLength={400}
            onChange={(e) => setFocus(e.target.value)}
            className="input"
            placeholder={t('例如：重点检查并发与错误处理（回车直接创建）')}
            data-custom-review-focus
          />
        </div>
      </form>
    </Modal>,
    document.body,
  );
}

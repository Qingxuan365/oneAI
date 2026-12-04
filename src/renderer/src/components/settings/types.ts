import type { AppSettings } from '../../types';

/** 各设置分页共用的属性：当前设置与局部更新函数 */
export interface SettingsTabProps {
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => void;
}

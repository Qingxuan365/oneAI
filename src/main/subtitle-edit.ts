import { ipcMain } from 'electron';
import { applySubtitleTextEdits, isEditableSubtitle, MAX_SUBTITLE_EDIT_BYTES } from '../shared/subtitleEdits';
import { resolveProjectFile } from './fs-utils';
import { savePreview } from './file-preview';
import { t } from './i18n';

export async function saveSubtitleEdits(cwd: unknown, candidate: unknown, original: unknown, edits: unknown): Promise<{ ok: boolean; message?: string }> {
  const invalid = () => ({ ok: false, message: t('字幕内容无效、格式不受支持或文件过大。') });
  if (typeof original !== 'string' || original.includes('\0') || Buffer.byteLength(original) > MAX_SUBTITLE_EDIT_BYTES) return invalid();
  const file = await resolveProjectFile(cwd, candidate);
  if (!file || !isEditableSubtitle(file)) return invalid();
  const next = applySubtitleTextEdits(original, file, edits);
  if (next === null || Buffer.byteLength(next) > MAX_SUBTITLE_EDIT_BYTES) return invalid();
  return savePreview(String(cwd), file, next, original);
}

export function setupSubtitleEdit() {
  ipcMain.handle('subtitle:save-edits', (_event, cwd, file, original, edits) => saveSubtitleEdits(cwd, file, original, edits));
}

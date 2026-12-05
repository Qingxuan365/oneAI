import { ipcMain } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizePathKey, resolveProjectFile } from './fs-utils';
import { applySubtitleTextEdits, isEditableSubtitle, MAX_SUBTITLE_EDIT_BYTES } from '../shared/subtitleEdits';
import { t } from './i18n';

const saving = new Set<string>();
const textDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

async function readUtf8(file: string) {
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_SUBTITLE_EDIT_BYTES) throw new Error('size');
    const data = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await handle.read(data, 0, data.length, 0);
    if (bytesRead !== stat.size) throw new Error('changed');
    return { text: textDecoder.decode(data.subarray(0, bytesRead)), mode: stat.mode };
  } finally { await handle.close(); }
}

export async function saveSubtitleEdits(cwd: unknown, candidate: unknown, original: unknown, edits: unknown): Promise<{ ok: boolean; message?: string }> {
  const invalid = () => ({ ok: false, message: t('字幕内容无效、格式不受支持或文件过大。') });
  if (typeof original !== 'string' || original.includes('\0') || Buffer.byteLength(original) > MAX_SUBTITLE_EDIT_BYTES) return invalid();
  const file = await resolveProjectFile(cwd, candidate);
  if (!file || !isEditableSubtitle(file)) return invalid();
  const key = normalizePathKey(file);
  const conflict = () => ({ ok: false, message: t('文件已被外部修改，请保留编辑内容并重新读取文件') });
  if (saving.has(key)) return conflict();
  saving.add(key);
  let temp: string | undefined;
  try {
    const next = applySubtitleTextEdits(original, file, edits);
    if (next === null || Buffer.byteLength(next) > MAX_SUBTITLE_EDIT_BYTES) return invalid();
    const current = await readUtf8(file).catch(() => null);
    if (!current) return invalid();
    if (current.text !== original) return conflict();
    temp = path.join(path.dirname(file), `.oneai-subtitle-${randomUUID()}.tmp`);
    await fs.writeFile(temp, next, { flag: 'wx', mode: current.mode });
    if ((await readUtf8(file)).text !== original) return conflict();
    await fs.rename(temp, file);
    return { ok: true };
  } catch { return { ok: false, message: t('保存失败') }; }
  finally {
    if (temp) await fs.unlink(temp).catch(() => {});
    saving.delete(key);
  }
}

export function setupSubtitleEdit() {
  ipcMain.handle('subtitle:save-edits', (_event, cwd, file, original, edits) => saveSubtitleEdits(cwd, file, original, edits));
}

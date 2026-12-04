import type fs from 'node:fs';
import { normalizePathKey, setBoundedMap } from './fs-utils';
import { estimateModelCostUsd } from './model-pricing';
import { parseClaude, parseCodex } from './usage-stats';

/**
 * 任务花费：按任务对应的会话文件，用 Dashboard 同一套解析与公开 API 价格表估算美元成本。
 * 会话还在写入时文件会不断变大，同一文件最多每分钟重新解析一次，期间返回上次结果。
 */
const REPARSE_MS = 60_000;
const MAX_CACHE = 300;

interface CostEntry {
  model: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

const cache = new Map<string, { size: number; mtimeMs: number; parsedAt: number; cost: number | null }>();

/** 各条请求按各自模型计价后相加；单条缺少模型名时用 fallbackModel 兜底；没有一条能计价时返回 null（未收录的模型不猜价格） */
export function costOfEntries(entries: readonly CostEntry[], fallbackModel = ''): number | null {
  let total = 0;
  let priced = false;
  for (const entry of entries) {
    const cost = estimateModelCostUsd(entry.model || fallbackModel, entry);
    if (cost === null) continue;
    total += cost;
    priced = true;
  }
  return priced ? total : null;
}

export async function sessionCostUsd(
  kind: 'claude' | 'codex',
  file: string,
  stat: Pick<fs.Stats, 'size' | 'mtimeMs'>,
  options?: { now?: number; force?: boolean; fallbackModel?: string },
): Promise<number | undefined> {
  const now = options?.now ?? Date.now();
  const force = options?.force === true;
  const fallbackModel = options?.fallbackModel ?? '';
  const key = `${kind}:${normalizePathKey(file)}`;
  const hit = cache.get(key);
  if (hit && hit.size === stat.size && hit.mtimeMs === stat.mtimeMs) return hit.cost ?? undefined;
  if (!force && hit && now - hit.parsedAt < REPARSE_MS) return hit.cost ?? undefined;
  try {
    const parsed = kind === 'claude' ? await parseClaude(file) : await parseCodex(file);
    const cost = costOfEntries(parsed.entries, fallbackModel);
    setBoundedMap(cache, key, { size: stat.size, mtimeMs: stat.mtimeMs, parsedAt: now, cost }, MAX_CACHE);
    return cost ?? undefined;
  } catch {
    return hit?.cost ?? undefined;
  }
}

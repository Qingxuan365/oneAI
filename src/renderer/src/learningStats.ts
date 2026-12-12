export interface LearningRecord {
  id: string;
  date: string;
  content: string;
  minutes: number;
}

export interface LearningData {
  goal: number;
  records: LearningRecord[];
}

export const LEARNING_STORAGE_KEY = 'oneai-learning-v1';

export function learningDate(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function validLearningRecord(value: unknown, today = learningDate()): value is LearningRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as LearningRecord;
  if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date > today) return false;
  const date = new Date(`${r.date}T12:00:00`);
  return Number.isFinite(date.getTime()) && learningDate(date) === r.date
    && typeof r.id === 'string' && r.id.length > 0
    && typeof r.content === 'string' && r.content.trim().length > 0 && r.content.length <= 500
    && Number.isInteger(r.minutes) && r.minutes >= 1 && r.minutes <= 1440;
}

export function parseLearningData(raw: string | null): LearningData {
  if (raw === null) return { goal: 60, records: [] };
  const data = JSON.parse(raw) as LearningData;
  if (!data || !Number.isInteger(data.goal) || data.goal < 1 || data.goal > 1440
    || !Array.isArray(data.records) || data.records.length > 10000
    || !data.records.every((r) => validLearningRecord(r, '9999-12-31'))
    || new Set(data.records.map((r) => r.id)).size !== data.records.length) throw new Error('Invalid learning data');
  return data;
}

export function learningTrend(records: LearningRecord[], days: number, now = new Date()) {
  const totals = new Map<string, number>();
  for (const r of records) totals.set(r.date, (totals.get(r.date) ?? 0) + r.minutes);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + index + 1, 12);
    const key = learningDate(date);
    return { date: key, minutes: totals.get(key) ?? 0 };
  });
}

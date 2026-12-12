import { useState } from 'react';
import { LEARNING_STORAGE_KEY, parseLearningData, validLearningRecord, type LearningData, type LearningRecord } from '../learningStats';
import { t } from '../i18n';

export function useLearningStats() {
  const [initial] = useState(() => {
    try { return { data: parseLearningData(localStorage.getItem(LEARNING_STORAGE_KEY)), failed: false }; }
    catch { return { data: { goal: 60, records: [] } as LearningData, failed: true }; }
  });
  const [data, setData] = useState(initial.data);
  const [error, setError] = useState('');
  const save = (next: LearningData) => {
    if (initial.failed) return false;
    try {
      localStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify(next));
      setData(next);
      setError('');
      return true;
    } catch { setError(t('保存失败，请检查本机存储空间后重试。')); return false; }
  };
  return {
    data, error: initial.failed ? t('学习数据读取失败，已停止写入以保护原有记录。') : error,
    blocked: initial.failed,
    saveRecord(record: LearningRecord) {
      if (!validLearningRecord(record) || (!data.records.some((r) => r.id === record.id) && data.records.length >= 10000)) {
        setError(t('记录无效或已达 10000 条上限。')); return false;
      }
      const exists = data.records.some((r) => r.id === record.id);
      return save({ ...data, records: exists ? data.records.map((r) => r.id === record.id ? record : r) : [...data.records, record] });
    },
    saveGoal(goal: number) {
      if (!Number.isInteger(goal) || goal < 1 || goal > 1440) { setError(t('每日目标须为 1 至 1440 分钟的整数。')); return false; }
      return save({ ...data, goal });
    },
  };
}

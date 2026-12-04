import { useCallback, useEffect, useRef, useState } from 'react';
import { playRestReminderVoice, stopRestReminderVoice } from '../restReminderVoice';

const appOpenedAt = Date.now();

/** 设置里的提醒间隔规整为 1--12 小时的整数 */
export function normalizeReminderHours(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.min(12, Math.trunc(value))) : 1;
}

/**
 * 工作时长休息提醒：从应用启动起算，每满设定的小时数提醒一次（第 N 次提醒时已工作 N × 设定小时）；
 * 改动时长后按新间隔排到下一个整倍数时刻，不补弹。
 */
export function useWorkReminder(intervalHours: number, voiceEnabled: boolean) {
  const hours = normalizeReminderHours(intervalHours);
  const [visible, setVisible] = useState(false);
  const [workedHours, setWorkedHours] = useState(hours);
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;

  useEffect(() => {
    const interval = hours * 60 * 60 * 1000;
    let timer = 0;
    const schedule = () => {
      const nextCount = Math.floor((Date.now() - appOpenedAt) / interval) + 1;
      timer = window.setTimeout(() => {
        const worked = nextCount * hours;
        setWorkedHours(worked);
        setVisible(true);
        if (voiceEnabledRef.current) void playRestReminderVoice(worked);
        schedule();
      }, appOpenedAt + nextCount * interval - Date.now());
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [hours]);

  const dismiss = useCallback(() => {
    stopRestReminderVoice();
    setVisible(false);
  }, []);

  return { workReminderVisible: visible, workedHours, dismissWorkReminder: dismiss };
}

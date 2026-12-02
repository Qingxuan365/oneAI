import { getLanguage, Language } from './i18n';

const MIN_REMINDER_HOUR = 1;
const MAX_REMINDER_HOUR = 12;
const DEFAULT_REMINDER_VOICE_VOLUME = 0.88;

let activeAudio: HTMLAudioElement | null = null;

/** 把工作小时数与界面语言映射到内置离线温柔女声 MP3 路径 */
export function resolveRestReminderAudioPath(hours: number, language: Language = getLanguage()): string {
  const langDir: Language = language === 'en' || language === 'zh-TW' ? language : 'zh-CN';
  const rounded = Number.isFinite(hours) ? Math.trunc(hours) : 0;
  const slot = rounded >= MIN_REMINDER_HOUR && rounded <= MAX_REMINDER_HOUR ? String(rounded) : 'long';
  return `./audio/rest-reminder/${langDir}/${slot}.mp3`;
}

/** 停止当前正在播放或试听的休息提醒语音 */
export function stopRestReminderVoice(): void {
  if (!activeAudio) return;
  try {
    activeAudio.pause();
    activeAudio.currentTime = 0;
  } catch { /* ignore */ }
  activeAudio = null;
}

/** 播放内置离线温柔女声休息提醒（不调用系统机械 speechSynthesis） */
export async function playRestReminderVoice(hours: number, language: Language = getLanguage(), volume = DEFAULT_REMINDER_VOICE_VOLUME): Promise<boolean> {
  if (typeof Audio === 'undefined') return false;
  stopRestReminderVoice();
  try {
    const audio = new Audio(resolveRestReminderAudioPath(hours, language));
    audio.preload = 'auto';
    audio.volume = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULT_REMINDER_VOICE_VOLUME;
    activeAudio = audio;
    const clearIfCurrent = () => {
      if (activeAudio === audio) activeAudio = null;
    };
    audio.addEventListener('ended', clearIfCurrent, { once: true });
    audio.addEventListener('error', clearIfCurrent, { once: true });
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

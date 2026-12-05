import React from 'react';

/** 历史会话与提示词历史共用：时间格式、按日期分段与关键词高亮 */
export function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 按本地日期分段：今天 / 昨天 / 更早 */
export function dayGroup(timestamp: number): '今天' | '昨天' | '更早' {
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  if (timestamp >= startOfToday) return '今天';
  if (timestamp >= startOfToday - 86_400_000) return '昨天';
  return '更早';
}

/** 高亮搜索关键词（多个关键词按空白拆分，忽略大小写） */
export function highlight(text: string, keywords: string[]): React.ReactNode {
  if (keywords.length === 0) return text;
  const pattern = new RegExp(`(${keywords.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  const parts = text.split(pattern);
  return parts.map((part, index) => (index % 2 === 1 ? <mark key={index} className="history-mark">{part}</mark> : part));
}

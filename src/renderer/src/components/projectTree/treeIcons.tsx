import React from 'react';
import { BookOpen, Database, File, FileArchive, FileBox, FileCode2, FileCog, FileImage, FileJson, FileKey2, FileMusic, FileSpreadsheet, FileTerminal, FileText, FileType2, FileVideo, Folder, FolderOpen, Presentation } from 'lucide-react';
import type { DirectoryTreeEntry } from '../../types';
import { ARCHIVE_EXTS, AUDIO_EXTS, BINARY_EXTS, CODE_EXTS, CONFIG_EXTS, CONFIG_NAMES, DB_EXTS, DOC_EXTS, EBOOK_EXTS, FONT_EXTS, IMAGE_EXTS, JSON_EXTS, KEY_EXTS, SCRIPT_EXTS, SHEET_EXTS, SLIDE_EXTS, TEXT_EXTS, VIDEO_EXTS } from '../../projectTreeModel';

export function renderEntryIcon(entry: DirectoryTreeEntry, isExpanded: boolean): React.ReactNode {
  if (entry.isDir) {
    return isExpanded
      ? <FolderOpen size={15} className="shrink-0 text-accent" aria-hidden="true" />
      : <Folder size={15} className="shrink-0 text-accent" aria-hidden="true" />;
  }
  const lower = entry.name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  const ext = dot >= 0 ? lower.slice(dot + 1) : '';
  if (IMAGE_EXTS.has(ext)) return <FileImage size={15} className="shrink-0 text-violet" aria-hidden="true" />;
  if (VIDEO_EXTS.has(ext)) return <FileVideo size={15} className="shrink-0 text-danger" aria-hidden="true" />;
  if (AUDIO_EXTS.has(ext)) return <FileMusic size={15} className="shrink-0 text-violet" aria-hidden="true" />;
  if (SHEET_EXTS.has(ext)) return <FileSpreadsheet size={15} className="shrink-0 text-success" aria-hidden="true" />;
  if (SLIDE_EXTS.has(ext)) return <Presentation size={15} className="shrink-0 text-warning" aria-hidden="true" />;
  if (ext === 'pdf') return <FileText size={15} className="shrink-0 text-danger" aria-hidden="true" />;
  if (DOC_EXTS.has(ext)) return <FileText size={15} className="shrink-0 text-accent" aria-hidden="true" data-file-icon="doc" />;
  if (EBOOK_EXTS.has(ext)) return <BookOpen size={15} className="shrink-0 text-warning" aria-hidden="true" />;
  if (SCRIPT_EXTS.has(ext)) return <FileTerminal size={15} className="shrink-0 text-success" aria-hidden="true" />;
  if (FONT_EXTS.has(ext)) return <FileType2 size={15} className="shrink-0 text-violet" aria-hidden="true" />;
  if (BINARY_EXTS.has(ext)) return <FileBox size={15} className="shrink-0 text-violet" aria-hidden="true" />;
  if (KEY_EXTS.has(ext)) return <FileKey2 size={15} className="shrink-0 text-warning" aria-hidden="true" />;
  if (DB_EXTS.has(ext)) return <Database size={15} className="shrink-0 text-accent" aria-hidden="true" />;
  if (JSON_EXTS.has(ext)) return <FileJson size={15} className="shrink-0 text-warning" aria-hidden="true" />;
  if (CODE_EXTS.has(ext)) return <FileCode2 size={15} className="shrink-0 text-accent" aria-hidden="true" />;
  if (TEXT_EXTS.has(ext)) return <FileText size={15} className="shrink-0 text-success" aria-hidden="true" />;
  if (ARCHIVE_EXTS.has(ext)) return <FileArchive size={15} className="shrink-0 text-fg-faint" aria-hidden="true" />;
  if (CONFIG_EXTS.has(ext) || CONFIG_NAMES.has(lower) || entry.name.startsWith('.')) {
    return <FileCog size={15} className="shrink-0 text-fg-subtle" aria-hidden="true" />;
  }
  return <File size={15} className="shrink-0 text-fg-subtle" aria-hidden="true" data-file-icon="generic" />;
}

/** 搜索结果里高亮关键词 */
export function highlightKeywords(text: string, keywords: string[]): React.ReactNode {
  if (keywords.length === 0) return text;
  const pattern = new RegExp(`(${keywords.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(pattern).map((part, index) => (index % 2 === 1 ? <mark key={index} className="history-mark">{part}</mark> : part));
}

export function getTreeItemButtons(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button[role="treeitem"]'));
}

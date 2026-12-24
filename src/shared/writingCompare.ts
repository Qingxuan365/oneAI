export interface WritingRevision { text: string; savedAt: number; name: string }
export interface WritingHistory {
  revision: number;
  recovery?: WritingRevision;
  versions: WritingRevision[];
}
export type WritingUpdate = { revision: number } & (
  | { type: 'draft'; text: string }
  | { type: 'clear' }
  | { type: 'snapshot'; text: string; name: string }
);

export const MAX_COMPARISON_BYTES = 256 * 1024;
export interface WritingBaseline {
  text: string;
  source: 'snapshot' | 'git';
  savedAt?: number;
}

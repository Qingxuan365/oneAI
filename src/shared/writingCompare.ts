export const MAX_COMPARISON_BYTES = 256 * 1024;
export interface WritingBaseline {
  text: string;
  source: 'snapshot' | 'git';
  savedAt?: number;
}

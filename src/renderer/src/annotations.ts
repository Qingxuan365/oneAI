import type { AnnotationAnchor, ReviewAnnotation } from '../../shared/annotations';
import { formatLineRef, formatMediaTime, relativeToCwd, type TerminalPrompt } from './previewSelection';

export function annotationTime(anchor: Extract<AnnotationAnchor, { kind: 'video' }>) {
  return anchor.endSeconds === undefined ? formatMediaTime(anchor.seconds)
    : anchor.seconds.toFixed(3) + ' s -- ' + anchor.endSeconds.toFixed(3) + ' s';
}

export function videoFrameAt(seconds: number, fps?: number): number | undefined {
  if (!Number.isFinite(seconds) || seconds < 0 || !fps || !Number.isFinite(fps) || fps < 1 || fps > 1000) return undefined;
  return Math.floor(seconds * fps + 1e-6);
}

export function sortAnnotations(items: ReviewAnnotation[]): ReviewAnnotation[] {
  const position = (anchor: AnnotationAnchor) => anchor.kind === 'video' ? anchor.seconds : (anchor.startLine ?? Infinity);
  return [...items].sort((a, b) => position(a.anchor) - position(b.anchor));
}

// C0/C1 controls must never reach an interactive terminal as part of a note or quote.
function clean(text: string): string {
  return text.replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function buildReviewPrompt(items: ReviewAnnotation[], filePath: string, cwd: string, introduction: string): TerminalPrompt | null {
  const path = clean(relativeToCwd(filePath, cwd));
  const lines = sortAnnotations(items).filter((item) => clean(item.note)).map(({ anchor, note }, index) => {
    const source = anchor.kind === 'text'
      ? [formatLineRef(path, anchor.startLine, anchor.endLine), clean(anchor.quote)]
      : [`${path} @ ${annotationTime(anchor)}`, anchor.frame === undefined ? '' : `frame ${anchor.frame}`, clean(anchor.cue ?? ''), anchor.image ?? ''];
    return `${index + 1}. ${source.filter(Boolean).join(' | ')} — ${clean(note)}`;
  });
  if (!lines.length) return null;
  return { multiline: [introduction, ...lines].join('\n'), singleLine: [introduction, ...lines].join(' | ') };
}

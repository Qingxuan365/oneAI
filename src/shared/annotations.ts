export const MAX_ANNOTATIONS = 50;
export const MAX_ANNOTATION_NOTE = 500;
export const MAX_ANNOTATION_QUOTE = 300;

export type AnnotationAnchor =
  | { kind: 'text'; quote: string; startLine?: number; endLine?: number }
  | { kind: 'video'; seconds: number; endSeconds?: number; frame?: number; cue?: string; image?: string };

export interface ReviewAnnotation {
  id: string;
  note: string;
  anchor: AnnotationAnchor;
}

const idPattern = /^[a-f0-9-]{36}$/;
export const annotationImagePattern = /^\.tmp\/oneai-annotations\/[a-f0-9-]{36}\.png$/;

export function isReviewAnnotation(value: unknown): value is ReviewAnnotation {
  if (!value || typeof value !== 'object') return false;
  const { id, note, anchor } = value as ReviewAnnotation;
  if (typeof id !== 'string' || !idPattern.test(id) || typeof note !== 'string' || note.length > MAX_ANNOTATION_NOTE || !anchor) return false;
  if (anchor.kind === 'text') {
    const validLine = (line: unknown) => line === undefined || (Number.isSafeInteger(line) && Number(line) > 0);
    return typeof anchor.quote === 'string' && anchor.quote.length <= MAX_ANNOTATION_QUOTE && Boolean(anchor.quote.trim())
      && validLine(anchor.startLine) && validLine(anchor.endLine)
      && (anchor.endLine === undefined || (anchor.startLine !== undefined && anchor.endLine >= anchor.startLine));
  }
  return anchor.kind === 'video' && Number.isFinite(anchor.seconds) && anchor.seconds >= 0
    && (anchor.endSeconds === undefined || (Number.isFinite(anchor.endSeconds) && anchor.endSeconds > anchor.seconds))
    && (anchor.frame === undefined || (Number.isSafeInteger(anchor.frame) && anchor.frame >= 0))
    && (anchor.cue === undefined || (typeof anchor.cue === 'string' && anchor.cue.length <= MAX_ANNOTATION_QUOTE))
    && (anchor.image === undefined || (typeof anchor.image === 'string' && annotationImagePattern.test(anchor.image)));
}

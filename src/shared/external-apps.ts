/**
 * 文件太大或格式不适合内置预览时，提示用户用哪类软件打开，并决定是否提供「用默认程序打开」。
 * 只列文档、表格、媒体等数据文件；可执行文件、脚本、快捷方式不在清单里，主进程据此拒绝打开，避免误运行程序。
 */
export type ExternalAppKind = 'pdf' | 'sheet' | 'slides' | 'document' | 'text' | 'image' | 'video' | 'audio' | 'archive' | 'web' | 'design';

const KIND_BY_EXT: Record<string, ExternalAppKind> = {};
const register = (kind: ExternalAppKind, exts: string) => { for (const ext of exts.split(' ')) KIND_BY_EXT[ext] = kind; };
register('pdf', '.pdf');
register('sheet', '.xlsx .xlsm .xls .csv .tsv .ods .numbers');
register('slides', '.pptx .pptm .ppt .odp .key');
register('document', '.docx .doc .odt .rtf .pages .epub');
register('text', '.txt .md .markdown .log .json .jsonl .yaml .yml .xml .toml .ini .srt .vtt .ass .sql');
register('image', '.png .jpg .jpeg .gif .webp .bmp .svg .ico .tif .tiff .heic .avif .raw .cr2 .nef .arw .dng');
register('video', '.mp4 .m4v .webm .mov .ogv .mkv .avi .flv .wmv .mts .m2ts .3gp');
register('audio', '.mp3 .wav .flac .m4a .aac .ogg .oga .opus .wma .aiff .aif');
register('archive', '.zip .rar .7z .tar .gz .tgz .bz2 .xz .zst .cab .iso');
register('web', '.html .htm');
register('design', '.psd .ai .sketch .fig .xd .prproj .aep .drp .blend .fbx .obj .glb .gltf');

export function externalAppKindOf(filePath: string): ExternalAppKind | null {
  const match = /\.[^.\\/]+$/.exec(String(filePath || '').toLowerCase());
  return match ? KIND_BY_EXT[match[0]] ?? null : null;
}

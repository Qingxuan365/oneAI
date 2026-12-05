import fs, { type FileHandle } from 'node:fs/promises';

interface Box { type: string; start: number; end: number }

async function read(handle: FileHandle, position: number, size: number): Promise<Buffer> {
  const buffer = Buffer.alloc(size);
  const { bytesRead } = await handle.read(buffer, 0, size, position);
  if (bytesRead !== size) throw new Error('Incomplete MP4 box');
  return buffer;
}

async function* children(handle: FileHandle, parent: Box): AsyncGenerator<Box> {
  let position = parent.start;
  for (let count = 0; position + 8 <= parent.end && count < 256; count++) {
    const header = await read(handle, position, 8);
    let size = header.readUInt32BE(0);
    let headerSize = 8;
    if (size === 1) {
      if (position + 16 > parent.end) return;
      size = Number((await read(handle, position + 8, 8)).readBigUInt64BE());
      headerSize = 16;
    } else if (size === 0) size = parent.end - position;
    if (!Number.isSafeInteger(size) || size < headerSize || size > parent.end - position) return;
    yield { type: header.toString('ascii', 4, 8), start: position + headerSize, end: position + size };
    position += size;
  }
}

async function find(handle: FileHandle, parent: Box, type: string): Promise<Box | undefined> {
  for await (const child of children(handle, parent)) {
    if (child.type === type) return child;
  }
}

/** Read the constant frame rate from MP4 timing metadata without reading video samples. */
export async function readMp4FrameRate(file: string): Promise<number | null> {
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    const movie = await find(handle, { type: '', start: 0, end: stat.size }, 'moov');
    if (!movie || await find(handle, movie, 'mvex')) return null;
    let rate: number | null = null;
    for await (const track of children(handle, movie)) {
      if (track.type !== 'trak') continue;
      const media = await find(handle, track, 'mdia');
      if (!media) continue;
      const handler = await find(handle, media, 'hdlr');
      if (!handler || handler.end - handler.start < 12 || (await read(handle, handler.start + 8, 4)).toString('ascii') !== 'vide') continue;
      if (rate !== null) return null;
      const header = await find(handle, media, 'mdhd');
      const info = await find(handle, media, 'minf');
      const table = info && await find(handle, info, 'stbl');
      const timing = table && await find(handle, table, 'stts');
      if (!header || header.end - header.start < 16 || !timing || timing.end - timing.start < 16) return null;
      const data = await read(handle, timing.start, 16);
      if (data.readUInt32BE(4) !== 1 || data.readUInt32BE(8) === 0) return null;
      const version = (await read(handle, header.start, 1))[0];
      const offset = version === 0 ? 12 : 20;
      if (version > 1 || header.start + offset + 4 > header.end) return null;
      const fps = (await read(handle, header.start + offset, 4)).readUInt32BE() / data.readUInt32BE(12);
      if (!Number.isFinite(fps) || fps < 1 || fps > 1000) return null;
      rate = fps;
    }
    return rate;
  } finally {
    await handle.close();
  }
}

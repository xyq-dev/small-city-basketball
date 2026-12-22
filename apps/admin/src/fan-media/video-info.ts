type VideoInfo = { fps?: number; width?: number; height?: number; durationMs?: number };

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const previewPath = new RegExp(`^/v1/orgs/${uuid}/fan-media/items/${uuid}/preview$`, 'i');
const maxMoov = 2 * 1024 * 1024;
const maxRequests = 6;
const initialWindow = 4096;

function code(view: DataView, offset: number) {
  return String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + offset, 4));
}

// ISO BMFF / QuickTime boxes can have a 32-bit size, an extended size, or run to EOF.
function box(view: DataView, offset: number, available: number) {
  const length = view.getUint32(offset);
  const header = length === 1 ? 16 : 8;
  const size = length === 1 ? Number(view.getBigUint64(offset + 8)) : length || available;
  if (!Number.isSafeInteger(size) || size < header || size > available) throw new RangeError();
  return { name: code(view, offset + 4), size, header };
}

function* children(view: DataView, limit: { boxes: number }) {
  for (let offset = 0; offset < view.byteLength;) {
    if (--limit.boxes < 0) throw new RangeError();
    const { name, size, header } = box(view, offset, view.byteLength - offset);
    yield {
      name,
      data: new DataView(view.buffer, view.byteOffset + offset + header, size - header),
    };
    offset += size;
  }
}

function dimensions(track?: DataView): VideoInfo {
  if (!track || track.byteLength < 84 || track.getUint8(0) > 1) return {};
  const matrix = track.getUint8(0) === 1 ? 52 : 40;
  if (track.byteLength < matrix + 44) return {};
  const width = Math.round(track.getUint32(matrix + 36) / 65536);
  const height = Math.round(track.getUint32(matrix + 40) / 65536);
  if (!width || !height) return {};
  const [a, b, c, d] = [0, 4, 12, 16].map((i) => Math.abs(track.getInt32(matrix + i)));
  if (a === 65536 && d === 65536 && b === 0 && c === 0) return { width, height };
  if (b === 65536 && c === 65536 && a === 0 && d === 0) return { width: height, height: width };
  return {};
}

function timing(mdhd?: DataView, stts?: DataView): VideoInfo {
  if (!mdhd || mdhd.byteLength < 20 || mdhd.getUint8(0) > 1) return {};
  const long = mdhd.getUint8(0) === 1;
  if (long && mdhd.byteLength < 32) return {};
  const scale = mdhd.getUint32(long ? 20 : 12);
  if (!scale) return {};
  const duration = long ? Number(mdhd.getBigUint64(24)) : mdhd.getUint32(16);
  const result: VideoInfo = {};
  if (duration && Number.isSafeInteger(duration) && (long || duration !== 0xffffffff))
    result.durationMs = Math.round((duration / scale) * 1000);

  // Sum all time-to-sample runs. The first delta alone is wrong for variable-rate clips.
  if (!stts || stts.byteLength < 8 || stts.getUint8(0) !== 0) return result;
  const runs = stts.getUint32(4);
  if (!runs || runs > 131072 || stts.byteLength !== 8 + runs * 8) return result;
  let samples = 0;
  let ticks = 0;
  for (let i = 8; i < stts.byteLength; i += 8) {
    const count = stts.getUint32(i);
    const delta = stts.getUint32(i + 4);
    if (!count || !delta) return result;
    samples += count;
    ticks += count * delta;
    if (!Number.isSafeInteger(ticks)) return result;
  }
  result.fps = (samples * scale) / ticks;
  result.durationMs ??= Math.round((ticks / scale) * 1000);
  return result;
}

function parseMovie(bytes: Uint8Array): VideoInfo {
  const limit = { boxes: 4096 };
  const child = (parent: DataView | undefined, name: string) => {
    if (parent)
      for (const entry of children(parent, limit)) if (entry.name === name) return entry.data;
  };
  const movie = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const { name, data } of children(movie, limit)) {
    if (name !== 'trak') continue;
    const media = child(data, 'mdia');
    const handler = child(media, 'hdlr');
    if (!handler || handler.byteLength < 12 || code(handler, 8) !== 'vide') continue;
    const table = child(child(media, 'minf'), 'stbl');
    const info = {
      ...dimensions(child(data, 'tkhd')),
      ...timing(child(media, 'mdhd'), child(table, 'stts')),
    };
    if (info.width || info.fps || info.durationMs) return info;
  }
  return {};
}

/** Read only the authenticated preview. Unsupported or corrupt metadata remains unknown. */
export async function probeVideo(
  url: string,
  byteLength: number,
  signal: AbortSignal,
): Promise<VideoInfo> {
  signal.throwIfAborted();
  if (!previewPath.test(url) || !Number.isSafeInteger(byteLength) || byteLength < 16) return {};
  let requests = 0;
  async function read(start: number, length: number) {
    signal.throwIfAborted();
    if (++requests > maxRequests) throw new RangeError();
    const end = start + length - 1;
    const res = await fetch(url, {
      signal,
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      headers: { Range: `bytes=${start}-${end}` },
    });
    if (
      res.status !== 206 ||
      res.headers.get('content-range') !== `bytes ${start}-${end}/${byteLength}` ||
      res.headers.get('content-length') !== String(length) ||
      (res.headers.get('content-encoding') ?? 'identity') !== 'identity'
    ) {
      await res.body?.cancel();
      throw new RangeError();
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    signal.throwIfAborted();
    if (bytes.length !== length) throw new RangeError();
    return bytes;
  }

  try {
    // Read neighbouring headers in one request. Skip the media payload by its declared
    // size, then usually a single tail request covers the entire trailing moov.
    let windowStart = 0;
    let bytes = await read(0, Math.min(byteLength, initialWindow));
    let offset = 0;
    for (let boxes = 0; boxes < 64 && offset + 8 <= byteLength; boxes++) {
      const left = byteLength - offset;
      if (offset + Math.min(16, left) > windowStart + bytes.length) {
        windowStart = offset;
        bytes = await read(offset, left <= 256 * 1024 ? left : initialWindow);
      }
      const position = offset - windowStart;
      const { name, size, header } = box(new DataView(bytes.buffer), position, left);
      if (!offset && (name !== 'ftyp' || size < header + 4)) return {};
      if (name === 'moov') {
        if (size > maxMoov) return {};
        const prefix = bytes.subarray(position + header, position + size);
        if (prefix.length === size - header) return parseMovie(prefix);
        const payload = new Uint8Array(size - header);
        payload.set(prefix);
        payload.set(
          await read(offset + header + prefix.length, payload.length - prefix.length),
          prefix.length,
        );
        return parseMovie(payload);
      }
      offset += size;
    }
  } catch {
    signal.throwIfAborted();
  }
  return {};
}

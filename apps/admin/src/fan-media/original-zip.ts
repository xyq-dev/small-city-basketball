// Originals are already compressed. Store their exact bytes in a single bounded
// ZIP32 archive. Never queue multiple browser downloads for one user gesture.
export const zipMaxBytes = 128 * 1024 * 1024;
export const zipMaxCount = 1000;

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value >>> 0;
});

function uniqueName(filename: string, names: Set<string>) {
  const dot = filename.lastIndexOf('.');
  let name = filename;
  for (let n = 1; names.has(name.toLowerCase()); n++)
    name = filename.slice(0, dot) + ' (' + n + ')' + filename.slice(dot);
  names.add(name.toLowerCase());
  return new TextEncoder().encode(name);
}

export class OriginalZip {
  private readonly names = new Set<string>();
  private readonly entries: BlobPart[] = [];
  private readonly directory: BlobPart[] = [];
  private offset = 0;
  private dirSize = 0;
  private readonly date = new Date();

  // The caller validates and sanitizes the filename, MIME type and size first.
  add(filename: string, content: Blob, checksum: number) {
    const name = uniqueName(filename, this.names);
    const dt = this.date;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x800, true); // UTF-8, method 0 (stored)
    local.setUint16(
      10,
      (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1),
      true,
    );
    local.setUint16(
      12,
      ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate(),
      true,
    );
    local.setUint32(14, checksum, true);
    local.setUint32(18, content.size, true);
    local.setUint32(22, content.size, true);
    local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, this.offset, true);
    this.entries.push(local, name, content);
    this.directory.push(central, name);
    this.offset += local.byteLength + name.length + content.size;
    this.dirSize += central.byteLength + name.length;
  }

  finish() {
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, this.names.size, true);
    end.setUint16(10, this.names.size, true);
    end.setUint32(12, this.dirSize, true);
    end.setUint32(16, this.offset, true);
    return new Blob([...this.entries, ...this.directory, end], { type: 'application/zip' });
  }
}

export function updateChecksum(crc: number, chunk: Uint8Array) {
  for (let i = 0; i < chunk.length; i++) crc = crcTable[(crc ^ chunk[i]) & 255] ^ (crc >>> 8);
  return crc;
}

// ISO BMFF movie creation time is a hint, never proof of a game association.
// Follow top-level boxes and moov children, skipping mdat without buffering it.
// No extra read from COS. Corrupt, oversized or unfamiliar data is ignored.
export class MovieTime {
  private readonly header = Buffer.alloc(32);
  private offset = 0;
  private start = 0;
  private used = 0;
  private movieEnd = 0;
  private boxes = 0;
  private finished = false;
  private stamp?: Date;
  constructor(private readonly length: number) {}

  push(chunk: Buffer) {
    let i = 0;
    while (!this.finished && i < chunk.length) {
      if (this.offset < this.start) {
        const n = Math.min(this.start - this.offset, chunk.length - i);
        this.offset += n;
        i += n;
        continue;
      }
      const boundary = this.movieEnd || this.length;
      if (this.start + 8 > boundary || this.boxes > 2048) {
        this.finished = true;
        return;
      }
      const need = this.used < 8 ? 8 : this.header.readUInt32BE(0) === 1 ? 16 : 8;
      const read = (target: number) => {
        const n = Math.min(target - this.used, chunk.length - i);
        chunk.copy(this.header, this.used, i, i + n);
        this.used += n;
        this.offset += n;
        i += n;
        return this.used === target;
      };
      if (this.used < need && !read(need)) return;
      const size = this.header.readUInt32BE(0),
        base = size === 1 ? 16 : 8;
      if (this.start + base > boundary) {
        this.finished = true;
        return;
      }
      if (this.used < base && !read(base)) return;
      const end =
        size === 0
          ? boundary
          : this.start + (size === 1 ? Number(this.header.readBigUInt64BE(8)) : size);
      if (!Number.isSafeInteger(end) || end > boundary || end < this.start + base) {
        this.finished = true;
        return;
      }
      const type = this.header.toString('latin1', 4, 8);
      if (!this.movieEnd && type === 'moov') {
        this.movieEnd = end;
        this.start += base;
      } else if (this.movieEnd && type === 'mvhd') {
        if (end < this.start + base + 8) {
          this.finished = true;
          return;
        }
        if (this.used < base + 8 && !read(base + 8)) return;
        const version = this.header[base];
        if (
          version === 1 &&
          end >= this.start + base + 12 &&
          this.used < base + 12 &&
          !read(base + 12)
        )
          return;
        this.finished = true;
        const seconds =
          version === 0
            ? this.header.readUInt32BE(base + 4)
            : version === 1 && this.used === base + 12
              ? Number(this.header.readBigUInt64BE(base + 4))
              : 0;
        const ms = (seconds - 2082844800) * 1000;
        if (ms >= Date.UTC(2000, 0, 1) && ms <= Date.now() + 300000) this.stamp = new Date(ms);
        return;
      } else this.start = end;
      this.boxes++;
      this.used = 0;
    }
  }
  get value() {
    return this.stamp;
  }
}

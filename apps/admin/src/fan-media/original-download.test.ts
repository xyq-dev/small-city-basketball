import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadOriginals,
  originalDownloadMode,
  type OriginalDownload,
} from './original-download';

function asset(n: number): OriginalDownload {
  const id = '01234567-89ab-4000-8000-' + String(n).padStart(12, '0');
  return {
    id,
    filename: '精彩上篮.mp4',
    contentType: 'video/mp4',
    byteLength: 4,
    url:
      '/v1/orgs/10000000-0000-4000-8000-000000000001/fan-media/items/' +
      id +
      '/original?purpose=promo',
  };
}

function video(data = [1, 2, 3, 4], range?: string) {
  return new Response(Uint8Array.from(data), {
    status: range ? 206 : 200,
    headers: { 'content-type': 'video/mp4', ...(range ? { 'content-range': range } : {}) },
  });
}

function setup() {
  const aborter = new AbortController();
  const writer = {
    write: vi.fn(async (_bytes: Uint8Array) => {}),
    close: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  };
  const handle = {
    kind: 'file',
    getFile: vi.fn(async () => ({ size: 0 })),
    createWritable: vi.fn(async () => writer),
  };
  const names = new Set<string>();
  const folder = {
    kind: 'directory',
    getFileHandle: vi.fn(async (name: string, opts?: { create: boolean }) => {
      if (opts?.create) names.add(name);
      if (names.has(name)) return handle;
      throw new DOMException('missing', 'NotFoundError');
    }),
  };
  const picker = {
    showDirectoryPicker: vi.fn(async () => folder),
    showSaveFilePicker: vi.fn(async () => handle),
  };
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('window', picker);
  vi.stubGlobal('fetch', fetch);
  const progress = vi.fn();
  const result = vi.fn();
  const run = (files: OriginalDownload[] = [asset(1)]) =>
    downloadOriginals(files, aborter.signal, progress, result);
  return { picker, handle, writer, names, progress, result, fetch, run, aborter };
}
afterEach(() => vi.unstubAllGlobals());

describe('工作台原片下载', () => {
  it('选一次目录，按顺序保存并跳过已有同名文件，部分拒绝不影响后续文件', async () => {
    const { names, picker, writer, fetch, run, result } = setup();
    const files = [asset(1), asset(2), asset(3)];
    names.add(files[0].filename);
    fetch
      .mockResolvedValueOnce(video())
      .mockResolvedValueOnce(new Response('forbidden', { status: 403 }))
      .mockResolvedValueOnce(video());
    expect(originalDownloadMode(3)).toBe('saved');
    expect(await run(files)).toBe('saved');
    expect(picker.showDirectoryPicker).toHaveBeenCalledTimes(1);
    expect(picker.showSaveFilePicker).not.toHaveBeenCalled();
    expect(Array.from(names)).toEqual(['精彩上篮.mp4', '精彩上篮 (1).mp4', '精彩上篮 (2).mp4']);
    expect(result.mock.calls).toEqual([
      [files[0].id, null],
      [files[1].id, expect.stringContaining('授权')],
      [files[2].id, null],
    ]);
    expect(writer.close).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(files.map((f) => f.url));
    expect(writer.close.mock.invocationCallOrder[0]).toBeLessThan(
      fetch.mock.invocationCallOrder[1],
    );
  });
  it('仅请求同源原片，拒绝预览地址、外链及 id 不一致的地址', async () => {
    const { run, fetch, result } = setup();
    const file = asset(1);
    await run([
      { ...file, url: file.url.replace('original', 'preview') },
      { ...file, url: 'https://example.com' + file.url },
      { ...file, url: asset(2).url },
      { ...file, url: file.url.replace('promo', 'other') },
      { ...file, contentType: 'text/html' },
    ]);
    expect(fetch).not.toHaveBeenCalled();
    expect(result).toHaveBeenCalledTimes(5);
    for (const [, message] of result.mock.calls) expect(message).toContain('无效');
  });
  it('网络中断后按已写入字节重取，无重复片段', async () => {
    const { run, fetch, writer, progress, result } = setup();
    const file = asset(1);
    fetch.mockResolvedValueOnce(video([1, 2])).mockResolvedValueOnce(video([3, 4], 'bytes 2-3/4'));
    expect(await run()).toBe('saved');
    expect(fetch).toHaveBeenLastCalledWith(
      file.url,
      expect.objectContaining({
        credentials: 'same-origin',
        mode: 'same-origin',
        redirect: 'error',
        headers: { Range: 'bytes=2-' },
      }),
    );
    expect(writer.write.mock.calls.flatMap(([bytes]) => Array.from(bytes))).toEqual([1, 2, 3, 4]);
    expect(progress.mock.calls).toEqual([
      [file.id, 2],
      [file.id, 4],
    ]);
    expect(writer.close).toHaveBeenCalledTimes(1);
    expect(result).toHaveBeenCalledWith(file.id, null);
  });
  it.each(['忽略范围', '错误范围', '授权撤回'])('断点接续中 %s 时中止写入', async (reason) => {
    const { run, fetch, writer, result } = setup();
    fetch
      .mockResolvedValueOnce(video([1, 2]))
      .mockResolvedValueOnce(
        reason === '授权撤回'
          ? new Response('', { status: 403 })
          : reason === '错误范围'
            ? video([1, 2], 'bytes 0-1/4')
            : video(),
      );
    await run();
    expect(writer.abort).toHaveBeenCalledTimes(1);
    expect(writer.close).not.toHaveBeenCalled();
    expect(result).toHaveBeenCalledWith(asset(1).id, expect.any(String));
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('用户取消选目录，不发起请求和后续逐份下载', async () => {
    const { run, fetch, picker, result } = setup();
    picker.showDirectoryPicker.mockRejectedValue(new DOMException('stop', 'AbortError'));
    await expect(run([asset(1), asset(2)])).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).not.toHaveBeenCalled();
    expect(result).not.toHaveBeenCalled();
  });
  it('下载中取消，放弃未提交的写入并停止队列', async () => {
    const { run, fetch, writer, progress, result, aborter } = setup();
    fetch.mockResolvedValueOnce(video());
    progress.mockImplementation(() => aborter.abort());
    await expect(run([asset(1), asset(2)])).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(writer.abort).toHaveBeenCalledOnce();
    expect(writer.close).not.toHaveBeenCalled();
    expect(result).not.toHaveBeenCalled();
  });
  it('单文件采用实际格式的安全文件名，不覆盖已有内容', async () => {
    const { run, fetch, handle, picker, result } = setup();
    const file = { ...asset(1), filename: '../高光:镜头.exe' };
    handle.getFile.mockResolvedValue({ size: 5 });
    fetch.mockResolvedValueOnce(video());
    await run([file]);
    expect(picker.showSaveFilePicker).toHaveBeenCalledWith({ suggestedName: '_高光_镜头.mp4' });
    expect(handle.createWritable).not.toHaveBeenCalled();
    expect(result).toHaveBeenCalledWith(file.id, expect.stringContaining('已存在'));
  });
  it('提交到磁盘失败时报告单项错误', async () => {
    const { run, fetch, writer, result } = setup();
    fetch.mockResolvedValueOnce(video());
    writer.close.mockRejectedValue(new Error('disk full'));
    await run();
    expect(result).toHaveBeenCalledWith(asset(1).id, expect.stringContaining('保存失败'));
  });
  it('降级时只回报已发起，不将错误响应保存为原片', async () => {
    const { run, fetch, result } = setup();
    const link = { click: vi.fn(), remove: vi.fn(), href: '', download: '' };
    vi.stubGlobal('window', { setTimeout: (callback: () => void) => callback() });
    vi.stubGlobal('document', {
      createElement: () => link,
      querySelector: () => null,
      body: { append: vi.fn() },
    });
    fetch
      .mockResolvedValueOnce(video())
      .mockResolvedValueOnce(new Response('no', { status: 401 }))
      .mockResolvedValueOnce(new Response('<html>'));
    expect(originalDownloadMode(3)).toBe('started');
    expect(await run([asset(1), asset(2), asset(3)])).toBe('started');
    expect(link.download).toBe('精彩上篮.mp4');
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(result.mock.calls).toEqual([
      [asset(1).id, null],
      [asset(2).id, expect.stringContaining('登录')],
      [asset(3).id, expect.stringContaining('异常')],
    ]);
  });
});

it('saves the internal editing original without a grant and rejects mixed purposes', async () => {
  const { fetch, writer, run, result } = setup();
  const file = asset(1);
  file.url = file.url.replace('purpose=promo', 'purpose=internal_edit');
  fetch.mockResolvedValueOnce(video());
  await expect(run([file])).resolves.toBe('saved');
  expect(fetch.mock.calls[0][0]).toBe(file.url);
  expect(writer.close).toHaveBeenCalledOnce();
  expect(result).toHaveBeenCalledWith(file.id, null);
  for (const suffix of ['&brand=A', '&channel=B', '&purpose=promo', '?purpose=promo']) {
    await expect(run([{ ...file, url: file.url + suffix }])).rejects.toThrow(/原片信息无效/);
  }
  expect(fetch).toHaveBeenCalledOnce();
});

function webDownloads() {
  const blobs: Blob[] = [];
  const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() };
  const append = vi.fn();
  const revoke = vi.fn();
  vi.stubGlobal('document', { createElement: () => link, querySelector: () => ({ append }) });
  vi.stubGlobal('URL', {
    createObjectURL: (b: Blob) => {
      blobs.push(b);
      return 'blob:browser';
    },
    revokeObjectURL: revoke,
  });
  vi.stubGlobal('window', { ...window, setTimeout: (callback: () => void) => callback() });
  return { link, append, revoke, blobs };
}

describe('显式普通下载和受限 ZIP', () => {
  it('选择器存在也可明确选择普通下载，保留核验过的原始字节，释放链接', async () => {
    const { fetch, picker, aborter, progress, result } = setup();
    const { link, append, revoke, blobs } = webDownloads();
    fetch.mockResolvedValueOnce(video());
    expect(await downloadOriginals([asset(1)], aborter.signal, progress, result, 'browser')).toBe(
      'started',
    );
    expect(picker.showSaveFilePicker).not.toHaveBeenCalled();
    expect(picker.showDirectoryPicker).not.toHaveBeenCalled();
    expect(append).toHaveBeenCalledWith(link);
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.remove).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith('blob:browser');
    expect(Array.from(new Uint8Array(await blobs[0].arrayBuffer()))).toEqual([1, 2, 3, 4]);
    expect(result).toHaveBeenCalledWith(asset(1).id, null);
  });

  it('相同素材去重，中文重名文件安全编号，ZIP 目录、CRC 和逐份字节一致', async () => {
    const { fetch, picker, aborter, progress, result } = setup();
    const { link, blobs } = webDownloads();
    fetch
      .mockResolvedValueOnce(video([1, 2]))
      .mockResolvedValueOnce(video([3, 4], 'bytes 2-3/4'))
      .mockResolvedValueOnce(video([5, 6, 7, 8]));
    await downloadOriginals(
      [asset(1), asset(1), asset(2)],
      aborter.signal,
      progress,
      result,
      'zip',
    );
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      asset(1).url,
      asset(1).url,
      asset(2).url,
    ]);
    expect(fetch.mock.calls[1][1]?.headers).toEqual({ Range: 'bytes=2-' });
    expect(link.download).toEqual('剪辑原片.zip');
    expect(link.click).toHaveBeenCalledOnce();
    expect(result.mock.calls).toEqual([
      [asset(1).id, null],
      [asset(2).id, null],
    ]);
    expect(picker.showDirectoryPicker).not.toHaveBeenCalled();
    const b = await blobs[0].arrayBuffer();
    const zip = new DataView(b);
    const trailer = b.byteLength - 22;
    const u16 = (p: number) => zip.getUint16(p, true);
    const u32 = (p: number) => zip.getUint32(p, true);
    const name = (pos: number, n: number) => new TextDecoder().decode(new Uint8Array(b, pos, n));
    expect(u32(trailer)).toBe(0x06054b50);
    expect(u16(trailer + 10)).toBe(2);
    let dir = u32(trailer + 16);
    expect(dir + u32(trailer + 12)).toBe(trailer);
    for (const [i, expected] of ['精彩上篮.mp4', '精彩上篮 (1).mp4'].entries()) {
      expect(u32(dir)).toBe(0x02014b50);
      const off = u32(dir + 42),
        len = u16(dir + 28);
      expect(u32(off)).toBe(0x04034b50);
      expect(u16(off + 6)).toBe(0x800);
      expect(u16(off + 8)).toBe(0);
      expect(u32(off + 14)).toBe([0xb63cfbcd, 0x538d4d69][i]);
      expect(u32(dir + 16)).toEqual(u32(off + 14));
      expect(u32(dir + 20)).toEqual(4);
      expect(u32(off + 22)).toEqual(4);
      expect(name(dir + 46, len)).toBe(expected);
      expect(name(off + 30, len)).toBe(expected);
      expect(Array.from(new Uint8Array(b, off + 30 + len, 4))).toEqual(
        i === 0 ? [1, 2, 3, 4] : [5, 6, 7, 8],
      );
      dir += 46 + len;
    }
    expect(dir).toBe(trailer);
  });

  it('文件夹不可用或用户拒绝时不自动回退，不发取片请求', async () => {
    const { fetch, picker, aborter, progress, result } = setup();
    picker.showDirectoryPicker.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    await expect(
      downloadOriginals([asset(1)], aborter.signal, progress, result, 'folder'),
    ).rejects.toMatchObject({ name: 'NotAllowedError' });
    vi.stubGlobal('window', {});
    await expect(
      downloadOriginals([asset(1)], aborter.signal, progress, result, 'folder'),
    ).rejects.toThrow('不支持');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('ZIP 受体积和文件数量限制，提前拒绝过大或错误来源的包', async () => {
    const { fetch, aborter, progress, result } = setup();
    const run = (files: OriginalDownload[]) =>
      downloadOriginals(files, aborter.signal, progress, result, 'zip');
    await expect(run([asset(1), { ...asset(2), byteLength: 128 * 1024 * 1024 }])).rejects.toThrow(
      /分批/,
    );
    await expect(run(Array.from({ length: 1001 }, (_, i) => asset(i)))).rejects.toThrow(/分批/);
    await expect(run([asset(1), { ...asset(2), url: 'https://example.com' }])).rejects.toThrow(
      /无效/,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it('单项权限变化时不导出半包，不伪报已发起', async () => {
    const { fetch, aborter, progress, result } = setup();
    const { link, blobs } = webDownloads();
    fetch.mockResolvedValueOnce(video()).mockResolvedValueOnce(new Response('', { status: 403 }));
    await expect(
      downloadOriginals([asset(1), asset(2)], aborter.signal, progress, result, 'zip'),
    ).rejects.toThrow(/未生成 ZIP/);
    expect(link.click).not.toHaveBeenCalled();
    expect(blobs).toEqual([]);
    expect(result.mock.calls).toEqual([[asset(2).id, expect.stringContaining('授权')]]);
  });
  it('取消 ZIP 后不请求下一份，不发起浏览器下载', async () => {
    const { fetch, aborter, progress, result } = setup();
    const { link } = webDownloads();
    fetch.mockResolvedValueOnce(video());
    progress.mockImplementation(() => aborter.abort());
    await expect(
      downloadOriginals([asset(1), asset(2)], aborter.signal, progress, result, 'zip'),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledOnce();
    expect(result).not.toHaveBeenCalled();
    expect(link.click).not.toHaveBeenCalled();
  });
});

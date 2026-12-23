import { OriginalZip, updateChecksum, zipMaxBytes, zipMaxCount } from './original-zip';

export type TransferMethod = 'folder' | 'browser' | 'zip';

export interface OriginalDownload {
  id: string;
  url: string;
  filename: string;
  byteLength: number;
  contentType: string;
}

type PickerWindow = Window & {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
};

const extensions = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['video/mp4', 'mp4'],
  ['video/quicktime', 'mov'],
]);
const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
const originalPath = new RegExp(
  '^/v1/orgs/' + uuid + '/fan-media/items/(' + uuid + ')/original$',
  'i',
);

export class DownloadFailure extends Error {}
class TemporaryFailure extends DownloadFailure {}

function filenameFor(file: OriginalDownload) {
  const [path, query] = file.url.split('?', 2);
  if (file.url.indexOf('?') !== file.url.lastIndexOf('?'))
    throw new DownloadFailure('原片信息无效，请刷新素材库');
  const purposes = new URLSearchParams(query).getAll('purpose');
  const extension = extensions.get(file.contentType);
  if (
    !extension ||
    !Number.isSafeInteger(file.byteLength) ||
    file.byteLength < 1 ||
    originalPath.exec(path)?.[1] !== file.id ||
    purposes.length !== 1 ||
    (!['promo', 'commercial'].includes(purposes[0]) && query !== 'purpose=internal_edit')
  )
    throw new DownloadFailure('原片信息无效，请刷新素材库');
  const stem = Array.from(
    file.filename
      .normalize('NFC')
      .replace(/\.[^.]*$/, '')
      .replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, '_')
      .replace(/^[. ]+/, ''),
  )
    .slice(0, 56)
    .join('')
    .replace(/[. ]+$/, '');
  const unsafe = !stem || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(stem);
  return (unsafe ? '原片-' + file.id.slice(0, 8) : stem) + '.' + extension;
}

export function originalDownloadMode(count: number): 'saved' | 'started' {
  const picker = window as PickerWindow;
  return picker.showDirectoryPicker || (count === 1 && picker.showSaveFilePicker)
    ? 'saved'
    : 'started';
}

async function unusedFile(folder: FileSystemDirectoryHandle, filename: string) {
  const dot = filename.lastIndexOf('.');
  for (let index = 0; index < 1000; index++) {
    const name = index
      ? filename.slice(0, dot) + ' (' + index + ')' + filename.slice(dot)
      : filename;
    try {
      await folder.getFileHandle(name);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotFoundError')
        return folder.getFileHandle(name, { create: true });
      if (!(e instanceof DOMException && e.name === 'TypeMismatchError')) throw e;
    }
  }
  throw new DownloadFailure('同名文件过多，请换个目录');
}

async function request(file: OriginalDownload, offset: number, signal: AbortSignal) {
  const response = await fetch(file.url, {
    credentials: 'same-origin',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal,
    headers: offset ? { Range: 'bytes=' + offset + '-' } : {},
  }).catch(() => {
    throw new TemporaryFailure('网络中断，请重试');
  });
  const { status, headers } = response;
  const length = headers.get('content-length');
  const range = headers.get('content-range');
  // Never append a full 200 response after a drop. A retry needs fresh authorization
  // and must begin exactly after the last chunk already written to disk.
  const validRange =
    status === 206
      ? range === 'bytes ' + offset + '-' + (file.byteLength - 1) + '/' + file.byteLength
      : status === 200 && offset === 0 && !range;
  if (
    validRange &&
    !response.redirected &&
    response.body &&
    headers.get('content-type')?.split(';')[0].trim().toLowerCase() === file.contentType &&
    (length === null || Number(length) === file.byteLength - offset)
  )
    return response;
  await response.body?.cancel().catch(() => undefined);
  if (status === 401) throw new DownloadFailure('登录已失效，请重新登录');
  if (status === 403 && file.url.endsWith('?purpose=internal_edit'))
    throw new DownloadFailure('素材状态或管理员权限已变化，请刷新后重试');
  if (status === 403) throw new DownloadFailure('原片不可下载，请核对授权、人物许可和入库状态');
  if (status === 404) throw new DownloadFailure('原片不存在或无权访问');
  if ([408, 502, 503, 504].includes(status)) throw new TemporaryFailure('服务暂不可用，请稍后重试');
  throw new DownloadFailure('原片响应异常，请刷新后重试');
}

async function readOriginal(
  file: OriginalDownload,
  signal: AbortSignal,
  progress: (id: string, received: number) => void,
  write: (chunk: Uint8Array<ArrayBuffer>, offset: number) => Promise<void>,
) {
  let offset = 0;
  let lastUpdate = -Infinity;
  for (let retry = 0; ; retry++) {
    signal.throwIfAborted();
    try {
      const response = await request(file, offset, signal);
      const reader = response.body!.getReader();
      try {
        while (true) {
          signal.throwIfAborted();
          const { done, value } = await reader.read().catch(() => {
            throw new TemporaryFailure('连接中断，请重试');
          });
          if (done) break;
          if (offset + value.byteLength > file.byteLength)
            throw new DownloadFailure('文件长度异常，请重新下载');
          await write(value, offset);
          offset += value.byteLength;
          const now = performance.now();
          if (offset === file.byteLength || now - lastUpdate >= 120) {
            progress(file.id, offset);
            lastUpdate = now;
          }
        }
      } finally {
        await reader.cancel().catch(() => undefined);
      }
      if (offset !== file.byteLength) throw new TemporaryFailure('文件未传完，请重试');
      break;
    } catch (e) {
      if (!(e instanceof TemporaryFailure) || offset === file.byteLength || retry >= 2) throw e;
      signal.throwIfAborted();
      await new Promise((resolve) => setTimeout(resolve, 300 * (retry + 1)));
    }
  }
  signal.throwIfAborted();
}

async function save(
  file: OriginalDownload,
  signal: AbortSignal,
  target: FileSystemDirectoryHandle | FileSystemFileHandle,
  filename: string,
  progress: (id: string, received: number) => void,
) {
  let writer: FileSystemWritableFileStream | undefined;
  try {
    await readOriginal(file, signal, progress, async (value) => {
      if (!writer) {
        const handle = target.kind === 'directory' ? await unusedFile(target, filename) : target;
        if ((await handle.getFile()).size !== 0)
          throw new DownloadFailure('文件已存在，请使用新文件名');
        // Ask supporting browsers for an exclusive writer so another tab cannot
        // silently replace this transfer while it is still in progress.
        const options = { mode: 'exclusive', keepExistingData: false };
        writer = await handle.createWritable(options);
      }
      await writer.write(value);
    });
    if (!writer) throw new DownloadFailure('文件未传完，请重试');
    await writer.close();
  } catch (error) {
    await writer?.abort().catch(() => undefined);
    throw error;
  }
}

async function browserDownload(file: OriginalDownload, filename: string, signal: AbortSignal) {
  const response = await request(file, 0, signal);
  const body = await response.blob().catch(() => {
    throw new DownloadFailure('下载中断，请重试');
  });
  signal.throwIfAborted();
  if (body.size !== file.byteLength) throw new DownloadFailure('文件未传完，请重试');
  triggerDownload(body, filename);
}

function triggerDownload(body: Blob, filename: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(body);
  link.download = filename;
  try {
    // Keep the link inside the active modal, since the rest of the page is inert.
    (document.querySelector('dialog[open]') ?? document.body).append(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
  }
}

export function zipLimitMessage(files: OriginalDownload[]) {
  return files.length > zipMaxCount ||
    files.reduce((total, f) => total + f.byteLength, 0) > zipMaxBytes
    ? '单个 ZIP 最多 ' +
        zipMaxCount +
        ' 份、' +
        zipMaxBytes / (1024 * 1024) +
        ' MB。请分批、逐份下载或选择文件夹。'
    : '';
}

async function downloadZip(
  files: OriginalDownload[],
  signal: AbortSignal,
  onProgress: (id: string, received: number) => void,
  onResult: (id: string, error: string | null) => void,
) {
  const unique = [...new Map(files.map((f) => [f.id, f])).values()];
  const filenames = unique.map(filenameFor);
  const reason = zipLimitMessage(unique);
  if (reason) throw new DownloadFailure(reason);
  const zip = new OriginalZip();
  for (const [index, file] of unique.entries()) {
    signal.throwIfAborted();
    // Only one typed buffer is live at a time. The aggregate of all original
    // byte lengths is capped before the first request or allocation.
    let crc = -1;
    const bytes = new Uint8Array(file.byteLength);
    try {
      await readOriginal(file, signal, onProgress, async (chunk, offset) => {
        bytes.set(chunk, offset);
        crc = updateChecksum(crc, chunk);
      });
    } catch (error) {
      signal.throwIfAborted();
      const message = error instanceof DownloadFailure ? error.message : '读取失败，请重试';
      onResult(file.id, message);
      throw new DownloadFailure('未生成 ZIP。' + message);
    }
    zip.add(filenames[index], new Blob([bytes]), ~crc);
  }
  signal.throwIfAborted();
  triggerDownload(zip.finish(), '剪辑原片.zip');
  for (const file of unique) onResult(file.id, null);
}

/** A native download click can be blocked by the browser. Only a committed file is saved. */
export async function downloadOriginals(
  files: OriginalDownload[],
  signal: AbortSignal,
  onProgress: (id: string, received: number) => void,
  onResult: (id: string, error: string | null) => void,
  method?: TransferMethod,
): Promise<'saved' | 'started'> {
  signal.throwIfAborted();
  if (!files.length) throw new DownloadFailure('请先选择原片');
  if (method === 'zip') {
    await downloadZip(files, signal, onProgress, onResult);
    return 'started';
  }
  const picker = window as PickerWindow;
  let target: FileSystemDirectoryHandle | FileSystemFileHandle | undefined;
  if (method !== 'browser') {
    if (
      files.length === 1 &&
      picker.showSaveFilePicker &&
      (!method || !picker.showDirectoryPicker)
    ) {
      target = await picker.showSaveFilePicker({ suggestedName: filenameFor(files[0]) });
    } else if (picker.showDirectoryPicker) {
      target = await picker.showDirectoryPicker({ mode: 'readwrite' });
    } else if (method === 'folder') {
      throw new DownloadFailure('此浏览器不支持选择文件夹，请使用普通下载。');
    }
  }
  for (const file of files) {
    signal.throwIfAborted();
    let failure: string | null = null;
    try {
      const name = filenameFor(file);
      if (target) await save(file, signal, target, name, onProgress);
      else {
        await browserDownload(file, name, signal);
        onProgress(file.id, file.byteLength);
      }
    } catch (e) {
      signal.throwIfAborted();
      failure =
        e instanceof DownloadFailure
          ? e.message
          : target
            ? '保存失败，请检查磁盘空间和写入权限'
            : '浏览器无法发起下载，请重试';
    }
    onResult(file.id, failure);
  }
  return target ? 'saved' : 'started';
}

import { usePosterStudio } from '../context';

import { useEffect, useId, useRef, useState } from 'react';
import { Download, ImagePlus, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '../ui/button';

export type PosterImageRequest = { prompt: string; backgroundImage?: string };
type Service = 'checking' | 'ready' | 'missing' | 'error' | 'forbidden';
type PosterResult = {
  url: string;
  filename: string;
  page: number;
  downloadRequested: boolean;
};
type Batch = { requests: PosterImageRequest[]; quality: string; completed: number };
type Confirmation = {
  kind: 'new' | 'restart' | 'resume';
  snapshot: Batch;
};
type GenerationError = { message: string; unknown: boolean };
type Props = { prepareRequests: () => PosterImageRequest[]; count: number; disabledReason: string };

const endpoint = '/v1/platform/poster-studio/images';
const serviceLabels: Record<Service, string> = {
  checking: '检查服务中',
  ready: '服务已配置',
  missing: '未配置',
  error: '检查失败',
  forbidden: '限平台管理员',
};

export function PosterImageGenerator({ prepareRequests, count, disabledReason }: Props) {
  const { scopeKey, canGenerateImages, onUnauthorized } = usePosterStudio();
  const [service, setService] = useState<Service>(canGenerateImages ? 'checking' : 'forbidden');
  const [quality, setQuality] = useState('medium');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [results, setResults] = useState<PosterResult[]>([]);
  const [batchSize, setBatchSize] = useState(0);
  const [error, setError] = useState<GenerationError | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const batch = useRef<Batch | null>(null);
  const pending = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const resultUrls = useRef<string[]>([]);
  const serviceController = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const epoch = useRef(0);
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);
  const titleId = useId();

  const releaseResults = () => {
    resultUrls.current.forEach((url) => URL.revokeObjectURL(url));
    resultUrls.current = [];
  };

  async function checkService() {
    if (!canGenerateImages) {
      setService('forbidden');
      return;
    }
    const currentEpoch = epoch.current;
    serviceController.current?.abort();
    const check = new AbortController();
    serviceController.current = check;
    setService('checking');
    const timeout = window.setTimeout(() => {
      if (alive.current && epoch.current === currentEpoch && serviceController.current === check) {
        setService('error');
        check.abort();
      }
    }, 8000);
    try {
      const response = await fetch(endpoint, {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: check.signal,
      });
      if (!alive.current || check.signal.aborted || epoch.current !== currentEpoch) return;
      if (response.status === 401) unauthorized.current?.();
      if (response.status === 403) {
        setService('forbidden');
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (
        !data ||
        typeof data.configured !== 'boolean' ||
        (data.configured && data.size !== '1152x2048')
      )
        throw new Error();
      if (alive.current && !check.signal.aborted && epoch.current === currentEpoch)
        setService(data.configured ? 'ready' : 'missing');
    } catch {
      if (alive.current && !check.signal.aborted && epoch.current === currentEpoch)
        setService('error');
    } finally {
      window.clearTimeout(timeout);
    }
  }

  useEffect(() => {
    alive.current = true;
    epoch.current += 1;
    batch.current = null;
    pending.current = false;
    releaseResults();
    setResults([]);
    setBatchSize(0);
    setError(null);
    setConfirmation(null);
    setBusy(false);
    void checkService();
    return () => {
      alive.current = false;
      epoch.current += 1;
      serviceController.current?.abort();
      controller.current?.abort();
      releaseResults();
    };
    // Identity or capability changes invalidate every local request and image.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, canGenerateImages]);

  useEffect(() => {
    if (confirmation) confirmationHeading.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus();
    }
  }, [confirmation]);

  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    setElapsed(0);
    const timer = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    if (!busy && !results.some((result) => !result.downloadRequested)) return;
    const leave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [busy, results]);

  function cancelConfirmation() {
    restoreFocus.current = true;
    setConfirmation(null);
  }

  function review(kind: Confirmation['kind'], button: HTMLButtonElement) {
    if (!canGenerateImages || pending.current || service !== 'ready' || confirmation) return;
    if (kind !== 'resume' && disabledReason) return;
    try {
      let snapshot = batch.current;
      if (kind !== 'resume') {
        const requests = prepareRequests();
        if (
          !requests.length ||
          requests.some(
            (request) =>
              typeof request.prompt !== 'string' ||
              !request.prompt.trim() ||
              request.prompt.length > 32_000,
          )
        )
          throw new Error('提示词为空或超过 32000 字符，请精简内容后生成。');
        snapshot = { requests: requests.map((request) => ({ ...request })), quality, completed: 0 };
      }
      if (!snapshot || snapshot.completed >= snapshot.requests.length) return;
      trigger.current = button;
      setError(null);
      setConfirmation({ kind, snapshot });
    } catch (caught) {
      setError({
        message: caught instanceof Error ? caught.message : '请检查生成内容。',
        unknown: false,
      });
    }
  }

  async function generate() {
    if (!confirmation || !canGenerateImages || pending.current || service !== 'ready') return;
    const approved = confirmation;
    if (approved.kind === 'resume' && batch.current !== approved.snapshot) return;
    const currentEpoch = epoch.current;
    const current = approved.snapshot;
    pending.current = true;
    setBusy(true);
    setError(null);
    setConfirmation(null);
    if (approved.kind !== 'resume') {
      batch.current = current;
      releaseResults();
      setResults([]);
      setBatchSize(current.requests.length);
    }
    let unknown = true;
    try {
      while (
        alive.current &&
        epoch.current === currentEpoch &&
        current.completed < current.requests.length
      ) {
        const requestController = new AbortController();
        controller.current = requestController;
        const timeout = window.setTimeout(() => requestController.abort(), 255_000);
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...current.requests[current.completed],
              quality: current.quality,
            }),
            signal: requestController.signal,
          });
          if (!alive.current || epoch.current !== currentEpoch) return;
          if (response.status === 401) unauthorized.current?.();
          if (response.status === 401 || response.status === 403) setService('forbidden');
          if (!response.ok) {
            const data = await response.json().catch(() => null);
            if (response.status === 503 && data?.error?.code === 'NOT_CONFIGURED')
              setService('missing');
            unknown =
              ![401, 403, 422, 429].includes(response.status) &&
              data?.error?.code !== 'NOT_CONFIGURED';
            throw new Error(
              typeof data?.error?.message === 'string'
                ? data.error.message
                : '图片生成未完成，请核对后手动处理。',
            );
          }
          if (response.headers.get('content-type')?.split(';')[0] !== 'image/png')
            throw new Error('未收到完整图片，请核对后再决定是否重新请求。');
          const blob = await response.blob();
          if (!blob.size) throw new Error('图片为空，请核对后再决定是否重新请求。');
          if (!alive.current || epoch.current !== currentEpoch) return;
          const url = URL.createObjectURL(blob);
          resultUrls.current.push(url);
          const page = current.completed + 1;
          setResults((previous) => [
            ...previous,
            {
              url,
              page,
              filename: `basketball-poster-${new Date().toISOString().slice(0, 10)}-${page}.png`,
              downloadRequested: false,
            },
          ]);
          current.completed += 1;
        } finally {
          window.clearTimeout(timeout);
        }
      }
    } catch (caught) {
      if (alive.current && epoch.current === currentEpoch)
        setError({
          message:
            caught instanceof Error && caught.name !== 'AbortError'
              ? caught.message
              : '连接中断或等待超时。',
          unknown,
        });
    } finally {
      if (epoch.current === currentEpoch) {
        pending.current = false;
        controller.current = null;
        if (alive.current) setBusy(false);
      }
    }
  }

  const remaining = batchSize - results.length;
  const canResume = Boolean(batch.current && remaining > 0 && !busy);
  const disabled = !canGenerateImages || busy || service !== 'ready' || Boolean(confirmation);
  const confirmationCount = confirmation
    ? confirmation.snapshot.requests.length - confirmation.snapshot.completed
    : 0;
  return (
    <section
      className="scbp-poster-image-generator scbp-poster-image-generator-v2"
      aria-label="AI 海报图片生成"
      aria-busy={busy}
    >
      <div className="scbp-poster-image-heading">
        <span className="scbp-poster-image-icon">
          <ImagePlus aria-hidden="true" />
        </span>
        <div>
          <h3>AI 成图</h3>
          <p>1152 × 2048 · PNG</p>
        </div>
        <span className={`scbp-poster-service-status scbp-is-${service}`}>
          {serviceLabels[service]}
        </span>
      </div>
      <p className="scbp-poster-image-description">
        按本次确认的内容与画质顺序生成。图片仅保留在当前页面，刷新或离开前请先下载并核对本机文件。
      </p>
      <div className="scbp-poster-image-controls">
        <label>
          画质
          <select
            aria-label="海报生成画质"
            value={quality}
            disabled={busy || Boolean(confirmation)}
            onChange={(event) => setQuality(event.target.value)}
          >
            <option value="medium">标准 · 日常发布</option>
            <option value="high">精细 · 更丰富的细节</option>
          </select>
        </label>
        <div className="scbp-poster-image-spec">
          <strong>9:16 竖版</strong>
          <span>本次预计 {count} 张</span>
        </div>
      </div>
      <div className="scbp-poster-image-actions">
        <Button
          type="button"
          className="scbp-poster-image-generate"
          disabled={disabled || (!canResume && Boolean(disabledReason))}
          onClick={(event) =>
            review(canResume ? 'resume' : batch.current ? 'restart' : 'new', event.currentTarget)
          }
        >
          {busy ? (
            <LoaderCircle className="scbp-poster-image-spinner" aria-hidden="true" />
          ) : (
            <Sparkles aria-hidden="true" />
          )}
          {busy
            ? `正在生成第 ${results.length + 1} / ${batchSize} 张`
            : canResume
              ? `继续生成剩余 ${remaining} 张`
              : `一键生成海报${count > 1 ? `（${count} 张）` : ''}`}
        </Button>
        {(service === 'missing' || service === 'error' || service === 'forbidden') &&
          canGenerateImages && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void checkService()}
              disabled={busy || Boolean(confirmation)}
            >
              <RefreshCw aria-hidden="true" />
              重新检查
            </Button>
          )}
        {!busy && batch.current && (
          <Button
            type="button"
            variant="outline"
            disabled={disabled || Boolean(disabledReason)}
            onClick={(event) => review('restart', event.currentTarget)}
          >
            按最新信息重新生成
          </Button>
        )}
      </div>
      {confirmation && (
        <section
          className="scbp-ai-confirmation"
          role="region"
          aria-label="确认 AI 成图"
          aria-labelledby={titleId}
        >
          <h4 id={titleId} tabIndex={-1} ref={confirmationHeading}>
            确认 AI 成图
          </h4>
          <dl>
            <div>
              <dt>本次请求</dt>
              <dd>
                {confirmationCount} 张 ·{' '}
                {confirmation.snapshot.quality === 'high' ? '精细' : '标准'}画质
              </dd>
            </div>
            <div>
              <dt>输出格式</dt>
              <dd>1152 × 2048 PNG</dd>
            </div>
          </dl>
          <p>
            每张请求可能产生 API
            费用，不是免费结构预览。系统不会自动重试，也不能查询上游是否已完成。
          </p>
          {confirmation.kind === 'resume' ? (
            <p>继续使用原批次内容与画质；未收到的那张图片可能已经计费，再次请求也可能计费。</p>
          ) : (
            <p>
              内容固定为打开本次确认时的快照。此后修改表单不会改变该批次；要使用新内容，请取消后重新准备。
            </p>
          )}
          {confirmation.kind === 'restart' && (
            <p>这会重新请求全部图片，并替换页面中的旧结果。请先下载需要保留的图片。</p>
          )}
          <details>
            <summary>查看本次生成内容</summary>
            {confirmation.snapshot.requests
              .slice(confirmation.snapshot.completed)
              .map((request, index) => (
                <label key={index}>
                  第 {confirmation.snapshot.completed + index + 1} 张提示词
                  <textarea readOnly value={request.prompt} />
                </label>
              ))}
          </details>
          <div className="scbp-ai-confirm-actions">
            <Button
              type="button"
              className="scbp-poster-image-generate"
              onClick={() => void generate()}
            >
              {confirmation.kind === 'resume'
                ? '继续生成'
                : confirmation.kind === 'restart'
                  ? '重新生成'
                  : '开始生成'}{' '}
              {confirmationCount} 张
            </Button>
            <Button type="button" variant="outline" onClick={cancelConfirmation}>
              取消生成
            </Button>
          </div>
        </section>
      )}
      <p className="scbp-poster-image-billing">
        每张生成可能产生 API 费用；超时或中断不代表未计费。没有云端生成历史或自动恢复任务。
      </p>
      <div className="scbp-poster-image-feedback" aria-live="polite">
        {service === 'forbidden' && (
          <p className="scbp-poster-image-notice">
            仅平台管理员可使用 AI 成图；海报编辑、预览和提示词复制仍可正常使用。
          </p>
        )}
        {service === 'missing' && (
          <p className="scbp-poster-image-notice">
            图片服务尚未配置专用 API
            密钥，请由网站管理员完成服务端配置。提示词生成与复制仍可正常使用。
          </p>
        )}
        {service === 'error' && (
          <p className="scbp-poster-image-notice">
            暂时无法检查图片服务，当前配置状态未知，请点击“重新检查”。
          </p>
        )}
        {disabledReason && !canResume && (
          <p className="scbp-poster-image-notice">{disabledReason}</p>
        )}
        {busy && (
          <p className="scbp-poster-image-progress">
            已等待 {elapsed} 秒，请保持页面打开。已完成 {results.length} / {batchSize} 张。
          </p>
        )}
        {!busy && error && (
          <p className="scbp-poster-image-error" role="alert">
            {error.message}
            {error.unknown ? ' 本次结果未能确认，可能已经产生费用；再次请求可能重复计费。' : ''}
            {results.length > 0 ? ' 已完成的图片仍可下载。' : ''}
          </p>
        )}
        {canResume && !busy && (
          <p className="scbp-poster-image-billing">
            继续生成只请求原批次的未收到部分；不重做已完成图片。按最新信息重新生成会重新请求全部图片。
          </p>
        )}
        {!busy && results.length > 0 && results.length === batchSize && (
          <p className="scbp-poster-image-success" role="status">
            全部海报已生成，请核对中文、日期和比分后下载发布。
          </p>
        )}
      </div>
      {results.length > 0 && (
        <div className="scbp-poster-image-results" aria-label="本页已完成图片">
          {results.map((result) => (
            <figure key={result.url}>
              <a
                href={result.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`查看第 ${result.page} 张海报原图`}
              >
                <img src={result.url} alt={`AI 生成的第 ${result.page} 张篮球赛事海报`} />
              </a>
              <figcaption>
                <strong>
                  第 {result.page} / {batchSize} 张
                </strong>
                <a
                  href={result.url}
                  download={result.filename}
                  onClick={() =>
                    setResults((previous) =>
                      previous.map((item) =>
                        item.url === result.url ? { ...item, downloadRequested: true } : item,
                      ),
                    )
                  }
                >
                  <Download aria-hidden="true" />
                  下载 PNG 原图
                </a>
                {result.downloadRequested && <small>已请求下载，请核对本机文件</small>}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

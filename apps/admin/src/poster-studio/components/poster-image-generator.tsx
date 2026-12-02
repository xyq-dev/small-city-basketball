import { usePosterStudio } from '../context';

import { useEffect, useRef, useState } from 'react';
import { Download, ImagePlus, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '../ui/button';

export type PosterImageRequest = { prompt: string; backgroundImage?: string };
type PosterResult = { url: string; filename: string; page: number };
type Props = { prepareRequests: () => PosterImageRequest[]; count: number; disabledReason: string };

export function PosterImageGenerator({ prepareRequests, count, disabledReason }: Props) {
  const { canGenerateImages, onUnauthorized } = usePosterStudio();
  const [service, setService] = useState<'checking' | 'ready' | 'missing' | 'error' | 'forbidden'>(
    canGenerateImages ? 'checking' : 'forbidden',
  );
  const [quality, setQuality] = useState('medium');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [results, setResults] = useState<PosterResult[]>([]);
  const [batchSize, setBatchSize] = useState(0);
  const [error, setError] = useState('');
  const batch = useRef<{
    requests: PosterImageRequest[];
    quality: string;
    completed: number;
  } | null>(null);
  const pending = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const resultUrls = useRef<string[]>([]);
  const serviceController = useRef<AbortController | null>(null);
  const alive = useRef(true);

  async function checkService() {
    if (!canGenerateImages) {
      setService('forbidden');
      return;
    }
    serviceController.current?.abort();
    const check = new AbortController();
    serviceController.current = check;
    const signal = check.signal;
    setService('checking');
    try {
      const response = await fetch('/v1/platform/poster-studio/images', {
        cache: 'no-store',
        credentials: 'same-origin',
        signal,
      });
      if (response.status === 401) onUnauthorized?.();
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!signal?.aborted) setService(data.configured ? 'ready' : 'missing');
    } catch {
      if (!signal?.aborted) setService('error');
    }
  }

  useEffect(() => {
    alive.current = true;
    void checkService();
    return () => {
      alive.current = false;
      serviceController.current?.abort();
      controller.current?.abort();
      resultUrls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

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

  async function generate(restart = false) {
    if (!canGenerateImages || pending.current || service !== 'ready') return;
    const resume =
      !restart && batch.current && batch.current.completed < batch.current.requests.length;
    if (!resume && disabledReason) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (!resume) {
        const requests = prepareRequests();
        if (
          !requests.length ||
          requests.some((request) => !request.prompt.trim() || request.prompt.length > 32_000)
        )
          throw new Error('提示词为空或超过 32000 字符，请精简内容后生成。');
        batch.current = {
          requests: requests.map((request) => ({ ...request })),
          quality,
          completed: 0,
        };
        resultUrls.current.forEach((url) => URL.revokeObjectURL(url));
        resultUrls.current = [];
        setResults([]);
        setBatchSize(requests.length);
      }
      const current = batch.current!;
      while (current.completed < current.requests.length) {
        controller.current = new AbortController();
        const timeout = window.setTimeout(() => controller.current?.abort(), 255_000);
        let response: Response;
        try {
          response = await fetch('/v1/platform/poster-studio/images', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...current.requests[current.completed],
              quality: current.quality,
            }),
            signal: controller.current.signal,
          });
          if (response.status === 401) onUnauthorized?.();
          if (!response.ok) {
            const data = await response.json().catch(() => null);
            if (response.status === 503 && data?.error?.code === 'NOT_CONFIGURED')
              setService('missing');
            throw new Error(data?.error?.message || '图片生成失败，请稍后手动重试。');
          }
          if (response.headers.get('content-type')?.split(';')[0] !== 'image/png')
            throw new Error('未收到完整图片，请稍后重试。');
          const blob = await response.blob();
          if (!blob.size) throw new Error('图片为空，请稍后重试。');
          if (!alive.current) return;
          const url = URL.createObjectURL(blob);
          resultUrls.current.push(url);
          const page = current.completed + 1;
          setResults((previous) => [
            ...previous,
            {
              url,
              page,
              filename: `basketball-poster-${new Date().toISOString().slice(0, 10)}-${page}.png`,
            },
          ]);
          current.completed += 1;
        } finally {
          window.clearTimeout(timeout);
        }
      }
    } catch (caught) {
      if (alive.current)
        setError(
          caught instanceof Error && caught.name !== 'AbortError'
            ? caught.message
            : '连接中断或等待超时，可能仍产生 API 费用。请检查后再手动重试。',
        );
    } finally {
      pending.current = false;
      controller.current = null;
      if (alive.current) setBusy(false);
    }
  }

  const remaining = batchSize - results.length;
  const canResume = Boolean(error && batch.current && remaining > 0);
  const disabled =
    !canGenerateImages || busy || service !== 'ready' || (!canResume && Boolean(disabledReason));
  return (
    <section className="scbp-poster-image-generator" aria-label="AI 海报图片生成" aria-busy={busy}>
      <div className="scbp-poster-image-heading">
        <span className="scbp-poster-image-icon">
          <ImagePlus aria-hidden="true" />
        </span>
        <div>
          <p>从提示词到真实海报</p>
          <h3>一键生成图片海报</h3>
        </div>
        <span className={`scbp-poster-service-status scbp-is-${service}`}>
          {service === 'ready'
            ? '密钥已配置'
            : service === 'checking'
              ? '检查服务中'
              : service === 'forbidden'
                ? '限平台管理员'
                : '待配置'}
        </span>
      </div>
      <p className="scbp-poster-image-description">
        使用点击时的比赛信息直接成图，自动携带已启用的背景图。多张海报依次生成，完成后可下载原图；修改信息后请重新生成。
      </p>
      <div className="scbp-poster-image-controls">
        <label>
          画质
          <select
            aria-label="海报生成画质"
            value={quality}
            disabled={busy || canResume}
            onChange={(event) => setQuality(event.target.value)}
          >
            <option value="medium">标准 · 日常发布</option>
            <option value="high">精细 · 更丰富的细节</option>
          </select>
        </label>
        <div className="scbp-poster-image-spec">
          <strong>9:16 竖版</strong>
          <span>1152 × 2048 · PNG</span>
        </div>
      </div>
      <div className="scbp-poster-image-actions">
        <Button
          type="button"
          className="scbp-poster-image-generate"
          disabled={disabled}
          onClick={() => void generate()}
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
        {(service === 'missing' || service === 'error') && (
          <Button type="button" variant="outline" onClick={() => void checkService()}>
            <RefreshCw aria-hidden="true" />
            重新检查
          </Button>
        )}
        {!busy && batch.current && (
          <Button
            type="button"
            variant="outline"
            disabled={service !== 'ready' || Boolean(disabledReason)}
            onClick={() => void generate(true)}
          >
            按最新信息重新生成
          </Button>
        )}
      </div>
      <p className="scbp-poster-image-billing">
        每张生成会产生 OpenAI API 费用；系统不会自动重试。生成后请下载保存，刷新页面会清除本次图片。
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
          <p className="scbp-poster-image-notice">暂时无法检查图片服务，请点击“重新检查”。</p>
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
            {error}
            {results.length > 0 ? ' 已完成的图片仍可下载；继续时仅生成剩余图片。' : ''}
          </p>
        )}
        {canResume && !busy && (
          <p className="scbp-poster-image-billing">
            继续生成使用上次点击时的比赛信息和画质；“按最新信息重新生成”会重新生成全部图片并再次计费。
          </p>
        )}
        {!busy && results.length > 0 && results.length === batchSize && (
          <p className="scbp-poster-image-success" role="status">
            全部海报已生成，请核对中文、日期和比分后下载发布。
          </p>
        )}
      </div>
      {results.length > 0 && (
        <div className="scbp-poster-image-results">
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
                <a href={result.url} download={result.filename}>
                  <Download aria-hidden="true" />
                  下载 PNG 原图
                </a>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

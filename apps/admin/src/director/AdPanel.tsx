import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CalendarDays, ChartNoAxesColumn, Clock, Layers, X, ImagePlay } from 'lucide-react';
import type { DirectorAd } from '@small-city-basketball/contracts';
import { clockLabel } from '../scoring/clock';
import { gameClock } from './playout';
import type { Placement, Playout } from './playout';

export function Popup({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className="sd-popup" aria-label={title} onCancel={close}>
      <header>
        <strong>{title}</strong>
        <button onClick={close} aria-label="关闭">
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}

async function localCreative(ad: DirectorAd, file: File, ads: Playout) {
  if (
    !ad.mediaSha256 ||
    file.size > 96 * 1024 ** 2 ||
    !['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'].includes(file.type)
  )
    throw Error('请选择已授权的图片或视频，最大 96 MB');
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const sha = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  if (sha !== ad.mediaSha256) throw Error('文件与本次投放的审核版本不符');
  const url = URL.createObjectURL(file);
  try {
    const media = file.type.startsWith('video/') ? document.createElement('video') : new Image();
    media.src = url;
    if (media instanceof HTMLVideoElement) {
      media.playsInline = true;
      media.preload = 'auto';
      await new Promise<void>((res, rej) => {
        media.onloadeddata = () => res();
        media.onerror = () => rej(Error('视频解码失败'));
      });
    } else await media.decode();
    if (
      !ads.eligible(ad.publicationId, performance.now()) ||
      !ads.items.some(
        (i) => i.publicationId === ad.publicationId && i.mediaSha256 === ad.mediaSha256,
      )
    )
      throw Error('此素材已失效');
    ads.setAsset(ad.publicationId, media, url);
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

export function AdPanel({
  ads,
  ready,
  live,
  enableAudio,
}: {
  ads: Playout;
  ready: boolean;
  live: boolean;
  enableAudio: () => void;
}) {
  const [panel, setPanel] = useState<'素材与播放' | '广告排期' | '曝光统计' | null>(null);
  const [id, choose] = useState(''),
    [position, setPosition] = useState<Placement>('角标');
  const [duration, setDuration] = useState(15),
    [period, setPeriod] = useState(1),
    [time, setTime] = useState('05:00');
  const [error, setError] = useState(''),
    [loading, load] = useState(false);
  const ad = ads.items.find((a) => a.publicationId === id) ?? (!id ? ads.items[0] : undefined);
  const current = ads.slot?.ad ?? ad,
    plan = ads.plan;
  const file = ad && ads.asset(ad.publicationId);
  const show = (p: typeof panel) => {
    setPanel(p);
    setError('');
    if (!ads.items.some((a) => a.publicationId === id)) choose('');
  };
  function schedule() {
    const c = gameClock(ads.score, performance.now());
    if (
      !ad ||
      !c ||
      !live ||
      !/^\d{1,2}:[0-5]\d$/.test(time) ||
      !Number.isInteger(period) ||
      period < 1 ||
      period > 99 ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 120
    )
      return setError('请核对节次、剩余时间和时长，仅直播且时钟同步时可预约');
    const threshold = (Number(time.split(':')[0]) * 60 + Number(time.split(':')[1])) * 1000;
    if (
      !threshold ||
      period < c.period ||
      (period === c.period && threshold >= c.ms) ||
      threshold > (ads.score?.value.rules?.periodDurationSeconds ?? 3600) * 1000
    )
      return setError('请选择本场尚未经过的有效比赛时间');
    if (position === '节间全屏') return setError('节间全屏须人工确认，无法自动播放');
    if (plan) return setError('请先取消已有排期');
    ads.plan = { id: ad.publicationId, period, threshold, placement: position, seconds: duration };
    ads.notice = '';
    show(null);
  }
  async function play() {
    if (!ad || !ready) return;
    if (
      position === '节间全屏' &&
      !window.confirm('已确认比赛进入节间休息？恢复比赛时将立即撤下。')
    )
      return;
    enableAudio();
    try {
      await ads.show(ad.publicationId, position, duration, performance.now());
      show(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const count = ads.log.filter((l) => l.confirmed).length;
  const blocked = !ad || loading || Boolean(ad.mediaSha256 && !file);
  return (
    <section className="sd-box sd-ads">
      <header>
        <strong>广告控制</strong>
        <button onClick={() => show('广告排期')}>
          <CalendarDays />
          广告排期
        </button>
        <button onClick={() => show('曝光统计')}>
          <ChartNoAxesColumn />
          曝光统计
        </button>
      </header>
      <div className="sd-line sd-ad-row">
        <button className="sd-sponsor" onClick={() => show('素材与播放')}>
          <ImagePlay />
          {current?.brand || '广告素材'}
        </button>
        <div className="sd-stretch">
          <b>{current?.brand || '暂无有效投放'}</b>
          <small className={ads.slot ? 'sd-green' : ''}>
            {ads.slot
              ? ads.slot.placement +
                ' · ' +
                Math.max(0, Math.ceil((ads.slot.end - performance.now()) / 1000)) +
                ' 秒'
              : ads.notice || '等待播放'}
          </small>
        </div>
        <span>已上屏 {count} 次</span>
        {ads.slot ? (
          <button className="sd-outline" onClick={() => ads.remove()}>
            撤下
          </button>
        ) : (
          <button className="sd-outline" onClick={() => show('素材与播放')}>
            素材库
          </button>
        )}
      </div>
      <div className="sd-line">
        <Clock />
        下一条{' '}
        <b className="sd-orange">
          {plan ? '第' + plan.period + '节 ' + clockLabel(plan.threshold) : '未排期'}
        </b>
        <Layers />
        {plan?.placement ?? position}
        <i />
        <button
          className="sd-outline"
          onClick={() => {
            if (plan) {
              choose(plan.id);
              setPosition(plan.placement);
            }
            setError('');
            setPanel('素材与播放');
          }}
        >
          预览
        </button>
      </div>
      {panel && (
        <Popup close={() => show(null)} title={panel}>
          {panel === '曝光统计' ? (
            <>
              <p>
                本页最近 500 次播放中，{count}{' '}
                次在直播连接期间完成本机节目合成。按播放轮次计，不按分发平台累加。无观众曝光回执，不用于结算。
              </p>
              {ads.log.map((row, i) => (
                <p key={i}>
                  {row.when}　{row.brand}　{row.placement}　{row.seconds} 秒　
                  {row.confirmed ? '已上屏' : '预演或待核对'}
                </p>
              ))}
            </>
          ) : (
            <>
              {plan && (
                <p>
                  已安排第 {plan.period} 节 {clockLabel(plan.threshold)}　
                  <button
                    onClick={() => {
                      ads.plan = null;
                      show(null);
                    }}
                  >
                    取消排期
                  </button>
                </p>
              )}
              {ads.items.length === 0 ? (
                <p>
                  本届赛事暂无有效广告。请先在赞助管理中完成定向投放、审核及发布。无法核验时暂停播放。
                </p>
              ) : (
                <>
                  <label>
                    本场素材
                    <select
                      value={ad?.publicationId ?? ''}
                      onChange={(e) => {
                        choose(e.target.value);
                        setError('');
                      }}
                    >
                      {!ad && <option value="">选择素材</option>}
                      {ads.items.map((a) => (
                        <option key={a.publicationId} value={a.publicationId}>
                          {a.brand} · {a.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  {ad?.mediaSha256 && (
                    <label>
                      核对已审核文件
                      <input
                        disabled={loading || !!ads.slot}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          load(true);
                          setError('');
                          void localCreative(ad, f, ads)
                            .catch((e) => setError(e.message))
                            .finally(() => load(false));
                        }}
                      />
                    </label>
                  )}
                  <div className="sd-proof">
                    {file ? (
                      file.creative instanceof HTMLVideoElement ? (
                        <video controls muted src={file.url} />
                      ) : (
                        <img src={file.url} alt={ad?.brand} />
                      )
                    ) : (
                      <>
                        <strong>{ad?.brand}</strong>
                        <span>{ad?.title}</span>
                      </>
                    )}
                  </div>
                  <label>
                    广告位
                    <select
                      value={position}
                      onChange={(e) => setPosition(e.target.value as Placement)}
                    >
                      {['角标', '底部横幅', '节间全屏'].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    时长（秒）
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={duration || ''}
                      onChange={(e) => setDuration(+e.target.value)}
                    />
                  </label>
                  {panel === '广告排期' ? (
                    <>
                      <label>
                        节次
                        <input
                          type="number"
                          min={1}
                          value={period || ''}
                          onChange={(e) => setPeriod(+e.target.value)}
                        />
                      </label>
                      <label>
                        比赛剩余时间
                        <input
                          value={time}
                          placeholder="05:00"
                          onChange={(e) => setTime(e.target.value)}
                        />
                      </label>
                      <p>只在本次直播生效。停表不触发，跳过或错过不补播。关闭页面后清空。</p>
                      <button className="sd-main" disabled={blocked || !!plan} onClick={schedule}>
                        保存排期
                      </button>
                    </>
                  ) : (
                    <>
                      {!live && <p>当前为本机预演。开播前请撤下预演素材。</p>}
                      <button
                        className="sd-main"
                        disabled={blocked || !ready || !!ads.slot}
                        onClick={() => void play()}
                      >
                        {live ? '立即上屏' : '在节目窗试播'}
                      </button>
                    </>
                  )}
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </>
          )}
        </Popup>
      )}
    </section>
  );
}

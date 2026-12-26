// The schedule is polled often. Do not re-read every game's media on each
// score update. Reset the index on event/filter changes and new withdrawals.
const api = require('../../utils/api');
const highlights = require('../../utils/public-highlights');

function indexFor(previous, view, finished) {
  const signature = JSON.stringify([
    view.eventId,
    view.activeGroup,
    view.filterLabel,
    ...finished.map((m) => [m.publicMatchId, m.label]),
  ]);
  // hasPublicVideo may remain true when just one of several videos/markers
  // disappears. Refresh the bounded first batch on the next poll after a minute.
  const now = Date.now();
  if (
    previous &&
    previous.signature === signature &&
    now >= previous.createdAt &&
    now - previous.createdAt < 60000
  )
    return previous;
  return {
    signature,
    createdAt: now,
    eventId: view.eventId,
    pending: finished.slice(),
    replay: [],
    highlight: [],
    limit: { replay: 2, highlight: 2 },
    loading: false,
    error: '',
    started: false,
  };
}

function duration(ms) {
  const total = Math.ceil(ms / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return [
    total >= 3600 ? pad(Math.floor(total / 3600)) : '',
    pad(Math.floor(total / 60) % 60),
    pad(total % 60),
  ]
    .filter(Boolean)
    .join(':');
}

function append(index, videos) {
  // One batch contains all public videos of each match. Keep parts such
  // as first/second half distinguishable without repeating a lone title.
  const counts = new Map();
  for (const { publicMatchId } of videos) {
    counts.set(publicMatchId, (counts.get(publicMatchId) || 0) + 1);
  }
  for (const { markers = [], ...row } of videos) {
    const key = row.publicMatchId + ':' + row.publicMediaId;
    index.replay.push({
      ...row,
      key,
      durationLabel: '',
      publicMarkerId: '',
      showReplayTitle: counts.get(row.publicMatchId) > 1,
    });
    // A clip can only represent an organizer-published, confirmed marker.
    // Neither names nor the video duration are guessed from the title.
    for (const marker of markers) {
      index.highlight.push({
        ...row,
        key: key + ':' + marker.publicMarkerId,
        publicMarkerId: marker.publicMarkerId,
        title: marker.label,
        durationLabel: marker.endMs == null ? '' : duration(marker.endMs - marker.startMs),
      });
    }
  }
}

function state(index, tab) {
  const rows = index[tab];
  const limit = index.limit[tab];
  const loading = index.loading || (!index.started && index.pending.length > 0);
  return {
    replays: rows.slice(0, limit),
    moreMedia: rows.length > limit || (!loading && index.pending.length > 0),
    hasMedia: !!(
      index.replay.length ||
      index.error ||
      (!index.loading && index.started && index.pending.length)
    ),
    loadingReplays: loading,
    mediaError: index.error,
  };
}

function publish(page, index) {
  if (index !== page._media || page._dirHidden || page._alive === false) return;
  const fields = state(index, page.data.mediaTab);
  const patch = {};
  for (const key of Object.keys(fields)) patch['liveBoard.' + key] = fields[key];
  page.setData(patch);
}

async function load(page, index) {
  if (!index || index !== page._media || index.loading || !index.pending.length) return;
  index.started = true;
  index.loading = true;
  index.error = '';
  publish(page, index);
  // Older servers don't supply hasPublicVideo. Probe one extra batch if the
  // first is empty and expose the remaining candidates via the More action.
  const failed = [];
  for (let pass = 0; pass < 2 && index.pending.length; pass++) {
    const batch = index.pending.splice(0, 3);
    try {
      const rows = await highlights.videos(api.getClient(), index.eventId, batch, (m) =>
        failed.push(m),
      );
      if (page._media !== index) return;
      append(index, rows);
    } catch {
      failed.push(...batch);
    }
    if (page._media !== index || failed.length || index[page.data.mediaTab].length) break;
  }
  if (failed.length) {
    index.pending.push(...failed);
    index.error = '部分视频读取失败，请点击更多重试。';
  }
  index.loading = false;
  publish(page, index);
}

const methods = {
  switchMedia(e) {
    const tab = e.currentTarget.dataset.tab;
    const index = this._media;
    if (
      !index ||
      this.data.uiPreview ||
      !['replay', 'highlight'].includes(tab) ||
      tab === this.data.mediaTab
    )
      return;
    this.setData({ mediaTab: tab });
    publish(this, index);
    if (!index[tab].length) return load(this, index);
  },
  moreMedia() {
    const index = this._media;
    const tab = this.data.mediaTab;
    if (!index || this.data.uiPreview || index.loading || !this.data.liveBoard.moreMedia) return;
    index.limit[tab] += 6;
    if (index[tab].length < index.limit[tab] && index.pending.length) return load(this, index);
    publish(this, index);
  },
};

module.exports = { indexFor, state, load, methods };

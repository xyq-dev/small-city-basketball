const api = require('./api');

function playableVideo(item, expectedBase) {
  return Boolean(
    item &&
    item.kind === 'VIDEO' &&
    item.contentType === 'video/mp4' &&
    typeof item.title === 'string' &&
    item.title.trim() &&
    typeof item.contentPath === 'string' &&
    item.contentPath &&
    !item.externalUrl &&
    (!expectedBase ||
      (typeof item.publicMediaId === 'string' &&
        /^[A-Za-z0-9_-]{43}$/.test(item.publicMediaId) &&
        item.contentPath === expectedBase + '/' + item.publicMediaId + '/content')),
  );
}

function publicMarkers(item) {
  return (Array.isArray(item.markers) ? item.markers : [])
    .filter(
      (m) =>
        m &&
        typeof m.publicMarkerId === 'string' &&
        /^[A-Za-z0-9_-]{43}$/.test(m.publicMarkerId) &&
        typeof m.label === 'string' &&
        m.label.trim() &&
        Number.isSafeInteger(m.startMs) &&
        m.startMs >= 0 &&
        m.startMs < 86400000 &&
        (m.endMs == null ||
          (Number.isSafeInteger(m.endMs) && m.endMs > m.startMs && m.endMs <= 86400000)),
    )
    .map(({ publicMarkerId, label, startMs, endMs }) => ({
      publicMarkerId,
      label,
      startMs,
      endMs,
    }));
}

async function listed(client, eventId, matches, accept, onFailure) {
  // Only the caller advances to another batch. Each batch is independent of the
  // number of matches in a season and preserves schedule order despite latency.
  const batches = await Promise.all(
    (matches || []).slice(0, 3).map(async (match) => {
      if (!match || !match.publicMatchId) return [];
      const event = match.eventId || eventId;
      try {
        const base =
          '/v1/public/events/' +
          api.publicId(event) +
          '/matches/' +
          api.publicId(match.publicMatchId) +
          '/media';
        const response = await client.request(base, 'GET', undefined, true);
        const data = response && response.data;
        if (
          !Array.isArray(data?.media) ||
          (data.publicEventId && data.publicEventId !== event) ||
          (data.publicMatchId && data.publicMatchId !== match.publicMatchId)
        )
          throw new Error('比赛媒体资料无效');
        return data.media
          .filter((item) => accept(item, base))
          .map((item) => ({
            publicMediaId: item.publicMediaId,
            title: item.title,
            kind: item.kind,
            eventId: event,
            publicMatchId: match.publicMatchId,
            label:
              (match.home && match.home.teamName ? match.home.teamName : '主队') +
              ' VS ' +
              (match.away && match.away.teamName ? match.away.teamName : '客队'),
            ...(accept === playableVideo ? { markers: publicMarkers(item) } : {}),
          }));
      } catch (error) {
        // A withdrawn match must not conceal the other published matches.
        if (onFailure && error?.status !== 404 && error?.status !== 403) onFailure(match);
        return [];
      }
    }),
  );
  return batches.flat();
}

async function published(client, eventId, matches) {
  const rows = await listed(client, eventId, matches, (item) => {
    if (!item || typeof item.title !== 'string' || !item.title) return false;
    return Boolean(item.contentPath || item.externalUrl);
  });
  return rows.slice(0, 6);
}

function videos(client, eventId, matches, onFailure) {
  return listed(client, eventId, matches, playableVideo, onFailure);
}

module.exports = { published, videos, playableVideo, publicMarkers };

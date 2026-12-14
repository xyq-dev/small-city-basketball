const api = require('./api');

async function published(client, eventId, matches) {
  const rows = [];
  for (const match of (matches || []).slice(0, 3)) {
    if (!match || !match.publicMatchId) continue;
    try {
      const response = await client.request(
        '/v1/public/events/' +
          api.publicId(match.eventId || eventId) +
          '/matches/' +
          api.publicId(match.publicMatchId) +
          '/media',
        'GET',
        undefined,
        true,
      );
      const media = response && response.data && response.data.media;
      if (!Array.isArray(media)) continue;
      for (const item of media) {
        if (!item || typeof item.title !== 'string' || !item.title) continue;
        if (!item.contentPath && !item.externalUrl) continue;
        rows.push({
          publicMediaId: item.publicMediaId,
          title: item.title,
          kind: item.kind,
          eventId: match.eventId || eventId,
          publicMatchId: match.publicMatchId,
          label:
            (match.home && match.home.teamName ? match.home.teamName : '主队') +
            ' VS ' +
            (match.away && match.away.teamName ? match.away.teamName : '客队'),
        });
      }
    } catch {
      // One match without published media does not hide the others.
    }
  }
  return rows.slice(0, 6);
}

module.exports = { published };

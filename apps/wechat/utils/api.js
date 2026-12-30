// Fixed build-time origin. Shared links and QR payloads never select a server.
const API_ORIGIN = 'https://basketball.playhubs.cn';
const originConfig = require('./api-origin');
const ACTIVE_ORIGIN =
  API_ORIGIN === 'https://basketball.playhubs.cn' && originConfig && originConfig.IS_STAGING
    ? originConfig.API_ORIGIN
    : API_ORIGIN;
const IS_STAGING =
  API_ORIGIN === 'https://basketball.playhubs.cn' &&
  Boolean(originConfig && originConfig.IS_STAGING);
const ENV_BADGE = IS_STAGING ? String(originConfig.ENV_BADGE || '测试环境') : '';
const { expansionPathAllowed } = require('./expansion-api');
const { eventServicePathAllowed } = require('./event-service-paths');
const { sessionStore } = require('./session-store');
const opaque = /^[A-Za-z0-9_-]{43}$/;
const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const soloRoot = '/v1/orgs/' + uuidPattern + '/events/' + uuidPattern + '/organizer/solo';
const soloMatch = soloRoot + '/(?:' + uuidPattern + '|[A-Za-z0-9_-]{43})';
const uuidRegex = new RegExp('^' + uuidPattern + '$', 'i');
function uuid(value) {
  if (typeof value !== 'string' || !uuidRegex.test(value)) throw new Error('资料编号无效');
  return value;
}
function publicId(value) {
  if (typeof value !== 'string' || !opaque.test(value)) throw new Error('观赛链接无效');
  return value;
}
function queryValues(raw) {
  const values = Object.create(null);
  if (!raw) return values;
  for (const pair of raw.split('&')) {
    const split = pair.indexOf('=');
    if (split < 1) return null;
    let key, value;
    try {
      key = decodeURIComponent(pair.slice(0, split));
      value = decodeURIComponent(pair.slice(split + 1));
    } catch {
      return null;
    }
    if (
      Object.prototype.hasOwnProperty.call(values, key) ||
      ['__proto__', 'constructor', 'prototype'].includes(key)
    )
      return null;
    if (value.length > 4096 || /[\u0000-\u001f\u007f]/.test(value)) return null;
    values[key] = value;
  }
  return values;
}
function queryAllowed(query, keys) {
  return query && Object.keys(query).every((key) => keys.includes(key));
}
function pathAllowed(path, method = 'GET') {
  if (
    typeof path !== 'string' ||
    path.length > 8500 ||
    path.includes('..') ||
    path.includes('#') ||
    path.includes('://') ||
    /[\u0000-\u0020\\]/.test(path)
  )
    return false;
  const parts = path.split('?');
  if (parts.length > 2) return false;
  const base = parts[0],
    query = queryValues(parts[1]);
  if (!query) return false;
  const noQuery = Object.keys(query).length === 0;
  if (expansionPathAllowed(base, method, query, uuidPattern)) return true;
  if (eventServicePathAllowed(base, method, query, uuidPattern)) return true;
  const matches = (value) => new RegExp('^' + value + '$', 'i').test(base);
  if (
    /^\/v1\/public\/events\/[A-Za-z0-9_-]{43}\/matches\/[A-Za-z0-9_-]{43}\/report-poster$/.test(
      path,
    )
  )
    return method === 'GET';
  if (/^\/v1\/public\/events\/[A-Za-z0-9_-]{43}\/matches\/[A-Za-z0-9_-]{43}\?solo=1$/.test(path))
    return method === 'GET';
  if (matches(soloRoot)) return noQuery && method === 'GET';
  if (matches(soloMatch)) return noQuery && (method === 'GET' || method === 'POST');
  if (matches(soloMatch + '/video')) return noQuery && method === 'POST';
  const organizerRoot = '/v1/orgs/' + uuidPattern + '/events/' + uuidPattern + '/organizer';
  if (matches(organizerRoot + '(?:/freeze-readiness)?')) return noQuery && method === 'GET';
  if (matches(organizerRoot + '/steward/(?:parse|preview|publish)'))
    return noQuery && method === 'POST';
  if (matches(organizerRoot + '/schedule-notice/(?:preview|publish|withdraw)'))
    return noQuery && method === 'POST';
  if (matches(organizerRoot + '/playin-slots'))
    return noQuery && (method === 'GET' || method === 'PUT');
  if (matches(organizerRoot + '/entries/' + uuidPattern + '/roster'))
    return noQuery && method === 'PUT';
  if (
    matches(
      organizerRoot +
        '/(?:parse|preview|confirm|playin-slots/resolve|rosters/(?:preview|commit)|entries/batch-review)',
    ) ||
    matches('/v1/orgs/' + uuidPattern + '/organizer/regulations')
  )
    return noQuery && method === 'POST';
  if (matches(organizerRoot + '/reports/' + uuidPattern))
    return noQuery && (method === 'GET' || method === 'POST');
  if (base === '/v1/me/display-profile') return noQuery && (method === 'GET' || method === 'POST');
  if (
    base === '/v1/me/clubs' ||
    matches('/v1/clubs/' + uuidPattern + '(?:/members|/roster-members)?')
  )
    return noQuery && method === 'GET';
  if (
    base === '/v1/clubs' ||
    matches('/v1/clubs/' + uuidPattern + '/(?:settings|link|invite|member-avatar)') ||
    matches('/v1/clubs/' + uuidPattern + '/members/' + uuidPattern + '/remove') ||
    matches('/v1/club-invitations/(?:resolve|apply|qrcode)') ||
    matches('/v1/club-applications/' + uuidPattern + '/(?:review|withdraw)')
  )
    return noQuery && method === 'POST';
  const auth = {
    '/v1/auth/capabilities': 'GET',
    '/v1/auth/session': 'GET',
    '/v1/auth/login': 'POST',
    '/v1/auth/logout': 'POST',
    '/v1/auth/register-participant': 'POST',
    '/v1/auth/wechat/capabilities': 'GET',
    '/v1/auth/wechat/binding': 'GET',
    '/v1/auth/wechat/challenges': 'POST',
    '/v1/auth/wechat/login': 'POST',
    '/v1/auth/wechat/bind': 'POST',
    '/v1/auth/wechat/unbind': 'POST',
    '/v1/auth/mobile/capabilities': 'GET',
    '/v1/auth/mobile/status': 'GET',
    '/v1/auth/mobile/challenges': 'POST',
    '/v1/auth/mobile/verify': 'POST',
    '/v1/auth/mobile/unbind': 'POST',
  };
  if (Object.prototype.hasOwnProperty.call(auth, base)) return noQuery && auth[base] === method;
  if (['/v1/account-recovery/capabilities', '/v1/account-recovery/me'].includes(base))
    return noQuery && method === 'GET';
  if (
    ['reset-requests', 'verification-requests', 'consume', 'receipts', 'cancel'].some(
      (v) => base === '/v1/account-recovery/' + v,
    )
  )
    return noQuery && method === 'POST';
  if (matches('/v1/orgs/' + uuidPattern + '/staff-configuration'))
    return (
      method === 'GET' &&
      queryAllowed(query, ['eventId']) &&
      (!query.eventId || uuidRegex.test(query.eventId))
    );
  if (matches('/v1/orgs/' + uuidPattern + '/staff-configuration/commands'))
    return noQuery && method === 'POST';
  if (base === '/v1/public/search')
    return (
      method === 'GET' &&
      queryAllowed(query, ['q', 'kind', 'city', 'regionId', 'catalogVersion', 'limit', 'cursor']) &&
      typeof query.q === 'string' &&
      query.q.length > 0 &&
      ['ALL', 'EVENT', 'TEAM', 'PLAYER'].includes(query.kind || 'ALL') &&
      'regionId' in query === 'catalogVersion' in query &&
      !(query.city && query.regionId)
    );
  if (base === '/v1/public/regions' || base === '/v1/public/ceremonies')
    return method === 'GET' && parts.length === 1;
  // Public directory: exact parameters only; sent without any session cookie.
  if (base === '/v1/public/directory')
    return (
      method === 'GET' &&
      queryAllowed(query, ['status', 'limit', 'city', 'cursor', 'regionId', 'catalogVersion']) &&
      'regionId' in query === 'catalogVersion' in query &&
      (!('regionId' in query) ||
        (!('city' in query) &&
          uuidRegex.test(query.regionId) &&
          /^[a-z0-9][a-z0-9-]{0,63}$/.test(query.catalogVersion))) &&
      (!('status' in query) || ['LIVE', 'UPCOMING', 'HISTORY'].includes(query.status)) &&
      (!('limit' in query) || /^(?:[1-9]|[1-4]\d|50)$/.test(query.limit)) &&
      (!('city' in query) || (query.city.length >= 1 && query.city.length <= 40)) &&
      (!('cursor' in query) || /^[A-Za-z0-9_-]{1,512}$/.test(query.cursor))
    );
  const root = '/v1/player-bookings';
  if ([root + '/market', root + '/market/values'].includes(base))
    return noQuery && method === 'GET';
  if (base === root + '/market/packs') return noQuery && ['GET', 'POST'].includes(method);
  if (base === root + '/market/commands') return noQuery && method === 'POST';
  if (base === root + '/market/eligibility-preview') return noQuery && method === 'POST';
  if (base === root + '/market/events')
    return (
      method === 'GET' &&
      queryAllowed(query, ['orgId', 'teamId']) &&
      uuidRegex.test(query.orgId || '') &&
      uuidRegex.test(query.teamId || '')
    );
  if (base === root + '/market/matches')
    return (
      method === 'GET' &&
      queryAllowed(query, ['orgId', 'teamId', 'eventId']) &&
      uuidRegex.test(query.orgId || '') &&
      uuidRegex.test(query.teamId || '') &&
      uuidRegex.test(query.eventId || '')
    );
  if (base === root + '/workspace' || base === root + '/me/monthly-summary')
    return noQuery && method === 'GET';
  if ([root + '/profile', root + '/settings'].includes(base)) return noQuery && method === 'PUT';
  if (base === root + '/orders') return noQuery && method === 'POST';
  if (matches(root + '/orders/' + uuidPattern)) return noQuery && method === 'GET';
  if (
    matches(root + '/orders/' + uuidPattern + '/commands') ||
    matches(root + '/profiles/' + uuidPattern + '/review')
  )
    return noQuery && method === 'POST';
  if (base === root + '/players/performance') {
    if (method !== 'GET' || !queryAllowed(query, ['ids']) || !query.ids) return false;
    const ids = query.ids.split(',');
    return (
      ids.length > 0 &&
      ids.length <= 20 &&
      ids.every((v) => uuidRegex.test(v)) &&
      new Set(ids).size === ids.length
    );
  }
  if (matches(root + '/players/' + uuidPattern + '/performance'))
    return noQuery && method === 'GET';
  if (base === root + '/performance/workspace')
    return (
      method === 'GET' &&
      queryAllowed(query, ['cursor']) &&
      (!('cursor' in query) || !!query.cursor)
    );
  if (base === root + '/performance/sources')
    return (
      method === 'GET' &&
      queryAllowed(query, ['orgId', 'eventId']) &&
      uuidRegex.test(query.orgId || '') &&
      uuidRegex.test(query.eventId || '')
    );
  if (base === root + '/performance/links') return noQuery && method === 'POST';
  if (matches(root + '/performance/links/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches(root + '/performance/links/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  // C23 private participant materials: explicit methods, no anonymous or query access.
  if (base === '/v1/me/participant-entries') return noQuery && method === 'GET';
  const org = '/v1/orgs/' + uuidPattern;
  const tokenPattern = '[A-Za-z0-9_-]{43}';
  const beforePage = (extra = []) =>
    method === 'GET' &&
    queryAllowed(query, ['before', 'limit', ...extra]) &&
    (!query.before || uuidRegex.test(query.before)) &&
    (!query.limit || /^(?:[1-9]|[1-4]\d|50)$/.test(query.limit));
  if (matches('/v1/public/recruitments/' + tokenPattern)) return noQuery && method === 'GET';
  if (matches('/v1/public/recruitments/' + tokenPattern + '/applications'))
    return noQuery && method === 'POST';
  if (base === '/v1/public/local-listings')
    return (
      method === 'GET' &&
      queryAllowed(query, ['regionId', 'catalogVersion', 'kind', 'q', 'limit', 'cursor']) &&
      'regionId' in query === 'catalogVersion' in query &&
      (!query.regionId || uuidRegex.test(query.regionId))
    );
  if (matches('/v1/public/local-listings/' + uuidPattern)) return noQuery && method === 'GET';
  if (['/v1/public/local-search', '/v1/public/local-location'].includes(base))
    return noQuery && method === 'POST';
  if (matches('/v1/public/governance/reviews/' + tokenPattern)) return noQuery && method === 'GET';
  if (matches(org + '/sponsorships'))
    return method === 'GET' ? beforePage() : noQuery && method === 'POST';
  if (matches(org + '/sponsorships/options'))
    return method === 'GET' && queryAllowed(query, ['query']);
  if (matches(org + '/sponsorships/' + uuidPattern))
    return noQuery && ['GET', 'PUT'].includes(method);
  if (
    matches(org + '/sponsorships/' + uuidPattern + '/commands') ||
    matches('/v1/me/sponsorships/' + uuidPattern + '/commands')
  )
    return noQuery && method === 'POST';
  if (base === '/v1/me/sponsorships/review-queue') return beforePage();
  if (base === '/v1/public/sponsorships')
    return (
      method === 'GET' &&
      queryAllowed(query, ['regionId', 'catalogVersion', 'eventPublicId', 'limit']) &&
      uuidRegex.test(query.regionId || '') &&
      !!query.catalogVersion &&
      (!query.eventPublicId || opaque.test(query.eventPublicId))
    );
  if (matches('/v1/public/sponsorships/' + tokenPattern)) return noQuery && method === 'GET';
  if (matches('/v1/public/sponsorships/' + tokenPattern + '/impressions'))
    return noQuery && method === 'POST';
  if (base === '/v1/me/public-archives') return noQuery && ['GET', 'POST'].includes(method);
  if (matches('/v1/me/public-archives/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  if (matches(org + '/events/' + uuidPattern + '/public-archive-sources'))
    return noQuery && method === 'GET';
  if (
    base === '/v1/public-archive-sources' ||
    matches('/v1/public-archive-sources/' + uuidPattern + '/commands')
  )
    return noQuery && method === 'POST';
  if (base === '/v1/public/archives/rankings')
    return (
      method === 'GET' && queryAllowed(query, ['kind']) && ['PLAYER', 'TEAM'].includes(query.kind)
    );
  if (matches('/v1/public/archives/' + tokenPattern)) return noQuery && method === 'GET';
  if (matches(org + '/public-ledgers'))
    return method === 'GET' ? beforePage() : noQuery && method === 'POST';
  if (matches(org + '/public-ledgers/options'))
    return method === 'GET' && queryAllowed(query, ['query']);
  if (matches(org + '/public-ledgers/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches(org + '/public-ledgers/' + uuidPattern + '/(entries|commands)'))
    return noQuery && method === 'POST';
  if (matches('/v1/public/ledgers/' + tokenPattern)) return noQuery && method === 'GET';
  if (matches(org + '/event-templates')) return noQuery && method === 'GET';
  if (matches(org + '/event-template-commands')) return noQuery && method === 'POST';
  if (matches(org + '/event-template-commands/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches(org + '/events/' + uuidPattern + '/setup-guide')) return noQuery && method === 'GET';
  if (matches(org + '/events/' + uuidPattern + '/exception-rules'))
    return noQuery && ['GET', 'PUT'].includes(method);
  if (matches(org + '/matches/' + uuidPattern + '/exceptions')) return noQuery && method === 'GET';
  if (
    matches(org + '/matches/' + uuidPattern + '/exceptions/(proposals|' + uuidPattern + '/review)')
  )
    return noQuery && method === 'POST';
  if (
    matches(org + '/schedule-revisions/' + uuidPattern + '/optimization-preview') ||
    matches(org + '/events/' + uuidPattern + '/(knockout|group)-optimization-preview')
  )
    return noQuery && method === 'POST';
  const eventRoot = org + '/events/' + uuidPattern;
  if (matches(eventRoot + '/recruitment')) return noQuery && method === 'GET';
  if (matches(eventRoot + '/recruitment/(publish|revoke)')) return noQuery && method === 'POST';
  if (matches(eventRoot + '/(recruitment-applications|event-invitations)'))
    return method === 'GET'
      ? beforePage()
      : noQuery && method === 'POST' && base.endsWith('/event-invitations');
  if (
    matches(eventRoot + '/recruitment-applications/' + uuidPattern + '/commands') ||
    matches(eventRoot + '/team-import/(previews|commit)')
  )
    return noQuery && method === 'POST';
  if (matches('/v1/me/(recruitment-applications|event-invitations)')) return beforePage();
  if (matches('/v1/me/recruitment-requests/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches('/v1/event-invitations/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  if (matches(eventRoot + '/posters')) return noQuery && ['GET', 'POST'].includes(method);
  if (matches(eventRoot + '/posters/' + uuidPattern + '/revoke'))
    return noQuery && method === 'POST';
  if (matches(org + '/local-services(?:/options|/listings/' + uuidPattern + ')?'))
    return noQuery && method === 'GET';
  if (matches(org + '/local-services/listings')) return noQuery && method === 'POST';
  if (matches('/v1/local-services/(mine|receipts/' + uuidPattern + ')'))
    return noQuery && method === 'GET';
  if (matches('/v1/local-services/listings/' + uuidPattern))
    return noQuery && ['GET', 'PUT'].includes(method);
  if (
    matches(
      '/v1/local-services/listings/' +
        uuidPattern +
        '/(commands|slots|slots/' +
        uuidPattern +
        '/close)',
    )
  )
    return noQuery && method === 'POST';
  if (['/v1/local-bookings', '/v1/local-matchups'].includes(base))
    return noQuery && ['GET', 'POST'].includes(method);
  if (matches('/v1/local-bookings/' + uuidPattern + '/checkin'))
    return noQuery && method === 'POST';
  if (matches('/v1/local-bookings/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches('/v1/local-(bookings|matchups)/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  if (matches('/v1/(me|platform)/governance/(cases|reviews)'))
    return method === 'GET'
      ? beforePage(['assigned'])
      : base.startsWith('/v1/me/') && noQuery && method === 'POST';
  const govCase = '/v1/me/governance/cases/' + uuidPattern;
  if (matches(govCase + '(?:/assignees)?')) return noQuery && method === 'GET';
  if (matches(govCase + '/messages'))
    return method === 'GET' ? beforePage() : noQuery && method === 'POST';
  if (matches(govCase + '/commands')) return noQuery && method === 'POST';
  if (matches(govCase + '/attachments/' + uuidPattern)) return noQuery && method === 'PUT';
  if (matches(govCase + '/attachment-receipts/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches('/v1/me/governance/reviews/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  if (matches('/v1/me/governance/operations/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches('/v1/me/governance/operations/' + uuidPattern + '/cancel'))
    return noQuery && method === 'POST';
  if (matches('/v1/(me|platform)/city-operations')) return beforePage(['orgQuery', 'userQuery']);
  if (matches('/v1/platform/city-operations/grants(?:/' + uuidPattern + '/revoke)?'))
    return noQuery && method === 'POST';

  const participant = org + '/entries/' + uuidPattern + '/participant-materials';
  if (matches(participant)) return noQuery && method === 'GET';
  if (matches(participant + '/mine')) return noQuery && ['GET', 'PUT'].includes(method);
  if (matches(participant + '/mine/(submit|publicity-withdraw)'))
    return noQuery && method === 'POST';
  if (matches(participant + '/mine/receipts/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches(participant + '/' + uuidPattern + '(?:/private)?'))
    return noQuery && method === 'GET';
  if (matches(participant + '/' + uuidPattern + '/review')) return noQuery && method === 'POST';
  const paged =
    method === 'GET' &&
    queryAllowed(query, ['limit', 'cursor']) &&
    (!query.limit || ['50', '100'].includes(query.limit));
  const cursor = (value) => /^[A-Za-z0-9_%.-]{1,2048}$/.test(value);
  // Event-platform reads plus the role-checked commands that already exist server-side:
  // scoring (lease + idempotent commands), independent result confirmation, registration
  // review and lifecycle. Every write is re-authorized by the API; the client never decides.
  if (matches(org + '/scoring-matches'))
    return (
      method === 'GET' &&
      queryAllowed(query, ['eventId', 'limit', 'cursor']) &&
      (!query.eventId || uuidRegex.test(query.eventId)) &&
      (!query.limit || ['50', '100'].includes(query.limit)) &&
      (!('cursor' in query) || cursor(query.cursor))
    );
  const match = org + '/matches/' + uuidPattern;
  if (matches(match + '/(scoring|snapshot)')) return noQuery && method === 'GET';
  if (matches(match + '/(scoring-events|result-confirmations)')) return paged;
  if (matches(match + '/offline-intents')) return noQuery && method === 'POST';
  if (matches(match + '/offline-intents/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches(match + '/commands')) return noQuery && method === 'POST';
  if (matches(match + '/commands/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches(match + '/scorekeeper-lease')) return noQuery && ['POST', 'DELETE'].includes(method);
  if (matches(match + '/scorekeeper-lease/renew')) return noQuery && method === 'POST';
  if (matches(org + '/events/' + uuidPattern + '/(lifecycle|scoring)'))
    return noQuery && method === 'GET';
  if (matches(org + '/events/' + uuidPattern + '/(lifecycle-commands|registration-commands)'))
    return noQuery && method === 'POST';
  if (matches(org + '/events'))
    return method === 'POST'
      ? noQuery
      : method === 'GET' &&
          queryAllowed(query, ['limit', 'cursor']) &&
          query.limit === '50' &&
          (!('cursor' in query) || /^[A-Za-z0-9_-]{1,2048}$/.test(query.cursor));
  if (matches(org + '/events/' + uuidPattern)) return noQuery && ['GET', 'PATCH'].includes(method);
  // Event setup and round-robin scheduling: forms over existing role-checked commands.
  if (
    matches(org + '/events/' + uuidPattern + '/(registration-rules|scoring-rules|standings-rules)')
  )
    return noQuery && method === 'PUT';
  if (
    matches(
      org +
        '/events/' +
        uuidPattern +
        '/(standings-rule-commands|public-viewing-commands|schedule-revisions)',
    )
  )
    return noQuery && method === 'POST';
  if (matches(org + '/events/' + uuidPattern + '/scheduling')) return noQuery && method === 'GET';
  if (matches(org + '/courts')) return method === 'GET' ? paged : noQuery && method === 'POST';
  if (matches(org + '/courts/' + uuidPattern)) return noQuery && method === 'PATCH';
  const revision = org + '/schedule-revisions/' + uuidPattern;
  if (matches(revision)) return noQuery && method === 'GET';
  if (matches(revision + '/allocations')) return noQuery && method === 'PUT';
  if (matches(revision + '/(validate|publish)')) return noQuery && method === 'POST';
  if (matches(org + '/members')) return noQuery && method === 'GET';
  if (matches(match + '/staff/' + uuidPattern)) return noQuery && method === 'PUT';
  if (matches(org + '/events/' + uuidPattern + '/(standings|groups|knockout|player-statistics)'))
    return noQuery && method === 'GET';
  // C18: directory status and explicit LIST/UNLIST (role-checked and CAS-checked by the API).
  if (matches(org + '/events/' + uuidPattern + '/directory')) return noQuery && method === 'GET';
  if (matches(org + '/events/' + uuidPattern + '/directory-commands'))
    return noQuery && method === 'POST';
  // C15/C16: group tie draws, qualification and knockout round publication, formal
  // rescheduling and match media (files incl. revoke/purge, drafts, publish/revoke, time
  // markers). Each command is CAS-checked and role-checked by the API.
  if (
    matches(
      org +
        '/events/' +
        uuidPattern +
        '/(group-tie-commands|group-qualification-commands|knockout-round-commands)',
    )
  )
    return noQuery && method === 'POST';
  if (matches(match + '/rescheduling')) return noQuery && method === 'GET';
  if (matches(match + '/reschedule-commands')) return noQuery && method === 'POST';
  if (matches(match + '/media')) return noQuery && ['GET', 'POST'].includes(method);
  if (matches(match + '/media-files')) return noQuery && method === 'POST';
  if (matches(match + '/media-files/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  if (matches(match + '/media/' + uuidPattern + '/(commands|markers)'))
    return noQuery && method === 'POST';
  if (matches(org + '/events/' + uuidPattern + '/matches')) return paged;
  if (matches(org + '/teams')) return method === 'GET' ? paged : noQuery && method === 'POST';
  if (matches(org + '/teams/' + uuidPattern)) return noQuery && ['GET', 'PATCH'].includes(method);
  if (matches(org + '/teams/' + uuidPattern + '/members')) return noQuery && method === 'PUT';
  if (matches(org + '/teams/' + uuidPattern + '/registration-events')) return paged;
  if (matches(org + '/events/' + uuidPattern + '/registration')) return noQuery && method === 'GET';
  if (matches(org + '/events/' + uuidPattern + '/entries'))
    return method === 'GET' ? paged : noQuery && method === 'POST';
  if (matches(org + '/entries/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches(org + '/entries/' + uuidPattern + '/roster')) return noQuery && method === 'PUT';
  if (matches(org + '/entries/' + uuidPattern + '/commands')) return noQuery && method === 'POST';
  if (matches(org + '/entries/' + uuidPattern + '/media-files'))
    return noQuery && ['GET', 'POST'].includes(method);
  if (matches(org + '/entries/' + uuidPattern + '/media-files/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  if (matches(org + '/entries/' + uuidPattern + '/media-files/' + uuidPattern + '/content'))
    return noQuery && method === 'GET';
  if (matches('/v1/invitations/' + uuidPattern + '/accept')) return noQuery && method === 'POST';
  // C19 (docs/design/C19_CONTRACTS.md). Every route below is re-authorized server-side.
  // Media request idempotency and chunked upload sessions (match media only).
  if (matches(match + '/(media-file-requests|media-requests|media-upload-sessions)'))
    return noQuery && method === 'POST';
  if (matches(match + '/(media-file-requests|media-requests)/' + uuidPattern))
    return noQuery && method === 'GET';
  if (matches(match + '/media-upload-sessions/' + uuidPattern)) return noQuery && method === 'GET';
  if (matches(match + '/media-upload-sessions/' + uuidPattern + '/(complete|cancel)'))
    return noQuery && method === 'POST';
  if (matches(match + '/media-upload-sessions/' + uuidPattern + '/chunks/(0|[1-9][0-9]?)'))
    return noQuery && method === 'PUT';
  // Team requests, join codes, member bindings and historical member claims.
  const me = '/v1/me';
  if (matches(org + '/(team-request-links|team-requests)')) {
    if (base.endsWith('/team-request-links'))
      return method === 'POST' ? noQuery : noQuery && method === 'GET';
    return (
      method === 'GET' &&
      queryAllowed(query, ['status']) &&
      (!('status' in query) ||
        ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'].includes(query.status))
    );
  }
  if (matches(org + '/team-request-links/' + uuidPattern + '/revoke'))
    return noQuery && method === 'POST';
  if (matches(org + '/team-requests/' + uuidPattern + '/review'))
    return noQuery && method === 'POST';
  if (['/v1/team-request-links/resolve', '/v1/team-requests', '/v1/team-joins'].includes(base))
    return noQuery && method === 'POST';
  if ([me + '/team-requests', me + '/member-claims', me + '/memberships'].includes(base))
    return noQuery && method === 'GET';
  if (matches(me + '/team-requests/' + uuidPattern + '/withdraw'))
    return noQuery && method === 'POST';
  if (matches(me + '/member-claims/' + uuidPattern + '/(accept|decline)'))
    return noQuery && method === 'POST';
  if (matches(me + '/memberships/' + uuidPattern + '/team')) return noQuery && method === 'GET';
  if (matches(me + '/memberships/' + uuidPattern + '/leave')) return noQuery && method === 'POST';
  const team = org + '/teams/' + uuidPattern;
  if (matches(team + '/join-codes')) return noQuery && ['GET', 'POST'].includes(method);
  if (matches(team + '/join-codes/' + uuidPattern + '/revoke')) return noQuery && method === 'POST';
  if (matches(team + '/member-bindings')) return noQuery && method === 'GET';
  if (matches(team + '/member-bindings/' + uuidPattern + '/remove'))
    return noQuery && method === 'POST';
  if (matches(team + '/members/' + uuidPattern + '/claims')) return noQuery && method === 'POST';
  if (matches(team + '/member-claims/' + uuidPattern + '/revoke'))
    return noQuery && method === 'POST';
  const rosterEvent = team + '/events/' + uuidPattern;
  if (matches(org + '/events/' + uuidPattern + '/roster-rule')) return noQuery && method === 'POST';
  if (matches(org + '/events/' + uuidPattern + '/lineup-constraint'))
    return noQuery && method === 'POST';
  if (matches(rosterEvent + '/roster')) return noQuery && method === 'GET';
  if (matches(rosterEvent + '/roster-invites')) return noQuery && method === 'POST';
  if (matches(rosterEvent + '/roster-invites/' + uuidPattern + '/revoke'))
    return noQuery && method === 'POST';
  if (matches(rosterEvent + '/roster-sheet')) return noQuery && method === 'POST';
  if (matches(rosterEvent + '/roster-sheet/(submit|return|lock)'))
    return noQuery && method === 'POST';
  if (matches(rosterEvent + '/roster-applications/' + uuidPattern + '/(review|withdraw)'))
    return noQuery && method === 'POST';
  if (matches(rosterEvent + '/roster-entries/' + uuidPattern + '/(kind|return)'))
    return noQuery && method === 'POST';
  if (matches(rosterEvent + '/roster-entries/' + uuidPattern + '/local-qualification'))
    return noQuery && method === 'POST';
  if (matches(rosterEvent + '/(roster-candidates|roster-words)'))
    return noQuery && method === 'POST';
  if (matches('/v1/me/roster-applications/' + uuidPattern + '/personal'))
    return noQuery && (method === 'GET' || method === 'POST');
  if (base === '/v1/me/roster-personal/team-display') return noQuery && method === 'POST';
  if (base === '/v1/me/roster-personal/card') return noQuery && ['GET', 'POST'].includes(method);
  if (base === '/v1/me/roster-personal') return noQuery && method === 'GET';
  if (base === '/v1/me/roster-personal/forget') return noQuery && method === 'POST';
  if (matches(rosterEvent + '/roster-album')) return noQuery && method === 'POST';
  if (
    [
      '/v1/roster-invites/resolve',
      '/v1/roster-applications',
      '/v1/roster-exports/download',
      '/v1/me/roster-profile',
    ].includes(base)
  )
    return noQuery && method === 'POST';
  if (matches('/v1/me/roster-entries/' + uuidPattern + '/(avatar|submit)'))
    return noQuery && method === 'POST';
  if (base === '/v1/me/roster-applications') return noQuery && method === 'GET';
  if (matches('/v1/me/roster-applications/' + uuidPattern)) return noQuery && method === 'GET';
  // Event follows (own account only).
  if (base === me + '/follows')
    return method === 'POST'
      ? noQuery
      : method === 'GET' &&
          queryAllowed(query, ['limit', 'cursor']) &&
          (!('limit' in query) || /^(?:[1-9]|[1-4]\d|50)$/.test(query.limit)) &&
          (!('cursor' in query) || /^[A-Za-z0-9_-]{1,512}$/.test(query.cursor));
  if (base === me + '/follows/lookup')
    return (
      method === 'GET' &&
      queryAllowed(query, ['publicEventId']) &&
      /^[A-Za-z0-9_-]{43}$/.test(query.publicEventId || '')
    );
  if (matches(me + '/follows/' + uuidPattern + '/cancel')) return noQuery && method === 'POST';
  // Private seasons and independent PRIVATE_SEASON data grants.
  if (matches(org + '/seasons'))
    return method === 'POST'
      ? noQuery
      : method === 'GET' &&
          queryAllowed(query, ['limit', 'cursor']) &&
          (!('limit' in query) || /^(?:[1-9]|[1-4]\d|50)$/.test(query.limit)) &&
          (!('cursor' in query) || /^[A-Za-z0-9_-]{1,512}$/.test(query.cursor));
  if (matches(org + '/seasons/' + uuidPattern))
    return method === 'PATCH'
      ? noQuery
      : method === 'GET' &&
          queryAllowed(query, ['candidateLimit', 'candidateCursor']) &&
          (!('candidateLimit' in query) || /^(?:[1-9]|[1-4]\d|50)$/.test(query.candidateLimit)) &&
          (!('candidateCursor' in query) || /^[A-Za-z0-9_-]{1,512}$/.test(query.candidateCursor));
  if (matches(org + '/seasons/' + uuidPattern + '/commands')) return noQuery && method === 'POST';
  if (matches(org + '/seasons/' + uuidPattern + '/player-statistics'))
    return noQuery && method === 'GET';
  if (matches(org + '/events/' + uuidPattern + '/season-data-grants'))
    return method === 'POST'
      ? noQuery
      : method === 'GET' &&
          queryAllowed(query, ['limit', 'cursor']) &&
          (!('limit' in query) || /^(?:[1-9]|[1-4]\d|50)$/.test(query.limit)) &&
          (!('cursor' in query) || /^[A-Za-z0-9_-]{1,512}$/.test(query.cursor));
  if (matches(org + '/season-data-grants/' + uuidPattern + '/withdraw'))
    return noQuery && method === 'POST';
  if (base === me + '/season-data-grants')
    return (
      method === 'GET' &&
      queryAllowed(query, ['limit', 'cursor']) &&
      (!('limit' in query) || /^(?:[1-9]|[1-4]\d|50)$/.test(query.limit)) &&
      (!('cursor' in query) || /^[A-Za-z0-9_-]{1,512}$/.test(query.cursor))
    );
  if (matches(me + '/season-data-grants/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  if (base === me + '/season-statistics')
    return (
      method === 'GET' &&
      queryAllowed(query, ['orgId', 'seasonId']) &&
      uuidRegex.test(query.orgId || '') &&
      uuidRegex.test(query.seasonId || '')
    );
  if (base === '/v1/fan-media/assets') return noQuery && method === 'POST';
  if (base === '/v1/fan-media/mine') return noQuery && method === 'GET';
  if (base === '/v1/fan-media/limits')
    return (
      method === 'GET' &&
      queryAllowed(query, ['publicEventId', 'publicMatchId']) &&
      (!('publicEventId' in query) || opaque.test(query.publicEventId)) &&
      (!('publicMatchId' in query) ||
        (opaque.test(query.publicEventId || '') && opaque.test(query.publicMatchId)))
    );
  if (matches('/v1/fan-media/assets/' + uuidPattern + '/content'))
    return noQuery && method === 'GET';
  if (matches('/v1/fan-media/assets/' + uuidPattern + '/complete'))
    return noQuery && method === 'POST';
  if (matches('/v1/fan-media/assets/' + uuidPattern + '/commands'))
    return noQuery && method === 'POST';
  if (matches('/v1/fan-media/assets/' + uuidPattern + '/parts/(?:[1-9][0-9]{0,3}|10000)'))
    return noQuery && method === 'PUT';
  if (
    /^\/v1\/public\/events\/[A-Za-z0-9_-]{43}\/schedule\?limit=50&view=live(?:&cursor=[A-Za-z0-9_-]+)?$/.test(
      path,
    )
  )
    return method === 'GET';
  return (
    method === 'GET' &&
    /^\/v1\/public\/events\/[A-Za-z0-9_-]{43}(?:\/(standings|knockout|groups|schedule|player-rankings|matches\/[A-Za-z0-9_-]{43}(?:\/media)?))?(?:\?limit=50(?:&cursor=[A-Za-z0-9_%.-]+)?)?$/.test(
      path,
    )
  );
}
// Some clients return JSON text for binary PUTs. Never surface a proxy's
// HTML, plaintext diagnostics or arbitrary response fields in the upload list.
function partResponse(data) {
  if (typeof data === 'string' && data.length <= 16384) {
    try {
      data = JSON.parse(data);
    } catch {
      return {};
    }
  }
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

function partFailure(status, error, headers) {
  const key = Object.keys(headers || {}).find((k) => k.toLowerCase() === 'x-request-id');
  const fromApi = typeof error?.requestId === 'string' && uuidRegex.test(error.requestId);
  const id = fromApi ? error.requestId : key && headers[key];
  const requestId = typeof id === 'string' && uuidRegex.test(id) ? id : '';
  if (
    fromApi &&
    [
      'VALIDATION_ERROR',
      'UPLOAD_BUSY',
      'UPLOAD_TIMEOUT',
      'MEDIA_STORAGE_UNAVAILABLE',
      'RESOURCE_NOT_FOUND',
      'FORBIDDEN',
      'ORIGIN_REJECTED',
      'FAN_MEDIA_TOO_LARGE',
    ].includes(error.code) &&
    typeof error.message === 'string' &&
    error.message.trim() &&
    error.message.length <= 160 &&
    !/[<>\r\n]/.test(error.message)
  ) {
    return { status, requestId, code: error.code, message: error.message };
  }
  const reason = {
    403: '上传请求被拒绝，请联系管理员',
    404: '找不到上传入口，请联系管理员',
    405: '上传入口不支持分段提交，请联系管理员',
    408: '上传超时，请重试',
    413: '上传分段超过服务限制，请联系管理员',
    429: '当前上传繁忙，请稍后重试',
    502: '上传服务连接中断，请稍后重试',
    503: '上传服务暂不可用，请稍后重试',
    504: '上传超时，请重试',
  }[status];
  return {
    status,
    requestId,
    code: 'UPLOAD_HTTP_ERROR',
    message: (reason || '上传未成功，请稍后重试') + '（' + status + '）',
  };
}

// Some native failures have no HTTP response. Retain only an explicit
// status or a coarse transport reason. Never pass errMsg, URLs or headers on.
function uploadTransportFailure(error) {
  const reason = String(error?.errMsg || '');
  const status =
    Number(error?.statusCode) ||
    Number(/\b(?:http(?:\/\d(?:\.\d)?)?|status\s*code)\s*[:=]?\s*([45]\d\d)\b/i.exec(reason)?.[1]);
  if (Number.isInteger(status) && status >= 400 && status <= 599)
    return partFailure(status, null, error?.header);
  if (/domain list|not.*legal domain|不在.*合法域名/i.test(reason))
    return { code: 'UPLOAD_DOMAIN', message: '微信未允许访问上传域名，请联系管理员' };
  if (/certificate|ssl|tls|证书/i.test(reason))
    return { code: 'UPLOAD_TLS', message: '无法建立安全连接，请联系管理员' };
  if (
    /not connected to (the )?internet|network (?:is )?(?:offline|unavailable)|网络不可用/i.test(
      reason,
    )
  )
    return { code: 'UPLOAD_OFFLINE', message: '网络不可用，请联网后重试续传' };
  if (/abort|cancel|取消/i.test(reason))
    return { code: 'UPLOAD_CANCELLED', message: '上传已中止，可重试续传' };
  if (/timed?\s*out|超时/i.test(reason)) return { code: 'UPLOAD_TIMEOUT', message: '请求超时' };
  return { code: 'NETWORK_ERROR', message: '未收到上传回执' };
}

function createClient(wxApi) {
  const store = sessionStore(wxApi, ACTIVE_ORIGIN);
  let pending = !!store?.pending;
  let restoring = null;
  let cookie = '',
    revision = 0,
    requestEpoch = 0,
    actor = null;
  const listeners = new Set();
  function notify(reason) {
    // Iterate a snapshot: a listener that re-subscribes while being notified (ui.subscribe on a
    // page reset) would otherwise be appended to the live Set and revisited without end. A
    // listener removed earlier in this same notification no longer runs.
    for (const listener of Array.from(listeners)) {
      if (!listeners.has(listener)) continue;
      try {
        listener(revision, reason);
      } catch {
        /* A closed view cannot prevent session invalidation. */
      }
    }
  }
  function invalidate(reason) {
    pending = false;
    store?.clear();
    cookie = '';
    actor = null;
    revision++;
    notify(reason);
  }
  function uploadFailure(error) {
    const failure = uploadTransportFailure(error);
    if (failure.status !== 401) return failure;
    invalidate('UNAUTHENTICATED');
    return { code: 'UNAUTHENTICATED', status: 401, message: '请先登录后再操作' };
  }
  const changed = () => ({ code: 'SESSION_CHANGED', message: '登录身份已变化，请重新读取。' });
  async function restore() {
    const started = revision;
    const saved = await store.read();
    if (started !== revision || !pending) throw changed();
    if (
      !saved ||
      typeof saved.sid !== 'string' ||
      !opaque.test(saved.sid) ||
      typeof saved.owner !== 'string' ||
      !uuidRegex.test(saved.owner) ||
      !Number.isSafeInteger(saved.expiresAt) ||
      saved.expiresAt <= Date.now()
    ) {
      invalidate('UNAUTHENTICATED');
      throw { code: 'UNAUTHENTICATED', status: 401, message: '登录已过期，请重新登录。' };
    }
    // The stored credential can only be used on this one fixed GET until verified.
    return send('/v1/auth/session', 'GET', undefined, false, 8000, false, saved);
  }
  function request(
    path,
    method = 'GET',
    body,
    anonymous = false,
    timeout = 8000,
    mobileLogin = false,
  ) {
    if (
      pending &&
      !anonymous &&
      path !== '/v1/auth/mobile/capabilities' &&
      pathAllowed(path, method)
    ) {
      if (method !== 'GET') return Promise.reject(changed());
      if (!restoring)
        restoring = restore().finally(() => {
          restoring = null;
        });
      if (path === '/v1/auth/session' && method === 'GET') return restoring;
      const started = revision;
      return restoring.then(() => {
        if (started !== revision || !actor) throw changed();
        return send(path, method, body, anonymous, timeout, mobileLogin);
      });
    }
    return send(path, method, body, anonymous, timeout, mobileLogin);
  }
  // `timeout` is only raised for a single media upload (one JSON body of up to ~11 MB base64).
  function send(
    path,
    method = 'GET',
    body,
    anonymous = false,
    timeout = 8000,
    mobileLogin = false,
    restoringFrom = null,
  ) {
    const isMobileLogin =
      !anonymous && method === 'POST' && path === '/v1/auth/mobile/verify' && mobileLogin === true;
    const anonymousSmsLogin =
      isMobileLogin && !cookie && actor === null && /^\+861[3-9]\d{9}$/.test(body?.phone || '');
    if (
      !pathAllowed(path, method) ||
      (anonymous &&
        !(
          (method === 'GET' &&
            (/^\/v1\/public\/recruitments\/[A-Za-z0-9_-]{43}$/.test(path) ||
              /^\/v1\/public\/local-listings(?:\?|\/|$)/.test(path) ||
              /^\/v1\/public\/governance\/reviews\/[A-Za-z0-9_-]{43}$/.test(path))) ||
          (method === 'POST' &&
            ['/v1/public/local-search', '/v1/public/local-location'].includes(path)) ||
          (method === 'GET' && /^\/v1\/public\/sponsorships(?:\?|\/|$)/.test(path)) ||
          (method === 'POST' &&
            /^\/v1\/public\/sponsorships\/[A-Za-z0-9_-]{43}\/impressions$/.test(path)) ||
          (method === 'GET' && /^\/v1\/public\/events\/[A-Za-z0-9_-]{43}(?:\/|\?|$)/.test(path)) ||
          (method === 'GET' &&
            /^\/v1\/public\/archives\/(?:[A-Za-z0-9_-]{43}$|rankings\?)/.test(path)) ||
          (method === 'GET' && /^\/v1\/public\/ledgers\/[A-Za-z0-9_-]{43}$/.test(path)) ||
          (path === '/v1/account-recovery/capabilities' && method === 'GET') ||
          (['reset-requests', 'consume', 'receipts', 'cancel'].some(
            (v) => path === '/v1/account-recovery/' + v,
          ) &&
            method === 'POST') ||
          (method === 'GET' &&
            (/^\/v1\/player-bookings\/players\//.test(path) ||
              /^\/v1\/public\/directory(?:\?|$)/.test(path) ||
              /^\/v1\/public\/search\?/.test(path) ||
              path === '/v1/public/ceremonies' ||
              path === '/v1/public/regions'))
        ))
    )
      return Promise.reject({ code: 'INVALID_PATH', message: '请求入口无效' });
    if (
      !anonymous &&
      method === 'POST' &&
      (['/v1/auth/login', '/v1/auth/wechat/login', '/v1/auth/register-participant'].includes(
        path,
      ) ||
        isMobileLogin)
    ) {
      if (anonymousSmsLogin) {
        // No identity has changed yet. Fence stale responses without resetting the pending SMS
        // challenge in the page; only a successful login or a hard failure changes its session.
        requestEpoch++;
      } else invalidate('LOGIN');
    }
    const credential = restoringFrom ? 'scb.sid=' + restoringFrom.sid : cookie;
    const signingOut = !anonymous && path === '/v1/auth/logout' && method === 'POST';
    if (signingOut) invalidate('CLEARED');
    const started = revision;
    const startedRequest = requestEpoch;
    return new Promise((resolve, reject) =>
      wxApi.request({
        url: ACTIVE_ORIGIN + path,
        method,
        timeout: Math.min(Math.max(Number(timeout) || 8000, 8000), 120000),
        data: body,
        header: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Origin: ACTIVE_ORIGIN,
          ...(!anonymous && credential ? { Cookie: credential } : {}),
        },
        success(response) {
          if (!anonymous && (started !== revision || startedRequest !== requestEpoch)) {
            reject({ code: 'SESSION_CHANGED', message: '登录身份已变化，请重新读取。' });
            return;
          }
          let ttl = 12 * 60 * 60;
          if (!anonymous && !signingOut) {
            const headers = response.header || {};
            const key = Object.keys(headers).find((k) => k.toLowerCase() === 'set-cookie');
            const records = [
              ...(key ? [String(headers[key])] : []),
              ...(Array.isArray(response.cookies)
                ? response.cookies.filter((v) => typeof v === 'string')
                : []),
            ];
            const tokens = new Set();
            for (const raw of records) {
              const sid = /(?:^|[,;]\s*)scb\.sid=([A-Za-z0-9_-]{43})(?:;|$)/.exec(raw);
              if (sid) {
                tokens.add(sid[1]);
                const age = /;\s*Max-Age=(-?\d+)(?:;|$)/i.exec(raw);
                if (age) ttl = Math.min(Number(age[1]), 2592000);
              }
            }
            const ambiguous =
              tokens.size > 1 || (restoringFrom && tokens.size && !tokens.has(restoringFrom.sid));
            const cleared =
              ttl <= 0 || records.some((raw) => /(?:^|[,;]\s*)scb\.sid=(?:;|$)/.test(raw));
            if (response.statusCode === 401 || ((ambiguous || cleared) && (pending || cookie))) {
              invalidate('UNAUTHENTICATED');
              // Successful unbind/password changes intentionally expire the session.
              if (response.statusCode !== 401 && (ambiguous || method === 'GET')) {
                reject(changed());
                return;
              }
            } else if (!cleared && !ambiguous && !restoringFrom && tokens.size === 1) {
              if (cookie && cookie !== 'scb.sid=' + [...tokens][0]) store?.clear();
              cookie = 'scb.sid=' + [...tokens][0];
            }
          }
          if (response.statusCode < 200 || response.statusCode >= 300) {
            const error = response.data && response.data.error;
            const retryableSms =
              anonymousSmsLogin &&
              !cookie &&
              actor === null &&
              response.statusCode === 422 &&
              error?.code === 'MOBILE_CODE_INVALID';
            if (isMobileLogin && response.statusCode !== 401 && !retryableSms)
              invalidate('INVALID_RESPONSE');
            reject({
              code: (error && error.code) || 'HTTP_ERROR',
              status: response.statusCode,
              message: (error && error.message) || '资料暂时不可用',
              details:
                error &&
                error.details &&
                typeof error.details === 'object' &&
                !Array.isArray(error.details)
                  ? error.details
                  : undefined,
            });
            return;
          }
          const payload = response.data;
          if (
            !payload ||
            !Object.prototype.hasOwnProperty.call(payload, 'data') ||
            !payload.meta ||
            typeof payload.meta.requestId !== 'string'
          ) {
            if (isMobileLogin || restoringFrom) invalidate('INVALID_RESPONSE');
            reject({ code: 'INVALID_RESPONSE', message: '服务返回格式无效' });
            return;
          }
          if (restoringFrom) {
            const session = payload.data;
            if (
              session?.user?.id !== restoringFrom.owner ||
              typeof session.user.displayName !== 'string' ||
              !Array.isArray(session.organizations) ||
              !Array.isArray(session.teamContexts)
            ) {
              invalidate('INVALID_RESPONSE');
              reject(changed());
              return;
            }
            // Initial hydration has no previous actor. Do not reset the pages waiting on this GET.
            cookie = credential;
            actor = session.user.id;
            pending = false;
            resolve(payload);
            return;
          }
          if (
            !anonymous &&
            ([
              '/v1/auth/session',
              '/v1/auth/login',
              '/v1/auth/wechat/login',
              '/v1/auth/register-participant',
            ].includes(path) ||
              isMobileLogin) &&
            (isMobileLogin || payload.data)
          ) {
            const current = isMobileLogin ? payload.data?.session : payload.data;
            if (isMobileLogin && (!cookie || !current || !uuidRegex.test(current.user?.id || ''))) {
              invalidate('INVALID_RESPONSE');
              reject({ code: 'INVALID_RESPONSE', message: '登录资料无效，请重新发起登录。' });
              return;
            }
            if (!current || !current.user || typeof current.user.id !== 'string') {
              resolve(payload);
              return;
            }
            const next = current.user.id;
            if (actor !== next) {
              if (actor) store?.clear();
              actor = next;
              revision++;
              notify('ACTOR');
            }
            if (isMobileLogin && store && actor === next && cookie) {
              const loginRevision = revision;
              store
                .save({
                  sid: cookie.slice('scb.sid='.length),
                  owner: actor,
                  expiresAt: Date.now() + ttl * 1000,
                })
                .then(() => (loginRevision === revision ? resolve(payload) : reject(changed())));
              return;
            }
          }
          resolve(payload);
        },
        fail(error) {
          if (
            path === '/v1/fan-media/assets' ||
            (path.startsWith('/v1/fan-media/assets/') && path.endsWith('/complete'))
          ) {
            if (started !== revision || startedRequest !== requestEpoch) return reject(changed());
            return reject(uploadFailure(error));
          }
          if (anonymousSmsLogin && started === revision && startedRequest === requestEpoch)
            invalidate('INVALID_RESPONSE');
          reject({
            code: 'NETWORK_ERROR',
            message: IS_STAGING
              ? '测试环境服务暂时无法连接，请确认测试环境网络与服务状态（不会自动切换至正式环境）。'
              : '网络连接中断，请恢复连接后刷新；原操作结果可能尚未核对。',
          });
        },
      }),
    );
  }
  return {
    request,
    downloadLiveMedia(path) {
      const allowed = new RegExp(
        '^/v1/orgs/' +
          uuidPattern +
          '/broadcasts/' +
          uuidPattern +
          '/media/artifacts/' +
          uuidPattern +
          '/content$',
        'i',
      );
      const highlight = new RegExp('^' + soloMatch + '/video/' + uuidPattern + '$', 'i');
      if (
        (!allowed.test(path) && !highlight.test(path)) ||
        typeof wxApi.downloadFile !== 'function'
      )
        return Promise.reject({ code: 'INVALID_PATH', message: '录像下载入口不可用' });
      const started = revision;
      let mime = '',
        task;
      const cleanup = (filePath) => {
        if (!filePath) return;
        try {
          wxApi.getFileSystemManager().unlink({ filePath, fail() {} });
        } catch {
          /* temporary file only */
        }
      };
      return new Promise((resolve, reject) => {
        task = wxApi.downloadFile({
          url: ACTIVE_ORIGIN + path,
          timeout: 120000,
          header: {
            Origin: ACTIVE_ORIGIN,
            Accept: 'video/mp4',
            ...(cookie ? { Cookie: cookie } : {}),
          },
          success(response) {
            if (started !== revision) {
              cleanup(response.tempFilePath);
              reject({ code: 'SESSION_CHANGED', message: '登录身份已变化，已清除临时录像。' });
              return;
            }
            if (response.statusCode === 401) invalidate('UNAUTHENTICATED');
            if (
              ![200, 206].includes(response.statusCode) ||
              mime !== 'video/mp4' ||
              typeof response.tempFilePath !== 'string' ||
              !response.tempFilePath
            ) {
              cleanup(response.tempFilePath);
              reject({ code: 'FILE_UNAVAILABLE', message: '录像不可读取，请重新核对权限。' });
              return;
            }
            resolve({ tempFilePath: response.tempFilePath });
          },
          fail() {
            reject({ code: 'NETWORK_ERROR', message: '录像下载中断，请重新核对权限后再试。' });
          },
        });
        if (typeof task?.onHeadersReceived !== 'function') {
          task?.abort?.();
          reject({
            code: 'DOWNLOAD_UNSUPPORTED',
            message: '当前微信版本不支持安全录像下载，请升级后重试。',
          });
          return;
        }
        task.onHeadersReceived(({ header }) => {
          const key = Object.keys(header || {}).find(
            (name) => name.toLowerCase() === 'content-type',
          );
          mime = String(key ? header[key] : '')
            .split(';')[0]
            .trim()
            .toLowerCase();
          if (mime !== 'video/mp4' || started !== revision) task?.abort?.();
        });
      });
    },
    download(path) {
      // Private file content only: registration files (PDF/images) and match media (images/MP4).
      const content = new RegExp(
        '^/v1/orgs/' +
          uuidPattern +
          '/(entries|matches)/' +
          uuidPattern +
          '/media-files/' +
          uuidPattern +
          '/content$',
        'i',
      );
      const participant = new RegExp(
        '^/v1/orgs/' +
          uuidPattern +
          '/entries/' +
          uuidPattern +
          '/participant-materials/' +
          uuidPattern +
          '/files/(portrait|insurance)$',
        'i',
      ).test(path);
      const poster = new RegExp(
        '^/v1/orgs/' +
          uuidPattern +
          '/events/' +
          uuidPattern +
          '/posters/' +
          uuidPattern +
          '/content$',
        'i',
      ).test(path);
      const evidence = new RegExp(
        '^/v1/me/governance/cases/' + uuidPattern + '/attachments/' + uuidPattern + '/content$',
        'i',
      ).test(path);
      const policy = new RegExp('^/v1/insurance/orders/' + uuidPattern + '/document$', 'i').test(
        path,
      );
      const guardianProof = new RegExp(
        '^/v1/youth-guardian-requests/' + uuidPattern + '/proof$',
        'i',
      ).test(path);
      const scope = poster
        ? 'poster'
        : evidence || policy || guardianProof
          ? 'evidence'
          : participant
            ? 'participant'
            : (content.exec(path) || [])[1];
      if (!scope) return Promise.reject({ code: 'INVALID_PATH', message: '文件入口无效' });
      const allowed =
        scope === 'poster'
          ? ['image/png']
          : scope.toLowerCase() === 'matches'
            ? ['image/png', 'image/jpeg', 'video/mp4']
            : ['image/png', 'image/jpeg', 'application/pdf'];
      const started = revision;
      return new Promise((resolve, reject) =>
        wxApi.request({
          url: ACTIVE_ORIGIN + path,
          method: 'GET',
          timeout: scope.toLowerCase() === 'matches' ? 60000 : 15000,
          responseType: 'arraybuffer',
          header: { Origin: ACTIVE_ORIGIN, ...(cookie ? { Cookie: cookie } : {}) },
          success(response) {
            if (started !== revision) {
              reject({ code: 'SESSION_CHANGED', message: '登录身份已变化，已停止查看文件。' });
              return;
            }
            if (response.statusCode === 401) invalidate('UNAUTHENTICATED');
            if (response.statusCode !== 200) {
              reject({
                status: response.statusCode,
                code: 'FILE_UNAVAILABLE',
                message: '文件不可读取，可能已撤销或权限变化。',
              });
              return;
            }
            const headers = response.header || {};
            const key = Object.keys(headers).find((v) => v.toLowerCase() === 'content-type');
            const contentType = String(key ? headers[key] : '')
              .split(';')[0]
              .toLowerCase();
            const data = response.data;
            if (
              !allowed.includes(contentType) ||
              !data ||
              !Number.isSafeInteger(data.byteLength) ||
              data.byteLength < 1 ||
              data.byteLength > 8 * 1024 * 1024
            ) {
              reject({ code: 'INVALID_FILE', message: '文件格式或容量不符合要求，已停止查看。' });
              return;
            }
            resolve({ data, contentType });
          },
          fail() {
            reject({ code: 'NETWORK_ERROR', message: '文件读取中断，请重新核对权限后再试。' });
          },
        }),
      );
    },
    uploadOctet(path, body, sha) {
      if (
        !pathAllowed(path, 'PUT') ||
        !(body instanceof ArrayBuffer) ||
        !/^[0-9a-f]{64}$/.test(sha)
      )
        return Promise.reject({ code: 'INVALID_PATH', message: '请求入口无效' });
      if (!cookie) return Promise.reject({ code: 'UNAUTHENTICATED', message: '请先登录后再操作' });
      const started = revision;
      return new Promise((resolve, reject) =>
        wxApi.request({
          url: ACTIVE_ORIGIN + path,
          method: 'PUT',
          data: body,
          timeout: 120000,
          header: {
            Accept: 'application/json',
            'Content-Type': 'application/octet-stream',
            Origin: ACTIVE_ORIGIN,
            Cookie: cookie,
            'X-Part-Sha256': sha,
          },
          success(response) {
            if (started !== revision) {
              reject({ code: 'SESSION_CHANGED', message: '登录身份已变化，请重新读取。' });
              return;
            }
            const status = Number(response.statusCode);
            if (status === 401) {
              invalidate('UNAUTHENTICATED');
              reject({ status: 401, code: 'UNAUTHENTICATED', message: '请先登录后再操作' });
              return;
            }
            if (!Number.isInteger(status) || status < 100 || status > 599) {
              reject({ code: 'INVALID_RESPONSE', message: '未收到有效的上传回执，请重试' });
              return;
            }
            const payload = partResponse(response.data);
            if (status < 200 || status >= 300) {
              reject(partFailure(status, payload.error, response.header));
              return;
            }
            resolve(payload.data || payload);
          },
          fail(error) {
            if (started !== revision) return reject(changed());
            reject(uploadFailure(error));
          },
        }),
      );
    },
    requestPublic(path) {
      return request(path, 'GET', undefined, true);
    },
    sessionRevision() {
      return revision;
    },
    viewerId() {
      return actor;
    },
    onSessionChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clearSession() {
      invalidate('CLEARED');
    },
    hasSession() {
      // A hint for pages deciding whether to check /session, never proof of identity.
      return !!cookie || pending;
    },
  };
}
let instance;
function getClient() {
  if (!instance) instance = createClient(wx);
  return instance;
}
const originWatchRegex = new RegExp(
  '^' + ACTIVE_ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/watch/([A-Za-z0-9_-]{43})/?$',
);
function eventFromInput(value) {
  const input = String(value || '').trim();
  const match = originWatchRegex.exec(input);
  return publicId(match ? match[1] : input);
}
async function allSchedule(client, event, view) {
  let cursor = null;
  let rows = [];
  for (let page = 0; page < 20; page++) {
    const response = await client.request(
      '/v1/public/events/' +
        publicId(event) +
        '/schedule?limit=50' +
        (view === 'live' ? '&view=live' : '') +
        (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
      'GET',
      undefined,
      true,
    );
    if (!Array.isArray(response.data)) throw new Error('赛程资料无效');
    rows = rows.concat(response.data);
    cursor = response.meta.nextCursor;
    if (!cursor) return rows;
  }
  throw new Error('赛程分页超限，请联系主办方');
}
function clockText(snapshot, receivedAt, now = Date.now()) {
  if (!snapshot || !snapshot.clock) return '未准备';
  const c = snapshot.clock;
  let remaining = c.remainingMs;
  if (c.running)
    remaining -= Math.max(
      0,
      Date.parse(snapshot.serverTime) + (now - receivedAt) - Date.parse(c.anchorServerTime),
    );
  const seconds = Math.ceil(Math.max(0, remaining) / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function mediaUrl(path) {
  if (
    typeof path !== 'string' ||
    !/^\/v1\/public\/events\/[A-Za-z0-9_-]{43}\/matches\/[A-Za-z0-9_-]{43}\/media\/[A-Za-z0-9_-]{43}\/content$/.test(
      path,
    )
  )
    throw new Error('媒体地址无效');
  return ACTIVE_ORIGIN + path;
}
function publicTime(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '时间待确认';
  const d = new Date(time + 8 * 3600000),
    pad = (v) => String(v).padStart(2, '0');
  return (
    pad(d.getUTCMonth() + 1) +
    '/' +
    pad(d.getUTCDate()) +
    ' ' +
    pad(d.getUTCHours()) +
    ':' +
    pad(d.getUTCMinutes())
  );
}
const eventStates = {
  DRAFT: '赛事筹备中',
  REGISTRATION_OPEN: '报名开放',
  REGISTRATION_CLOSED: '报名已关闭',
  SCHEDULED: '赛程已发布',
  RUNNING: '比赛进行中',
  COMPLETED: '本届已完赛',
  ARCHIVED: '历史赛事',
  CANCELLED: '赛事已取消',
};
const matchStates = {
  SCHEDULED: '待开始',
  READY: '赛前准备',
  LIVE: '比赛进行中',
  IN_PROGRESS: '比赛进行中',
  PAUSED: '暂停',
  FINISHED: '本场已结束',
  FINAL: '本场已结束',
  CANCELLED: '已取消',
  POSTPONED: '已延期',
};
module.exports = {
  API_ORIGIN: ACTIVE_ORIGIN,
  IS_STAGING,
  ENV_BADGE,
  publicId,
  uuid,
  eventFromInput,
  pathAllowed,
  createClient,
  getClient,
  allSchedule,
  clockText,
  mediaUrl,
  publicTime,
  eventStatus: (value) => eventStates[value] || value || '状态待确认',
  matchStatus: (value) => matchStates[value] || value || '状态待确认',
  resultStatus: (value) =>
    ({
      UNCONFIRMED: '尚无正式赛果',
      CONFIRMED: '赛果已独立确认',
      REQUIRES_RECONFIRMATION: '更正后待重新确认',
    })[value] || '赛果待确认',
  eventFormat: (value) =>
    ({
      ROUND_ROBIN: '单循环赛事',
      DOUBLE_ROUND_ROBIN: '双循环赛事',
      SINGLE_ELIMINATION: '单淘汰赛事',
      GROUP_KNOCKOUT: '分组循环接淘汰',
    })[value] || '单循环赛事',
};

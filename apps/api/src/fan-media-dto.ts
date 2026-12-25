import type { FanPurpose } from './fan-media-domain.js';
type Row = Record<string, any>;
// Internal editing is an organization permission, never a grant for publication or a pack.
export function canDownloadForEditing(row: Row, role: string | null) {
  return (
    role === 'admin' &&
    ['pending_review', 'needs_changes', 'accepted', 'adopted'].includes(row.status) &&
    !row.purged_at &&
    !row.trashed_at &&
    row.people_clearance !== 'blocked' &&
    Boolean(row.cos_key && row.sha256) &&
    Number(row.bytes_received) === Number(row.byte_length)
  );
}

export function consentDto(row?: Row) {
  if (!row) return null;
  return {
    purpose: row.purpose as FanPurpose,
    status: row.status as string,
    brand: row.brand as string,
    channels: row.channels as string[],
    termsVersion: row.terms_version as string,
    grantedAt: row.granted_at,
    expiresAt: row.expires_at,
    withdrawnAt: row.withdrawn_at,
  };
}
export function assetDto(row: Row, consents: Row[]) {
  return {
    id: row.id,
    batchId: row.batch_id,
    orgId: row.org_id,
    eventId: row.event_id,
    matchId: row.match_id,
    kind: row.kind,
    category: row.category,
    filename: row.filename,
    contentType: row.content_type,
    byteLength: Number(row.byte_length),
    sha256: row.sha256,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    orientation: row.orientation,
    highlights: row.highlights,
    caption: row.caption,
    creditName: row.credit_name,
    displayName: row.display_name,
    note: row.note,
    status: row.status,
    reviewNote: row.review_note,
    minorDepicted: row.minor_depicted,
    identifiablePeople: row.identifiable_people,
    peopleClearance: row.people_clearance,
    bytesReceived: Number(row.bytes_received),
    source: row.source === 'DIRECT' ? 'DIRECT' : 'EVENT',
    uploadedAt: row.uploaded_at,
    assignedEventId: row.assigned_event_id,
    contributorName: row.contributor_name || row.credit_name,
    cosStored: Boolean(
      !row.trashed_at && !row.purged_at && !row.duplicate_record && row.cos_key && row.sha256,
    ),
    capturedAt: row.captured_at,
    homeTeamName: row.home_team_name,
    awayTeamName: row.away_team_name,
    eventName: row.event_name,
    publicEventId: row.public_event_id,
    publicMatchId: row.public_match_id,
    createdAt: row.created_at,
    purgedAt: row.purged_at,
    promo: consentDto(consents.find((item) => item.purpose === 'promo')),
    commercial: consentDto(consents.find((item) => item.purpose === 'commercial')),
  };
}
export const ASSET_FROM = `FROM fan_media_assets a
  JOIN fan_media_batches b ON b.id=a.batch_id
  LEFT JOIN events e ON e.id=a.event_id
  LEFT JOIN users u ON u.id=a.contributor_id`;
export const ASSET_COLS = `SELECT a.*, b.display_name, b.note, b.captured_at, b.home_team_name, b.away_team_name, b.public_event_id, b.public_match_id, e.name AS event_name, u.display_name AS contributor_name,
  (a.status='rejected' AND a.uploaded_at IS NULL AND EXISTS (
    SELECT FROM fan_media_reviews r WHERE r.asset_id=a.id AND r.action='duplicate'
  )) AS duplicate_record`;

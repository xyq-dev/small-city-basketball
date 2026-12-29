import type { StreamingWorkspace } from './streaming.js';
export type CloudSlot = 1 | 2 | 3 | 4;
export interface TrtcTicket {
  sdkAppId: number;
  strRoomId: string;
  userId: string;
  userSig: string;
  privateMapKey: string;
  expiresAt: string;
}
export type CloudAction =
  | { type: 'POLL' | 'WATCH' }
  | { type: 'INVITE' | 'REVOKE'; slot: CloudSlot }
  | { type: 'APPROVE' | 'REJECT' | 'REMOVE'; peerId: string }
  | { type: 'CUT'; slot: CloudSlot; version: number }
  | { type: 'LAYERS'; score: boolean; ad: boolean; version: number }
  | { type: 'START' | 'STOP'; version: number; confirm: true };
export interface CloudPeer {
  slot: CloudSlot;
  peerId: string;
  code: string;
  userId: string;
  state: 'PENDING' | 'APPROVED' | 'ONLINE';
  audio: boolean;
}
export interface CloudDesk {
  match: StreamingWorkspace['match'];
  enabled: boolean;
  message: string;
  version: number;
  peers: CloudPeer[];
  invite?: { slot: CloudSlot; token: string; expiresAt: string };
  ticket?: TrtcTicket;
  program: CloudSlot;
  score: boolean;
  scoreText: string;
  ad: boolean;
  adText: string;
  state: 'IDLE' | 'STARTING' | 'ACCEPTED' | 'RECEIVING' | 'UNKNOWN' | 'STOPPING' | 'STOPPED';
  endsAt: string | null;
  target: string;
  maxSeconds: number;
  /** Sampled video receipts during intervals with no desk API calls. */
  evidence?: { lastVideoAt: string | null; samples: number; quietSeconds: number };
}
export type CloudCameraCommand =
  | { type: 'INSPECT' | 'JOIN' | 'TICKET' | 'LEAVE'; token: string }
  | { type: 'POLL'; token: string; publishing?: boolean }
  | { type: 'PUBLISH'; token: string; audio: boolean };
export interface CloudCamera {
  match: Pick<CloudDesk['match'], 'eventName' | 'homeTeamName' | 'awayTeamName' | 'courtName'>;
  slot: CloudSlot;
  state: 'INVITED' | 'PENDING' | 'APPROVED' | 'ONLINE' | 'REJECTED' | 'ENDED';
  code: string;
  program: boolean;
  token?: string;
  ticket?: TrtcTicket;
}

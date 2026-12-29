/** LIVEOPS02: short-lived control plane. Only camera media travels over WebRTC. */
export type CameraSlot = 1 | 2 | 3 | 4;
export interface DirectorPeer {
  peerId: string;
  slot: CameraSlot;
  /** Increments with every replacement SDP, including ICE recovery. */
  revision: number;
  offer: string | null;
  code: string;
  approved: boolean;
}

export interface DirectorInvite {
  token: string;
  slot: CameraSlot;
  expiresAt: string;
}

export interface DirectorSnapshot {
  /** At most one approved device and one candidate per slot. */
  peers: DirectorPeer[];
  /** Sent only once to the director who issued this invitation. */
  invite?: DirectorInvite;
}

export interface DirectorCommand {
  type: 'POLL' | 'INVITE' | 'REVOKE' | 'ANSWER' | 'APPROVE' | 'REJECT' | 'REMOVE' | 'CLOSE';
  directorId: string;
  slot?: CameraSlot;
  peerId?: string;
  revision?: number;
  sdp?: string;
  /** 0 = not selected/on air, 1–4 = phones, 1 can alternatively be a local capture device. */
  program?: number;
  preview?: number;
}

export interface CameraCommand {
  type: 'INSPECT' | 'JOIN' | 'OFFER' | 'POLL' | 'LEAVE';
  /** Invitation for INSPECT/JOIN, independent device secret thereafter. */
  token: string;
  sdp?: string;
  revision?: number;
}

export interface CameraSnapshot {
  /** Returned on successful JOIN only. Never put this value in a URL. */
  token?: string;
  slot: CameraSlot;
  match: {
    eventName: string;
    homeTeamName: string;
    awayTeamName: string;
    courtName: string;
  };
  state: 'INVITED' | 'PENDING' | 'READY' | 'PREVIEW' | 'PROGRAM' | 'REJECTED' | 'ENDED';
  revision: number;
  answer: string | null;
  code: string;
}

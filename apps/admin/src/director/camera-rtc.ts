import type { CameraCommand, CameraSnapshot, CameraSlot } from '@small-city-basketball/contracts';
import { ApiError, createApiClient } from '../api/client';

export const cameraNames: Record<CameraSlot, string> = {
  1: '全场主机位',
  2: '左侧篮下',
  3: '右侧篮下',
  4: '场边特写',
};
export const cameraSlots = [1, 2, 3, 4] as const;

// Keep media on the peer link. No external STUN discovery or TURN fallback.
export function lanPeer() {
  return new RTCPeerConnection({ iceServers: [] });
}
export const pollMs = 1000;

export function failure(error: unknown) {
  return error instanceof ApiError ? error.message : '无法连接机位，请检查网络或浏览器权限';
}

export function post(command: unknown, keepalive = false): RequestInit {
  return {
    method: 'POST',
    body: JSON.stringify(command),
    keepalive,
    signal: keepalive ? undefined : AbortSignal.timeout(6500),
  };
}

const mobileClient = createApiClient();

export async function sendCamera(command: CameraCommand) {
  const response = await mobileClient.request<CameraSnapshot>(
    '/v1/director/camera',
    post(command, command.type === 'LEAVE'),
  );
  return response.data;
}

// Send one complete description per revision. A peer is video-only on both ends.
export async function localSdp(pc: RTCPeerConnection) {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timeout);
        pc.removeEventListener('icegatheringstatechange', check);
        resolve();
      };
      const check = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };
      const timeout = setTimeout(finish, 4000);
      pc.addEventListener('icegatheringstatechange', check);
      check();
    });
  }
  const sdp = pc.localDescription?.sdp;
  if (!sdp || pc.signalingState === 'closed' || !sdp.includes('a=candidate:')) {
    throw new Error('无法取得局域网地址');
  }
  return sdp;
}

// A fast peer can finish ICE checks before this browser emits its first local
// candidate. Gather the answer before starting checks against the offered
// addresses. Both endpoints still exchange one complete video-only SDP.
export async function answerSdp(pc: RTCPeerConnection, offer: string) {
  const candidates: string[] = [];
  const description = offer
    .split(/\r?\n/)
    .filter((line) => {
      if (line.startsWith('a=candidate:')) candidates.push(line.slice(2));
      else if (line === 'a=end-of-candidates') candidates.push('');
      else return true;
      return false;
    })
    .join('\r\n');
  await pc.setRemoteDescription({ type: 'offer', sdp: description });
  const answer = await localSdp(pc);
  // The signaling contract accepts exactly one video media section.
  for (const candidate of candidates) await pc.addIceCandidate({ candidate, sdpMLineIndex: 0 });
  return answer;
}

export function liveTrack(stream?: MediaStream) {
  const track = stream?.getVideoTracks()[0];
  return track?.readyState === 'live' && !track.muted && track.enabled;
}

export function stopCapture(source?: MediaStream) {
  source?.getTracks().forEach((track) => track.stop());
}

export function resolution(source?: MediaStream) {
  const { width, height, frameRate } = source?.getVideoTracks()[0]?.getSettings() ?? {};
  return [
    width && height && Math.min(width, height) + 'p',
    frameRate && Math.round(frameRate) + ' fps',
  ]
    .filter(Boolean)
    .join(' · ');
}

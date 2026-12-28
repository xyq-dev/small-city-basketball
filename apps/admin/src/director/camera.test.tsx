// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CameraCommand,
  DirectorCommand,
  DirectorPeer,
} from '@small-city-basketball/contracts';
import { ApiError, type ApiClient } from '../api/client';
import CameraJoinPage from './camera';
import { CameraSession, type SessionView } from './camera-session';
import { answerSdp, localSdp } from './camera-rtc';

const invite = 'I'.repeat(43);
const device = 'D'.repeat(43);
const match = {
  eventName: '篮球比赛',
  homeTeamName: '主队',
  awayTeamName: '客队',
  courtName: '2 号场',
};
const stop = vi.fn();
const close = vi.fn();
const video = {
  kind: 'video',
  muted: false,
  enabled: true,
  readyState: 'live',
  stop,
  getSettings: () => ({ width: 1280, height: 720, frameRate: 30 }),
};
class Stream {
  getTracks() {
    return [video];
  }
  getVideoTracks() {
    return [video];
  }
}
const source = new Stream();
const capture = vi.fn(async () => source);
const sdp = 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=candidate:1\r\n';
class Connection {
  connectionState = 'connected';
  iceGatheringState = 'complete';
  localDescription = { sdp };
  ontrack?: (event: { track: typeof video }) => void;
  async setRemoteDescription() {
    this.ontrack?.({ track: video });
  }
  async setLocalDescription() {}
  addIceCandidate = vi.fn();
  addTransceiver = vi.fn();
  close = close;
}

beforeEach(() => {
  history.replaceState({}, '', '/camera/join#' + invite);
  vi.stubGlobal('RTCPeerConnection', Connection);
  vi.stubGlobal('MediaStream', Stream);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: capture },
    configurable: true,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  history.replaceState({}, '', '/');
});

function phoneApi() {
  const sent: CameraCommand[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path, init) => {
      expect(path).toBe('/v1/director/camera');
      const command = JSON.parse(init.body) as CameraCommand;
      sent.push(command);
      const data = {
        match,
        slot: 2,
        revision: 1,
        answer: null,
        ...(command.type === 'INSPECT'
          ? { state: 'INVITED', code: '' }
          : { state: 'PENDING', code: '4826', token: device }),
      };
      return Response.json({ data, meta: { requestId: 'test' } });
    }),
  );
  return sent;
}

describe('手机机位接入', () => {
  it('仅核对合法的一次性码，试拍与提交分开授权，退出时清理本机和远端', async () => {
    const sent = phoneApi();
    render(
      <StrictMode>
        <CameraJoinPage />
      </StrictMode>,
    );
    const start = await screen.findByText('确认场次，开始试拍');
    expect(location.hash).toBe('');
    expect(capture).not.toHaveBeenCalled();
    fireEvent.click(start);
    const submit = await screen.findByText('提交给导播');
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ audio: false, video: expect.any(Object) }),
    );
    expect(sent.every((c) => c.type === 'INSPECT' && c.token === invite)).toBe(true);
    fireEvent.click(submit);
    expect(await screen.findByText('4826')).toBeInTheDocument();
    expect(sent.at(-1)).toEqual({ type: 'JOIN', token: invite, sdp });
    fireEvent.click(screen.getByText('取消申请'));
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(sent.at(-1)).toEqual({ type: 'LEAVE', token: device });
  });

  it('无效片段不请求接口或相机', () => {
    const sent = phoneApi();
    history.replaceState({}, '', '/camera/join#bad');
    render(<CameraJoinPage />);
    expect(screen.getByText(/接入码无效/)).toBeInTheDocument();
    expect(sent).toEqual([]);
    expect(capture).not.toHaveBeenCalled();
  });

  it('退出后迟到的相机授权也须释放，不得提交', async () => {
    const sent = phoneApi();
    let fulfill!: (stream: Stream) => void;
    const request = new Promise<Stream>((resolve) => {
      fulfill = resolve;
    });
    capture.mockImplementationOnce(() => request);
    render(<CameraJoinPage />);
    fireEvent.click(await screen.findByText('确认场次，开始试拍'));
    fireEvent.click(screen.getByText('机位不对，退出'));
    fulfill(source);
    await waitFor(() => expect(stop).toHaveBeenCalledOnce());
    expect(sent.map((x) => x.type)).toEqual(['INSPECT']);
  });

  it('拒绝权限后允许人工重试，不自动索权', async () => {
    phoneApi();
    capture.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    render(<CameraJoinPage />);
    fireEvent.click(await screen.findByText('确认场次，开始试拍'));
    expect(await screen.findByRole('alert')).toHaveTextContent('请允许相机权限');
    expect(capture).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('确认场次，开始试拍'));
    expect(await screen.findByText('提交给导播')).toBeInTheDocument();
  });

  it('没有可用网络候选时不发送空 SDP', async () => {
    const pc = new Connection();
    pc.localDescription = { sdp: 'v=0\r\nm=video 9\r\n' };
    await expect(localSdp(pc as unknown as RTCPeerConnection)).rejects.toThrow('局域网');
  });
});

describe('导播接入控制', () => {
  it('先收集本地应答地址再应用手机候选，避免快速连通时提前结束收集', async () => {
    const pc = new Connection();
    const remote = vi.spyOn(pc, 'setRemoteDescription');
    const local = vi.spyOn(pc, 'setLocalDescription');
    const offer = sdp + 'a=candidate:2\r\na=end-of-candidates\r\n';
    expect(await answerSdp(pc as unknown as RTCPeerConnection, offer)).toBe(sdp);
    expect(remote).toHaveBeenCalledWith({
      type: 'offer',
      sdp: 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n',
    });
    expect(local).toHaveBeenCalledBefore(pc.addIceCandidate);
    expect(pc.addIceCandidate.mock.calls).toEqual(
      ['candidate:1', 'candidate:2', ''].map((candidate) => [{ candidate, sdpMLineIndex: 0 }]),
    );
  });
  it.each([1, 2, 3, 4] as const)(
    '机位 %i 审核前隔离新设备，审批后复用视频轨，失去控制权立即关闭',
    async (slot) => {
      const peer: DirectorPeer = {
        slot,
        peerId: 'peer',
        code: '4826',
        approved: false,
        revision: 1,
        offer: sdp,
      };
      const actions: DirectorCommand[] = [];
      let busy = false;
      const request = vi.fn(async (_path: string, init: RequestInit) => {
        if (busy) throw new ApiError(409, 'DIRECTOR_BUSY', '已有导播');
        const action = JSON.parse(String(init.body)) as DirectorCommand;
        actions.push(action);
        if (action.type === 'ANSWER') peer.offer = null;
        if (action.type === 'APPROVE') peer.approved = true;
        return { data: { peers: [{ ...peer }] } };
      });
      let view: SessionView = { sources: [], ready: false, error: '' };
      const selection = { program: 0, preview: 0, monitor: 0 };
      const room = new CameraSession(
        { request } as unknown as ApiClient,
        '/v1/test',
        () => selection,
        (next) => {
          view = next;
        },
      );
      await room.send({ type: 'POLL' });
      await waitFor(() => expect(actions.at(-1)?.type).toBe('ANSWER'));
      const candidate = view.sources[0];
      expect(candidate.approved).toBe(false);
      expect(candidate.stream).toBeDefined();
      await room.send({ type: 'APPROVE', slot, revision: 1, peerId: 'peer' });
      expect(view.sources[0].stream).toBe(candidate.stream);
      expect(view.sources[0].approved).toBe(true);
      selection.monitor = slot;
      await expect(
        room.send({ type: 'REMOVE', slot, revision: 1, peerId: 'peer' }),
      ).rejects.toThrow('请先切走节目机位');
      expect(actions.map((a) => a.type)).toEqual(['POLL', 'ANSWER', 'APPROVE']);
      busy = true;
      await room.send({ type: 'POLL' });
      expect(view).toEqual({ ready: false, error: '已有导播', sources: [] });
      expect(close).toHaveBeenCalledOnce();
      room.close();
    },
  );
});

import type { TrtcTicket } from '../../../packages/contracts/cloud-director.js';
export interface CloudMix {
  room: string;
  agent: string;
  video: string;
  audio?: string;
  score: string;
  ad: string;
}
export interface CloudPort {
  ticket(
    room: string,
    user: string,
    role: 'camera' | 'main' | 'watch',
    seconds: number,
  ): TrtcTicket;
  kick(room: string, user: string): Promise<void>;
  start(mix: CloudMix, pushUrl: string): Promise<string>;
  update(taskId: string, sequence: number, mix: CloudMix): Promise<void>;
  stop(taskId: string): Promise<void>;
}

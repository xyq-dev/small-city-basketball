import { useEffect, useRef, useState } from 'react';
import { projectAsset, type Project } from './selection-projects';
import type { Asset } from './workbench';

interface Playback {
  session: number;
  project: Project;
  index: number;
}
export function usePlayback(
  project: Project | undefined,
  assets: Map<string, Asset>,
  enabled: boolean,
  notify: (text: string) => void,
) {
  const [playing, set] = useState<Playback>();
  const serial = useRef(0);
  const [photo, loaded] = useState<Playback>();
  const active = enabled && playing && playing.project === project ? playing : undefined;
  const shot = active?.project.shots[active.index];
  const asset = shot ? assets.get(shot.assetId) : undefined;
  const valid = projectAsset(asset);
  const available =
    enabled &&
    !!project?.shots.length &&
    project.shots.every((s) => projectAsset(assets.get(s.assetId)));
  function stop(reason?: string) {
    set(undefined);
    loaded(undefined);
    if (reason) notify(reason);
  }
  function toggle() {
    if (playing) return stop();
    if (!project || !available) return;
    set({ project, index: 0, session: ++serial.current });
  }
  function next() {
    if (!active) return;
    const index = active.index + 1;
    if (index === active.project.shots.length) {
      stop('清单连播结束');
      return;
    }
    set((prev) => (prev === active ? { ...active, index } : prev));
  }
  useEffect(() => {
    if (!playing) return;
    if (!active || !valid) {
      set(undefined);
      loaded(undefined);
      return;
    }
    const cancel = () => {
      if (document.hidden) set(undefined);
    };
    document.addEventListener('visibilitychange', cancel);
    return () => document.removeEventListener('visibilitychange', cancel);
  }, [playing, active, valid]);
  useEffect(() => {
    if (!active || !valid || asset.kind !== 'image') return;
    const timer = window.setTimeout(
      () => (photo === active ? next() : stop('照片加载超时，已停止连播')),
      photo === active ? 2000 : 15000,
    );
    return () => clearTimeout(timer);
  }, [active, photo, valid, asset?.kind]);
  return {
    available,
    playing: valid ? active : undefined,
    shot: valid ? shot : undefined,
    asset: valid ? asset : undefined,
    toggle,
    stop,
    next,
    photoReady: () => loaded(active),
  };
}

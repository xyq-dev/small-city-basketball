import { createContext, useContext } from 'react';

export type PosterStudioContextValue = {
  scopeKey: string;
  canGenerateImages: boolean;
  portalContainer: HTMLElement | null;
  onUnauthorized?: () => void;
};

export const PosterStudioContext = createContext<PosterStudioContextValue | null>(null);

export function usePosterStudio() {
  const context = useContext(PosterStudioContext);
  if (!context) throw new Error('Poster studio requires an authenticated identity scope.');
  return context;
}

export function scopedPosterStorageKey(base: string, scopeKey: string) {
  if (!scopeKey.trim()) throw new Error('Poster studio requires a non-empty identity scope.');
  return `scb:poster-studio:${encodeURIComponent(scopeKey)}:${base}`;
}

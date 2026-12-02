import type { Plugin } from 'vite';
export function isolatePosterCss(css: string): string;
export function buildPosterCss(): Promise<string>;
export function posterStudioStyles(): Plugin;

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { printTournamentPreview } from './tournament-print';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
describe('赛程独立打印', () => {
  it('只复制赛程 DOM，恶意样式或脚本样式文本保持纯文字', () => {
    vi.useFakeTimers();
    const previewDocument = document.implementation.createHTMLDocument();
    const preview = {
      document: previewDocument,
      opener: window,
      closed: false,
      focus: vi.fn(),
      print: vi.fn(),
      close: vi.fn(),
      onafterprint: null as (() => void) | null,
    };
    vi.spyOn(window, 'open').mockReturnValue(preview as unknown as Window);
    const schedule = document.createElement('section');
    const name = document.createElement('h1');
    name.textContent = '<img src=x onerror=alert(1)>篮球赛';
    const table = document.createElement('table');
    table.append(document.createElement('tbody'));
    schedule.append(name, table);
    printTournamentPreview(schedule);
    expect(previewDocument.body.querySelector('img')).toBeNull();
    expect(previewDocument.body.querySelector('script')).toBeNull();
    expect(previewDocument.body.querySelector('h1')?.textContent).toBe(name.textContent);
    expect(previewDocument.body.textContent).toContain('宣传排赛预演');
    expect(previewDocument.querySelector('.sidebar')).toBeNull();
    expect(previewDocument.head.querySelector('style')?.textContent).toContain('@page');
    expect(preview.opener).toBeNull();
    vi.runAllTimers();
    expect(preview.print).toHaveBeenCalledOnce();
    preview.onafterprint?.();
    expect(preview.close).toHaveBeenCalledOnce();
  });
  it('弹窗被阻止时给出明确恢复方法', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    expect(() => printTournamentPreview(document.createElement('section'))).toThrow('允许弹出窗口');
  });
});

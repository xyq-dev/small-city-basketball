/** Print the React-rendered schedule without inheriting the admin shell or global @page rules. */
export function printTournamentPreview(schedule: HTMLElement | null) {
  if (!schedule) throw new Error('赛程尚未准备好，请稍后重试。');
  const preview = window.open('', '_blank', 'popup,width=1100,height=760');
  if (!preview) throw new Error('浏览器已阻止打印窗口，请允许弹出窗口后重试。');
  preview.opener = null;
  const document = preview.document;
  document.title = `${schedule.querySelector('h1')?.textContent || '篮球赛事'} · 赛程预演`;
  const style = document.createElement('style');
  style.textContent = `
    @page { size: A4 landscape; margin: 12mm; }
    body { margin: 24px; color: #111; background: white; font-family: Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 12px; margin: 8px 0 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #aaa; padding: 7px 9px; text-align: left; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    @media print { body { margin: 0; } }
  `;
  document.head.append(style);
  const notice = document.createElement('p');
  notice.textContent = '宣传排赛预演，仅供参考；不会修改小城市篮球正式赛事、赛程或比分。';
  // React already renders names and venues as text nodes. Clone those nodes rather than
  // interpolating user-controlled strings into HTML or document.write.
  document.body.replaceChildren(notice, document.importNode(schedule, true));
  preview.onafterprint = () => preview.close();
  window.setTimeout(() => {
    if (preview.closed) return;
    preview.focus();
    preview.print();
  }, 0);
}

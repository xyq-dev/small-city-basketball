// Bridge only threshold crossings. Separate thresholds prevent flicker during bounce.
function dockScroll(event) {
  const y = event.detail ? event.detail.scrollTop : event.scrollTop;
  if (!Number.isFinite(y)) return;
  const compact = y > (this.data.dockCompact ? 20 : 64);
  if (compact !== !!this.data.dockCompact) this.setData({ dockCompact: compact });
}
module.exports = { dockScroll };

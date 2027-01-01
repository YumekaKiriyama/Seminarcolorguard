(() => {
  if (new URLSearchParams(location.search).get('perf') !== '1') return;

  const WINDOW_MS = 1000;
  const UPDATE_MS = 250;
  const poses = [];
  const hands = [[], []];
  let sentAt = null;

  const panel = document.createElement('div');
  panel.id = 'perf-stats';
  panel.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:99999;pointer-events:none;' +
    'background:rgba(0,0,0,.78);color:white;padding:6px 10px;border-radius:6px;' +
    'font:12px/1.5 monospace;white-space:pre';
  document.body.appendChild(panel);

  window.perfStats = {
    poseSent() {
      sentAt = performance.now();
    },
    poseDone() {
      const time = performance.now();
      poses.push({ time, ms: sentAt === null ? null : time - sentAt });
      sentAt = null;
    },
    grip(i, point, now) {
      hands[i].push({ time: now, x: point.x, y: point.y });
    }
  };

  function jitter(samples) {
    if (samples.length < 2) return '—';
    const x = samples.reduce((sum, p) => sum + p.x, 0) / samples.length;
    const y = samples.reduce((sum, p) => sum + p.y, 0) / samples.length;
    // 画面上の平均位置からの二乗距離を平均し、平方根を取る。
    const sum = samples.reduce((total, p) => total +
      ((p.x - x) * innerWidth) ** 2 + ((p.y - y) * innerHeight) ** 2, 0);
    return Math.sqrt(sum / samples.length).toFixed(2);
  }

  function render() {
    const cutoff = performance.now() - WINDOW_MS;
    for (const samples of [poses, ...hands]) {
      while (samples.length && samples[0].time <= cutoff) samples.shift();
    }
    const measured = poses.filter(p => p.ms !== null);
    const mean = measured.length
      ? (measured.reduce((sum, p) => sum + p.ms, 0) / measured.length).toFixed(1)
      : '—';
    panel.textContent = 'Pose ' + poses.length + ' fps　推論 ' + mean + ' ms\n' +
      '握りブレ　左 ' + jitter(hands[0]) + ' px　右 ' + jitter(hands[1]) + ' px';
  }

  render();
  setInterval(render, UPDATE_MS);
})();

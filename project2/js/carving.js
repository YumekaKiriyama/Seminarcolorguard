/** お手本動画に同期する、参考写真4ポーズのポール角度と練習評価。 */
const VIDEO_ANGLE_STEPS = [
  { start: 0.00, end: 0.25, angle: -35, label: '写真1 · 斜め構え' },
  { start: 0.25, end: 0.50, angle: 50, label: '写真2 · 頭上へ' },
  { start: 0.50, end: 0.75, angle: 55, label: '写真3 · 斜め下へ' },
  { start: 0.75, end: 1.01, angle: -55, label: '写真4 · 戻し姿勢' }
];

function getVideoAngleStep(progress) {
  const t = Math.max(0, Math.min(progress, 1));
  const foundIndex = VIDEO_ANGLE_STEPS.findIndex((step) => t >= step.start && t < step.end);
  const index = foundIndex >= 0 ? foundIndex : VIDEO_ANGLE_STEPS.length - 1;
  return { ...VIDEO_ANGLE_STEPS[index], index };
}

function getUndirectedAngleError(currentAngle, targetAngle) {
  const wrapped = ((currentAngle - targetAngle + 90) % 180 + 180) % 180 - 90;
  return Math.abs(wrapped);
}

function judgeVideoAngle(errorDegrees) {
  if (errorDegrees <= 8) return 'PERFECT';
  if (errorDegrees <= 15) return 'GREAT';
  if (errorDegrees <= 25) return 'GOOD';
  return 'MISS';
}

class CarvingEvaluator {
  constructor() {
    this.reset();
  }

  reset() {
    this.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
    this.total = 0;
    this.streak = 0;
    this.maxStreak = 0;
  }

  record(judgement) {
    if (!judgement || !Object.hasOwn(this.counts, judgement)) return;
    this.counts[judgement] += 1;
    this.total += 1;
    if (judgement === 'PERFECT' || judgement === 'GREAT') {
      this.streak += 1;
      this.maxStreak = Math.max(this.maxStreak, this.streak);
    } else {
      this.streak = 0;
    }
  }

  getScore() {
    if (!this.total) return 0;
    const weighted = this.counts.PERFECT * 100 + this.counts.GREAT * 70
      + this.counts.GOOD * 40;
    return Math.round(weighted / this.total);
  }

  getRating() {
    const score = this.getScore();
    if (score >= 90) return { label: '🏆 MASTER', color: '#a78bfa' };
    if (score >= 75) return { label: '⭐ EXCELLENT', color: '#fbbf24' };
    if (score >= 55) return { label: '👍 GREAT', color: '#34d399' };
    if (score >= 35) return { label: '💪 GOOD', color: '#60a5fa' };
    return { label: '🔥 PRACTICE', color: '#f87171' };
  }
}

class CountIn {
  constructor(onComplete) {
    this.onComplete = onComplete;
    this.el = document.createElement('div');
    this.el.id = 'carving-countin';
    this.el.style.cssText = `
      position:fixed; inset:0; z-index:200;
      display:flex; align-items:center; justify-content:center;
      pointer-events:none; opacity:0; transition:opacity 0.1s;
    `;
    document.body.appendChild(this.el);
  }

  start() {
    const counts = ['3', '2', '1', 'GO!'];
    let index = 0;
    this.el.style.opacity = '1';

    const tick = () => {
      if (index >= counts.length) {
        this.el.style.opacity = '0';
        this.onComplete();
        return;
      }
      const isGo = counts[index] === 'GO!';
      this.el.innerHTML = `<div style="font-size:${isGo ? 100 : 120}px;font-weight:900;color:${isGo ? '#00ff88' : '#fff'};text-shadow:0 0 60px ${isGo ? '#00ff88' : '#fff'};font-family:'Arial Black',sans-serif;">${counts[index]}</div>`;
      index += 1;
      setTimeout(tick, isGo ? 600 : 700);
    };

    tick();
  }
}

window.VIDEO_ANGLE_STEPS = VIDEO_ANGLE_STEPS;
window.getVideoAngleStep = getVideoAngleStep;
window.getUndirectedAngleError = getUndirectedAngleError;
window.judgeVideoAngle = judgeVideoAngle;
window.CarvingEvaluator = CarvingEvaluator;
window.CountIn = CountIn;

// Poseは上半身の腕方向、Handsは指の開閉・手首位置・手首回転を担当する。
let poseTargetPos = { x: 0, y: 0, z: 0, angle: 0, roll: 0, omega: 0, orbitCenter: null };
let isPoseDetected = false;
let poseCamera;
let isTrackerStarted = false;
let poseOverlayContext;
let handOverlayContext;
let latestPoseLandmarks = null;
window.getLatestPoseLandmarks = () => latestPoseLandmarks;
let handOverlayPoints = [];
let lastHandsSeenAt = 0;
let controlMode = 'none';
// 基礎編アングル練習モード（両手グリップ緩和）
let isAnglePracticeMode = false;
let isTossPracticeMode = false;
const TOSS_HINT = '両手を映して練習スタート。右手を握り、少し振り上げてから開くと旗が1回転します。';
// スピン練習モード：両手が見えていればGRIP扱い・回転感度向上
let isSpinPracticeMode = false;
// グローバルに公開（app.jsからアクセス用）
window.getControlMode = () => controlMode;
window.setAnglePracticeMode = (enabled) => { isAnglePracticeMode = enabled; };
window.setSpinPracticeMode  = (enabled) => { isSpinPracticeMode = enabled; selectMotionKind(''); };
const handStates = new Map();
const handSpinStates = new Map();
const handOrbitStates = new Map();
const controlFilterStates = new Map();

// 両手の中心点を追跡するための状態
const newOrbitState = () => ({
  history: [],
  centerX: 0,
  centerY: 0,
  smoothedCenterX: undefined,
  smoothedCenterY: undefined,
  lastAngle: null,
  accumulated: 0,
  smoothedDelta: 0,
  omega: 0,
  baseAngle: undefined,
  time: 0
});
let bothHandsOrbitState = newOrbitState();

function resetPracticeTracking(modeId) {
  toss.reset();
  window.setAnglePracticeMode(modeId === 'angle-exercise');
  window.setSpinPracticeMode(modeId === 'single-spin');
  isTossPracticeMode = modeId === 'single-toss';
  spinMotion.clear();
  spinOffset = 0;
  thumbSide = null;
  for (const states of [handStates, handSpinStates, handOrbitStates, controlFilterStates]) states.clear();
  bothHandsOrbitState = newOrbitState();
  handOverlayPoints = [];
  lastHandsSeenAt = 0;
  isPoseDetected = false;
  controlMode = 'none';
  poseTargetPos = { x: 0, y: 0, z: 0, angle: 0, roll: 0, omega: 0, orbitCenter: null };
  setTrackingStatus('待機中');
}

const POSE_CONNECTIONS = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]
];
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15],
  [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]
];

function setTrackingStatus(status, message) {
  const badge = document.getElementById('tracking-status');
  const hint = document.getElementById('tracking-hint');
  if (badge) {
    badge.textContent = status;
    badge.classList.toggle('is-live', status.includes('GRIP'));
  }
  if (hint && message) {
    hint.textContent = isTossPracticeMode && status !== '起動失敗' ? toss.hint() : message;
  }
}

// CSSのobject-fit: coverと鏡像表示を同じ座標変換で補正する。
function mapLandmarkToScreen(landmark, videoElement) {
  const videoAspect = videoElement.videoWidth && videoElement.videoHeight
    ? videoElement.videoWidth / videoElement.videoHeight
    : 16 / 9;
  const viewAspect = window.innerWidth / window.innerHeight;
  let x = landmark.x;
  let y = landmark.y;

  if (videoAspect > viewAspect) {
    const visibleWidth = viewAspect / videoAspect;
    x = (x - (1 - visibleWidth) / 2) / visibleWidth;
  } else {
    const visibleHeight = videoAspect / viewAspect;
    y = (y - (1 - visibleHeight) / 2) / visibleHeight;
  }
  return { x: 1 - x, y };
}

function resizePoseOverlay() {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  [['pose-overlay', 'pose'], ['hand-overlay', 'hand']].forEach(([id, type]) => {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    canvas.width = Math.round(window.innerWidth * pixelRatio);
    canvas.height = Math.round(window.innerHeight * pixelRatio);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    const context = canvas.getContext('2d');
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (type === 'pose') poseOverlayContext = context;
    else handOverlayContext = context;
  });
}

function drawPoseSkeleton(landmarks, videoElement) {
  if (!poseOverlayContext) return;
  const context = poseOverlayContext;
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  if (!landmarks) return;

  const points = landmarks.map((landmark) => ({
    ...mapLandmarkToScreen(landmark, videoElement),
    visibility: landmark.visibility ?? 1
  }));
  context.save();
  context.lineCap = 'round';
  context.lineWidth = 2.5;
  context.strokeStyle = 'rgba(112, 231, 255, 0.72)';
  context.shadowBlur = 8;
  context.shadowColor = 'rgba(77, 225, 255, 0.55)';
  POSE_CONNECTIONS.forEach(([a, b]) => {
    if (points[a].visibility < 0.35 || points[b].visibility < 0.35) return;
    context.beginPath();
    context.moveTo(points[a].x * window.innerWidth, points[a].y * window.innerHeight);
    context.lineTo(points[b].x * window.innerWidth, points[b].y * window.innerHeight);
    context.stroke();
  });
  context.restore();
}

function drawGripLabel(context, x, y, side, state) {
  const label = `${side === 'Right' ? 'R' : 'L'}  ${state === 'grip' ? 'GRIP' : 'OPEN'}`;
  const isGripping = state === 'grip';
  context.font = '700 11px Inter, sans-serif';
  const width = context.measureText(label).width + 16;
  const left = Math.max(4, Math.min(window.innerWidth - width - 4, x - width / 2));
  const top = Math.max(6, y - 34);
  context.fillStyle = isGripping ? 'rgba(12, 112, 80, 0.88)' : 'rgba(22, 30, 43, 0.82)';
  context.strokeStyle = isGripping ? 'rgba(125, 255, 204, 0.9)' : 'rgba(212, 225, 240, 0.6)';
  context.lineWidth = 1;
  context.beginPath();
  context.roundRect(left, top, width, 23, 11);
  context.fill();
  context.stroke();
  context.fillStyle = isGripping ? '#b9ffe2' : '#f0f5fb';
  context.fillText(label, left + 8, top + 15);
}

function drawHandsOverlay() {
  if (!handOverlayContext) return;
  const context = handOverlayContext;
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = 2.4;
  context.shadowBlur = 9;
  context.shadowColor = 'rgba(255, 193, 81, 0.7)';

  handOverlayPoints.forEach((hand) => {
    const isGripping = hand.state === 'grip';
    context.strokeStyle = isGripping ? 'rgba(255, 222, 130, 0.96)' : 'rgba(216, 226, 239, 0.72)';
    context.fillStyle = isGripping ? '#fff0bd' : '#dce6f3';
    HAND_CONNECTIONS.forEach(([a, b]) => {
      context.beginPath();
      context.moveTo(hand.points[a].x * window.innerWidth, hand.points[a].y * window.innerHeight);
      context.lineTo(hand.points[b].x * window.innerWidth, hand.points[b].y * window.innerHeight);
      context.stroke();
    });
    hand.points.forEach((point, index) => {
      context.beginPath();
      context.arc(
        point.x * window.innerWidth,
        point.y * window.innerHeight,
        index === 0 || index === 9 ? 4 : 2.6,
        0,
        Math.PI * 2
      );
      context.fill();
    });
    const wrist = hand.points[0];
    drawGripLabel(context, wrist.x * window.innerWidth, wrist.y * window.innerHeight, hand.side, hand.state);
  });
  context.restore();
}

// One-Euro系の速度適応フィルター。静止時はノイズを抑え、動作時は追従を速める。
function filterControlValue(key, value, now, minCutoff = 2.4, beta = 0.08) {
  if (!Number.isFinite(value)) {
    const previous = controlFilterStates.get(key);
    return previous?.filtered ?? 0;
  }
  let state = controlFilterStates.get(key);
  if (state && (!Number.isFinite(state.filtered)
    || !Number.isFinite(state.raw)
    || !Number.isFinite(state.derivative))) {
    controlFilterStates.delete(key);
    state = null;
  }
  if (!state) {
    state = { raw: value, filtered: value, derivative: 0, time: now };
    controlFilterStates.set(key, state);
    return value;
  }
  const dt = Math.max(1 / 120, Math.min((now - state.time) / 1000, 0.12));
  const alphaFor = (cutoff) => {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  };
  const rawDerivative = (value - state.raw) / dt;
  state.derivative += alphaFor(1.0) * (rawDerivative - state.derivative);
  const cutoff = minCutoff + beta * Math.abs(state.derivative);
  state.filtered += alphaFor(cutoff) * (value - state.filtered);
  state.raw = value;
  state.time = now;
  return state.filtered;
}

function setContinuousTargetAngle(angle, now = performance.now()) {
  if (!Number.isFinite(angle)) return;
  const previous = poseTargetPos.angle;
  const safePrevious = Number.isFinite(previous) ? previous : angle;
  const delta = Math.atan2(Math.sin(angle - safePrevious), Math.cos(angle - safePrevious));
  const unwrapped = safePrevious + delta;
  // より高いカットオフで滑らかに追従
  poseTargetPos.angle = filterControlValue('pole-angle', unwrapped, now, 9, 0.18);
  poseTargetPos.omega = delta;
}

function setContinuousSpinTarget(angle, now = performance.now()) {
  // angleはすでにアンラップ済み。ここで±PIへ折り返すと360度回転が消えるので、そのまま濾波する。
  if (!Number.isFinite(angle)) return;
  // スピン中はフィルターの遅れを抑え、入力の変化にすばやく追従する。
  const minCutoff = isSpinPracticeMode ? 42 : 25;
  const beta = isSpinPracticeMode ? 0.35 : 0.25;
  poseTargetPos.angle = filterControlValue('pole-spin-angle', angle, now, minCutoff, beta);
}

function getWorldPoint(screenPoint) {
  return getScreenToWorldPoint(screenPoint.x, screenPoint.y);
}

function countExtendedFingers(points) {
  const wrist = points[0];
  const fingerJoints = [[5, 8], [9, 12], [13, 16], [17, 20]];
  // 指が伸びているかの判定（閾値を少し緩めた：0.82 → 0.75）
  return fingerJoints.reduce((count, [mcp, tip]) => {
    const palmLength = Math.max(0.018, Math.hypot(points[mcp].x - wrist.x, points[mcp].y - wrist.y));
    const fingerLength = Math.hypot(points[tip].x - points[mcp].x, points[tip].y - points[mcp].y);
    return count + (fingerLength / palmLength > 0.75 ? 1 : 0);
  }, 0);
}

function updateHandGesture(side, points) {
  const extendedCount = countExtendedFingers(points);
  let state = handStates.get(side);
  if (!state) {
    // 初期状態：3本以上伸びていたらOPEN、それ以外はGRIP（緩めの判定）
    state = {
      value: extendedCount >= 3 ? 'open' : 'grip',
      candidate: null,
      frames: 0,
      extendedCount,
      gripAmount: THREE.MathUtils.clamp((3 - extendedCount) / 3, 0, 1)
    };
    handStates.set(side, state);
    return state.value;
  }

  state.extendedCount = extendedCount;
  state.gripAmount = THREE.MathUtils.clamp((3 - extendedCount) / 3, 0, 1);
  
  // GRIP判定を緩和：
  // - GRIPからOPENへ：4本伸びている時のみ（厳しく）
  // - OPENからGRIPへ：2本以下で握り判定（緩めに）
  const candidate = state.value === 'grip'
    ? (extendedCount >= 4 ? 'open' : state.value)  // GRIPを維持しやすく
    : (extendedCount <= 2 ? 'grip' : state.value); // GRIPになりやすく
    
  if (candidate === state.value) {
    state.candidate = null;
    state.frames = 0;
  } else if (candidate === state.candidate) {
    state.frames += 1;
    // フレーム数も増やして安定化（2 → 3）
    if (state.frames >= 3) {
      state.value = candidate;
      state.candidate = null;
      state.frames = 0;
    }
  } else {
    state.candidate = candidate;
    state.frames = 1;
  }
  return state.value;
}

function updateHandRoll(side, points, now) {
  const wrist = points[0];
  const thumbTip = points[4];
  const middleMcp = points[9];
  // 親指先(4)の向きを少し含めつつ、手首→中指付け根(9)を主軸にする。
  const axisX = (middleMcp.x - wrist.x) * 0.78 + (thumbTip.x - wrist.x) * 0.22;
  const axisY = (middleMcp.y - wrist.y) * 0.78 + (thumbTip.y - wrist.y) * 0.22;
  const direction = Math.atan2(-axisY, axisX);
  if (!Number.isFinite(direction)) return 0;
  let state = handSpinStates.get(side);
  if (!state || state.last === null) {
    if (!state) {
      state = { accumulated: 0, smoothedDelta: 0, smoothedOmega: 0 };
      handSpinStates.set(side, state);
    }
    state.last = direction;
    state.time = now;
  if (!Number.isFinite(state.accumulated)) state.accumulated = 0;
  if (!Number.isFinite(state.smoothedDelta)) state.smoothedDelta = 0;
  if (!Number.isFinite(state.smoothedOmega)) state.smoothedOmega = 0;
    state.smoothedDelta = 0;
    state.smoothedOmega = 0;
    return state.accumulated;
  }
  const delta = Math.atan2(
    Math.sin(direction - state.last),
    Math.cos(direction - state.last)
  );
  const dt = Math.max(1 / 120, Math.min((now - state.time) / 1000, 0.12));
  // 小さなランドマーク揺れを除き、実際の手首の動きは連続角として積算する。
  const stableDelta = Math.abs(delta) < 0.006 ? 0 : delta;
  state.smoothedDelta += (stableDelta - state.smoothedDelta) * 0.34;
  state.accumulated += state.smoothedDelta;
  const rawOmega = state.smoothedDelta / dt;
  state.smoothedOmega += (rawOmega - state.smoothedOmega) * 0.34;
  state.last = direction;
  state.time = now;
  poseTargetPos.omega = state.smoothedOmega;
  return state.accumulated;
}

function getHandOrbitPivot(side, videoElement) {
  const pose = latestPoseLandmarks;
  const elbowIndex = side === 'Right' ? 14 : 13;
  const shoulderIndex = side === 'Right' ? 12 : 11;
  const elbow = pose?.[elbowIndex];
  if (elbow && (elbow.visibility ?? 1) > 0.3) {
    return getWorldPoint(mapLandmarkToScreen(elbow, videoElement));
  }
  const shoulder = pose?.[shoulderIndex];
  if (shoulder && (shoulder.visibility ?? 1) > 0.3) {
    return getWorldPoint(mapLandmarkToScreen(shoulder, videoElement));
  }
  return null;
}

function updateHandOrbit(side, wristWorld, pivotWorld, now, gripAmount = 1) {
  let state = handOrbitStates.get(side);
  if (!state) {
    state = {
      lastAngle: null,
      accumulated: 0,
      smoothedDelta: 0,
      omega: 0,
      momentum: 0,
      time: now,
      baseAngle: undefined,
      history: [],
      circleConfidence: 0,
      // 円の中心点を追跡
      centerX: 0,
      centerY: 0,
      radius: 0,
      smoothedCenterX: 0,
      smoothedCenterY: 0,
      smoothedRadius: 0
    };
    handOrbitStates.set(side, state);
  }
  if (!Number.isFinite(state.accumulated)) state.accumulated = 0;
  if (!Number.isFinite(state.smoothedDelta)) state.smoothedDelta = 0;
  if (!Number.isFinite(state.omega)) state.omega = 0;
  if (!Number.isFinite(state.momentum)) state.momentum = 0;
  if (!Number.isFinite(state.circleConfidence)) state.circleConfidence = 0;
  if (!Number.isFinite(state.smoothedCenterX)) state.smoothedCenterX = wristWorld?.x ?? 0;
  if (!Number.isFinite(state.smoothedCenterY)) state.smoothedCenterY = wristWorld?.y ?? 0;
  if (!Number.isFinite(state.smoothedRadius)) state.smoothedRadius = 0;
  if (!Array.isArray(state.history)) state.history = [];

  if (!Number.isFinite(wristWorld?.x) || !Number.isFinite(wristWorld?.y)) return state;
  
  const gripStrength = Number.isFinite(gripAmount) ? THREE.MathUtils.clamp(gripAmount, 0, 1) : 1;
  
  // 履歴に手首位置を追加
  state.history.push({ x: wristWorld.x, y: wristWorld.y, time: now });
  // 直近600ms分のみ保持
  while (state.history.length > 0 && now - state.history[0].time > 600) {
    state.history.shift();
  }
  
  // 履歴から円の中心と半径を推定
  if (state.history.length >= 8) {
    // 最小二乗法で円をフィッティング
    let sumX = 0, sumY = 0;
    for (const p of state.history) {
      sumX += p.x;
      sumY += p.y;
    }
    const meanX = sumX / state.history.length;
    const meanY = sumY / state.history.length;
    
    // 中心からの平均距離を半径とする
    let sumRadius = 0;
    for (const p of state.history) {
      sumRadius += Math.hypot(p.x - meanX, p.y - meanY);
    }
    const meanRadius = sumRadius / state.history.length;
    
    // 円運動の確信度を計算（半径の一貫性）
    let radiusVariance = 0;
    for (const p of state.history) {
      const r = Math.hypot(p.x - meanX, p.y - meanY);
      radiusVariance += (r - meanRadius) ** 2;
    }
    radiusVariance /= state.history.length;
    const radiusStdDev = Math.sqrt(radiusVariance);
    
    // 半径が一定で十分な大きさがあれば円運動と判定
    const isCircular = meanRadius > 0.08 && radiusStdDev / (meanRadius + 0.01) < 0.4;
    
    // 方向の一貫性もチェック
    let consistentDirection = 0;
    for (let i = 2; i < state.history.length; i++) {
      const p0 = state.history[i - 2];
      const p1 = state.history[i - 1];
      const p2 = state.history[i];
      const angle1 = Math.atan2(p1.y - meanY, p1.x - meanX);
      const angle2 = Math.atan2(p2.y - meanY, p2.x - meanX);
      const d = Math.atan2(Math.sin(angle2 - angle1), Math.cos(angle2 - angle1));
      if (Math.abs(d) > 0.002) {
        consistentDirection += Math.sign(d);
      }
    }
    const directionConsistency = state.history.length > 2 
      ? Math.abs(consistentDirection) / (state.history.length - 2) 
      : 0;
    
    // 総合的な円運動の確信度
    const newConfidence = isCircular ? Math.min(1, directionConsistency * 1.2) : 0;
    state.circleConfidence += (newConfidence - state.circleConfidence) * 0.12;
    
    // 確信度が高い場合、円の中心を更新
    if (state.circleConfidence > 0.3 && meanRadius > 0.08) {
      state.centerX = meanX;
      state.centerY = meanY;
      state.radius = meanRadius;
    }
  }
  
  // 円の中心をスムーズに補間
  const centerSmoothing = 0.08;
  state.smoothedCenterX += (state.centerX - state.smoothedCenterX) * centerSmoothing;
  state.smoothedCenterY += (state.centerY - state.smoothedCenterY) * centerSmoothing;
  state.smoothedRadius += (state.radius - state.smoothedRadius) * centerSmoothing;
  
  // 手首から推定中心への角度を計算
  const dx = wristWorld.x - state.smoothedCenterX;
  const dy = wristWorld.y - state.smoothedCenterY;
  const currentRadius = Math.hypot(dx, dy);
  
  if (currentRadius < 0.03) return state;
  
  const angle = Math.atan2(dy, dx);

  if (state.lastAngle !== null) {
    const dt = Math.max(1 / 120, Math.min((now - state.time) / 1000, 0.12));
    let delta = Math.atan2(
      Math.sin(angle - state.lastAngle),
      Math.cos(angle - state.lastAngle)
    );
    
    // ノイズ除去（閾値を下げてより敏感に）
    const noiseThreshold = 0.002;
    if (Math.abs(delta) < noiseThreshold) delta = 0;
    delta = THREE.MathUtils.clamp(delta, -1.0, 1.0);
    
    // より速い反応のために感度を上げる
    const sensitivity = 0.7 + state.circleConfidence * 0.25;
    const effectiveDelta = delta * gripStrength;
    state.smoothedDelta += (effectiveDelta - state.smoothedDelta) * sensitivity;
    
    // 慣性を減らして即座に反応
    state.momentum = state.momentum * 0.85 + state.smoothedDelta * 0.15;
    state.accumulated += state.smoothedDelta + state.momentum * 0.15;
    
    const rawOmega = state.smoothedDelta / dt;
    state.omega += (rawOmega - state.omega) * 0.7;
  }
  state.lastAngle = angle;
  state.time = now;
  return state;
}

function releaseHandControl(side, now) {
  const spin = handSpinStates.get(side);
  if (spin) {
    spin.last = null;
    spin.time = now;
    spin.smoothedDelta = 0;
    spin.smoothedOmega = 0;
  }
  const orbit = handOrbitStates.get(side);
  if (orbit) {
    orbit.lastAngle = null;
    orbit.time = now;
    orbit.smoothedDelta = 0;
    orbit.omega = 0;
  }
  // 両手状態もリセット
  bothHandsOrbitState.lastAngle = null;
  bothHandsOrbitState.smoothedDelta = 0;
  bothHandsOrbitState.omega = 0;
  bothHandsOrbitState.baseAngle = undefined;
}

// 手のひらの中心を計算する関数（握り拳の中心）
// landmark 0（手首）, 5（人差し指付け根）, 9（中指付け根）, 13（薬指付け根）, 17（小指付け根）の平均
function getPalmCenter(points) {
  const indices = [0, 5, 9, 13, 17];
  let sumX = 0, sumY = 0;
  for (const idx of indices) {
    sumX += points[idx].x;
    sumY += points[idx].y;
  }
  return {
    x: sumX / indices.length,
    y: sumY / indices.length
  };
}

// 45度アングル練習用：両手が画面にあるかチェック（グリップ判定緩和）
function checkBothHandsVisible(hands) {
  const rightHand = hands.find((hand) => hand.side === 'Right');
  const leftHand = hands.find((hand) => hand.side === 'Left');
  return rightHand && leftHand;
}

function assignAnatomicalSides(hands, videoElement) {
  if (hands.length === 0) return hands;
  const pose = latestPoseLandmarks;
  const poseWrists = pose?.[15] && pose?.[16]
    ? [mapLandmarkToScreen(pose[15], videoElement), mapLandmarkToScreen(pose[16], videoElement)]
    : null;

  if (poseWrists && hands.length >= 2) {
    const first = hands[0].points[0];
    const second = hands[1].points[0];
    const direct = Math.hypot(first.x - poseWrists[0].x, first.y - poseWrists[0].y)
      + Math.hypot(second.x - poseWrists[1].x, second.y - poseWrists[1].y);
    const swapped = Math.hypot(first.x - poseWrists[1].x, first.y - poseWrists[1].y)
      + Math.hypot(second.x - poseWrists[0].x, second.y - poseWrists[0].y);
    hands[0].side = direct <= swapped ? 'Left' : 'Right';
    hands[1].side = direct <= swapped ? 'Right' : 'Left';
  } else if (poseWrists && hands.length === 1) {
    const point = hands[0].points[0];
    hands[0].side = Math.hypot(point.x - poseWrists[0].x, point.y - poseWrists[0].y)
      <= Math.hypot(point.x - poseWrists[1].x, point.y - poseWrists[1].y) ? 'Left' : 'Right';
  }
  return hands;
}

let lastPoseAt = -Infinity;
function handlePoseResults(results, videoElement) {
  lastPoseAt = performance.now();
  latestPoseLandmarks = results.poseLandmarks ?? null;
  drawPoseSkeleton(latestPoseLandmarks, videoElement);
  // Poseは肘の向きにだけ使う。Handsが右手首位置を更新するため競合しない。
}

const spinMotion=new GripMotion();
let motionKind='', spinOffset=0, thumbSide=null;

function selectMotionKind(kind) {
  if (kind===motionKind) return;
  spinMotion.clear();
  motionKind=kind;
  thumbSide=null;
  controlFilterStates.delete('pole-spin-angle');
}

// 両手スピンは開始時の相対角を維持する。
function trackSpinPair(now,left,right) {
  const prev=spinMotion.last;
  const p=spinMotion.observe(now,left,right,.17);
  if (!p) {
    if (!prev || now-prev.time>360) return false;
    isPoseDetected=false;
    controlMode='none';
    setTrackingStatus('予測中','手が隠れたため直前の回転から補っています。');
    return true;
  }
  if (!prev) spinOffset=Math.PI/2-p.angle;
  else if (now-prev.time>360) {
    spinOffset=GripMotion.near(p.angle+spinOffset,poseTargetPos.angle,Math.PI)-p.angle;
  }
  Object.assign(poseTargetPos,{x:p.x,y:p.y,z:0,angle:p.angle+spinOffset,
    omega:p.w,roll:0,orbitCenter:null});
  isPoseDetected=true;
  controlMode='both';
  setTrackingStatus('R GRIP · L GRIP','両手の回転を追跡中');
  return true;
}

// 描画用の予測は実測の状態とは分け、採点・記録の検出フラグに使わない。
function spinFrame(now) {
  const p=spinMotion.last;
  if (!motionKind || !p) return null;
  const gap=now-p.time;
  if (gap>360) return null;
  const predicted=spinMotion.missing || gap>95;
  if (!predicted && motionKind!=='pair') return null;
  const q=spinMotion.predict(now);
  return {x:q.x,y:q.y,angle:q.angle+(motionKind==='pair'?spinOffset:0)};
}

function handleHandsResults(results, videoElement, inputTime = performance.now()) {
  const now = performance.now();
  const hands = (results.multiHandLandmarks ?? []).map((landmarks, index) => ({
    side: results.multiHandedness?.[index]?.label ?? `hand-${index}`,
    points: landmarks.map((landmark) => mapLandmarkToScreen(landmark, videoElement))
  }));
  assignAnatomicalSides(hands, videoElement);
  const thumb=!isSpinPracticeMode && typeof evaluator!=='undefined'
    && evaluator.getCurrentMode()?.id==='thumb-grip';
  selectMotionKind(isSpinPracticeMode ? 'pair' : thumb ? 'thumb' : '');
  // ラベルが入れ替わった瞬間に左右別フィルタが交差しないよう、実測も保存。
  for (const h of hands) h.gripWorld=getWorldPoint(getPalmCenter(h.points));

  hands.forEach((hand) => {
    // トスのリリースとキャッチには平滑化と通常の3回連続判定より前の指の形を使う。
    if (isTossPracticeMode) {
      hand.closed = countExtendedFingers(hand.points) <= 2;
      // 指を開いただけで手の中心が移動しても、振り上げには数えない。
      hand.wristY = hand.points[0].y;
    }
    const minCutoff = isSpinPracticeMode ? 9 : 5.2;
    const beta = isSpinPracticeMode ? 0.22 : 0.09;
    hand.points = hand.points.map((point, index) => ({
      x: filterControlValue(`hand-${hand.side}-${index}-x`, point.x, now, minCutoff, beta),
      y: filterControlValue(`hand-${hand.side}-${index}-y`, point.y, now, minCutoff, beta)
    }));
    hand.state = updateHandGesture(hand.side, hand.points);
    hand.gripAmount = handStates.get(hand.side)?.gripAmount ?? (hand.state === 'grip' ? 1 : 0);
  });
  handOverlayPoints = hands;
  drawHandsOverlay();
  lastHandsSeenAt = now;

  const rightHand = hands.find((hand) => hand.side === 'Right');
  const leftHand  = hands.find((hand) => hand.side === 'Left');
  if (isAnglePracticeMode && typeof motionRecorder !== 'undefined') {
    motionRecorder.recordHands(Boolean(leftHand && rightHand));
  }
  if (isTossPracticeMode) {
    let width = null;
    const shoulders = [latestPoseLandmarks?.[11], latestPoseLandmarks?.[12]];
    if (now - lastPoseAt <= TOSS_SCORE.shoulderHoldMs &&
        shoulders.every(p => p && (p.visibility ?? 1) >= TOSS_SCORE.shoulderVisibility)) {
      const [a, b] = shoulders.map(p => getWorldPoint(mapLandmarkToScreen(p, videoElement)));
      const span = Math.hypot(a.x - b.x, a.y - b.y);
      if (Number.isFinite(span) && span > 0) width = span;
    }
    toss.inspectHands(inputTime, now, leftHand, rightHand, width, lastPoseAt);
  }
  if (isTossPracticeMode && !(rightHand && leftHand)) {
    isPoseDetected = false;
    controlMode = 'none';
    toss.observe(now, null, null);
    setTrackingStatus(`R ${rightHand?.state.toUpperCase() ?? '—'} · L ${leftHand?.state.toUpperCase() ?? '—'}`, TOSS_HINT);
    return;
  }
  const rightState = rightHand?.state ?? 'open';
  const leftState  = leftHand?.state  ?? 'open';

  if (isSpinPracticeMode) {
    const a=leftHand || hands[0];
    const b=hands.find(h=>h!==a);
    if (trackSpinPair(now,a?.gripWorld,b?.gripWorld)) return;
    if (isSpinPracticeMode) {
      isPoseDetected=false;
      controlMode='none';
      setTrackingStatus('待機中','両手を映すとスピンを再開します。');
      return;
    }
  }
  if (thumb && thumbSide) {
    const held=hands.find(h=>h.side===thumbSide);
    if (!held && spinMotion.predict(now)) {
      spinMotion.missing=true;
      isPoseDetected=false;
      controlMode='none';
      setTrackingStatus('予測中','握っていた手の動きから補っています。');
      return;
    }
    if (!held || held.state==='open') {
      spinMotion.clear();
      thumbSide=null;
    }
  }

  // 両手が画面にあれば自動でグリップ扱いにするモードの判定
  // - アングル練習モード：既存の動作を維持
  // - スピン練習モード：スピン中に腕が交差しても外れないよう緩和
  const bothHandsVisible = rightHand && leftHand;
  const forceBothGrip = ((isAnglePracticeMode || isTossPracticeMode) && bothHandsVisible) ||
                        (isSpinPracticeMode  && bothHandsVisible);

  const rightGrip = forceBothGrip || (rightHand?.state === 'grip');
  const leftGrip  = forceBothGrip || (leftHand?.state === 'grip');
  const gripHands = forceBothGrip ? hands : hands.filter((hand) => hand.state === 'grip');

  if (gripHands.length === 0 && !forceBothGrip) {
    // スピン中は omega をほぼ保持（app.js の予測で回転継続）
    // スピン以外は従来通り急速減衰
    if (isSpinPracticeMode && Math.abs(bothHandsOrbitState.omega) > 0.05) {
      poseTargetPos.omega *= 0.93; // 自然な慣性減衰
    } else {
      poseTargetPos.omega *= 0.82;
    }
    isPoseDetected = false;
    controlMode = 'none';
    releaseHandControl('Right', now);
    releaseHandControl('Left', now);
    setTrackingStatus('R OPEN · L OPEN', isSpinPracticeMode ? 'スピン継続中...' : '両手を画面に映してください。');
    return;
  }
  if (!rightGrip) releaseHandControl('Right', now);
  if (!leftGrip) releaseHandControl('Left', now);

  // 両手モードの判定（アングル練習モードでは両手が見えていれば両手モード）
  const useBothHandsMode = (rightGrip && leftGrip) || forceBothGrip;

  if (useBothHandsMode && rightHand && leftHand) {
    const rightPalm = getPalmCenter(rightHand.points);
    const leftPalm = getPalmCenter(leftHand.points);
    const rightWorld = getWorldPoint(rightPalm);
    const leftWorld = getWorldPoint(leftPalm);
    
    // 両手間の情報
    const dx = leftWorld.x - rightWorld.x;
    const dy = leftWorld.y - rightWorld.y;
    const handDistance = Math.hypot(dx, dy);
    const midX = (rightWorld.x + leftWorld.x) / 2;
    const midY = (rightWorld.y + leftWorld.y) / 2;
    
    if (isAnglePracticeMode || isTossPracticeMode) {
      // ========================================
      // アングル練習モード：両手の位置で角度を直接制御
      // 右手（R GRIP）= タブ位置（flagGroupの原点）
      // 左手（L GRIP）= ボトム方向（Y < 0 の方向）
      // ========================================
      
      // 角度計算：ポールの-Y方向（ボトム側）が右手→左手ベクトルを向くように
      const poleAngle = Math.atan2(dy, dx) + Math.PI / 2;
      
      // 両手の距離からスケールを計算
      const poleBottomLength = 1.8 * 0.66;
      const calculatedScale = handDistance / poleBottomLength * 1.8;
      const dynamicScale = Math.max(1.4, Math.min(4.0, calculatedScale));
      
      if (isTossPracticeMode) {
        toss.observe(now, leftWorld, rightWorld, dynamicScale);
      } else if (typeof flagGroup !== 'undefined' && flagGroup) {
        flagGroup.scale.setScalar(dynamicScale);
      }
      
      // 位置：右手の位置 = タブ位置
      poseTargetPos.x = rightWorld.x;
      poseTargetPos.y = rightWorld.y;
      poseTargetPos.orbitCenter = null;
      
      // 角度を直接設定
      poseTargetPos.angle = poleAngle;
      poseTargetPos.omega = 0;
      poseTargetPos.roll = 0;
      controlMode = 'both';
      
    } else {
      // ========================================
      // スピン編モード：両手で円を描くと中心から滑らかに回転
      // 手が交わった時に自然に一回転する
      // ========================================
      
      const state = bothHandsOrbitState;
      
      // 両手の中点の履歴を記録
      state.history.push({ x: midX, y: midY, time: now });
      while (state.history.length > 0 && now - state.history[0].time > 400) {
        state.history.shift();
      }
      
      // 履歴から円の中心を推定（移動平均）
      if (state.history.length >= 3) {
        let sumX = 0, sumY = 0;
        for (const p of state.history) {
          sumX += p.x;
          sumY += p.y;
        }
        state.centerX = sumX / state.history.length;
        state.centerY = sumY / state.history.length;
      } else {
        state.centerX = midX;
        state.centerY = midY;
      }
      
      // 中心を滑らかに補間（より速く追従）
      if (state.smoothedCenterX === undefined) {
        state.smoothedCenterX = state.centerX;
        state.smoothedCenterY = state.centerY;
      }
      state.smoothedCenterX += (state.centerX - state.smoothedCenterX) * 0.15;
      state.smoothedCenterY += (state.centerY - state.smoothedCenterY) * 0.15;
      
      // 旗の位置は滑らかな中心
      poseTargetPos.x = state.smoothedCenterX;
      poseTargetPos.y = state.smoothedCenterY;
      poseTargetPos.orbitCenter = { x: state.smoothedCenterX, y: state.smoothedCenterY, confidence: 1 };
      
      // ── 倍角（double angle）で両手ベクトルを追跡 ──
      //
      // 【なぜ倍角か】
      // MediaPipe がバッテン交差時に左右ラベルを入れ替えると、
      // ベクトル (dx, dy) → (-dx, -dy) となり角度が ±π 反転する。
      // しかし倍角 2θ はこの反転で変わらない：
      //   sin(2(θ+π)) = sin(2θ+2π) = sin(2θ)  ✓
      //   cos(2(θ+π)) = cos(2θ+2π) = cos(2θ)  ✓
      // → ラベル入れ替えによるジャンプが数学的にゼロになる。
      //
      // 倍角の計算（sin2θ=2sinθcosθ, cos2θ=cos²θ-sin²θ）：
      //   currentAngle = atan2(2·dx·dy, dx²-dy²)
      //
      // 倍角のデルタ÷2 = 実際の回転量 なので
      //   accumulated += delta / 2  で旗の角度を正しく追跡できる。
      const dist = Math.hypot(dx, dy);
      const currentAngle = dist > 0.005
        ? Math.atan2(2 * dx * dy, dx * dx - dy * dy)  // 倍角
        : (state.lastAngle ?? 0);                       // 重なり時は前値維持

      // 前フレームからの角度変化を累積（連続回転をサポート）
      if (state.lastAngle !== null) {
        let delta = Math.atan2(
          Math.sin(currentAngle - state.lastAngle),
          Math.cos(currentAngle - state.lastAngle)
        );

        // ノイズ除去（倍角なので閾値も2倍）
        const noiseTh = isSpinPracticeMode ? 0.002 : 0.006;
        if (Math.abs(delta) < noiseTh) delta = 0;

        // 角速度（倍角単位）を更新。スピン練習中は予測に使うため反応を速める。
        const dt = Math.max(0.008, (now - state.time) / 1000);
        const rawOmega = delta / dt;
        const omegaResponse = isSpinPracticeMode ? 0.52 : 0.25;
        state.omega = state.omega * (1 - omegaResponse) + rawOmega * omegaResponse;

        // 倍角のデルタ ÷ 2 = 実回転量 → 累積
        state.accumulated += delta / 2;
      } else {
        state.accumulated = 0;
        state.omega = 0;
      }
      state.lastAngle = currentAngle;
      state.time = now;
      
      // 旗の角度 = 累積回転（手が交わると自然に一回転）
      // +π/2 でポールが両手に垂直になるように調整
      // 推定角速度で推論・描画の遅れを短時間だけ補償する。
      // omegaは倍角単位なので実回転量は1/2。上限を設けて急な誤検出を抑える。
      const predictionLead = isSpinPracticeMode
        ? THREE.MathUtils.clamp(state.omega * 0.045 / 2, -0.18, 0.18)
        : 0;
      const spinTarget = state.accumulated + predictionLead + Math.PI / 2;
      setContinuousSpinTarget(spinTarget, now);
      poseTargetPos.omega = state.omega;
      poseTargetPos.roll = 0;
      controlMode = 'both';
      
      // 固定スケールを使用
      if (typeof flagGroup !== 'undefined' && flagGroup) {
        flagGroup.scale.setScalar(3.2);
      }
    }
    
    // 距離のフィードバック
    const screenHeightRatio = handDistance / 2;
    let distanceHint = '';
    if (screenHeightRatio < 0.15) {
      distanceHint = '💡 もう少しカメラから離れてください';
    } else if (screenHeightRatio < 0.25) {
      distanceHint = '👍 良い距離です！';
    } else if (screenHeightRatio > 0.4) {
      distanceHint = '💡 カメラに近すぎます（1歩後ろへ）';
    } else {
      distanceHint = '👍 ちょうど良い距離です！';
    }
    
    isPoseDetected = true;
    setTrackingStatus(isTossPracticeMode
      ? `R ${rightState.toUpperCase()} · L ${leftState.toUpperCase()}`
      : 'R GRIP · L GRIP', distanceHint);
    return;
  }

  // 片手モード
  const primaryHand = rightGrip ? rightHand : (gripHands[0] || rightHand);
  if (!primaryHand) {
    isPoseDetected = false;
    controlMode = 'none';
    return;
  }
  
  // 手のひら中心（握り拳の中心）を使用
  const primaryPalmCenter = getPalmCenter(primaryHand.points);
  const worldGrip = getWorldPoint(primaryPalmCenter);
  
  const pose = latestPoseLandmarks;
  const poseArm = primaryHand.side === 'Left' ? [13, 15] : [14, 16];
  const elbow = pose?.[poseArm[0]];
  const poseWrist = pose?.[poseArm[1]];
  let forearmAngle = poseTargetPos.angle;
  if (elbow && poseWrist
    && (elbow.visibility ?? 1) > 0.3
    && (poseWrist.visibility ?? 1) > 0.3) {
    const elbowWorld = getWorldPoint(mapLandmarkToScreen(elbow, videoElement));
    const palmWorld = getWorldPoint(primaryPalmCenter);
    const dx = elbowWorld.x - palmWorld.x;
    const dy = elbowWorld.y - palmWorld.y;
    if (Math.hypot(dx, dy) > 0.05) forearmAngle = Math.atan2(dy, dx) - Math.PI / 2;
  }

  {
    // 片手モードに切り替わったら両手状態をリセット
    bothHandsOrbitState.lastAngle = null;
    bothHandsOrbitState.smoothedDelta = 0;
    bothHandsOrbitState.omega = 0;
    bothHandsOrbitState.baseAngle = undefined;
    bothHandsOrbitState.accumulated = 0;
    bothHandsOrbitState.history = [];
    bothHandsOrbitState.smoothedCenterX = undefined;
    bothHandsOrbitState.smoothedCenterY = undefined;
    bothHandsOrbitState.time = 0;
    
    // 手のひら中心を使用
    const palmCenter = getPalmCenter(primaryHand.points);
    const palmWorld = getWorldPoint(palmCenter);
    
    const handRoll = updateHandRoll(primaryHand.side, primaryHand.points, now);
    const pivotWorld = getHandOrbitPivot(primaryHand.side, videoElement);
    const orbit = updateHandOrbit(primaryHand.side, palmWorld, pivotWorld, now, primaryHand.gripAmount);
    if (orbit.baseAngle === undefined) orbit.baseAngle = forearmAngle;

    // 円運動の確信度が高い場合、旗を円の中心に配置
    if (orbit.circleConfidence > 0.35 && orbit.smoothedRadius > 0.1) {
      // 円の中心を旗の位置にする
      poseTargetPos.x = orbit.smoothedCenterX;
      poseTargetPos.y = orbit.smoothedCenterY;
      poseTargetPos.orbitCenter = {
        x: orbit.smoothedCenterX,
        y: orbit.smoothedCenterY,
        radius: orbit.smoothedRadius,
        confidence: orbit.circleConfidence
      };
    } else {
      // 確信度が低い場合は手のひら中心に追従
      poseTargetPos.x = palmWorld.x;
      poseTargetPos.y = palmWorld.y;
      poseTargetPos.orbitCenter = null;
    }

    // 円を描く手首の周回角を旗に反映。手首のひねりは補助入力として少量加える。
    const spinTarget = orbit.baseAngle + orbit.accumulated + handRoll * 0.08 * primaryHand.gripAmount;
    poseTargetPos.omega = orbit.omega;
    setContinuousSpinTarget(spinTarget, now);
    poseTargetPos.roll = handRoll;
    controlMode = 'single';
    if (thumb) {
      if (thumbSide!==primaryHand.side) spinMotion.clear();
      thumbSide=primaryHand.side;
      spinMotion.measure(now,poseTargetPos.x,poseTargetPos.y,poseTargetPos.angle);
    }
    isPoseDetected = true;
    const badge = `R ${rightGrip ? 'GRIP' : 'OPEN'} · L ${leftGrip ? 'GRIP' : 'OPEN'}`;
    setTrackingStatus(badge, `${primaryHand.side === 'Right' ? '右' : '左'}手で握り中：手で円を描くように回すと旗が回ります。`);
  }
}

async function startPoseTracking() {
  if (isTrackerStarted) return;
  const videoElement = document.getElementById('webcam');
  const startButton = document.getElementById('start-camera');
  startButton.disabled = true;
  startButton.textContent = 'カメラを準備中…';
  setTrackingStatus('準備中', '全身と手のランドマーク推定を準備しています。');
  resizePoseOverlay();
  window.addEventListener('resize', resizePoseOverlay);

  try {
    if (typeof Pose === 'undefined' || typeof Hands === 'undefined' || typeof Camera === 'undefined') {
      throw new Error('MediaPipeのスクリプトを読み込めませんでした');
    }
    const pose = new Pose({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}` });
    pose.setOptions({
      // 全身Poseはスピン角度の直接入力ではないため、Handsの更新を優先して軽量化する。
      modelComplexity: 0,
      smoothLandmarks: true,
      enableSegmentation: false,
      minDetectionConfidence: 0.55,
      minTrackingConfidence: 0.55
    });
    pose.onResults((results) => handlePoseResults(results, videoElement));

    const hands = new Hands({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });
    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 0,
      minDetectionConfidence: 0.58,
      minTrackingConfidence: 0.58
    });
    let handInputTime;
    hands.onResults((results) => handleHandsResults(results, videoElement, handInputTime));

    let frameIndex = 0;
    let isPoseProcessing = false;
    poseCamera = new Camera(videoElement, {
      onFrame: async () => {
        const image = videoElement;
        // 旗を直接動かすHandsを優先。全身Poseは3フレームに1回、並行実行して待ち時間を作らない。
        handInputTime = performance.now();
        await hands.send({ image });
        if (frameIndex % 3 === 0 && !isPoseProcessing) {
          isPoseProcessing = true;
          pose.send({ image })
            .catch((error) => console.warn('Pose tracking frame failed:', error))
            .finally(() => { isPoseProcessing = false; });
        }
        frameIndex += 1;
      },
      width: 640,
      height: 480
    });
    await poseCamera.start();
    isTrackerStarted = true;
    startButton.hidden = true;
    setTrackingStatus('R OPEN · L OPEN', '右手を握り、肘を中心に手首で円を描いてください。開いて止め、握り直すと再開します。');
  } catch (error) {
    console.error('カメラを起動できませんでした:', error);
    startButton.disabled = false;
    startButton.textContent = 'もう一度試す';
    setTrackingStatus('起動失敗', 'カメラへのアクセスを許可してください。localhostまたはHTTPSで開く必要があります。');
  }
}

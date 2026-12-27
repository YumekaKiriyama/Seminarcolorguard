// 時刻は performance.now() の ms、速度・高さ・距離は画面高を基準とする。
const TOSS = Object.freeze({
  attempts: 2,
  airSeconds: 0.9, height: 0.30, turns: 1,
  cooldownMs: 1000, gripFrames: 2, openFrames: 2, gestureGapMs: 300,
  minLift: 0.02, liftWindowMs: 450,
  sampleGapMs: 160, catchWindowMs: 400,
  catchMs: 150, missMs: 500,
  maxFollowSpeed: 2, maxFollowRadians: 8, maxScaleSpeed: 6
});

// 距離は画面上の肩幅単位。握りと両手接触は加点だけに使う。
const TOSS_SCORE = Object.freeze({
  distance: 55, timing: 25, grip: 12, pair: 8,
  perfect: 85, great: 65, good: 35,
  radius: 0.35, predictionMs: 160, maxSpeed: 4, shoulderHoldMs: 1500,
  shoulderVisibility: 0.5, historySize: 5
});
const tossHistory = [];
function scoreToss(hit) {
  if (!hit) return { caught: null, score: null, judgement: '計測不可', code: 'NO_HANDS' };
  const c = TOSS_SCORE;
  const distance = hit.positionError / c.radius;
  const timing = Math.abs(hit.timeErrorMs) / TOSS.catchWindowMs;
  const points = c.distance * Math.max(0, 1 - distance) + c.timing * Math.max(0, 1 - timing)
    + (hit.gripped ? c.grip : 0) + (hit.pair ? c.pair : 0);
  const score = distance > 1 ? 0 : Math.round(points);
  const judgement = score >= c.perfect ? 'PERFECT' : score >= c.great ? 'GREAT'
    : score >= c.good ? 'GOOD' : 'MISS';
  let code = null;
  if (judgement === 'MISS') {
    if (distance > 1) code = 'TOO_FAR';
    else if (score + timing * c.timing >= c.good && timing > 0)
      code = hit.timeErrorMs < 0 ? 'TOO_EARLY' : 'TOO_LATE';
    else if (!hit.gripped && score + c.grip >= c.good) code = 'NOT_GRIPPED';
    else code = 'TOO_FAR';
  }
  return { caught: code === null, score, judgement, code };
}

const TOSS_DEBUG = new URLSearchParams(window.location?.search).get('debug') === '1';
// デバッグ専用。採点には読み戻さず、画像や身体座標は残さない。
const catchTrace = TOSS_DEBUG ? (() => {
  const history = [];
  let active = null, serial = 0;
  const seen = v => v === 'OPEN' || v === 'GRIP';
  const pair = f => seen(f.left) && seen(f.right);
  const grip = f => f.left === 'GRIP' && f.right === 'GRIP';
  const state = hand => !hand ? '—' : hand.estimated ? '推定' : hand.closed ? 'GRIP' : 'OPEN';
  const fixed = v => v == null ? '—' : v.toFixed(2);

  function begin(start) {
    const landing = start + TOSS.airSeconds * 1000;
    active = { start, landing, frames: [], from: landing - TOSS.catchWindowMs, to: landing + TOSS.catchWindowMs };
  }

  function capture(time, received, left, right, width, l, r, near) {
    const d = active;
    if (!d) return;
    d.frames.push({ time, received, offset: time - d.landing, lag: received - time,
      inWindow: time >= d.from && time <= d.to, left: state(left), right: state(right),
      shoulderHeight: width ? width / VIEW_HEIGHT : null, leftWidth: l, rightWidth: r, near });
    if (time >= d.from) summarize(d);
  }

  function summarize(d) {
    const rows = d.frames.filter(f => f.inWindow);
    const visible = { left: 0, right: 0, both: 0 };
    d.frames.forEach((f, i) => {
      const end = Math.min(d.frames[i + 1]?.time ?? d.to, d.to, f.time + TOSS.sampleGapMs);
      const fraction = Math.max(0, end - Math.max(f.time, d.from)) / (d.to - d.from);
      if (seen(f.left)) visible.left += fraction;
      if (seen(f.right)) visible.right += fraction;
      if (pair(f)) visible.both += fraction;
    });
    const minimum = get => {
      let best = null;
      for (const f of rows) {
        const value = get(f);
        if (value != null && (!best || value < best.value)) best = { value, offset: f.offset };
      }
      return best;
    };
    for (const key of Object.keys(visible)) visible[key] = Math.min(1, visible[key]);
    const lag = rows.length ? rows.reduce((sum, f) => sum + f.lag, 0) / rows.length : null;
    d.stats = { visible, lag, count: rows.length, grips: rows.filter(grip).length,
      left: minimum(f => f.leftWidth), right: minimum(f => f.rightWidth),
      both: minimum(f => pair(f) && f.shoulderHeight ? Math.max(f.leftWidth, f.rightWidth) : null) };
  }

  function finish(result) {
    const d = active;
    if (!d) return;
    d.id = ++serial;
    d.caught = result.caught;
    d.decidedAt = performance.now();
    d.judgement = result.judgement;
    d.code = result.code;
    d.positionError = result.positionError;
    d.timeErrorMs = result.timeErrorMs;
    d.estimated = result.estimated;
    d.gripped = result.gripped;
    d.pair = result.pair;
    d.condition = result.missingShoulders ? '肩幅未取得' : result.caught == null ? '手の検出不足'
      : (result.estimated ? '推定' : '実測') + ' ' + result.side + ' ' + fixed(result.positionError) + '肩幅 @ ' + Math.round(result.timeErrorMs) + 'ms';
    d.estimatedRatio = result.estimatedRatio;
    summarize(d);
    history.push(d);
    if (history.length > TOSS_SCORE.historySize) history.shift();
    result.trace = d;
    active = null;
  }

  function describe(d, detailed = false) {
    if (!d) return '';
    const f = d.frames.at(-1), s = d.stats;
    const min = m => m ? fixed(m.value) + ' @ ' + Math.round(m.offset) + 'ms' : '—';
    const lines = [
      '判定窓 ' + Math.round(d.from) + '〜' + Math.round(d.to) + ' ms（着地 −' + TOSS.catchWindowMs + '〜+' + TOSS.catchWindowMs + ' ms）',
      '左 ' + (f?.left ?? '—') + '　右 ' + (f?.right ?? '—') + '　送信→結果 ' + fixed(s?.lag) + ' ms（窓内平均）'
    ];
    if (s) lines.push(
      '最小距離（肩幅） 左 ' + min(s.left) + '　右 ' + min(s.right),
      '両手の遠い側の最小 ' + min(s.both) + '　両手GRIP ' + s.grips + '/' + s.count,
      '可視率 左・右・両手 ' + Object.values(s.visible).map(v => Math.round(v * 100) + '%').join(' / '));
    if (d.id) {
      lines.push((d.code ?? 'OK') + '　' + d.condition);
      const first = d.frames.find(r => grip(r));
      if (first) lines.push('両手GRIP ' + Math.round(first.offset) + ' ms　遅延 ' + Math.round(first.lag) + ' ms');
    }
    if (detailed) {
      lines.push('着地比ms ｜ 左・右 ｜ 距離（肩幅）左・右 ｜ 遅延ms');
      for (const r of d.frames.filter(r => r.inWindow)) {
        lines.push([Math.round(r.offset), r.left + '/' + r.right,
          fixed(r.leftWidth) + '/' + fixed(r.rightWidth), Math.round(r.lag)].join(' ｜ '));
      }
    }
    return lines.join('\n');
  }

  function overlay() { return describe(active ?? history.at(-1)); }
  return { begin, capture, finish, describe, overlay, history,
    cancel() { if (!active?.id) active = null; } };
})() : null;

const toss = (() => {
  const wristHistory = [];
  let gripFrames, openFrames, rightSeenAt, lift;
  function clearLift() {
    wristHistory.length = 0;
    lift = 0;
    gripFrames = openFrames = 0;
    armed = false;
  }
  function resetRelease() {
    clearLift();
    rightSeenAt = -Infinity;
  }
  let results;
  let lastHands, shoulder, returnGain, phase, sample, armed, nextRelease, flight, caught, returnMs;
  function reset() {
    catchTrace?.cancel();
    results = [];
    resetRelease();
    phase = 'READY';
    sample = flight = null;
    lastHands = {};
    shoulder = null;
    returnGain = null;
    armed = caught = false;
    nextRelease = returnMs = 0;
  }
  reset();

  function launch(now, speed, forced = false) {
    // 描画中の姿勢から出発。タブ原点とポール中心とのずれを回転中も維持する。
    const angle = flagGroup.rotation.z;
    const scale = flagGroup.scale.x;
    const offset = BASE_POLE_LENGTH * (0.5 - TAB_GRIP_FRACTION) * scale;
    const h = VIEW_HEIGHT * TOSS.height;
    const gravity = 8 * h / (TOSS.airSeconds ** 2);
    flight = {
      forced, start: now, angle, scale, offset, gravity,
      speed, samples: 0, missing: 0, estimated: 0, sawHand: false,
      inputLag: 0, recorded: false, hit: null,
      x: flagGroup.position.x - Math.sin(angle) * offset,
      y: flagGroup.position.y + Math.cos(angle) * offset
    };
    phase = 'FLIGHT';
    if (!forced) catchTrace?.begin(now);
    nextRelease = now + TOSS.cooldownMs;
    caught = false;
    resetRelease();
  }

  function flightPose(t) {
    const angle = flight.angle + 2 * Math.PI * TOSS.turns * t / TOSS.airSeconds;
    const rise = 0.5 * flight.gravity * t * (TOSS.airSeconds - t);
    return {
      x: flight.x + Math.sin(angle) * flight.offset,
      y: flight.y + rise - Math.cos(angle) * flight.offset,
      angle, scale: flight.scale
    };
  }

  // 速度は同じ側の連続する実測だけから求める。推定点を履歴に戻さない。
  function handAt(side, hand, time, width) {
    const prev = lastHands[side];
    const dt = prev ? time - prev.time : Infinity;
    if (hand) {
      const { x, y } = hand.gripWorld;
      const point = { x, y, time, closed: hand.closed, estimated: false };
      if (dt > 0 && dt <= TOSS.sampleGapMs) {
        point.vx = (x - prev.x) / dt;
        point.vy = (y - prev.y) / dt;
      }
      lastHands[side] = point;
      return point;
    }
    if (!width || prev?.vx == null || dt < 0 || dt > TOSS_SCORE.predictionMs) return null;
    const speed = Math.hypot(prev.vx, prev.vy);
    const factor = speed ? Math.min(1, TOSS_SCORE.maxSpeed * width / (1000 * speed)) : 1;
    return { x: prev.x + prev.vx * dt * factor, y: prev.y + prev.vy * dt * factor,
      estimated: true, closed: false };
  }

  function measureCatch(time, received, left, right, width) {
    const elapsed = time - flight.start;
    const offset = elapsed - TOSS.airSeconds * 1000;
    if (elapsed < 0 || offset > TOSS.catchWindowMs) return;
    flight.inputLag = THREE.MathUtils.clamp(received - time, 0, TOSS.sampleGapMs);
    // 着地後は手に寄せる前の着地姿勢と比較する。
    const pose = flightPose(Math.min(TOSS.airSeconds, elapsed / 1000));
    // tracker.js の動的スケールは「手の間隔 / 0.66」。右はタブ、左はその下。
    const gap = TAB_GRIP_FRACTION * pose.scale;
    const distance = (p, x, y) => p && width ? Math.hypot(p.x - x, p.y - y) / width : null;
    const l = distance(left, pose.x + Math.sin(pose.angle) * gap, pose.y - Math.cos(pose.angle) * gap);
    const r = distance(right, pose.x, pose.y);
    const nearL = l != null && l <= TOSS_SCORE.radius;
    const nearR = r != null && r <= TOSS_SCORE.radius;
    catchTrace?.capture(time, received, left, right, width, l, r, nearL || nearR);
    if (offset < -TOSS.catchWindowMs) return;
    flight.samples++;
    flight.estimated += Number(!!left?.estimated) + Number(!!right?.estimated);
    if (!left || !right || left.estimated || right.estimated) flight.missing++;
    if ((left && !left.estimated) || (right && !right.estimated)) flight.sawHand = true;
    if (l == null && r == null) return;
    const best = flight.hit;
    const error = Math.min(l ?? Infinity, r ?? Infinity);
    // 同距離なら着地予定に近い観測を優先。握りでフレームを選び直さない。
    if (best && (error > best.positionError ||
        (error === best.positionError && Math.abs(offset) >= Math.abs(best.timeErrorMs)))) return;
    const closest = l != null && (r == null || l <= r) ? left : right;
    const delta = left && right ? Math.atan2(left.y - right.y, left.x - right.x) + Math.PI / 2 - pose.angle : null;
    flight.hit = {
      timeErrorMs: offset, positionError: error,
      angleErrorDeg: delta == null ? null : Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) * 180 / Math.PI,
      pair: nearL && nearR && !left.estimated && !right.estimated,
      gripped: Boolean((nearL && left.closed) || (nearR && right.closed)),
      side: closest === left ? '左' : '右', estimated: closest.estimated
    };
  }

  function inspectHands(time, received, left, right, shoulderWidth, poseTime) {
    if (shoulderWidth) shoulder = { width: shoulderWidth, time: poseTime };
    const width = shoulder && received - shoulder.time <= TOSS_SCORE.shoulderHoldMs ? shoulder.width : null;
    if (phase === 'READY') checkRelease(received, right);
    const l = handAt('left', left, time, width);
    const r = handAt('right', right, time, width);
    if ((phase === 'FLIGHT' || phase === 'CATCH') && !flight.recorded && !flight.forced)
      measureCatch(time, received, l, r, width);
  }

  function recordToss() {
    flight.recorded = true;
    const hit = flight.sawHand ? flight.hit : null;
    const grade = scoreToss(hit);
    caught = grade.caught === true;
    const result = {
      ...grade, timeErrorMs: hit?.timeErrorMs ?? null, positionError: hit?.positionError ?? null,
      angleErrorDeg: hit?.angleErrorDeg ?? null, releaseSpeed: flight.speed,
      estimated: hit?.estimated, side: hit?.side, pair: hit?.pair, gripped: hit?.gripped,
      missingRatio: flight.samples ? flight.missing / flight.samples : 1,
      estimatedRatio: flight.samples ? flight.estimated / (2 * flight.samples) : 0,
      missingShoulders: !hit && flight.sawHand
    };
    results.push(result);
    tossHistory.push(result.caught);
    if (tossHistory.length > TOSS_SCORE.historySize) tossHistory.shift();
    catchTrace?.finish(result);
  }

  // 右手の実測だけで判定。キャッチ中の握りや見失いをリリースに使わない。
  function checkRelease(now, right) {
    if (now - rightSeenAt > TOSS.gestureGapMs) resetRelease();
    if (!right || !Number.isFinite(right.wristY)) {
      resetRelease();
      return;
    }
    rightSeenAt = now;
    if (!isPracticePlaying || now < nextRelease) return clearLift();

    // 握ったまま上がった高さを測る。開いた時にも高さを確認し、
    // 1フレームだけ上に跳ねた検出では飛ばさない。
    if (right.closed) {
      openFrames = 0;
      gripFrames = Math.min(gripFrames + 1, TOSS.gripFrames);
      wristHistory.push({ time: now, y: right.wristY });
      while (now - wristHistory[0].time > TOSS.liftWindowMs) wristHistory.shift();
      const base = wristHistory.reduce((max, point) => Math.max(max, point.y), right.wristY);
      lift = base - right.wristY;
      armed = gripFrames >= TOSS.gripFrames && lift >= TOSS.minLift;
      return;
    }

    // 握ったまま振り上げた直後の開きだけを受け付ける。
    if (!armed || !flagGroup?.visible) return clearLift();
    const last = wristHistory[wristHistory.length - 1];
    if (last.y + lift - right.wristY < TOSS.minLift || now - last.time > TOSS.gestureGapMs)
      return clearLift();
    if (++openFrames < TOSS.openFrames) return;
    const speed = sample && now - sample.time <= TOSS.sampleGapMs ? sample.speed : 0;
    launch(now, speed ?? 0);
  }

  // 両手の動きは追従と結果表示用。上昇量や角度は発射条件にしない。
  function observe(now, left, right, scale) {
    if (!left || !right) {
      sample = null;
      return;
    }
    const y = (left.y + right.y) / (2 * VIEW_HEIGHT);
    const dt = sample ? now - sample.time : Infinity;
    const speed = dt > 0 && dt <= TOSS.sampleGapMs ? (y - sample.y) * 1000 / dt : null;
    sample = { time: now, y, scale, speed };
  }

  function frame(now, dt) {
    returnGain = null;
    if (phase === 'FLIGHT') {
      const t = (now - flight.start) / 1000;
      const end = t >= TOSS.airSeconds - 1e-9;
      return { ...flightPose(end ? TOSS.airSeconds : t), end };
    }
    if (phase === 'CATCH' && !flight.forced && !flight.recorded) {
      const landing = flight.start + TOSS.airSeconds * 1000;
      // 推論中の入力が届くまで待つ。採点対象の入力時刻の範囲は広げない。
      const deadline = landing + TOSS.catchWindowMs + flight.inputLag;
      if (now <= deadline) {
        returnGain = 0;
        return null;
      }
      recordToss();
    }
    if (phase === 'CATCH' && (flight.forced || (lastHands.right && now - lastHands.right.time <= TOSS.gestureGapMs))) {
      // 左手が一時的に隠れていても、右手が戻れば次の投へ進める。
      const duration = caught ? TOSS.catchMs : TOSS.missMs;
      const smooth = u => u * u * (3 - 2 * u);
      const before = smooth(returnMs / duration);
      returnMs = Math.min(duration, returnMs + dt * 1000);
      returnGain = (smooth(returnMs / duration) - before) / Math.max(Number.EPSILON, 1 - before);
      if (returnMs >= duration - 1e-6) {
        phase = 'READY';
        returnMs = 0;
        resetRelease();
      }
    }
    return null;
  }

  // 最終姿勢を描画に渡してから通常の手の追従に戻す。
  function land() {
    phase = 'CATCH';
    returnMs = 0;
  }

  function hint() {
    if (phase === 'FLIGHT') return '落ちてくるグリップに手を合わせましょう。両手や握りで加点！';
    if (phase === 'CATCH' && !flight.recorded && !caught && !flight.forced) return '片手でもOK。グリップに手を合わせましょう。';
    if (phase === 'CATCH') return caught ? 'キャッチ成功！' : '両手を映して構えに戻りましょう。';
    if (!isPracticePlaying) return TOSS_HINT;
    if (!flagGroup?.visible) return '両手を画面に映して旗を表示してください。';
    const turn = (results.length + 1) + ' / ' + TOSS.attempts + ' 投目　';
    if (performance.now() - rightSeenAt > TOSS.gestureGapMs) return turn + '右手を画面に映してください。';
    if (armed) return turn + '今、右手を開いてください！';
    return turn + (gripFrames >= TOSS.gripFrames ? '握ったまま右手を少し上げてください。' : '右手を握ってください。');
  }
  function forceRelease(now) {
    if (!TOSS_DEBUG || !isTossPracticeMode || phase !== 'READY' || !flagGroup) return;
    if (!flagGroup.visible) {
      flagGroup.position.set(0, 0, 0);
      flagGroup.rotation.z = -Math.PI / 4;
      flagGroup.visible = true;
    }
    launch(now, 0, true);
  }

  function diagnostics(now) {
    const fresh = now - rightSeenAt <= TOSS.gestureGapMs;
    return [
      phase + (flight?.forced && phase !== 'READY' ? '（Space試投）' : '') + '　練習 ' + isPracticePlaying,
      '右手 ' + (!fresh ? '未検出' : lastHands.right?.closed ? 'GRIP' : 'OPEN') +
        '　発射準備 ' + (fresh && armed),
      '握り ' + gripFrames + '/' + TOSS.gripFrames + '　開き ' + openFrames + '/' + TOSS.openFrames,
      '右手首の上昇 ' + (100 * lift).toFixed(1) + ' / ' + (100 * TOSS.minLift) + '%',
      '不応期残り ' + Math.max(0, Math.ceil(nextRelease - now)) + ' ms',
      phase === 'READY' ? hint() : '',
      flight?.hit ? '最接近 ' + flight.hit.positionError.toFixed(2) + '肩幅 ' + Math.round(flight.hit.timeErrorMs) + 'ms ' + (flight.hit.estimated ? '推定' : '実測') : '',
      catchTrace?.overlay(now),
      'Space で強制リリース（採点外）'
    ].filter(Boolean).join('\n');
  }
  return { inspectHands, reset, observe, frame, land, hint, forceRelease, diagnostics,
    get complete() {
      // 最終投で手が戻ってこなくても結果を待たせない。
      return results.length >= TOSS.attempts && (phase === 'READY' ||
        performance.now() - flight.start >= TOSS.airSeconds * 1000 + TOSS.catchWindowMs + flight.inputLag + TOSS.missMs);
    },
    get results() { return results.slice(); },
    get phase() { return phase; },
    get scale() { return sample?.scale; },
    get returnGain() { return returnGain; }
  };
})();

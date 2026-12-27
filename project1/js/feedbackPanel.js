/**
 * FeedbackPanel
 * 練習結果を「よかったところ → 旗の動き → 次はこうしよう！」の
 * 流れで、初心者がワクワクできる雰囲気で伝える。
 */


class FeedbackPanel {
  constructor() {
    this.panel        = null;
    this.isVisible    = false;
    this._lastSession = null;

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this._build());
    } else {
      this._build();
    }
  }

  /* ══════════════════════════════
     パネル構築
  ══════════════════════════════ */
  _build() {
    document.getElementById('fp-history-btn')
      ?.addEventListener('click', () => this.reopen());

    const el = document.createElement('div');
    el.id = 'fp-panel';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '練習結果フィードバック');
    el.innerHTML = `
      <div class="fp-drag-bar" aria-hidden="true"></div>
      <div class="fp-header">
        <div class="fp-header-left">
          <div class="fp-header-icon" aria-hidden="true">🎯</div>
          <div>
            <h3 class="fp-header-title">練習お疲れ様！</h3>
            <p class="fp-header-sub">どんな動きをしたか振り返ってみよう</p>
          </div>
        </div>
        <button class="fp-btn-icon" id="fp-close" aria-label="閉じる">✕</button>
      </div>
      <div class="fp-scroll" id="fp-scroll">
        <div id="fp-content"></div>
      </div>`;
    document.body.appendChild(el);
    this.panel = el;
    document.getElementById('fp-close').addEventListener('click', () => this.hide());
  }

  /* ══════════════════════════════
     表示 / 非表示
  ══════════════════════════════ */
  show(session) {
    if (!this.panel || !session) return;
    this._lastSession = session;
    this._render(session);
    this.panel.classList.add('fp-visible');
    this.isVisible = true;
    this._updateHistoryBtn(true);
  }
  hide()   { this.panel?.classList.remove('fp-visible'); this.isVisible = false; }
  reopen() { if (this._lastSession) this.show(this._lastSession); }
  _updateHistoryBtn(show) {
    const btn = document.getElementById('fp-history-btn');
    if (btn) btn.style.display = show ? 'flex' : 'none';
  }

  /* ══════════════════════════════
     分析
  ══════════════════════════════ */

  _analyzeBeat(beat) {
    const frames   = beat.frames || [];
    const detected = frames.filter(f => f.flagDetected && f.flagAngle !== null);
    const detRate  = frames.length > 0 ? detected.length / frames.length : 0;
    const tail     = detected.slice(-10);

    // 180°反転を許す基礎編では、軸の向きをそろえてから平均する。
    const anchor = tail.at(-1)?.flagAngle;
    const angles = tail.map(f => f.flagAngle + 180 * Math.round((anchor - f.flagAngle) / 180));
    const finalAngle = angles.length ? angles.reduce((sum, v) => sum + v, 0) / angles.length : null;
    const angleDiff = finalAngle === null ? null : this._axisError(finalAngle - beat.targetAngle);
    const stability = angles.length < 3 ? null : Math.sqrt(
      angles.reduce((sum, v) => sum + (v - finalAngle) ** 2, 0) / angles.length
    );
    const handRate = beat.handSamples ? beat.bothHandsSamples / beat.handSamples : null;
    const judgement = beat.judgement || (detected.length ? 'MISS' : '計測不可');
    return { finalAngle, angleDiff, stability, detRate, handRate, judgement };
  }

  _axisError(degrees) {
    return Number.isFinite(degrees) ? Math.abs(degrees - 180 * Math.round(degrees / 180)) : null;
  }

  _analyzeCause(beat) {
    const idealY = { 1:0.37, 2:0.60, 3:0.22, 4:0.42 };
    const frames  = beat.frames || [];
    const tail    = frames.slice(-8);

    const wf = tail.filter(f => f.rightWrist);
    const avgWristY = wf.length
      ? wf.reduce((s, f) => s + f.rightWrist.y, 0) / wf.length : null;

    const ideal = idealY[beat.beatNum];
    let wristStatus = 'unknown', wristDeltaY = null;
    if (avgWristY !== null && ideal !== undefined) {
      wristDeltaY = avgWristY - ideal;
      wristStatus = Math.abs(wristDeltaY) < 0.08 ? 'ok'
                  : wristDeltaY > 0 ? 'low' : 'high';
    }

    const af = tail.filter(f => f.armAngle !== null);
    const finalArm = af.length
      ? af.reduce((s, f) => s + f.armAngle, 0) / af.length : null;

    const lf = frames.filter(f => f.flagDetected && f.flagAngle !== null).slice(-8);
    const finalFlag = lf.length
      ? lf.reduce((s, f) => s + f.flagAngle, 0) / lf.length : null;

    let linkage = 'unknown', armFlagGap = null;
    if (finalArm !== null && finalFlag !== null) {
      armFlagGap = this._adist(finalArm, finalFlag);
      linkage    = armFlagGap < 20 ? 'good' : 'loose';
    }

    const armFrames = frames.filter(f => f.armAngle !== null);
    let avgSpeed = null;
    if (armFrames.length >= 4) {
      let total = 0, n = 0;
      for (let i = 1; i < armFrames.length; i++) {
        const dt = (armFrames[i].t - armFrames[i-1].t) / 1000;
        const da = this._adist(armFrames[i].armAngle, armFrames[i-1].armAngle);
        if (dt > 0) { total += da / dt; n++; }
      }
      avgSpeed = n > 0 ? total / n : null;
    }

    return { avgWristY, wristStatus, wristDeltaY, finalArm, finalFlag, armFlagGap, linkage, avgSpeed };
  }

  _adist(a, b) { let d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }

  /* ══════════════════════════════
     テキスト生成
  ══════════════════════════════ */

  /** よかったところ（必ず1つ以上） */
  _goodPoints(beat, an, cause) {
    const pts = [];

    if (an.detRate < 0.4) {
      pts.push('練習に挑戦してくれてありがとう！');
      return pts;
    }

    // 判定系
    if (an.judgement === 'PERFECT') pts.push('角度ピタッ！完璧なポジション！🎉');
    else if (an.judgement === 'GREAT') pts.push('惜しい！目標にかなり近づけてる！');
    else if (an.angleDiff !== null && an.angleDiff < 35) pts.push('向きはだいぶ合ってきてる！');

    // 安定性
    if (an.stability !== null && an.stability < 5) pts.push('旗がピタッと止まれてた！✨');

    // グリップ連動
    if (cause.linkage === 'good') pts.push('腕の動きが旗にしっかり伝わってた！');

    // スピード
    if (cause.avgSpeed !== null && cause.avgSpeed < 90) pts.push('落ち着いたスピードで動けてた！');

    // 手首位置
    if (cause.wristStatus === 'ok') pts.push('右手の高さがちょうど良かった！');

    // 旗が映ってた
    if (an.detRate > 0.8) pts.push('旗がしっかりカメラに映ってた！');

    // どれもなければ
    if (!pts.length) pts.push('今日練習できたこと自体がすごい！続けることが上達への近道！');

    return pts.slice(0, 2);
  }

  /** 次はこうしよう（カジュアルなアドバイス） */
  _nextAdvice(beat, an, cause) {
    if (an.detRate < 0.4) {
      return '旗全体がカメラに入るよう位置を調整して、両手でしっかりポールを握ってからもう一度トライ！💪';
    }

    if (an.judgement === 'PERFECT') {
      return ['この感覚、体に刻み込もう！次のカウントでも同じ精度を出してみて！🌟',
              'もう一度やっても同じようにできたら、本当に身についた証拠！✨'][beat.beatNum % 2];
    }

    // グリップが弱い
    if (cause.linkage === 'loose') {
      return 'ポールをもっとしっかり握ってみよう！腕を動かしたとき旗もすぐついてくるくらいのグリップが理想。旗が腕の延長みたいに動くと超キレイに見えるよ！';
    }

    // 安定性問題
    if (an.stability !== null && an.stability > 10) {
      return '旗がゴールの角度でブレてる！止まる瞬間に「ピタッ」と置くイメージで。カラーガードは止まる瞬間が一番目立つから、ここが決まると超カッコいいよ✨';
    }

    // 手首の位置が原因
    if (cause.wristStatus !== 'ok' && cause.wristStatus !== 'unknown') {
      const fixes = {
        1: { low:  '右手を少し上げて、ポールを体の正面でまっすぐ立ててみよう！垂直ってかっこいいよ！',
             high: '右手を少し下げて、ポールをもっと垂直に立ててみよう！' },
        2: { high: '右手を腰のあたりまでグッと下げてみよう！右斜め下45°は「右手が低め」がポイント！',
             low:  '右手をもう少し上げてみよう。下げすぎると角度が合わなくなっちゃう！' },
        3: { low:  '右手を肩より高くグッと上げてみよう！左斜め下45°は「右手が高め」がポイント！',
             high: '右手がまだ高すぎるかも。もう少し下げてみよう！' },
        4: { low:  '右手を上げて、両手の高さをそろえよう！床と平行になるイメージで。水平はキレイに決まると圧巻！',
             high: '右手を少し下げて、両手の高さをそろえよう！' }
      };
      const f = fixes[beat.beatNum];
      if (f && f[cause.wristStatus]) return f[cause.wristStatus];
    }

    // 角度のズレが残ってる
    if (an.angleDiff !== null && an.angleDiff > 15) {
      let diff = (an.finalAngle ?? 0) - beat.targetAngle;
      while (diff >  180) diff -= 360;
      while (diff < -180) diff += 360;
      const tips = {
        1: { pos: 'ポールが少し右に傾いてる。鏡を見ながら垂直を確認してみよう！',
             neg: 'ポールが少し左に傾いてる。正面から見てまっすぐになるよう意識してみて！' },
        2: { pos: '旗が目標より上を向いてる。右手をもう少し下げるとピタッと合うよ！',
             neg: '旗が目標より下を向いてる。右手を少し上げてみよう！' },
        3: { pos: '旗が目標より上を向いてる。右手をさらに高く上げてみて！',
             neg: '旗が目標より下を向いてる。右手をもっと上げよう！肩より高い位置がポイント！' },
        4: { pos: '旗が少し上向き。両手の高さをそろえると水平になるよ！',
             neg: '旗が少し下向き。右手を少し上げて水平にしよう！' }
      };
      const t = tips[beat.beatNum];
      if (t) return diff > 0 ? t.pos : t.neg;
    }

    return 'もう少しで完璧！ゆっくりした動きで角度を確認しながら練習してみよう。きっとすぐ上達するよ！💪';
  }

  /** 全体まとめ */
  _overallFeedback(beats, analyses) {
    if (!beats.length)
      return { emoji: '📊', title: 'データなし', text: '次回は練習を最後まで実施してみよう！', tips: [] };

    const sc = { PERFECT:0, GREAT:0, GOOD:0, MISS:0 };
    beats.forEach(b => sc[b.judgement || 'MISS']++);
    const total = beats.length;

    const lowDet = analyses.filter(a => a.detRate < 0.5).length > total * 0.5;
    if (lowDet) {
      return {
        emoji: '📷',
        title: 'まず旗を映してみよう！',
        text:  '旗がカメラに認識されていない時間が多かったみたい。セッティングを確認してみよう。',
        tips:  ['カメラから 1.5〜2m 離れて、全身が映るようにしよう',
                '両手でポールをしっかり握って、旗全体をカメラに向けて',
                '明るい場所で練習すると認識精度がぐっと上がるよ！']
      };
    }

    if (sc.PERFECT / total >= 0.75) {
      return {
        emoji: '🏆',
        title: `${sc.PERFECT}回もPERFECT！最高！`,
        text:  'すごい！角度もグリップも完璧に近い。この感覚を体に染み込ませよう！',
        tips:  ['テンポを上げて同じ精度で挑戦してみよう',
                '4カウントをつなげてルーティン風に流してみるのも楽しいよ！']
      };
    }
    if (sc.PERFECT / total >= 0.5) {
      return {
        emoji: '⭐',
        title: 'いい感じ！確実に上達してる！',
        text:  `${total}回中${sc.PERFECT}回PERFECTを達成！続けるほど体が覚えていくよ。`,
        tips:  ['難しかったカウントを重点的に繰り返してみよう',
                '止まる瞬間の「ピタッ」を意識するとさらにキレイになるよ✨']
      };
    }

    const penalty = { PERFECT:0, GREAT:1, GOOD:2, MISS:3 };
    let worstIdx = 0, worstP = -1;
    analyses.forEach((a, i) => {
      const p = penalty[a.judgement] || 0;
      if (p > worstP) { worstP = p; worstIdx = i; }
    });
    const wb = beats[worstIdx];
    const ctips = {
      1: '垂直：ポールを体の正面で持ち、目線をポール上端に合わせると安定するよ！',
      2: '右下45°：右肘を軽く曲げて、右手を腰の高さに下げるイメージ。',
      3: '左下45°：右手を肩より高くグッと上げて、左手は低めに保てるとバランスが取れるよ！',
      4: '水平：両ひじを張り出して、床と平行になるよう意識してみよう。'
    };
    return {
      emoji: '💪',
      title: `${total}カウント、お疲れ様！`,
      text:  wb ? `カウント${wb.beatNum}（${wb.targetName || ''}）が少し難しそうだったかな。ここを重点練習してみよう！` : 'みんな均等に練習できてたよ！',
      tips:  [
        wb ? ctips[wb.beatNum] || '' : '',
        'ゆっくりなテンポで「正確さ」を体に覚えさせてから、少しずつ速くしていこう！'
      ].filter(Boolean)
    };
  }

  /* ══════════════════════════════
     レンダリング
  ══════════════════════════════ */

  _tossFeedback(t) {
    if (t.caught === null) {
      return t.missingShoulders
        ? { reason: '手は見えていましたが、肩幅が測れず、グリップまでの距離を判定できませんでした。',
            next: '少し後ろに下がって、左右の肩が画面に入る位置で構えよう。' }
        : { reason: '着地前後に手の位置を確認できず、キャッチを判定できませんでした。',
            next: 'キャッチのときに手が体に隠れないよう、両手を少し前に出そう。' };
    }

    const c = TOSS_SCORE;
    const hand = (t.side || '') + '手' + (t.estimated ? '（推定）' : '');
    const gap = '肩幅の約' + Math.round(t.positionError * 100) + '％';
    const early = t.timeErrorMs < 0;
    const timing = Math.round(Math.abs(t.timeErrorMs)) + ' ms' + (early ? '早く' : '遅く');
    const adjustTime = early
      ? '手を先に引かず、旗が戻るまでキャッチの位置で待とう。'
      : '旗が頂点を過ぎたら、少し早めに受ける位置へ手を出そう。';
    const aim = '落ちてくるポールの握る位置を目で追い、そこに手のひらの中心を合わせよう。';
    const close = 'ポールが手のひらに重なる瞬間に、指を閉じて握ろう。';

    if (!t.caught) {
      if (t.code === 'TOO_EARLY' || t.code === 'TOO_LATE') {
        return { reason: hand + 'がグリップに最も近づいたのが着地予定より' + timing + '、タイミングの点が足りませんでした。', next: adjustTime };
      }
      if (t.code === 'NOT_GRIPPED') {
        return { reason: '手はグリップの近くまで届きました。握りが検出されていれば、成功点に届いていました。', next: close };
      }
      return { reason: '最も近いときでも' + hand + 'とグリップの間に' + gap + 'のずれがあり、距離の点が足りませんでした。', next: aim };
    }

    const reason = hand + 'がグリップまで' + gap + 'の距離に入り、キャッチ成功！'
      + (t.pair && t.gripped ? '両手の位置と握りも加点されました。'
        : t.pair ? '両手の位置も加点されました。' : t.gripped ? '握りも加点されました。' : '');
    // 実際の配点に沿って、最も伸ばせる項目を一つだけ伝える。
    const options = [
      [c.distance * t.positionError / c.radius, aim],
      [c.timing * Math.abs(t.timeErrorMs) / TOSS.catchWindowMs, adjustTime],
      [t.gripped ? 0 : c.grip, close],
      [t.pair ? 0 : c.pair, 'もう片方の手も同時にポールの握る位置へ合わせよう。']
    ];
    const best = options.reduce((a, b) => a[0] >= b[0] ? a : b);
    const next = t.estimated ? '手の位置は推定です。次は手が体に隠れない位置で受けてみよう。'
      : t.score === 100 ? '今の両手の位置と握るタイミングを、もう一度再現しよう！' : best[1];
    return { reason, next };
  }

  _htmlTossResults(tosses) {
    const metrics = tosses.map(t => ({
      judgement: t.caught === null ? '計測不可' : t.judgement,
      angleDiff: this._axisError(t.angleErrorDeg),
      handRate: Number.isFinite(t.missingRatio) ? 1 - t.missingRatio : null
    }));
    const recent = tossHistory.filter(v => v !== null);
    const rate = recent.length ? (100 * recent.filter(Boolean).length / recent.length).toFixed(0) + '%' : '—';
    const cards = tosses.map((t, i) => {
      const j = t.caught === null ? 'unknown' : t.judgement.toLowerCase();
      const status = t.caught === null ? (t.missingShoulders ? '肩幅を取得できません' : '手の検出不足') : t.caught ? 'キャッチ成功' : 'キャッチ失敗';
      const ms = Math.round(t.timeErrorMs);
      const time = t.timeErrorMs === null ? '—' : ms === 0 ? '0 ms（ぴったり）'
        : Math.abs(ms) + ' ms ' + (ms < 0 ? '早い' : '遅い');
      const distance = t.positionError === null ? '—' : t.positionError.toFixed(3) + ' 肩幅';
      const { reason, next } = this._tossFeedback(t);
      const points = t.score === null ? '' : ` · ${t.score}点`;
      return `
        <div class="fp-beat-card fp-j-${j}">
          <div class="fp-beat-head">
            <span class="fp-beat-label">${i + 1}投目</span>
            <span class="fp-badge ${t.caught === null ? 'fp-overall-text' : 'fp-badge-' + j}">${t.judgement}</span>
          </div>
          ${this._htmlMetrics(metrics[i])}
          <p class="fp-overall-title">${status}${points}</p>
          ${TOSS_DEBUG && t.trace ? `<pre class="fp-overall-text" id="catch-log-${t.trace.id}" style="white-space:pre-wrap;overflow-wrap:anywhere">${catchTrace.describe(t.trace, true)}</pre>` : ''}
          <p class="fp-overall-text">最接近の時刻　${time}</p>
          <p class="fp-overall-text">グリップまでの距離　${distance}</p>
          <p class="fp-overall-text">振り上げ　${t.releaseSpeed.toFixed(2)} 画面高/秒</p>
          ${t.side ? `<p class="fp-overall-text">最接近　${t.side}手（${t.estimated ? '推定' : '実測'}）</p>
          <p class="fp-overall-text">加点　${[t.gripped && '握り', t.pair && '両手'].filter(Boolean).join('・') || 'なし'}</p>` : ''}
          <p class="fp-overall-text">推定割合　${(t.estimatedRatio * 100).toFixed(1)}%</p>
          <div class="fp-good-block">
            <p class="fp-good-title">${t.caught ? '✨ よかった！' : t.caught === null ? '計測できなかった理由' : '判定の理由'}</p>
            <p class="fp-good-item">${reason}</p>
            ${t.code ? `<p class="fp-beat-feedback">理由コード　${t.code}</p>` : ''}
          </div>
          <div class="fp-next-block">
            <p class="fp-next-title">💡 次はこうしよう！</p>
            <p class="fp-next-text">${next}</p>
          </div>
        </div>`;
    }).join('');
    return `
      ${this._htmlHero('シングルトス', metrics)}
      <p class="fp-overall-text">直近${tossHistory.length}投の成功率　${rate}（計測できた${recent.length}投中${recent.filter(Boolean).length}投）</p>
      <p class="fp-section-label">投ごとのふりかえり</p>
      <div class="fp-beats-grid">${cards}</div>
      ${TOSS_DEBUG ? `<details class="fp-overall-text"><summary>直近${catchTrace.history.length}投の判定ログ</summary>
        <button type="button" id="fp-save-catch-log" class="fp-action-btn fp-action-secondary">判定ログを保存（JSON）</button>
        ${catchTrace.history.map(d => `<pre id="catch-history-${d.id}" style="white-space:pre-wrap;overflow-wrap:anywhere">#${d.id} ${catchTrace.describe(d, true)}</pre>`).join('')}
      </details>` : ''}
      <p class="fp-beat-feedback">着地前後${TOSS.catchWindowMs}msで最もグリップに近づいた時刻を表示します。推定割合は左右の手の全観測枠のうち、速度で補った割合です。角度は最接近時の両手を結ぶ線とポールのずれで、採点には含みません。</p>`;
  }

  _render(session) {
    const content = document.getElementById('fp-content');
    if (!content) return;
    const scroll = document.getElementById('fp-scroll');
    if (scroll) scroll.scrollTop = 0;
    content.innerHTML = (session.tosses ? this._htmlTossResults(session.tosses) : this._htmlBeatResults(session)) + `
      <div class="fp-actions">
        <button class="fp-action-btn fp-action-primary" id="fp-retry">もう一度やってみる！</button>
        <button class="fp-action-btn fp-action-secondary" id="fp-close2">閉じる</button>
      </div>`;
    if (TOSS_DEBUG && session.tosses) {
      document.getElementById('fp-save-catch-log')?.addEventListener('click', () => {
        const data = JSON.stringify(catchTrace.history, (k, v) => k === 'landingPose' ? undefined : v, 2);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
        a.download = 'catch-log.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
    }
    document.getElementById('fp-retry')?.addEventListener('click', () => {
      this.hide();
      if (session.tosses && !isTossPracticeMode) updateModeSelectByCategory('toss');
      if (!session.tosses || !isPracticePlaying) document.getElementById('practice-toggle')?.click();
    });
    document.getElementById('fp-close2')?.addEventListener('click', () => this.hide());
  }

  _htmlBeatResults(session) {
    const all  = session.beats || [];

    // ★ beatNum 順にソートして最新の各カウントを取り出す（1→2→3→4）
    const byNum = {};
    all.forEach(b => { byNum[b.beatNum] = b; }); // 後のものが上書き → 最新のものが残る
    const beats = [1,2,3,4].map(n => byNum[n]).filter(Boolean);

    const allAn    = all.map(b => this._analyzeBeat(b));
    const beatAn   = beats.map(b => this._analyzeBeat(b));
    const beatCause = beats.map(b => this._analyzeCause(b));

    const measured = all.filter((_, i) => allAn[i].judgement !== '計測不可');
    const overall = this._overallFeedback(measured, allAn.filter(a => a.judgement !== '計測不可'));

    const html = `
      ${this._htmlHero('基礎編', allAn)}
      <p class="fp-overall-text">角度は各カウントの最後に検出した最大10フレームの平均と目標のずれです。</p>
      <p class="fp-section-label">カウント別のふりかえり${all.length > beats.length ? '（各カウントの最新分）' : ''}</p>
      <div class="fp-beats-grid">
        ${beats.map((b, i) => this._htmlBeatCard(b, beatAn[i], beatCause[i], i)).join('')}
      </div>
      ${this._htmlOverall(overall)}`;

    setTimeout(() => {
      beats.forEach((beat, i) => {
        const c = document.getElementById(`fp-chart-${i}`);
        if (c) this._drawChart(c, beat, beatAn[i]);
      });
    }, 80);

    return html;
  }

  // 共通指標。欠測は0に置き換えず、各指標の平均から除く。
  _htmlMetrics({ angleDiff, handRate }, average = false) {
    const angle = Number.isFinite(angleDiff) ? angleDiff.toFixed(1) + '°' : '—';
    const rate = Number.isFinite(handRate) ? Math.round(handRate * 100) + '%' : '—';
    const prefix = average ? '平均' : '';
    return `<div class="fp-overall-text">
      <span>${prefix}角度のずれ　${angle}</span>　<span>${prefix}両手検出率　${rate}</span>
    </div>`;
  }

  _htmlHero(mode, metrics) {
    const grades = ['PERFECT', 'GREAT', 'GOOD', 'MISS'];
    const counts = grades.map(grade => metrics.filter(m => m.judgement === grade).length);
    const measured = counts.reduce((sum, n) => sum + n, 0);
    const success = measured - counts[3];
    const rate = measured ? Math.round(success * 100 / measured) + '%' : '—';
    const mean = key => {
      const values = metrics.map(m => m[key]).filter(Number.isFinite);
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    };
    return `
      <div class="fp-hero">
        <div class="fp-hero-right">
          <p class="fp-hero-title">${mode}　今回の成功率　${rate}</p>
          <p class="fp-overall-text">GOOD以上 ${success}回 ／ 計測 ${measured}回　計測不可 ${metrics.length - measured}回</p>
          <div class="fp-score-row">
            ${grades.map((grade, i) => `<div class="fp-score-chip ${grade.toLowerCase()}"><span>${counts[i]}</span>${grade}</div>`).join('')}
          </div>
          ${this._htmlMetrics({ angleDiff: mean('angleDiff'), handRate: mean('handRate') }, true)}
        </div>
      </div>`;
  }

  /** ビートカード */
  _htmlBeatCard(beat, an, cause, idx) {
    const j = an.judgement === '計測不可' ? 'unknown' : an.judgement.toLowerCase();
    const color = this._jColor(j);
    const good  = this._goodPoints(beat, an, cause);
    const next  = this._nextAdvice(beat, an, cause);

    // コンパスSVG
    const svgLine = (angle, col) => {
      const r = 13;
      const x = (Math.cos(angle * Math.PI / 180) * r).toFixed(2);
      const y = (-Math.sin(angle * Math.PI / 180) * r).toFixed(2);
      return `<line x1="0" y1="0" x2="${x}" y2="${y}"
                stroke="${col}" stroke-width="2.5" stroke-linecap="round"/>
              <circle cx="${x}" cy="${y}" r="2.5" fill="${col}"/>`;
    };
    const compass = (angle, col, label) => `
      <div class="fp-compass-col">
        <svg viewBox="-18 -18 36 36" width="38" height="38" aria-hidden="true">
          <circle cx="0" cy="0" r="16" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
          ${angle !== null
            ? svgLine(angle, col)
            : `<text y="4" text-anchor="middle" fill="#4a5568" font-size="8">--</text>`}
        </svg>
        <span class="fp-compass-label">${label}</span>
      </div>`;

    // 角度差の一言
    let angleLine = '';
    if (an.finalAngle !== null) {
      const diff = Math.round(an.angleDiff ?? 0);
      if (diff < 8)       angleLine = `<span class="fp-angle-tag fp-j-bg-${j}">ピタッ！ ${Math.round(an.finalAngle)}°</span>`;
      else if (diff < 25) angleLine = `<span class="fp-angle-tag">目標まであと ${diff}°</span>`;
      else                angleLine = `<span class="fp-angle-tag fp-angle-miss">目標より ${diff}° ずれ</span>`;
    }

    return `
      <div class="fp-beat-card fp-j-${j}">

        <!-- ヘッダー -->
        <div class="fp-beat-head">
          <div class="fp-beat-name">
            <span class="fp-beat-num fp-num-${j}">${beat.beatNum}</span>
            <span class="fp-beat-label">${beat.targetName || ''}</span>
          </div>
          <span class="fp-badge fp-badge-${j}">${this._jEmoji(j)} ${an.judgement}</span>
        </div>

        ${this._htmlMetrics(an)}

        <!-- ✨ よかったところ -->
        <div class="fp-good-block">
          <p class="fp-good-title">✨ よかった！</p>
          ${good.map(g => `<p class="fp-good-item">${g}</p>`).join('')}
        </div>

        <!-- 旗の動き（チャート＋コンパス） -->
        <div class="fp-motion-block">
          <p class="fp-motion-title">旗の動き</p>
          <canvas id="fp-chart-${idx}" class="fp-chart"></canvas>
          <div class="fp-chart-legend" aria-hidden="true">
            <span class="fp-leg-item">
              <span class="fp-leg-line" style="background:rgba(251,146,60,0.9)"></span>腕（原因）
            </span>
            <span class="fp-leg-item">
              <span class="fp-leg-line" style="background:${color}"></span>旗（結果）
            </span>
            <span class="fp-leg-item"><span class="fp-leg-line fp-leg-target"></span>目標</span>
          </div>
          <div class="fp-compass-row">
            ${compass(beat.targetAngle, 'rgba(255,255,255,0.45)', '目標')}
            <div class="fp-compass-sep" aria-hidden="true">→</div>
            ${compass(an.finalAngle, color, 'あなた')}
            ${angleLine}
          </div>
        </div>

        <!-- 💡 次はこうしよう -->
        <div class="fp-next-block">
          <p class="fp-next-title">💡 次はこうしよう！</p>
          <p class="fp-next-text">${next}</p>
        </div>

      </div>`;
  }

  _jEmoji(j) {
    return { perfect:'🌟', great:'⭐', good:'👍', miss:'💪' }[j] || '';
  }

  _jColor(j) {
    return { perfect:'#a78bfa', great:'#fbbf24', good:'#34d399', miss:'#f87171' }[j] || '#60a5fa';
  }

  /** 全体まとめブロック */
  _htmlOverall(ov) {
    const tips = ov.tips.map(t => `<div class="fp-tip">${t}</div>`).join('');
    return `
      <div class="fp-overall">
        <p class="fp-overall-title">${ov.emoji} ${ov.title}</p>
        <p class="fp-overall-text">${ov.text}</p>
        ${tips ? `<div class="fp-tips">${tips}</div>` : ''}
      </div>`;
  }

  /* ══════════════════════════════
     チャート描画
     橙太線 = 腕（原因）  色細線 = 旗（結果）  白破線 = 目標
  ══════════════════════════════ */
  _drawChart(canvas, beat, an) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w   = Math.max(canvas.offsetWidth, 60);
    const h   = 52;
    canvas.width  = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, w, h);

    const frames   = beat.frames || [];
    const detected = frames.filter(f => f.flagDetected && f.flagAngle !== null);

    if (!frames.length) {
      ctx.fillStyle = '#4a5568'; ctx.font = '10px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('データなし', w / 2, h / 2);
      return;
    }

    const pad  = { t:5, b:5, l:4, r:4 };
    const cw   = w - pad.l - pad.r;
    const ch   = h - pad.t - pad.b;
    const tmax = frames[frames.length - 1].t || 1;
    const toX  = t => pad.l + (t / tmax) * cw;
    const toY  = a => pad.t + (1 - (a + 180) / 360) * ch;

    // 目標（白破線）
    ctx.beginPath();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    const ty = toY(beat.targetAngle);
    ctx.moveTo(pad.l, ty); ctx.lineTo(w - pad.r, ty);
    ctx.stroke();
    ctx.setLineDash([]);

    // 腕（橙・太 = 原因）
    const armF = frames.filter(f => f.armAngle !== null);
    if (armF.length >= 2) {
      ctx.beginPath();
      armF.forEach((f, i) => {
        const x = toX(f.t), y = toY(f.armAngle);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.strokeStyle = 'rgba(251,146,60,0.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // 旗（判定色・細 = 結果）
    if (detected.length >= 2) {
      ctx.beginPath();
      detected.forEach((f, i) => {
        const x = toX(f.t), y = toY(f.flagAngle);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.strokeStyle = this._jColor(an.judgement.toLowerCase());
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // 判定タイミング縦線
    if (beat.judgement && detected.length) {
      const lf = detected[detected.length - 1];
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1;
      const mx = toX(lf.t);
      ctx.moveTo(mx, pad.t); ctx.lineTo(mx, h - pad.b);
      ctx.stroke();
    }
  }
}

const feedbackPanel = new FeedbackPanel();
window.feedbackPanel = feedbackPanel;

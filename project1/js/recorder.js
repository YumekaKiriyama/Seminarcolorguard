/**
 * MotionRecorder
 * 各ビートごとに手首ランドマーク・旗角度・判定結果を記録する。
 * FeedbackPanel が分析・表示に使用する。
 */
class MotionRecorder {
  constructor() {
    this.currentSession = null;
    this.currentBeat   = null;
    this.isRecording   = false;
    this.lastFrameTime = 0;
    this.frameInterval = 50; // ≈20fps
  }

  /* ── セッション ── */

  startSession(modeName) {
    this.currentSession = {
      id: Date.now(),
      mode: modeName,
      startTime: Date.now(),
      beats: []
    };
    this.isRecording = true;
  }

  endSession() {
    if (!this.currentSession) return null;
    // 記録中の最後のビートを保存
    if (this.currentBeat) {
      this.currentSession.beats.push(this._cloneBeat(this.currentBeat));
      this.currentBeat = null;
    }
    this.isRecording = false;
    const session = this.currentSession;
    this.currentSession = null;
    return session;
  }

  /* ── ビート ── */

  startBeat(beatNum, targetAngle, targetName) {
    if (!this.isRecording) return;
    // 前のビートを確定して保存
    if (this.currentBeat && this.currentSession) {
      this.currentSession.beats.push(this._cloneBeat(this.currentBeat));
    }
    this.currentBeat = {
      beatNum,
      targetAngle,
      targetName,
      startTime: performance.now(),
      handSamples: 0,
      bothHandsSamples: 0,
      frames: [],
      judgement: null
    };
  }

  // 描画フレームで同じ検出を何度も数えないよう、Handsの結果ごとに集計。
  recordHands(bothVisible) {
    if (!this.isRecording || !this.currentBeat) return;
    this.currentBeat.handSamples++;
    if (bothVisible) this.currentBeat.bothHandsSamples++;
  }

  /* ── フレーム ── */

  /**
   * @param {number}  flagAngle    - 旗の現在角度 (度)
   * @param {boolean} flagDetected - 旗が検出・グリップされているか
   * @param {Array}   landmarks    - MediaPipe Pose ランドマーク配列（nullable）
   */
  recordFrame(flagAngle, flagDetected, landmarks) {
    if (!this.isRecording || !this.currentBeat) return;
    const now = performance.now();
    if (now - this.lastFrameTime < this.frameInterval) return;
    this.lastFrameTime = now;

    // 手首・肘の位置を抽出
    let rightWrist = null, leftWrist = null, rightElbow = null;
    if (landmarks && Array.isArray(landmarks)) {
      if (landmarks[16]) rightWrist = { x: landmarks[16].x, y: landmarks[16].y };
      if (landmarks[15]) leftWrist  = { x: landmarks[15].x, y: landmarks[15].y };
      if (landmarks[14]) rightElbow = { x: landmarks[14].x, y: landmarks[14].y };
    }

    // 右肘→右手首ベクトルの角度（度）
    let armAngle = null;
    if (rightWrist && rightElbow) {
      const dx = rightWrist.x - rightElbow.x;
      const dy = -(rightWrist.y - rightElbow.y); // y軸反転（上が正）
      armAngle = Math.atan2(dy, dx) * 180 / Math.PI;
    }

    this.currentBeat.frames.push({
      t: now - this.currentBeat.startTime,
      flagAngle:    flagDetected ? flagAngle : null,
      flagDetected,
      rightWrist,
      leftWrist,
      armAngle
    });
  }

  /* ── 判定 ── */

  recordJudgement(judgement) {
    if (this.currentBeat) this.currentBeat.judgement = judgement;
  }

  /* ── ユーティリティ ── */

  _cloneBeat(beat) {
    return { ...beat, frames: beat.frames.slice() };
  }
}

const motionRecorder = new MotionRecorder();
window.motionRecorder = motionRecorder;

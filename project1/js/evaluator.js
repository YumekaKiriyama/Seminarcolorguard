/**
 * Evaluator - 角度判定・PERFECT演出管理
 * 旗の角度を評価し、判定結果をリッチなエフェクトで表示
 */

// 練習モードデータ（TypeScriptからの変換版）
// 角度の定義：0°=右水平、90°=真上、180°=左水平、-90°=真下
// ポールの向き：右手（タブ）から左手（ボトム）への方向
const PRACTICE_MODES = [
  // 基礎編
  {
    id: 'angle-exercise',
    name: 'Angle Exercise',
    nameJa: '45度アングル練習',
    category: 'basics',
    descriptionJa: 'カウント1-4で垂直→右下45度→左下45度→水平',
    difficulty: 1,
    beats: 4,
    bpm: 20,  // ゆっくり（1カウント3秒、4カウント12秒で1周）
    guideType: 'both',
    sequence: [
      // カウント1：垂直（90°）- 右手が上、左手が下で体の中心に垂直
      { beat: 1, targetAngle: 90, angleNameJa: '垂直', guideText: '1：体の中心で垂直に立てる', holdDuration: 800, transitionType: 'snap' },
      // カウント2：右下45度（-45°）- 右手を下げて右斜め下に傾ける
      { beat: 2, targetAngle: -45, angleNameJa: '右下45度', guideText: '2：右手を下げて右下45度', holdDuration: 800, transitionType: 'snap' },
      // カウント3：左下45度（-135° = 225°）- 右手を上げて左斜め下に傾ける
      { beat: 3, targetAngle: -135, angleNameJa: '左下45度', guideText: '3：右手を上げて左下45度', holdDuration: 800, transitionType: 'snap' },
      // カウント4：水平（0°）- 両手を揃えて水平
      { beat: 4, targetAngle: 0, angleNameJa: '水平', guideText: '4：両手の高さを揃えて水平', holdDuration: 800, transitionType: 'snap' }
    ]
  },
  {
    id: 'vertical-hold',
    name: 'Vertical Hold',
    nameJa: '垂直キープ',
    category: 'basics',
    descriptionJa: '旗を真っ直ぐ垂直に保つ練習',
    difficulty: 1,
    beats: 8,
    bpm: 60,
    guideType: 'overlay',
    sequence: [
      { beat: 1, targetAngle: 90, angleNameJa: '垂直', holdDuration: 7000, transitionType: 'smooth' }
    ]
  },
  // スピン編
  {
    id: 'thumb-grip',
    name: 'Thumb Grip Spin',
    nameJa: '片手サムグリップ',
    category: 'spins',
    descriptionJa: '親指を支点にした片手スピン',
    difficulty: 2,
    beats: 8,
    bpm: 80,
    guideType: 'avatar',
    sequence: []
  },
  {
    id: 'single-spin',
    name: 'Single Spin',
    nameJa: '両手シングルスピン',
    category: 'spins',
    descriptionJa: '両手を使ったシングルスピン',
    difficulty: 2,
    beats: 8,
    bpm: 80,
    guideType: 'avatar',
    sequence: []
  },
  {
    id: 'single-toss',
    name: 'Single Toss',
    nameJa: 'シングルトス',
    category: 'toss',
    descriptionJa: '両手でシングルトスの構えを練習します。',
    sequence: []
  }
];

const PRACTICE_CATEGORIES = {
  basics: { name: 'Basics', nameJa: '基礎編', icon: '📐' },
  spins: { name: 'Spins', nameJa: 'スピン編', icon: '🔄' },
  toss: { name: 'Tosses', nameJa: 'トス編', icon: '🚀' },
  combinations: { name: 'Combinations', nameJa: 'コンビネーション', icon: '⭐' }
};

/**
 * Evaluator Class
 */
class Evaluator {
  constructor() {
    // 判定設定（甘めに）
    this.config = {
      perfectRange: 25,      // ±25度でPERFECT（甘く）
      greatRange: 45,        // ±45度でGREAT
      goodRange: 65,         // ±65度でGOOD
      maxAngularVelocity: 1.2  // rad/s（動いてても判定しやすく）
    };
    
    // 状態
    this.currentMode = null;
    this.currentBeat = 0;
    this.isPlaying = false;
    this.beatTimer = null;
    this.lastJudgement = null;
    this.judgedThisBeat = false;
    this.score = { perfect: 0, great: 0, good: 0, miss: 0 };
    
    // 角度追跡
    this.previousAngle = 0;
    this.angularVelocity = 0;
    this.lastUpdateTime = 0;
    
    // コールバック
    this.onBeatChangeCallbacks = [];
    this.onJudgementCallbacks = [];
    this.onModeChangeCallbacks = [];
    
    // DOM要素
    this.judgementElement = null;
    this.targetGuideElement = null;
    this.scoreElement = null;
    
    this.createUI();
  }
  
  /**
   * UIエレメントを作成
   */
  createUI() {
    this.judgementElement = document.createElement('div');
    this.judgementElement.id = 'judgement-display';
    this.judgementElement.className = 'judgement-display';
    document.body.appendChild(this.judgementElement);
    
    this.targetGuideElement = document.createElement('div');
    this.targetGuideElement.id = 'target-guide';
    this.targetGuideElement.className = 'target-guide';
    this.targetGuideElement.innerHTML = `
      <div class="target-line"></div>
      <div class="target-label"></div>
      <div class="current-angle-display"></div>
    `;
    document.body.appendChild(this.targetGuideElement);
    
    this.scoreElement = document.createElement('div');
    this.scoreElement.id = 'practice-score';
    this.scoreElement.className = 'practice-score';
    document.body.appendChild(this.scoreElement);
    
    this.updateScoreDisplay();
  }
  
  /**
   * モードを選択
   */
  selectMode(modeId) {
    this.stop(false);
    clearTimeout(this.feedbackTimer);
    clearTimeout(this.perfectTimer);
    clearTimeout(this.judgementTimer);
    this.targetGuideElement.classList.remove('perfect');
    this.judgementElement.classList.remove('show');
    this.judgedThisBeat = false;
    this.lastJudgement = null;
    this.previousAngle = this.angularVelocity = this.lastUpdateTime = 0;
    
    const mode = PRACTICE_MODES.find(m => m.id === modeId);
    if (!mode) {
      console.warn('Mode not found:', modeId);
      return false;
    }
    
    this.currentMode = mode;
    this.resetScore();
    
    if (mode.category === 'basics' && mode.sequence.length > 0) {
      this.targetGuideElement.classList.add('visible');
      this.scoreElement.classList.add('visible');
    } else {
      this.targetGuideElement.classList.remove('visible');
      this.scoreElement.classList.remove('visible');
    }
    
    this.onModeChangeCallbacks.forEach(cb => cb(mode));
    return true;
  }
  
  /**
   * 現在のモードを取得
   */
  getCurrentMode() {
    return this.currentMode;
  }
  
  /**
   * 練習開始
   */
  start() {
    if (!this.currentMode || this.isPlaying) return;
    
    this.isPlaying = true;
    // トスは構えの追従のみ。基礎編の拍タイマーや採点を開始しない。
    if (this.currentMode.id === 'single-toss') return;
    this.currentBeat = 1;
    this.judgedThisBeat = false;
    
    const beatInterval = (60 / this.currentMode.bpm) * 1000;
    
    // 記録セッション開始
    if (typeof motionRecorder !== 'undefined') {
      motionRecorder.startSession(this.currentMode.nameJa);
    }
    
    this.fireBeatChange();
    
    this.beatTimer = setInterval(() => {
      this.currentBeat++;
      if (this.currentBeat > this.currentMode.beats) {
        this.currentBeat = 1;
      }
      this.judgedThisBeat = false;
      this.fireBeatChange();
    }, beatInterval);
  }
  
  /**
   * 停止
   */
  stop(showFeedback = true) {
    this.isPlaying = false;
    if (this.beatTimer) {
      clearInterval(this.beatTimer);
      this.beatTimer = null;
    }
    this.currentBeat = 0;
    this.targetGuideElement.classList.remove('visible');
    
    // セッション終了・フィードバックパネル表示
    if (typeof motionRecorder !== 'undefined') {
      const session = motionRecorder.endSession();
      if (showFeedback && session && session.beats.length > 0 && typeof feedbackPanel !== 'undefined') {
        this.feedbackTimer = setTimeout(() => feedbackPanel.show(session), 350);
      }
    }
  }
  
  /**
   * ビート変更を通知
   */
  fireBeatChange() {
    const sequence = this.getCurrentSequence();
    
    if (sequence) {
      this.updateTargetGuide(sequence);
    }
    
    // ビート記録開始
    if (typeof motionRecorder !== 'undefined' && sequence) {
      motionRecorder.startBeat(this.currentBeat, sequence.targetAngle, sequence.angleNameJa);
    }
    
    this.onBeatChangeCallbacks.forEach(cb => cb(this.currentBeat, sequence));
  }
  
  /**
   * 現在のシーケンスを取得
   */
  getCurrentSequence() {
    if (!this.currentMode || !this.currentMode.sequence.length) return null;
    return this.currentMode.sequence.find(s => s.beat === this.currentBeat) || null;
  }
  
  /**
   * ターゲットガイドを更新
   */
  updateTargetGuide(sequence) {
    if (!sequence) {
      this.targetGuideElement.classList.remove('visible');
      return;
    }
    
    this.targetGuideElement.classList.add('visible');
    
    const targetLine = this.targetGuideElement.querySelector('.target-line');
    const targetLabel = this.targetGuideElement.querySelector('.target-label');
    
    targetLine.style.transform = `rotate(${-sequence.targetAngle}deg)`;
    targetLabel.textContent = sequence.guideText || `${sequence.angleNameJa} (${sequence.targetAngle}°)`;
    
  }
  
  /**
   * 毎フレーム更新（app.jsから呼び出し）
   * @param {number} currentAngleDegrees - 現在の旗の角度
   * @param {boolean} flagDetected - 旗が実際に検出・グリップされているか
   */
  update(currentAngleDegrees, flagDetected = false) {
    if (!this.isPlaying || !this.currentMode) return;
    
    const now = performance.now();
    const deltaTime = (now - this.lastUpdateTime) / 1000;
    this.lastUpdateTime = now;
    
    // 現在の角度を表示（旗未検出時は "--" を表示）
    const angleDisplay = this.targetGuideElement.querySelector('.current-angle-display');
    if (angleDisplay) {
      if (flagDetected) {
        angleDisplay.textContent = `現在: ${Math.round(currentAngleDegrees)}°`;
      } else {
        angleDisplay.textContent = '旗を映してください';
      }
    }
    
    // 旗が検出されていない場合は判定しない
    if (!flagDetected) {
      this.angularVelocity = 0;
      this.previousAngle = currentAngleDegrees;
      return;
    }
    
    // 角速度を計算
    if (deltaTime > 0) {
      const angleDiff = currentAngleDegrees - this.previousAngle;
      this.angularVelocity = Math.abs(angleDiff / deltaTime) * (Math.PI / 180); // rad/s
    }
    this.previousAngle = currentAngleDegrees;
    
    // 基礎編モードで角度判定を実行
    if (this.currentMode.category === 'basics' && !this.judgedThisBeat) {
      const sequence = this.getCurrentSequence();
      if (sequence) {
        const judgement = this.judge(currentAngleDegrees, sequence.targetAngle);
        if (judgement) {
          this.showJudgement(judgement);
          this.judgedThisBeat = true;
        }
      }
    }
  }
  
  /**
   * 角度を判定（左右対称：180度反転してもOK）
   */
  judge(currentAngle, targetAngle) {
    if (this.angularVelocity > this.config.maxAngularVelocity) {
      return null;
    }
    
    let diff1 = currentAngle - targetAngle;
    while (diff1 > 180) diff1 -= 360;
    while (diff1 < -180) diff1 += 360;
    
    let diff2 = currentAngle - (targetAngle + 180);
    while (diff2 > 180) diff2 -= 360;
    while (diff2 < -180) diff2 += 360;
    
    const absDiff = Math.min(Math.abs(diff1), Math.abs(diff2));
    
    if (absDiff <= this.config.perfectRange) return 'PERFECT';
    if (absDiff <= this.config.greatRange) return 'GREAT';
    if (absDiff <= this.config.goodRange) return 'GOOD';
    return 'MISS';
  }
  
  /**
   * 判定結果を表示
   */
  showJudgement(result) {
    this.lastJudgement = result;
    
    this.score[result.toLowerCase()]++;
    this.updateScoreDisplay();
    
    // 判定を記録
    if (typeof motionRecorder !== 'undefined') {
      motionRecorder.recordJudgement(result);
    }
    
    this.judgementElement.textContent = result === 'PERFECT' ? 'PERFECT!' : result;
    this.judgementElement.className = `judgement-display ${result.toLowerCase()} show`;
    
    if (result === 'PERFECT') {
      this.targetGuideElement.classList.add('perfect');
      clearTimeout(this.perfectTimer);
      this.perfectTimer = setTimeout(() => {
        this.targetGuideElement.classList.remove('perfect');
      }, 800);
      
    }
    
    this.onJudgementCallbacks.forEach(cb => cb(result));
    
    clearTimeout(this.judgementTimer);
    this.judgementTimer = setTimeout(() => {
      this.judgementElement.classList.remove('show');
    }, 1200);
  }
  
  /**
   * スコア表示を更新
   */
  updateScoreDisplay() {
    this.scoreElement.innerHTML = `
      <div class="score-item perfect">
        <span class="score-label">PERFECT</span>
        <span class="score-value">${this.score.perfect}</span>
      </div>
      <div class="score-item great">
        <span class="score-label">GREAT</span>
        <span class="score-value">${this.score.great}</span>
      </div>
      <div class="score-item good">
        <span class="score-label">GOOD</span>
        <span class="score-value">${this.score.good}</span>
      </div>
      <div class="score-item miss">
        <span class="score-label">MISS</span>
        <span class="score-value">${this.score.miss}</span>
      </div>
    `;
  }
  
  /**
   * スコアリセット
   */
  resetScore() {
    this.score = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.updateScoreDisplay();
  }
  
  /**
   * コールバック登録
   */
  onBeatChange(callback) {
    this.onBeatChangeCallbacks.push(callback);
  }
  
  onJudgement(callback) {
    this.onJudgementCallbacks.push(callback);
  }
  
  onModeChange(callback) {
    this.onModeChangeCallbacks.push(callback);
  }
}

// グローバルインスタンス
const evaluator = new Evaluator();

// グローバル公開
window.Evaluator = Evaluator;
window.evaluator = evaluator;
window.PRACTICE_MODES = PRACTICE_MODES;
window.PRACTICE_CATEGORIES = PRACTICE_CATEGORIES;

/**
 * Practice Mode Management System
 * 練習モード管理システム - 基礎編・スピン編・今後の技の拡張に対応
 */

// 練習カテゴリの定義
type PracticeCategory = 'basics' | 'spins' | 'tosses' | 'combinations';

// 練習モードの定義
interface PracticeMode {
  id: string;
  name: string;
  nameJa: string;
  category: PracticeCategory;
  description: string;
  descriptionJa: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  beats: number;           // カウント数
  bpm: number;             // テンポ
  sequence: MoveSequence[];  // 動きのシーケンス
  guideType: 'avatar' | 'overlay' | 'both';
}

// 動きのシーケンス
interface MoveSequence {
  beat: number;            // カウント番号
  targetAngle: number;     // 目標角度（度）
  angleName: string;       // 角度の名前
  angleNameJa: string;
  holdDuration: number;    // 静止時間（ms）
  transitionType: 'smooth' | 'snap';  // 遷移タイプ
}

// 判定結果
type JudgementResult = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS';

// 判定設定
interface JudgementConfig {
  perfectRange: number;    // PERFECT判定の許容角度差
  greatRange: number;      // GREAT判定の許容角度差
  goodRange: number;       // GOOD判定の許容角度差
  maxAngularVelocity: number;  // 静止判定の最大角速度
}

// カテゴリ情報
const PRACTICE_CATEGORIES: Record<PracticeCategory, { name: string; nameJa: string; icon: string }> = {
  basics: { name: 'Basics', nameJa: '基礎編', icon: '📐' },
  spins: { name: 'Spins', nameJa: 'スピン編', icon: '🔄' },
  tosses: { name: 'Tosses', nameJa: 'トス編', icon: '🚀' },
  combinations: { name: 'Combinations', nameJa: 'コンビネーション', icon: '⭐' }
};

// 練習モードデータベース
const PRACTICE_MODES: PracticeMode[] = [
  // === 基礎編 ===
  {
    id: 'angle-exercise',
    name: 'Angle Exercise',
    nameJa: '45度アングル練習',
    category: 'basics',
    description: 'Practice basic flag angles: 45° right, vertical, 45° left, flat',
    descriptionJa: '基本の旗角度を練習：右下45度→真上→左下45度→水平',
    difficulty: 1,
    beats: 4,
    bpm: 60,
    guideType: 'both',
    sequence: [
      { beat: 1, targetAngle: -45, angleName: 'Right 45° Slant', angleNameJa: '右下45度', holdDuration: 800, transitionType: 'snap' },
      { beat: 2, targetAngle: 90, angleName: 'Vertical', angleNameJa: '真上90度', holdDuration: 800, transitionType: 'snap' },
      { beat: 3, targetAngle: 225, angleName: 'Left 45° Slant', angleNameJa: '左下45度', holdDuration: 800, transitionType: 'snap' },
      { beat: 4, targetAngle: 0, angleName: 'Flat', angleNameJa: '水平フラット', holdDuration: 800, transitionType: 'snap' }
    ]
  },
  {
    id: 'vertical-hold',
    name: 'Vertical Hold',
    nameJa: '垂直キープ',
    category: 'basics',
    description: 'Hold the flag perfectly vertical',
    descriptionJa: '旗を真っ直ぐ垂直に保つ練習',
    difficulty: 1,
    beats: 8,
    bpm: 60,
    guideType: 'overlay',
    sequence: [
      { beat: 1, targetAngle: 90, angleName: 'Vertical', angleNameJa: '垂直', holdDuration: 7000, transitionType: 'smooth' }
    ]
  },
  
  // === スピン編 ===
  {
    id: 'thumb-grip',
    name: 'Thumb Grip Spin',
    nameJa: '片手サムグリップ',
    category: 'spins',
    description: 'Single hand spin using thumb as pivot',
    descriptionJa: '親指を支点にした片手スピン',
    difficulty: 2,
    beats: 8,
    bpm: 80,
    guideType: 'avatar',
    sequence: [] // スピンは連続回転なのでシーケンスは空
  },
  {
    id: 'single-spin',
    name: 'Single Spin',
    nameJa: '両手シングルスピン',
    category: 'spins',
    description: 'Two-handed single rotation spin',
    descriptionJa: '両手を使ったシングルスピン',
    difficulty: 2,
    beats: 8,
    bpm: 80,
    guideType: 'avatar',
    sequence: []
  }
];

// デフォルトの判定設定
const DEFAULT_JUDGEMENT_CONFIG: JudgementConfig = {
  perfectRange: 12,      // ±12度以内でPERFECT
  greatRange: 25,        // ±25度以内でGREAT
  goodRange: 40,         // ±40度以内でGOOD
  maxAngularVelocity: 0.5  // 静止判定の閾値（rad/s）
};

/**
 * Practice Mode Manager Class
 */
class PracticeModeManager {
  private modes: PracticeMode[];
  private currentMode: PracticeMode | null = null;
  private currentCategory: PracticeCategory = 'basics';
  private currentBeat: number = 0;
  private isPlaying: boolean = false;
  private beatTimer: number | null = null;
  private judgementConfig: JudgementConfig;
  private onModeChangeCallbacks: ((mode: PracticeMode) => void)[] = [];
  private onBeatChangeCallbacks: ((beat: number, sequence: MoveSequence | null) => void)[] = [];
  
  constructor() {
    this.modes = PRACTICE_MODES;
    this.judgementConfig = { ...DEFAULT_JUDGEMENT_CONFIG };
  }
  
  // カテゴリ一覧を取得
  getCategories(): typeof PRACTICE_CATEGORIES {
    return PRACTICE_CATEGORIES;
  }
  
  // カテゴリ別モード一覧を取得
  getModesByCategory(category: PracticeCategory): PracticeMode[] {
    return this.modes.filter(m => m.category === category);
  }
  
  // 全モード取得
  getAllModes(): PracticeMode[] {
    return [...this.modes];
  }
  
  // モードをIDで取得
  getModeById(id: string): PracticeMode | undefined {
    return this.modes.find(m => m.id === id);
  }
  
  // 現在のモードを取得
  getCurrentMode(): PracticeMode | null {
    return this.currentMode;
  }
  
  // 現在のビートを取得
  getCurrentBeat(): number {
    return this.currentBeat;
  }
  
  // 現在のシーケンスを取得
  getCurrentSequence(): MoveSequence | null {
    if (!this.currentMode || this.currentMode.sequence.length === 0) return null;
    return this.currentMode.sequence.find(s => s.beat === this.currentBeat) || null;
  }
  
  // モードを選択
  selectMode(id: string): boolean {
    const mode = this.getModeById(id);
    if (!mode) return false;
    
    this.stop();
    this.currentMode = mode;
    this.currentCategory = mode.category;
    this.currentBeat = 0;
    
    this.onModeChangeCallbacks.forEach(cb => cb(mode));
    return true;
  }
  
  // 再生開始
  start(): void {
    if (!this.currentMode || this.isPlaying) return;
    
    this.isPlaying = true;
    this.currentBeat = 1;
    
    const beatInterval = (60 / this.currentMode.bpm) * 1000;
    
    // 最初のビートを発火
    this.fireBeatChange();
    
    // ビートタイマー開始
    this.beatTimer = window.setInterval(() => {
      this.currentBeat++;
      if (this.currentBeat > this.currentMode!.beats) {
        this.currentBeat = 1;
      }
      this.fireBeatChange();
    }, beatInterval);
  }
  
  // 停止
  stop(): void {
    this.isPlaying = false;
    if (this.beatTimer !== null) {
      clearInterval(this.beatTimer);
      this.beatTimer = null;
    }
    this.currentBeat = 0;
  }
  
  // ビート変更を通知
  private fireBeatChange(): void {
    const sequence = this.getCurrentSequence();
    this.onBeatChangeCallbacks.forEach(cb => cb(this.currentBeat, sequence));
  }
  
  // 角度を判定
  judgeAngle(currentAngle: number, targetAngle: number, angularVelocity: number): JudgementResult | null {
    // 角速度が高すぎる場合は判定しない（まだ動いている）
    if (Math.abs(angularVelocity) > this.judgementConfig.maxAngularVelocity) {
      return null;
    }
    
    // 角度差を計算（-180〜180度に正規化）
    let diff = currentAngle - targetAngle;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    const absDiff = Math.abs(diff);
    
    if (absDiff <= this.judgementConfig.perfectRange) return 'PERFECT';
    if (absDiff <= this.judgementConfig.greatRange) return 'GREAT';
    if (absDiff <= this.judgementConfig.goodRange) return 'GOOD';
    return 'MISS';
  }
  
  // コールバック登録
  onModeChange(callback: (mode: PracticeMode) => void): void {
    this.onModeChangeCallbacks.push(callback);
  }
  
  onBeatChange(callback: (beat: number, sequence: MoveSequence | null) => void): void {
    this.onBeatChangeCallbacks.push(callback);
  }
  
  // カスタムモードを追加
  addCustomMode(mode: PracticeMode): void {
    this.modes.push(mode);
  }
  
  // 判定設定を更新
  setJudgementConfig(config: Partial<JudgementConfig>): void {
    this.judgementConfig = { ...this.judgementConfig, ...config };
  }
}

// グローバルインスタンス
const practiceModeManager = new PracticeModeManager();

// ブラウザ環境用にグローバル公開
declare global {
  interface Window {
    PracticeModeManager: typeof PracticeModeManager;
    practiceModeManager: PracticeModeManager;
    PRACTICE_MODES: PracticeMode[];
    PRACTICE_CATEGORIES: typeof PRACTICE_CATEGORIES;
  }
}

if (typeof window !== 'undefined') {
  window.PracticeModeManager = PracticeModeManager;
  window.practiceModeManager = practiceModeManager;
  window.PRACTICE_MODES = PRACTICE_MODES;
  window.PRACTICE_CATEGORIES = PRACTICE_CATEGORIES;
}

export { 
  PracticeMode, 
  PracticeCategory, 
  MoveSequence, 
  JudgementResult, 
  JudgementConfig,
  PracticeModeManager, 
  practiceModeManager, 
  PRACTICE_MODES, 
  PRACTICE_CATEGORIES 
};

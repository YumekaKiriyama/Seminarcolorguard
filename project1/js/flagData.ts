/**
 * Flag Pattern Data Management Module
 * カラーガード用旗のパターンデータを管理するTypeScriptモジュール
 */

// 旗パターンの型定義
interface FlagPattern {
  id: string;
  name: string;
  nameJa: string;
  thumbnail: string;
  texture: string;
  colors: string[];
  category: FlagCategory;
  price?: number;
  isNew?: boolean;
  isFeatured?: boolean;
}

// カテゴリの型定義
type FlagCategory = 'geometric' | 'gradient' | 'sparkle' | 'solid' | 'custom';

// カテゴリ情報
interface CategoryInfo {
  id: FlagCategory;
  name: string;
  nameJa: string;
  icon: string;
}

// 旗パターンデータベース
const FLAG_PATTERNS: FlagPattern[] = [
  {
    id: '771600K',
    name: 'Ocean Wave',
    nameJa: 'オーシャンウェーブ',
    thumbnail: 'images/flags/771600K.jpg',
    texture: 'images/flags/771600K.jpg',
    colors: ['#1e3a5f', '#4a90a4', '#87ceeb', '#c0c0c0'],
    category: 'geometric',
    isFeatured: true
  },
  {
    id: '771601P',
    name: 'Rose Petal',
    nameJa: 'ローズペタル',
    thumbnail: 'images/flags/771601P.jpg',
    texture: 'images/flags/771601P.jpg',
    colors: ['#c41e3a', '#f5f5dc', '#ffb6c1', '#cd853f'],
    category: 'geometric',
    isNew: true
  },
  {
    id: '771602G',
    name: 'Galaxy Dream',
    nameJa: 'ギャラクシードリーム',
    thumbnail: 'images/flags/771602G.jpg',
    texture: 'images/flags/771602G.jpg',
    colors: ['#1a0533', '#4169e1', '#ff69b4', '#87ceeb'],
    category: 'sparkle',
    isFeatured: true
  },
  {
    id: '771603R',
    name: 'Rainbow Burst',
    nameJa: 'レインボーバースト',
    thumbnail: 'images/flags/771603R.jpg',
    texture: 'images/flags/771603R.jpg',
    colors: ['#ff1493', '#ffd700', '#32cd32', '#4169e1'],
    category: 'sparkle',
    isNew: true
  },
  {
    id: '771604S',
    name: 'Crimson Silk',
    nameJa: 'クリムゾンシルク',
    thumbnail: 'images/flags/771604S.jpg',
    texture: 'images/flags/771604S.jpg',
    colors: ['#8b0000', '#dc143c', '#cd5c5c'],
    category: 'solid'
  }
];

// カテゴリ一覧
const CATEGORIES: CategoryInfo[] = [
  { id: 'geometric', name: 'Geometric', nameJa: 'ジオメトリック', icon: '◇' },
  { id: 'gradient', name: 'Gradient', nameJa: 'グラデーション', icon: '▽' },
  { id: 'sparkle', name: 'Sparkle', nameJa: 'スパークル', icon: '✦' },
  { id: 'solid', name: 'Solid', nameJa: 'ソリッド', icon: '■' },
  { id: 'custom', name: 'Custom', nameJa: 'カスタム', icon: '✎' }
];

// データアクセス関数
class FlagDataManager {
  private patterns: FlagPattern[];
  private categories: CategoryInfo[];
  private selectedPatternId: string | null = null;
  private onChangeCallbacks: ((pattern: FlagPattern) => void)[] = [];

  constructor() {
    this.patterns = FLAG_PATTERNS;
    this.categories = CATEGORIES;
  }

  // 全パターン取得
  getAllPatterns(): FlagPattern[] {
    return [...this.patterns];
  }

  // カテゴリ別取得
  getPatternsByCategory(category: FlagCategory): FlagPattern[] {
    return this.patterns.filter(p => p.category === category);
  }

  // 注目パターン取得
  getFeaturedPatterns(): FlagPattern[] {
    return this.patterns.filter(p => p.isFeatured);
  }

  // 新着パターン取得
  getNewPatterns(): FlagPattern[] {
    return this.patterns.filter(p => p.isNew);
  }

  // ID指定で取得
  getPatternById(id: string): FlagPattern | undefined {
    return this.patterns.find(p => p.id === id);
  }

  // カテゴリ一覧取得
  getCategories(): CategoryInfo[] {
    return [...this.categories];
  }

  // パターン選択
  selectPattern(id: string): FlagPattern | null {
    const pattern = this.getPatternById(id);
    if (pattern) {
      this.selectedPatternId = id;
      this.onChangeCallbacks.forEach(cb => cb(pattern));
      return pattern;
    }
    return null;
  }

  // 選択中のパターン取得
  getSelectedPattern(): FlagPattern | null {
    if (this.selectedPatternId) {
      return this.getPatternById(this.selectedPatternId) || null;
    }
    return null;
  }

  // 変更コールバック登録
  onChange(callback: (pattern: FlagPattern) => void): void {
    this.onChangeCallbacks.push(callback);
  }

  // カスタムパターン追加
  addCustomPattern(pattern: Omit<FlagPattern, 'id' | 'category'>): FlagPattern {
    const newPattern: FlagPattern = {
      ...pattern,
      id: `CUSTOM_${Date.now()}`,
      category: 'custom'
    };
    this.patterns.push(newPattern);
    return newPattern;
  }
}

// グローバルインスタンスをエクスポート
const flagDataManager = new FlagDataManager();

// ブラウザ環境用にグローバル公開
declare global {
  interface Window {
    FlagDataManager: typeof FlagDataManager;
    flagDataManager: FlagDataManager;
    FLAG_PATTERNS: FlagPattern[];
  }
}

if (typeof window !== 'undefined') {
  window.FlagDataManager = FlagDataManager;
  window.flagDataManager = flagDataManager;
  window.FLAG_PATTERNS = FLAG_PATTERNS;
}

export { FlagPattern, FlagCategory, CategoryInfo, FlagDataManager, flagDataManager, FLAG_PATTERNS, CATEGORIES };

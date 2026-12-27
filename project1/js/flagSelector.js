/**
 * Flag Selector Component - Compact Version
 * カラーガード用旗選択UIコンポーネント（小さいトグルボタン式）
 */

// 旗パターンデータ（実際の画像パスを使用）
const FLAG_PATTERNS = [
  {
    id: '771600K',
    name: 'Ocean Wave',
    nameJa: 'オーシャンウェーブ',
    thumbnail: 'images/flags/771600K.jpg',
    texture: 'images/flags/771600K.jpg',
    colors: ['#1e3a5f', '#4a90a4', '#87ceeb', '#c0c0c0'],
    category: 'geometric'
  },
  {
    id: '771601P',
    name: 'Rose Petal',
    nameJa: 'ローズペタル',
    thumbnail: 'images/flags/771601P.jpg',
    texture: 'images/flags/771601P.jpg',
    colors: ['#c41e3a', '#f5f5dc', '#ffb6c1', '#cd853f'],
    category: 'geometric'
  },
  {
    id: '771602G',
    name: 'Galaxy Dream',
    nameJa: 'ギャラクシードリーム',
    thumbnail: 'images/flags/771602G.jpg',
    texture: 'images/flags/771602G.jpg',
    colors: ['#1a0533', '#4169e1', '#ff69b4', '#87ceeb'],
    category: 'sparkle'
  },
  {
    id: '771603R',
    name: 'Rainbow Burst',
    nameJa: 'レインボーバースト',
    thumbnail: 'images/flags/771603R.jpg',
    texture: 'images/flags/771603R.jpg',
    colors: ['#ff1493', '#ffd700', '#32cd32', '#4169e1'],
    category: 'sparkle'
  },
  {
    id: '771604S',
    name: 'Crimson Silk',
    nameJa: 'クリムゾンシルク',
    thumbnail: 'images/flags/771604S.jpg',
    texture: 'images/flags/771604S.jpg',
    colors: ['#8b0000', '#dc143c', '#cd5c5c'],
    category: 'solid'
  },
  {
    id: '771605T',
    name: 'Tie Dye Swirl',
    nameJa: 'タイダイスワール',
    thumbnail: 'images/flags/771605T.jpg',
    texture: 'images/flags/771605T.jpg',
    colors: ['#d44fa0', '#5bc8d4', '#f7e44a', '#f97316'],
    category: 'sparkle'
  },
  {
    id: '771606GS',
    name: 'Green Silver',
    nameJa: 'グリーン＆シルバー',
    thumbnail: 'images/flags/771606GS.jpg',
    texture: 'images/flags/771606GS.jpg',
    colors: ['#3cb814', '#c0c0c0', '#7ed348'],
    category: 'geometric'
  },
  {
    id: '771607RG',
    name: 'Crimson Gray',
    nameJa: 'クリムゾングレー',
    thumbnail: 'images/flags/771607RG.jpg',
    texture: 'images/flags/771607RG.jpg',
    colors: ['#f0f0f0', '#c0392b', '#4a4a4a'],
    category: 'geometric'
  },
  {
    id: '771608RB',
    name: 'Rainbow Clock',
    nameJa: 'レインボークロック',
    thumbnail: 'images/flags/771608RB.jpg',
    texture: 'images/flags/771608RB.jpg',
    colors: ['#4169e1', '#32cd32', '#ffd700', '#da70d6'],
    category: 'sparkle'
  },
  {
    id: '771609BK',
    name: 'Black Galaxy',
    nameJa: 'ブラックギャラクシー',
    thumbnail: 'images/flags/771609BK.jpg',
    texture: 'images/flags/771609BK.jpg',
    colors: ['#111111', '#ff8c00', '#dc143c', '#8a2be2'],
    category: 'sparkle'
  },

  // ── アーティストコラボ ──
  {
    id: 'artist_snowman',
    name: 'Snow Man',
    nameJa: 'Snow Man',
    thumbnail: 'images/flags/artist_snowman.svg',
    texture:   'images/flags/artist_snowman.svg',
    colors: ['#0d1b4b', '#42a5f5', '#b3d9ff', '#ffffff'],
    category: 'artist',
    badge: 'new'
  },
  {
    id: 'artist_exile',
    name: 'EXILE',
    nameJa: 'EXILE',
    thumbnail: 'images/flags/artist_exile.svg',
    texture:   'images/flags/artist_exile.svg',
    colors: ['#0a0a0a', '#ffd700', '#ff4500', '#c8900a'],
    category: 'artist',
    badge: 'new'
  },
  {
    id: 'artist_kp',
    name: 'King & Prince',
    nameJa: 'King & Prince',
    thumbnail: 'images/flags/artist_kp.svg',
    texture:   'images/flags/artist_kp.svg',
    colors: ['#0a0620', '#ffd700', '#9b59b6', '#1565c0'],
    category: 'artist',
    badge: 'new'
  },
  {
    id: 'artist_sixtones',
    name: 'SixTONES',
    nameJa: 'SixTONES',
    thumbnail: 'images/flags/artist_sixtones.svg',
    texture:   'images/flags/artist_sixtones.svg',
    colors: ['#0c0010', '#ffd700', '#c060ff', '#8020cc'],
    category: 'artist',
    badge: 'new'
  }
];

// カテゴリ定義
const CATEGORIES = [
  { id: 'all',      name: 'All',      nameJa: 'すべて',         icon: '☰' },
  { id: 'artist',   name: 'Artist',   nameJa: 'アーティスト',   icon: '🎤' },
  { id: 'geometric',name: 'Geometric',nameJa: 'ジオメトリック', icon: '◇' },
  { id: 'sparkle',  name: 'Sparkle',  nameJa: 'スパークル',     icon: '✦' },
  { id: 'solid',    name: 'Solid',    nameJa: 'ソリッド',       icon: '■' }
];

// アイコンSVG
const ICONS = {
  chevron: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`,
  flag: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>`
};

/**
 * FlagSelector Class - Compact Version
 */
class FlagSelector {
  constructor(options = {}) {
    this.options = {
      container: options.container || document.body,
      onSelect: options.onSelect || (() => {}),
      onApply: options.onApply || (() => {})
    };
    
    this.patterns = FLAG_PATTERNS;
    this.categories = CATEGORIES;
    this.selectedPattern = null;
    this.currentCategory = 'all';
    this.isOpen = false;
    
    this.init();
  }
  
  init() {
    this.createDOM();
    this.bindEvents();
    this.renderPatterns();
  }
  
  createDOM() {
    // トグルボタン（常に表示）
    this.toggleBtn = document.createElement('button');
    this.toggleBtn.id = 'flag-selector-toggle';
    this.toggleBtn.className = 'flag-toggle-btn';
    this.toggleBtn.innerHTML = `
      <span class="toggle-icon">${ICONS.flag}</span>
      <span class="toggle-text">旗の柄</span>
    `;
    this.options.container.appendChild(this.toggleBtn);
    
    // モーダルパネル（クリックで表示）
    this.modal = document.createElement('div');
    this.modal.id = 'flag-selector-modal';
    this.modal.className = 'flag-modal';
    this.modal.innerHTML = this.getModalTemplate();
    this.options.container.appendChild(this.modal);
    
    // 要素への参照を保持
    this.closeBtn = this.modal.querySelector('.modal-close');
    this.grid = this.modal.querySelector('.flag-grid');
    this.categoriesContainer = this.modal.querySelector('.flag-categories');
    this.previewSection = this.modal.querySelector('.flag-preview');
  }
  
  getModalTemplate() {
    return `
      <div class="modal-overlay"></div>
      <div class="modal-content">
        <div class="modal-header">
          <h3>フラッグパターン選択</h3>
          <button class="modal-close" aria-label="閉じる">${ICONS.close}</button>
        </div>
        <div class="flag-categories">
          ${this.categories.map(cat => `
            <button class="cat-btn ${cat.id === 'all' ? 'active' : ''}" data-category="${cat.id}">
              <span class="cat-icon">${cat.icon}</span>
              <span>${cat.nameJa}</span>
            </button>
          `).join('')}
        </div>
        <div class="flag-grid"></div>
        <div class="flag-preview" style="display: none;">
          <div class="preview-img">
            <img src="" alt="">
          </div>
          <div class="preview-details">
            <h4 class="preview-name"></h4>
            <p class="preview-id"></p>
            <div class="preview-colors"></div>
          </div>
          <button class="preview-apply-btn">適用</button>
        </div>
      </div>
    `;
  }
  
  bindEvents() {
    // トグルボタン
    this.toggleBtn.addEventListener('click', () => this.open());
    
    // 閉じるボタン
    this.closeBtn.addEventListener('click', () => this.close());
    
    // オーバーレイクリックで閉じる
    this.modal.querySelector('.modal-overlay').addEventListener('click', () => this.close());
    
    // カテゴリータブ
    this.categoriesContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('.cat-btn');
      if (btn) {
        this.setCategory(btn.dataset.category);
      }
    });
    
    // 適用ボタン
    this.previewSection.querySelector('.preview-apply-btn').addEventListener('click', () => {
      if (this.selectedPattern) {
        this.applyPattern(this.selectedPattern);
      }
    });
    
    // グリッド内のクリック
    this.grid.addEventListener('click', (e) => {
      const card = e.target.closest('.flag-item');
      if (card) {
        this.selectPattern(card.dataset.id);
      }
    });
    
    // ESCキーで閉じる
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });
  }
  
  open() {
    this.isOpen = true;
    this.modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }
  
  close() {
    this.isOpen = false;
    this.modal.classList.remove('is-open');
    document.body.style.overflow = '';
  }
  
  setCategory(categoryId) {
    this.currentCategory = categoryId;
    
    this.categoriesContainer.querySelectorAll('.cat-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.category === categoryId);
    });
    
    this.renderPatterns();
  }
  
  getFilteredPatterns() {
    if (this.currentCategory === 'all') {
      return this.patterns;
    }
    return this.patterns.filter(p => p.category === this.currentCategory);
  }
  
  renderPatterns() {
    const patterns = this.getFilteredPatterns();
    
    this.grid.innerHTML = patterns.map(pattern => this.createPatternCard(pattern)).join('');
  }
  
  createPatternCard(pattern) {
    const isSelected = this.selectedPattern?.id === pattern.id;
    
    // カラードットを生成
    const colorDots = pattern.colors.slice(0, 4).map(color => 
      `<span class="color-dot" style="background: ${color}"></span>`
    ).join('');
    
    // グラデーション背景を生成（画像がない場合のフォールバック）
    const gradientColors = pattern.colors.slice(0, 3).join(', ');
    
    const badgeHTML = pattern.badge
      ? `<span class="flag-badge ${pattern.badge}">${pattern.badge === 'new' ? 'NEW' : 'PICK'}</span>`
      : '';

    return `
      <div class="flag-item ${isSelected ? 'selected' : ''}" data-id="${pattern.id}">
        <div class="flag-img-wrap">
          <div class="flag-placeholder" style="background: linear-gradient(135deg, ${gradientColors});">
            <span class="placeholder-text">${pattern.nameJa}</span>
          </div>
          <img class="flag-img" src="${pattern.thumbnail}" alt="${pattern.nameJa}" 
               onerror="this.style.opacity='0';"
               onload="this.style.opacity='1'; this.previousElementSibling.style.opacity='0';">
          ${badgeHTML}
          ${isSelected ? `<span class="flag-check">${ICONS.check}</span>` : ''}
        </div>
        <div class="flag-info">
          <span class="flag-name">${pattern.nameJa}</span>
          <div class="flag-colors">${colorDots}</div>
        </div>
      </div>
    `;
  }
  
  selectPattern(patternId) {
    const pattern = this.patterns.find(p => p.id === patternId);
    if (!pattern) return;
    
    this.selectedPattern = pattern;
    
    // カードの選択状態を更新
    this.grid.querySelectorAll('.flag-item').forEach(card => {
      card.classList.toggle('selected', card.dataset.id === patternId);
      // チェックマークを更新
      const existing = card.querySelector('.flag-check');
      if (card.dataset.id === patternId && !existing) {
        card.querySelector('.flag-img-wrap').insertAdjacentHTML('beforeend', `<span class="flag-check">${ICONS.check}</span>`);
      } else if (card.dataset.id !== patternId && existing) {
        existing.remove();
      }
    });
    
    // プレビューセクションを更新
    this.updatePreview(pattern);
    
    this.options.onSelect(pattern);
  }
  
  updatePreview(pattern) {
    this.previewSection.style.display = 'flex';
    
    const previewImgContainer = this.previewSection.querySelector('.preview-img');
    
    // 既存のプレースホルダーを削除
    const existingPlaceholder = previewImgContainer.querySelector('.preview-placeholder');
    if (existingPlaceholder) {
      existingPlaceholder.remove();
    }
    
    // 新しいプレースホルダーを作成
    const placeholder = document.createElement('div');
    placeholder.className = 'preview-placeholder';
    placeholder.style.background = `linear-gradient(135deg, ${pattern.colors.slice(0, 3).join(', ')})`;
    placeholder.innerHTML = `<span>${pattern.nameJa}</span>`;
    
    const img = previewImgContainer.querySelector('img');
    img.style.display = 'none'; // 最初は非表示
    
    // 新しい画像を読み込む
    const newImg = new Image();
    newImg.onload = function() {
      img.src = pattern.thumbnail;
      img.alt = pattern.nameJa;
      img.style.display = 'block';
      const ph = previewImgContainer.querySelector('.preview-placeholder');
      if (ph) ph.remove();
    };
    newImg.onerror = function() {
      img.style.display = 'none';
      if (!previewImgContainer.querySelector('.preview-placeholder')) {
        previewImgContainer.appendChild(placeholder);
      }
    };
    newImg.src = pattern.thumbnail;
    
    // 画像読み込み中はプレースホルダーを表示
    if (!previewImgContainer.querySelector('.preview-placeholder')) {
      previewImgContainer.appendChild(placeholder);
    }
    
    this.previewSection.querySelector('.preview-name').textContent = pattern.nameJa;
    this.previewSection.querySelector('.preview-id').textContent = `品番: ${pattern.id}`;
    
    const colorsContainer = this.previewSection.querySelector('.preview-colors');
    colorsContainer.innerHTML = pattern.colors.map(color => 
      `<span class="color-swatch" style="background: ${color}"></span>`
    ).join('');
  }
  
  applyPattern(pattern) {
    // 旗にテクスチャを適用
    if (typeof applyFlagPattern === 'function') {
      applyFlagPattern(pattern);
    } else if (typeof changeFlagTexture === 'function') {
      changeFlagTexture(pattern.texture, pattern.colors);
    } else if (typeof changeFlagColor === 'function') {
      const mainColor = parseInt(pattern.colors[0].replace('#', ''), 16);
      changeFlagColor(mainColor);
    }
    
    this.options.onApply(pattern);
    
    // フィードバック
    const btn = this.previewSection.querySelector('.preview-apply-btn');
    btn.textContent = '適用完了!';
    btn.classList.add('applied');
    
    setTimeout(() => {
      btn.textContent = '適用';
      btn.classList.remove('applied');
      this.close();
    }, 800);
  }
  
  // トグルボタンの選択状態を更新
  updateTogglePreview(pattern) {
    if (pattern) {
      this.toggleBtn.innerHTML = `
        <span class="toggle-preview" style="background: linear-gradient(135deg, ${pattern.colors.slice(0, 2).join(', ')})"></span>
        <span class="toggle-text">${pattern.nameJa}</span>
      `;
    }
  }
}

// グローバルに公開
window.FlagSelector = FlagSelector;
window.FLAG_PATTERNS = FLAG_PATTERNS;

// 自動初期化
document.addEventListener('DOMContentLoaded', () => {
  window.flagSelector = new FlagSelector({
    onSelect: (pattern) => {
      console.log('Selected:', pattern.nameJa);
    },
    onApply: (pattern) => {
      console.log('Applied:', pattern.nameJa);
      window.flagSelector.updateTogglePreview(pattern);
    }
  });
});

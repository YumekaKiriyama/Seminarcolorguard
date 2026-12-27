/**
 * Angle Guide - 45度アングル練習用ビジュアルガイド
 * シンプルで分かりやすいデザイン
 */

class AngleGuide {
  constructor() {
    this.overlay = null;
    this.currentCount = 1;
    this.isActive = false;
    this.animationTimer = null;
    this.bpm = 60;
    this.elements = {};
    
    // DOM準備後に初期化
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.init());
    } else {
      this.init();
    }
  }
  
  init() {
    this.overlay = document.getElementById('angle-guide-overlay');
    if (!this.overlay) return;
    
    // ガイドUIを構築
    this.buildUI();
  }
  
  buildUI() {
    this.overlay.innerHTML = `
      <div class="angle-guide-content">
        <!-- 現在のカウント（大きく表示） -->
        <div class="ag-current-count">1</div>
        
        
        <!-- PERFECT表示 -->
        <div class="ag-perfect-display"></div>
      </div>
    `;
    
    // 要素への参照を保持
    this.elements = {
      currentCount: this.overlay.querySelector('.ag-current-count'),
      countItems: [],
      perfectDisplay: this.overlay.querySelector('.ag-perfect-display')
    };
  }
  
  /**
   * ガイドを表示
   */
  show() {
    if (this.overlay) {
      this.overlay.classList.add('visible');
      this.isActive = true;
    }
  }
  
  /**
   * ガイドを非表示
   */
  hide() {
    if (this.overlay) {
      this.overlay.classList.remove('visible');
      this.isActive = false;
    }
    this.stop();
  }
  
  /**
   * カウントを設定
   */
  setCount(count) {
    if (count < 1 || count > 4) return;
    this.currentCount = count;
    
    // 大きなカウント表示を更新
    if (this.elements.currentCount) {
      this.elements.currentCount.textContent = count;
      this.elements.currentCount.classList.remove('pulse');
      void this.elements.currentCount.offsetWidth;
      this.elements.currentCount.classList.add('pulse');
    }
    
    // カウントインジケーターのアクティブ状態を更新
    if (this.elements.countItems) {
      this.elements.countItems.forEach(item => {
        const itemCount = parseInt(item.dataset.count);
        item.classList.toggle('active', itemCount === count);
      });
    }
    
    // guide-countも同期
    const guideCount = document.getElementById('guide-count');
    if (guideCount) guideCount.textContent = count;
    
    // キャプション更新（evaluator.jsの定義に合わせる）
    const captions = {
      1: '体の中心で垂直に立てる',
      2: '右手を下げて右下45度', 
      3: '右手を上げて左下45度',
      4: '水平フラットでピタッと止める'
    };
    const guideCaption = document.getElementById('guide-caption');
    if (guideCaption) guideCaption.textContent = captions[count];
    
    // アバターガイドのカウントも同期
    if (typeof window.syncAvatarGuideCount === 'function') {
      window.syncAvatarGuideCount(count);
    }
    
    // 基礎編用画像を更新
    if (typeof window.updateGuideImage === 'function') {
      window.updateGuideImage(count);
    }
  }
  
  /**
   * PERFECT表示
   */
  showPerfect() {
    if (this.elements.perfectDisplay) {
      this.elements.perfectDisplay.textContent = 'PERFECT!';
      this.elements.perfectDisplay.classList.add('show');
      
      setTimeout(() => {
        this.elements.perfectDisplay.classList.remove('show');
      }, 1000);
    }
    
    // 現在のカウントアイテムもハイライト
    if (this.elements.countItems) {
      this.elements.countItems.forEach(item => {
        if (item.classList.contains('active')) {
          item.classList.add('perfect');
          setTimeout(() => item.classList.remove('perfect'), 1000);
        }
      });
    }
  }
  
  /**
   * 自動再生開始
   */
  start(bpm = 60) {
    this.bpm = bpm;
    this.stop();
    this.show();
    this.currentCount = 1;
    this.setCount(1);
    
    const beatInterval = (60 / bpm) * 1000;
    
    this.animationTimer = setInterval(() => {
      this.currentCount = this.currentCount >= 4 ? 1 : this.currentCount + 1;
      this.setCount(this.currentCount);
    }, beatInterval);
  }
  
  /**
   * 停止
   */
  stop() {
    if (this.animationTimer) {
      clearInterval(this.animationTimer);
      this.animationTimer = null;
    }
  }
}

// グローバルインスタンス
const angleGuide = new AngleGuide();
window.angleGuide = angleGuide;

// モード変更の監視
document.addEventListener('DOMContentLoaded', () => {
  const practiceSelect = document.getElementById('practice-mode');
  if (practiceSelect) {
    practiceSelect.addEventListener('change', (e) => {
      const mode = e.target.value;
      if (mode === 'angle-exercise' || mode === 'vertical-hold') {
        angleGuide.show();
      } else {
        angleGuide.hide();
      }
    });
  }
});

// メインルーチン（各モジュールの初期化とアニメーションループ）
let flagClock;
let previousFlagAngle = 0;
let smoothedRotationSpeed = 0;
let rotationMomentum = 0;
let smoothedTargetAngle = 0;
let isFirstFrame = true;
const POSITION_LERP = 0.25;
const ORBIT_POSITION_LERP = 0.12;  // 円運動中心への位置補間
const ROTATION_RESPONSE = 60;  // 即座に追従
const SPIN_RESPONSE = 80;  // 高速回転時のレスポンス
const MOMENTUM_DECAY = 0.85;  // 慣性を減らして即座に反応

// 現在の練習モード
let currentPracticeCategory = 'basics';
let isPracticePlaying = false;

function init() {
  initScene();
  createFlag();
  flagClock = new THREE.Clock();
  
  // 練習モードUI初期化
  initPracticeModeUI();
  
  animate();
}

// 練習モードUI初期化
function initPracticeModeUI() {
  const categoryTabs = document.getElementById('category-tabs');
  const practiceSelect = document.getElementById('practice-mode');
  const practiceToggle = document.getElementById('practice-toggle');
  
  if (!practiceToggle) return;
  
  // カテゴリタブのイベント
  if (categoryTabs) {
    categoryTabs.addEventListener('click', (e) => {
      const tab = e.target.closest('.category-tab');
      if (!tab) return;
      
      const category = tab.dataset.category;
      currentPracticeCategory = category;
      
      // タブのアクティブ状態を更新
      categoryTabs.querySelectorAll('.category-tab').forEach(t => {
        t.classList.toggle('active', t.dataset.category === category);
      });

      updateModeSelectByCategory(category);
    });
  }
  
  // モード選択イベント
  if (practiceSelect) {
    practiceSelect.addEventListener('change', (e) => {
      const modeId = e.target.value;
      // プルダウンから選んだときもカテゴリタブを同期する。
      const group = practiceSelect.selectedOptions[0]?.parentElement;
      if (categoryTabs && group?.tagName === 'OPTGROUP') {
        currentPracticeCategory = group.id.replace(/-group$/, '');
        categoryTabs.querySelectorAll('.category-tab').forEach(tab => {
          tab.classList.toggle('active', tab.dataset.category === currentPracticeCategory);
        });
      }
      
      if (isPracticePlaying) stopPractice(false);
      evaluator.selectMode(modeId);
      resetPracticeTracking(modeId);
      previousFlagAngle = smoothedRotationSpeed = rotationMomentum = smoothedTargetAngle = 0;
      isFirstFrame = true;
      if (flagGroup) {
        flagGroup.visible = false;
        flagGroup.rotation.set(0, 0, 0);
        flagGroup.scale.setScalar(FLAG_SCALE);
      }
      for (const optgroup of practiceSelect.querySelectorAll('optgroup')) {
        optgroup.hidden = optgroup !== group;
      }
      updateHintText(modeId);
      practiceToggle.style.display = ['angle-exercise', 'single-toss'].includes(modeId) ? 'block' : 'none';
    });
  }
  
  // 練習開始/停止ボタン
  practiceToggle.addEventListener('click', () => {
    if (isPracticePlaying) {
      stopPractice();
    } else {
      startPractice();
    }
  });
  
  if (practiceSelect?.value) practiceSelect.dispatchEvent(new Event('change'));
}

// カテゴリに応じてモード選択を更新
function updateModeSelectByCategory(category) {
  const practiceSelect = document.getElementById('practice-mode');
  if (!practiceSelect) return;
  const firstOption = practiceSelect.querySelector(`optgroup[id="${category}-group"] option`);
  if (firstOption) {
    practiceSelect.value = firstOption.value;
    practiceSelect.dispatchEvent(new Event('change'));
  }
}



// ヒントテキストを更新
function updateHintText(modeId) {
  const hintElement = document.getElementById('tracking-hint');
  if (!hintElement) return;
  
  const hints = {
    'angle-exercise': '両手で握り中：両手で旗を持って、目標角度に合わせてピタッと止めます。',
    'thumb-grip': '指を握ったまま、肘を中心に手首で円を描くと旗が回ります。手を開くと回転を止め、握り直すと続けられます。',
    'single-spin': '',
    'single-toss': TOSS_HINT
  };
  
  hintElement.textContent = hints[modeId] ?? hints['thumb-grip'];
}



// 練習開始
function startPractice() {
  isPracticePlaying = true;
  const btn = document.getElementById('practice-toggle');
  if (btn) {
    btn.textContent = '練習ストップ';
    btn.classList.add('is-playing');
  }
  
  if (typeof evaluator !== 'undefined') {
    evaluator.start();
  }
}

// 練習停止
function stopPractice(showFeedback = true) {
  isPracticePlaying = false;
  if (isTossPracticeMode) {
    const tosses = toss.results;
    if (showFeedback && tosses.length) feedbackPanel.show({ mode: 'シングルトス', tosses });
    toss.reset();
    updateHintText('single-toss');
  }
  const btn = document.getElementById('practice-toggle');
  if (btn) {
    btn.textContent = '練習スタート';
    btn.classList.remove('is-playing');
  }
  if (typeof evaluator !== 'undefined') {
    evaluator.stop(showFeedback);
  }
}

let tossDebugPanel;
if (TOSS_DEBUG) {
  tossDebugPanel = document.createElement('pre');
  tossDebugPanel.hidden = true;
  tossDebugPanel.style.cssText = 'position:fixed;left:10px;bottom:10px;max-width:94vw;white-space:pre-wrap;pointer-events:none;z-index:19;background:#091326e6;color:#fff;padding:10px;font:12px/1.55 monospace;border-radius:10px';
  document.body.appendChild(tossDebugPanel);
  window.addEventListener('keydown', event => {
    if (event.code !== 'Space' || !isTossPracticeMode || feedbackPanel.isVisible ||
        event.altKey || event.ctrlKey || event.metaKey || event.target?.matches?.('input,textarea,select,[contenteditable]')) return;
    event.preventDefault();
    if (!event.repeat) toss.forceRelease(performance.now());
  });
}

function animate() {
  requestAnimationFrame(animate);
  const deltaTime = Math.min(flagClock.getDelta(), 0.05);

  // GRIP中は軽く位置補間し、OPEN中は直前位置で旗を静止させる。
  const now=performance.now();
  const flying = isTossPracticeMode ? toss.frame(now, deltaTime) : null;
  const returning = isTossPracticeMode && toss.returnGain !== null;
  if (isTossPracticeMode && isPracticePlaying && document.getElementById('tracking-status')?.textContent !== '起動失敗') {
    const hint = document.getElementById('tracking-hint');
    if (hint && hint.textContent !== toss.hint()) hint.textContent = toss.hint();
  }
  const motion=spinFrame(now);
  if (motionKind && now-lastHandsSeenAt>95) isPoseDetected=false;
  if (flying && flagGroup) {
    flagGroup.position.set(flying.x, flying.y, 0);
    flagGroup.rotation.z = smoothedTargetAngle = flying.angle;
    flagGroup.scale.setScalar(flying.scale);
    if (flying.end) toss.land();
    rotationMomentum = 0;
  } else if (motion && flagGroup) {
    flagGroup.visible=true;
    const alpha=1-Math.exp(-deltaTime*23);
    flagGroup.position.x+=(motion.x-flagGroup.position.x)*alpha;
    flagGroup.position.y+=(motion.y-flagGroup.position.y)*alpha;
    const diff=motion.angle-flagGroup.rotation.z;
    flagGroup.rotation.z+=Math.atan2(Math.sin(diff),Math.cos(diff))*alpha;
    if (motionKind==='pair') {
      flagGroup.scale.setScalar(3.2);
      flagGroup.position.z*=1-alpha;
    }
    smoothedTargetAngle=flagGroup.rotation.z;
    rotationMomentum=0;
    isFirstFrame=false;
  } else if (isPoseDetected && flagGroup) {
    flagGroup.visible = true;
    
    // 円運動中は位置を安定させる
    const isOrbiting = poseTargetPos.orbitCenter != null;
    const posLerp = isOrbiting ? ORBIT_POSITION_LERP : POSITION_LERP;
    const positionAlpha = 1 - Math.exp(-deltaTime * (isOrbiting ? 6 : 18));
    
    // キャッチ時も通常の手の目標を使用。指定時間で手の位置になじませる。
    const follow = returning ? toss.returnGain : Math.max(posLerp, positionAlpha);
    const dx = poseTargetPos.x - flagGroup.position.x;
    const dy = poseTargetPos.y - flagGroup.position.y;
    let gain = follow;
    if (isTossPracticeMode) {
      const distance = Math.hypot(dx, dy);
      gain = isFirstFrame || !distance ? 1 : Math.min(follow, TOSS.maxFollowSpeed * VIEW_HEIGHT * deltaTime / distance);
    }
    flagGroup.position.x += dx * gain;
    flagGroup.position.y += dy * gain;
    if (isTossPracticeMode && toss.scale != null) {
      const step = TOSS.maxScaleSpeed * deltaTime;
      const diff = (toss.scale - flagGroup.scale.x) * (returning ? follow : 1);
      flagGroup.scale.setScalar(isFirstFrame ? toss.scale : flagGroup.scale.x + THREE.MathUtils.clamp(diff, -step, step));
    }
    const targetZ = typeof poseTargetPos.z === 'number' ? poseTargetPos.z : 0;
    flagGroup.position.z = THREE.MathUtils.lerp(flagGroup.position.z, targetZ, positionAlpha * 0.45);
    // 両手モード時はtracker.jsで動的にスケールを設定するので、片手モード時のみ固定スケール
    const currentControlMode = typeof window.getControlMode === 'function' ? window.getControlMode() : 'none';
    if (currentControlMode !== 'both') {
      flagGroup.scale.setScalar(FLAG_SCALE);
    }

    // 初回フレームは角度を即座に設定
    if (isFirstFrame) {
      smoothedTargetAngle = poseTargetPos.angle;
      flagGroup.rotation.z = poseTargetPos.angle;
      isFirstFrame = false;
    }
    
    // 目標角度を連続的に追跡（360度以上の回転をサポート）
    const targetDelta = poseTargetPos.angle - smoothedTargetAngle;
    smoothedTargetAngle = poseTargetPos.angle;

    // 角速度に応じてレスポンスを動的に調整（速く回すほど追従も速く）
    const absOmega = Math.abs(poseTargetPos.omega);
    const selectedMode = typeof evaluator !== 'undefined' ? evaluator.getCurrentMode() : null;
    const isDirectTwoHandSpin = currentControlMode === 'both' && selectedMode?.id === 'single-spin';
    const rotationResponse = isDirectTwoHandSpin ? 125 :
                absOmega > 1.5 ? SPIN_RESPONSE :
                absOmega > 0.2 ? THREE.MathUtils.lerp(ROTATION_RESPONSE, SPIN_RESPONSE, (absOmega - 0.2) / 1.3) :
                ROTATION_RESPONSE;
    const rotationAlpha = 1 - Math.exp(-deltaTime * rotationResponse);
    
    // 旗の現在角度から目標への差分
    const diff = smoothedTargetAngle - flagGroup.rotation.z;
    const angleDifference = (motionKind || isTossPracticeMode) ? Math.atan2(Math.sin(diff),Math.cos(diff)) : diff;
    
    // 両手スピンは慣性を介さず追従させ、他モード用の慣性も持ち越さない。
    let smoothAngleDelta;
    if (isTossPracticeMode) {
      rotationMomentum = 0;
      const limit = TOSS.maxFollowRadians * deltaTime;
      smoothAngleDelta = THREE.MathUtils.clamp(angleDifference * (returning ? follow : rotationAlpha), -limit, limit);
    } else if (isDirectTwoHandSpin) {
      rotationMomentum = 0;
      smoothAngleDelta = angleDifference * rotationAlpha;
    } else {
      rotationMomentum = rotationMomentum * MOMENTUM_DECAY + angleDifference * (1 - MOMENTUM_DECAY) * 0.4;
      smoothAngleDelta = angleDifference * rotationAlpha + rotationMomentum * 0.15;
    }
    flagGroup.rotation.z += smoothAngleDelta;
    flagGroup.rotation.y = THREE.MathUtils.lerp(flagGroup.rotation.y, 0, positionAlpha * 0.6);
  } else if (flagGroup) {
    // 非検出時: Z軸を滑らかに 0 に戻す
    flagGroup.position.z = THREE.MathUtils.lerp(flagGroup.position.z, 0, 0.08);
    if (motionKind) rotationMomentum=0;
    rotationMomentum *= 0.88;
    if (Math.abs(rotationMomentum)>0.001) {
      flagGroup.rotation.z+=rotationMomentum*0.2;
      smoothedTargetAngle=flagGroup.rotation.z;
    }
  }

  if (flagGroup) {
    let angleDelta = flagGroup.rotation.z - previousFlagAngle;
    if (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
    if (angleDelta < -Math.PI) angleDelta += Math.PI * 2;
    const rawRotationSpeed = deltaTime > 0
      ? THREE.MathUtils.clamp(angleDelta / deltaTime, -12, 12)
      : 0;
    smoothedRotationSpeed += (rawRotationSpeed - smoothedRotationSpeed) * (1 - Math.exp(-deltaTime * 5));
    previousFlagAngle = flagGroup.rotation.z;

    updateFlag(deltaTime, smoothedRotationSpeed);
    
    // 評価システムに現在の角度を送信（基礎編モードで判定）
    if (typeof evaluator !== 'undefined' && isPracticePlaying && !isTossPracticeMode) {
      // evaluator.js と同じ角度座標系に変換
      //   rotation.z=0  → 垂直 → evaluator期待値 90°
      //   rotation.z=-π/2 → 水平 → evaluator期待値 0°
      //   変換式: angleDegrees = rotation.z(度) + 90
      let angleDegrees = flagGroup.rotation.z * 180 / Math.PI + 90;
      while (angleDegrees >  180) angleDegrees -= 360;
      while (angleDegrees < -180) angleDegrees += 360;

      // 旗が実際に検出・グリップされているか確認
      const currentControlMode = typeof window.getControlMode === 'function' ? window.getControlMode() : 'none';
      const flagDetected = isPoseDetected && currentControlMode !== 'none';

      evaluator.update(angleDegrees, flagDetected);
      
      // 手首ランドマーク付きでフレーム記録
      if (typeof motionRecorder !== 'undefined') {
        const lm = typeof window.getLatestPoseLandmarks === 'function'
          ? window.getLatestPoseLandmarks() : null;
        motionRecorder.recordFrame(angleDegrees, flagDetected, lm);
      }
    }
  }

  if (isTossPracticeMode && isPracticePlaying && toss.complete) stopPractice();
  if (tossDebugPanel) {
    tossDebugPanel.hidden = !isTossPracticeMode;
    if (isTossPracticeMode) tossDebugPanel.textContent = toss.diagnostics(now);
  }
  renderer.render(scene, camera);
}

// ページ読み込み完了時に実行
window.addEventListener('DOMContentLoaded', init);
// カラーガードの手具（3Dモデル）と、回転速度に反応する布の変形
let flagGroup, flagMesh, flagMaterial, flagGeometry, flagBaseY, flagBaseZ;
let flagTime = 0;
const BASE_POLE_LENGTH = 1.8;
const FLAG_WIDTH = 1.15;
const FLAG_HEIGHT = BASE_POLE_LENGTH * (1 - 0.66);
const TAB_GRIP_FRACTION = 0.66;
let gripTapes = [];
let tabGripMarker;
// 片手モード・スピン編時の固定スケール
let FLAG_SCALE = 3.2;

// テクスチャ関連
let flagTextureLoader = null;
let currentFlagTexture = null;

function createFlag() {
  flagGroup = new THREE.Group();
  flagGroup.visible = false;
  flagGroup.rotation.order = 'ZXY';
  flagGroup.scale.setScalar(FLAG_SCALE);

  // ========================================
  // カラーガードの旗の構造（正しい向き）：
  // - 原点（Y=0）：タブテープ（布とポールの境目、右手で握る位置）
  // - Y > 0（上方向）：布（シル）とトップキャップ
  // - Y < 0（下方向）：持ち手側ポール（黒テープ2本、ボトムキャップ）
  // ========================================
  
  // ポール全体（BASE_POLE_LENGTH = 1.8）
  // タブ位置を原点(Y=0)として、上に34%、下に66%伸びる
  const poleTopLength = BASE_POLE_LENGTH * (1 - TAB_GRIP_FRACTION); // 0.612 (布側)
  const poleBottomLength = BASE_POLE_LENGTH * TAB_GRIP_FRACTION;    // 1.188 (持ち手側)
  
  // ポールの太さ
  const poleGeo = new THREE.CylinderGeometry(0.032, 0.032, BASE_POLE_LENGTH, 32);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.8, roughness: 0.2 });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  // ポールの中心を配置：上に34%、下に66%なので、中心は (34%-66%)/2 = -16% の位置
  pole.position.y = (poleTopLength - poleBottomLength) / 2;
  flagGroup.add(pole);

  // 黒テープ2本：持ち手側（Y < 0）の1/3と2/3の位置
  const tapeGeometry = new THREE.CylinderGeometry(0.042, 0.042, 0.04, 24);
  const tapeMaterial = new THREE.MeshBasicMaterial({ color: 0x08080a });
  gripTapes = [1/3, 2/3].map((fraction) => {
    const tape = new THREE.Mesh(tapeGeometry, tapeMaterial);
    // Y < 0 の領域に配置
    tape.position.y = -poleBottomLength * fraction;
    flagGroup.add(tape);
    return tape;
  });

  // タブテープ（原点 Y=0 に配置）
  tabGripMarker = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.048, 0.045, 28),
    new THREE.MeshBasicMaterial({ color: 0x08080a })
  );
  tabGripMarker.position.set(0, 0, 0);
  flagGroup.add(tabGripMarker);

  // 布（シル）：タブ（Y=0）から上方向（Y > 0）に伸びる
  flagGeometry = new THREE.PlaneGeometry(FLAG_WIDTH, FLAG_HEIGHT, 52, 36);
  const positions = flagGeometry.attributes.position;
  // 布の左端をポールに固定
  for (let i = 0; i < positions.count; i += 1) {
    positions.setX(i, positions.getX(i) + FLAG_WIDTH / 2);
  }
  flagBaseY = new Float32Array(positions.count);
  flagBaseZ = new Float32Array(positions.count);
  for (let i = 0; i < positions.count; i += 1) {
    flagBaseY[i] = positions.getY(i);
    flagBaseZ[i] = positions.getZ(i);
  }
  flagGeometry.attributes.position.needsUpdate = true;
  flagGeometry.computeVertexNormals();

  // UV座標を設定（テクスチャマッピング用）
  const uvs = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    uvs[i * 2] = x / FLAG_WIDTH;
    uvs[i * 2 + 1] = (y + FLAG_HEIGHT / 2) / FLAG_HEIGHT;
  }
  flagGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

  // 布のマテリアル
  flagMaterial = new THREE.MeshBasicMaterial({
    color: 0xff3366,
    side: THREE.DoubleSide,
    transparent: false
  });
  flagMesh = new THREE.Mesh(flagGeometry, flagMaterial);
  
  // 布をタブ（Y=0）から上方向（Y > 0）に配置
  flagMesh.position.set(0, FLAG_HEIGHT / 2, 0);
  flagGroup.add(flagMesh);

  scene.add(flagGroup);
  
  // テクスチャローダーを初期化
  flagTextureLoader = new THREE.TextureLoader();
}

function updateFlag(deltaTime, rotationSpeed) {
  if (!flagGeometry) return;

  flagTime += deltaTime;
  const positions = flagGeometry.attributes.position;
  const speedInfluence = Math.min(Math.abs(rotationSpeed) * 0.09, 1);
  const amplitude = 0.025 + speedInfluence * 0.09;
  const phaseSpeed = 1.6 + speedInfluence * 4;

  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const y = flagBaseY[i];
    const alongFlag = x / FLAG_WIDTH;
    const acrossFlag = y / FLAG_HEIGHT;
    const wave = Math.sin(flagTime * phaseSpeed - alongFlag * 7.5 + acrossFlag * 2.8);
    const secondaryWave = Math.sin(flagTime * phaseSpeed * 1.28 - alongFlag * 11 + acrossFlag * 1.4);
    const billow = alongFlag * (0.72 * wave + 0.28 * secondaryWave);

    // ポール側を固定し、先端ほど大きくふくらむ布らしい折り目を作る。
    positions.setY(i, y + alongFlag * amplitude * 0.28 * wave);
    positions.setZ(i, flagBaseZ[i] + amplitude * billow);
  }

  positions.needsUpdate = true;
  flagGeometry.computeVertexNormals();
}

// 旗の色をリアルタイムに変更する関数
function changeFlagColor(colorHex) {
  if (flagMaterial) {
    // テクスチャがある場合は削除して単色に戻す
    if (flagMaterial.map) {
      flagMaterial.map.dispose();
      flagMaterial.map = null;
    }
    if (currentFlagTexture) {
      currentFlagTexture.dispose();
      currentFlagTexture = null;
    }
    // 頂点カラーを無効化
    if (flagMaterial.vertexColors) {
      flagMaterial.vertexColors = false;
    }
    flagMaterial.color.setHex(colorHex);
    flagMaterial.needsUpdate = true;
    console.log('Flag color changed to:', colorHex.toString(16));
  }
}

/**
 * SVG ファイルを Canvas に描画し Three.js CanvasTexture に変換する。
 * TextureLoader は SVG を直接扱えないため、img→canvas 経由で読み込む。
 */
function loadSVGTexture(svgPath, onSuccess, onError) {
  const img = new Image();
  img.crossOrigin = 'anonymous';

  img.onload = () => {
    // 旗の縦横比（FLAG_WIDTH : FLAG_HEIGHT ≈ 1.88:1）に合わせたCanvas
    const canvas = document.createElement('canvas');
    canvas.width  = 1024;
    canvas.height = Math.round(1024 * (FLAG_HEIGHT / FLAG_WIDTH));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS   = THREE.ClampToEdgeWrapping;
    texture.wrapT   = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 4;
    texture.flipY   = true;
    onSuccess(texture);
  };

  img.onerror = (err) => {
    console.warn('SVG load failed:', svgPath, err);
    if (onError) onError(err);
  };

  img.src = svgPath;
}

// 旗のテクスチャを変更する関数
function changeFlagTexture(texturePath, colors) {
  if (!flagMaterial) {
    console.warn('flagMaterial not ready');
    return;
  }

  // テクスチャローダーを初期化
  if (!flagTextureLoader) {
    flagTextureLoader = new THREE.TextureLoader();
  }

  // 頂点カラーをリセット
  if (flagMaterial.vertexColors) {
    flagMaterial.vertexColors = false;
    flagMaterial.needsUpdate = true;
  }

  // 既存のテクスチャを破棄
  if (currentFlagTexture) {
    currentFlagTexture.dispose();
    currentFlagTexture = null;
  }
  if (flagMaterial.map) {
    flagMaterial.map.dispose();
    flagMaterial.map = null;
  }

  // テクスチャ適用の共通処理
  const applyTexture = (texture) => {
    currentFlagTexture = texture;
    flagMaterial.map = texture;
    flagMaterial.color.setHex(0xffffff);
    flagMaterial.needsUpdate = true;
  };

  const fallback = () => {
    if (colors && colors.length > 0) createGradientFlag(colors);
  };

  // SVG は Canvas 経由、それ以外は TextureLoader
  if (texturePath.toLowerCase().endsWith('.svg')) {
    loadSVGTexture(texturePath, applyTexture, fallback);
  } else {
    flagTextureLoader.load(
      texturePath,
      applyTexture,
      undefined,
      fallback
    );
  }
}

// グラデーション旗を作成する関数（鮮やかなストライプ柄）
function createGradientFlag(colors) {
  if (!flagMaterial || !flagGeometry) return;
  
  console.log('Creating gradient flag with colors:', colors);
  
  // テクスチャをクリア
  if (flagMaterial.map) {
    flagMaterial.map.dispose();
    flagMaterial.map = null;
  }
  if (currentFlagTexture) {
    currentFlagTexture.dispose();
    currentFlagTexture = null;
  }
  
  // 頂点カラーを使用してストライプグラデーションを実現
  const positions = flagGeometry.attributes.position;
  const colorAttr = new Float32Array(positions.count * 3);
  
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    
    // 斜めストライプを作成（旗らしいデザイン）
    const normalizedX = x / FLAG_WIDTH; // 0 to 1
    const normalizedY = (y + FLAG_HEIGHT / 2) / FLAG_HEIGHT; // 0 to 1
    
    // 斜めストライプの位置を計算
    const stripePos = (normalizedX * 0.7 + normalizedY * 0.3);
    
    // カラーをインターポレート（より鮮やかに）
    const colorIndex = Math.min(Math.floor(stripePos * (colors.length - 1)), colors.length - 2);
    const t = (stripePos * (colors.length - 1)) - colorIndex;
    
    const color1 = new THREE.Color(colors[colorIndex]);
    const color2 = new THREE.Color(colors[Math.min(colorIndex + 1, colors.length - 1)]);
    
    const blendedColor = new THREE.Color().lerpColors(color1, color2, t);
    
    // 色の彩度を上げて鮮やかに
    const hsl = {};
    blendedColor.getHSL(hsl);
    blendedColor.setHSL(hsl.h, Math.min(hsl.s * 1.2, 1), Math.min(hsl.l * 1.1, 0.9));
    
    colorAttr[i * 3] = blendedColor.r;
    colorAttr[i * 3 + 1] = blendedColor.g;
    colorAttr[i * 3 + 2] = blendedColor.b;
  }
  
  flagGeometry.setAttribute('color', new THREE.BufferAttribute(colorAttr, 3));
  
  // マテリアルを頂点カラー対応に更新
  flagMaterial.vertexColors = true;
  flagMaterial.color.setHex(0xffffff);
  flagMaterial.needsUpdate = true;
  
  console.log('Gradient flag created');
}

// パターンデータから旗を適用する関数
function applyFlagPattern(pattern) {
  if (!pattern) return;
  
  if (pattern.texture) {
    changeFlagTexture(pattern.texture, pattern.colors);
  } else if (pattern.colors && pattern.colors.length > 0) {
    if (pattern.colors.length === 1) {
      changeFlagColor(parseInt(pattern.colors[0].replace('#', ''), 16));
    } else {
      createGradientFlag(pattern.colors);
    }
  }
}

// グローバルに公開
window.changeFlagTexture = changeFlagTexture;
window.createGradientFlag = createGradientFlag;
window.applyFlagPattern = applyFlagPattern;
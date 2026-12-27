// カラーガードの手具（3Dモデル）と、握りの移動速度に反応する布の変形
let flagGroup, flagSpinGroup, flagMesh, flagMaterial, flagGeometry, flagBaseX, flagBaseY, flagBaseZ;
let flagTime = 0;
const CLOTH={
  idleSpeed:.045, fullSpeed:2.6, maxDrag:.21, extension:.045,
  response:15, maxChange:1.6, maxDt:.05,
  idleRipple:.001, ripple:.016, idleRate:1.4, movingRate:5.2
};
const cloth={previous:null,drag:new THREE.Vector3(),view:null};
const BASE_POLE_LENGTH = 1.8;
const FLAG_WIDTH = 1.15;

const TAB_GRIP_FRACTION = 0.66;
const POLE_HANDLE_LENGTH = BASE_POLE_LENGTH * TAB_GRIP_FRACTION;
const POLE_FLAG_LENGTH = BASE_POLE_LENGTH - POLE_HANDLE_LENGTH;
const FLAG_HEIGHT = POLE_FLAG_LENGTH;
const LEFT_GRIP_Y = -POLE_HANDLE_LENGTH / 2;
const RIGHT_GRIP_Y = POLE_FLAG_LENGTH / 2;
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
  // 外側は旗の位置・ポール方向、内側はポール（ローカルY軸）まわりの360度スピンを担当。
  flagSpinGroup = new THREE.Group();
  flagGroup.add(flagSpinGroup);

  // ========================================
  // カラーガードの旗の構造（正しい向き）：
  // - 原点（Y=0）：タブテープ（布とポールの境目）
  // - Y > 0（上方向）：布（シル）とトップキャップ
  // - Y < 0（下方向）：持ち手側ポール（黒テープ2本、ボトムキャップ）
  // ========================================
  
  // ポール全体（BASE_POLE_LENGTH = 1.8）
  // タブ位置を原点(Y=0)として、上に34%、下に66%伸びる
  const poleTopLength = POLE_FLAG_LENGTH; // 0.612 (布側)
  const poleBottomLength = POLE_HANDLE_LENGTH;    // 1.188 (持ち手側)
  
  // ポールの太さ
  const poleGeo = new THREE.CylinderGeometry(0.032, 0.032, BASE_POLE_LENGTH, 32);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.8, roughness: 0.2 });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  // ポールの中心を配置：上に34%、下に66%なので、中心は (34%-66%)/2 = -16% の位置
  pole.position.y = (poleTopLength - poleBottomLength) / 2;
  flagSpinGroup.add(pole);

  // 黒テープ2本：持ち手側（Y < 0）の1/3と2/3の位置
  const tapeGeometry = new THREE.CylinderGeometry(0.042, 0.042, 0.04, 24);
  const tapeMaterial = new THREE.MeshBasicMaterial({ color: 0x08080a });
  gripTapes = [1/3, 2/3].map((fraction) => {
    const tape = new THREE.Mesh(tapeGeometry, tapeMaterial);
    // Y < 0 の領域に配置
    tape.position.y = -poleBottomLength * fraction;
    flagSpinGroup.add(tape);
    return tape;
  });

  // タブテープ（原点 Y=0 に配置）
  tabGripMarker = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.048, 0.045, 28),
    new THREE.MeshBasicMaterial({ color: 0x08080a })
  );
  tabGripMarker.position.set(0, 0, 0);
  flagSpinGroup.add(tabGripMarker);

  // 布（シル）：タブ（Y=0）から上方向（Y > 0）に伸びる
  flagGeometry = new THREE.PlaneGeometry(FLAG_WIDTH, FLAG_HEIGHT, 52, 36);
  const positions = flagGeometry.attributes.position;
  // 布の左端をポールに固定
  for (let i = 0; i < positions.count; i += 1) {
    positions.setX(i, i % (flagGeometry.parameters.widthSegments+1)===0 ? 0 : positions.getX(i) + FLAG_WIDTH / 2);
  }
  cloth.previous=null;
  flagBaseX = new Float32Array(positions.count);
  flagBaseY = new Float32Array(positions.count);
  flagBaseZ = new Float32Array(positions.count);
  for (let i = 0; i < positions.count; i += 1) {
    flagBaseX[i] = positions.getX(i);
    flagBaseY[i] = positions.getY(i);
    flagBaseZ[i] = positions.getZ(i);
  }
  flagGeometry.attributes.position.needsUpdate = true;
  flagGeometry.computeVertexNormals();

  // UV座標を設定（テクスチャマッピング用）
  const uvs = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    const x = flagBaseX[i];
    const y = flagBaseY[i];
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
  // r128の標準の色空間処理を保ち、裏面のサンプリング時だけUを反転。
  flagMaterial.onBeforeCompile=shader=>{
    const mapChunk=THREE.ShaderChunk.map_fragment.replace(
      'texture2D( map, vUv )',
      'texture2D( map, gl_FrontFacing ? vUv : vec2(1.0 - vUv.x, vUv.y) )');
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',mapChunk);
  };
  flagMesh = new THREE.Mesh(flagGeometry, flagMaterial);
  flagMesh.frustumCulled=false;
  
  // 布をタブ（Y=0）から上方向（Y > 0）に配置
  flagMesh.position.set(0, FLAG_HEIGHT / 2, 0);
  flagSpinGroup.add(flagMesh);

  scene.add(flagGroup);
  
  // テクスチャローダーを初期化
  flagTextureLoader = new THREE.TextureLoader();
}

function clothDrag(dt) {
  // 変形前の布中央の移動を使う。視点の回転とズームは風に含めない。
  const q=flagGroup.quaternion.clone().multiply(flagSpinGroup.quaternion);
  const scale=flagGroup.scale.x;
  const center=new THREE.Vector3(FLAG_WIDTH/2,FLAG_HEIGHT/2,0)
    .multiplyScalar(scale).applyQuaternion(q).add(flagGroup.position);
  if (!flagGroup.visible || cloth.view!==bodyView || !cloth.previous) {
    cloth.view=bodyView;
    cloth.previous=flagGroup.visible ? center : null;
    cloth.drag.set(0,0,0);
    return;
  }
  const desired=center.clone().sub(cloth.previous).applyQuaternion(q.invert())
    .multiplyScalar(-1/(dt*scale));
  cloth.previous.copy(center);
  const speed=desired.length();
  // 向きは移動と逆、強さは滑らかに飽和。布の長さ方向の伸びだけを制限。
  desired.setLength(CLOTH.maxDrag*Math.tanh(Math.max(0,speed-CLOTH.idleSpeed)/CLOTH.fullSpeed));
  desired.x=Math.min(CLOTH.extension,desired.x);
  const change=desired.sub(cloth.drag).multiplyScalar(1-Math.exp(-dt*CLOTH.response));
  cloth.drag.add(change.clampLength(0,CLOTH.maxChange*dt));
}

function updateFlag(deltaTime,roll) {
  if (!flagGeometry || deltaTime<=0) return;
  const dt=Math.min(deltaTime,CLOTH.maxDt);
  flagSpinGroup.quaternion.copy(roll);
  clothDrag(dt);
  const d=cloth.drag;
  const amount=d.length()/CLOTH.maxDrag;
  const amplitude=CLOTH.idleRipple+CLOTH.ripple*amount;
  flagTime+=dt*(CLOTH.idleRate+CLOTH.movingRate*amount);
  const positions=flagGeometry.attributes.position;
  for (let i=0;i<positions.count;i++) {
    const x=flagBaseX[i],y=flagBaseY[i];
    const u=x/FLAG_WIDTH,v=y/FLAG_HEIGHT;
    const bend=u*u;
    const wave=.72*Math.sin(flagTime-u*7.5+v*2.8)+
      .28*Math.sin(flagTime*1.28-u*11+v*1.4);
    // 変形は常に元の頂点から計算し、縫い付け側 u=0 を完全固定。
    positions.setXYZ(i,x+bend*d.x,y+bend*d.y,
      flagBaseZ[i]+bend*(d.z+amplitude*wave));
  }
  positions.needsUpdate=true;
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
    const x = flagBaseX[i];
    const y = flagBaseY[i];
    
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
// 体育館ミニシーン内で旗と関節可動アバターのお手本を再生する独立モジュール。
let avatarGuideScene;
let avatarGuideCamera;
let avatarGuideRenderer;
let avatarGuideClock;
let avatarGuideFlag;
let avatarGuideCloth;
let avatarGuideClothPositions;
let avatarGuideBaseY;
let avatarGuideBaseZ;
let avatarGuideRightHand;
let avatarGuideLeftHand;
let avatarGuideRightArm;
let avatarGuideLeftArm;
let avatarGuideArrow;
let avatarGuideMode = 'thumb';
let avatarGuideLastCount = -1;
let avatarGuideResizeObserver;
const AVATAR_POLE_LENGTH = 1.9;
const AVATAR_SIL_WIDTH = 1.02;
const AVATAR_SIL_HEIGHT = AVATAR_POLE_LENGTH * 0.34;
// スピン編のサイクル（速め）
const AVATAR_CYCLE_SECONDS_SPIN = 3.2;
// 基礎編（アングル練習）のサイクル：BPM 20 = 1カウント3秒 × 4カウント = 12秒
const AVATAR_CYCLE_SECONDS_ANGLE = 12.0;

const AVATAR_MODES = {
  thumb: {
    title: '片手サムグリップ',
    badges: ['R GRIP', 'L OPEN'],
    steps: ['親指でタブ位置を握る', '手首を返してポールを送る', '手の甲を返して一周', '親指を支点に握り直す'],
    category: 'spins',
    animationType: 'spin'
  },
  single: {
    title: '両手シングルスピン',
    badges: ['R GRIP', 'L GRIP'],
    steps: ['右手でタブを保持する', '軸を崩さず手首を返す', '左手で下側を受け取る', '左右を入れ替えて続ける'],
    category: 'spins',
    animationType: 'spin'
  },
  // 基礎編モード
  'angle-exercise': {
    title: '45度アングル練習',
    badges: ['R GRIP', 'L GRIP'],
    steps: ['体の中心で垂直に立てる', '右手を下げて右下45度', '右手を上げて左下45度', '水平フラットでピタッと止める'],
    category: 'basics',
    animationType: 'angle',
    angles: [90, -45, -135, 0]  // カウント1:垂直90°、2:右下-45°、3:左下-135°、4:水平0°
  },
  'vertical-hold': {
    title: '垂直キープ',
    badges: ['R GRIP', 'HOLD'],
    steps: ['旗を真上に構える', 'まっすぐキープ', 'ブレないように', '最後まで維持'],
    category: 'basics',
    animationType: 'hold',
    angles: [90, 90, 90, 90]
  }
};

function initAvatarGuide() {
  const canvas = document.getElementById('guide-canvas');
  const selector = document.getElementById('guide-mode');
  if (!canvas || !selector || typeof THREE === 'undefined') return;

  avatarGuideScene = new THREE.Scene();
  avatarGuideCamera = new THREE.OrthographicCamera(-2.2, 2.2, 1.55, -1.55, 0.1, 40);
  avatarGuideCamera.position.set(0, 0, 10);
  avatarGuideCamera.lookAt(0, 0, 0);
  avatarGuideRenderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  avatarGuideRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  avatarGuideRenderer.setClearColor(0x000000, 0);
  avatarGuideRenderer.outputEncoding = THREE.sRGBEncoding;
  avatarGuideRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  avatarGuideRenderer.toneMappingExposure = 0.88;

  createGymBackdrop();
  addAvatarLighting();
  createAvatarBody();
  createAvatarFlag();
  createAvatarHands();
  createAvatarSpinArrow();

  avatarGuideClock = new THREE.Clock();
  selector.addEventListener('change', () => setAvatarGuideMode(selector.value));
  setAvatarGuideMode(selector.value);
  resizeAvatarGuide();
  if (typeof ResizeObserver !== 'undefined') {
    avatarGuideResizeObserver = new ResizeObserver(resizeAvatarGuide);
    avatarGuideResizeObserver.observe(canvas.parentElement);
  }
  window.addEventListener('resize', resizeAvatarGuide);
  requestAnimationFrame(animateAvatarGuide);
}

function createGymBackdrop() {
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.1), new THREE.MeshBasicMaterial({ color: 0x26374a }));
  wall.position.set(0, 0.05, -2.8);
  avatarGuideScene.add(wall);
  const wallBand = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.12), new THREE.MeshBasicMaterial({ color: 0x607a8c }));
  wallBand.position.set(0, -0.68, -2.72);
  avatarGuideScene.add(wallBand);

  const court = new THREE.Shape();
  court.moveTo(-2.6, -1.45);
  court.lineTo(2.6, -1.45);
  court.lineTo(1.7, -0.73);
  court.lineTo(-1.7, -0.73);
  court.closePath();
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(court), new THREE.MeshBasicMaterial({ color: 0x876f56, side: THREE.DoubleSide }));
  floor.position.z = -2.55;
  avatarGuideScene.add(floor);

  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xe9dfbd, transparent: true, opacity: 0.65 });
  const lines = [
    [[-2.2, -1.28, -2.48], [2.2, -1.28, -2.48]],
    [[-1.7, -0.75, -2.48], [1.7, -0.75, -2.48]],
    [[-1.2, -1.44, -2.47], [-0.72, -0.74, -2.47]],
    [[1.2, -1.44, -2.47], [0.72, -0.74, -2.47]],
    [[0, -1.43, -2.46], [0, -0.74, -2.46]]
  ];
  lines.forEach((line) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(line.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    avatarGuideScene.add(new THREE.Line(geometry, lineMaterial));
  });
  [-1.6, -0.8, 0, 0.8, 1.6].forEach((x) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.1), new THREE.MeshBasicMaterial({ color: 0xd9edff, transparent: true, opacity: 0.78 }));
    panel.position.set(x, 1.33, -2.65);
    avatarGuideScene.add(panel);
  });
}

function addAvatarLighting() {
  avatarGuideScene.add(new THREE.AmbientLight(0xfff2e3, 0.72));
  const key = new THREE.DirectionalLight(0xffdfc1, 1.15);
  key.position.set(-2.7, 3.2, 5);
  avatarGuideScene.add(key);
  const fill = new THREE.DirectionalLight(0x8bc9ff, 0.55);
  fill.position.set(3.2, 0.5, 3.5);
  avatarGuideScene.add(fill);
  const rim = new THREE.DirectionalLight(0xffa0cc, 0.65);
  rim.position.set(0, -2, -2);
  avatarGuideScene.add(rim);
}

function addAvatarMesh(geometry, material, position, scale) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = true;
  avatarGuideScene.add(mesh);
  return mesh;
}

function createAvatarBody() {
  const shirt = new THREE.MeshStandardMaterial({ color: 0x314d78, roughness: 0.72 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x202c3c, roughness: 0.82 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd29b78, roughness: 0.53 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x332a28, roughness: 0.9 });
  const shoes = new THREE.MeshStandardMaterial({ color: 0xf0f2ed, roughness: 0.6 });
  const eyes = new THREE.MeshStandardMaterial({ color: 0x302a2a, roughness: 0.45 });
  const eyeLight = new THREE.MeshStandardMaterial({ color: 0xf8eee0, roughness: 0.3 });

  addAvatarMesh(new THREE.SphereGeometry(0.2, 24, 18), skin, [-0.58, 0.91, -0.06], [0.83, 1.05, 0.82]);
  addAvatarMesh(new THREE.SphereGeometry(0.205, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, [-0.58, 1.01, -0.025], [0.94, 0.7, 0.9]);
  addAvatarMesh(new THREE.SphereGeometry(0.018, 10, 8), eyes, [-0.625, 0.94, 0.103], [1, 0.82, 0.52]);
  addAvatarMesh(new THREE.SphereGeometry(0.018, 10, 8), eyes, [-0.535, 0.94, 0.103], [1, 0.82, 0.52]);
  addAvatarMesh(new THREE.SphereGeometry(0.006, 8, 6), eyeLight, [-0.631, 0.947, 0.114]);
  addAvatarMesh(new THREE.SphereGeometry(0.006, 8, 6), eyeLight, [-0.541, 0.947, 0.114]);
  addAvatarMesh(new THREE.SphereGeometry(0.022, 10, 8), skin, [-0.58, 0.89, 0.105], [0.72, 0.76, 0.7]);
  addAvatarMesh(new THREE.SphereGeometry(0.038, 12, 8), eyes, [-0.58, 0.825, 0.095], [1.25, 0.34, 0.4]);
  addAvatarMesh(new THREE.CylinderGeometry(0.075, 0.085, 0.18, 16), skin, [-0.58, 0.65, -0.04]);
  addAvatarMesh(new THREE.SphereGeometry(0.33, 22, 18), shirt, [-0.58, 0.18, -0.08], [0.88, 1.42, 0.66]);
  addAvatarMesh(new THREE.SphereGeometry(0.25, 20, 16), pants, [-0.58, -0.48, -0.08], [1.12, 0.75, 0.72]);

  [-0.7, -0.46].forEach((x) => {
    addAvatarLimb(x, -0.58, x - 0.02, -1.14, 0.105, pants);
    addAvatarJoint(x - 0.02, -1.14, pants, 0.1);
    addAvatarLimb(x - 0.02, -1.14, x, -1.38, 0.09, pants);
    addAvatarMesh(new THREE.SphereGeometry(0.12, 16, 10), shoes, [x + 0.03, -1.39, 0.03], [1.3, 0.48, 1.8]);
  });
}

function addAvatarLimb(x1, y1, x2, y2, radius, material) {
  const start = new THREE.Vector3(x1, y1, -0.06);
  const end = new THREE.Vector3(x2, y2, -0.06);
  const direction = new THREE.Vector3().subVectors(end, start);
  const limb = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius, direction.length(), 14), material);
  limb.position.copy(start).add(end).multiplyScalar(0.5);
  limb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  avatarGuideScene.add(limb);
}

function addAvatarJoint(x, y, material, radius) {
  addAvatarMesh(new THREE.SphereGeometry(radius, 14, 12), material, [x, y, -0.04]);
}

function createPalmShape(width, height) {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.28, -height * 0.48);
  shape.quadraticCurveTo(-width * 0.48, -height * 0.46, -width * 0.47, -height * 0.2);
  shape.lineTo(-width * 0.42, height * 0.3);
  shape.quadraticCurveTo(-width * 0.4, height * 0.51, -width * 0.24, height * 0.48);
  shape.lineTo(width * 0.24, height * 0.48);
  shape.quadraticCurveTo(width * 0.42, height * 0.5, width * 0.43, height * 0.28);
  shape.lineTo(width * 0.39, -height * 0.2);
  shape.quadraticCurveTo(width * 0.37, -height * 0.47, width * 0.2, -height * 0.48);
  shape.closePath();
  return shape;
}

function createAvatarFlag() {
  avatarGuideFlag = new THREE.Group();
  avatarGuideScene.add(avatarGuideFlag);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, AVATAR_POLE_LENGTH, 18),
    new THREE.MeshStandardMaterial({ color: 0xeaf0f4, metalness: 0.7, roughness: 0.25 })
  );
  pole.position.y = AVATAR_POLE_LENGTH * (0.5 - 0.66);
  avatarGuideFlag.add(pole);
  avatarGuideFlag.add(new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.046, 0.07, 16),
    new THREE.MeshStandardMaterial({ color: 0x15191e, roughness: 0.7 })
  ));

  const geometry = new THREE.PlaneGeometry(AVATAR_SIL_WIDTH, AVATAR_SIL_HEIGHT, 26, 16);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 1) positions.setX(i, positions.getX(i) + AVATAR_SIL_WIDTH / 2);
  avatarGuideBaseY = new Float32Array(positions.count);
  avatarGuideBaseZ = new Float32Array(positions.count);
  for (let i = 0; i < positions.count; i += 1) {
    avatarGuideBaseY[i] = positions.getY(i);
    avatarGuideBaseZ[i] = positions.getZ(i);
  }
  avatarGuideClothPositions = positions;
  avatarGuideCloth = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: 0xff6fae, roughness: 0.4, side: THREE.DoubleSide })
  );
  avatarGuideCloth.position.set(0, AVATAR_SIL_HEIGHT / 2, 0.02);
  avatarGuideFlag.add(avatarGuideCloth);
}

function createAvatarFinger(parent, definition, skin, nailMaterial, isThumb) {
  const bones = definition.lengths.map((_, index) => {
    const radius = isThumb ? 0.038 : 0.035 - index * 0.003;
    const bone = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius, 1, 12), skin);
    parent.add(bone);
    return bone;
  });
  const joints = definition.lengths.map((_, index) => {
    const joint = new THREE.Mesh(new THREE.SphereGeometry(index === 0 ? 0.04 : 0.032, 12, 10), skin);
    parent.add(joint);
    return joint;
  });
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.031, 12, 10), skin);
  parent.add(tip);
  const nail = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), nailMaterial);
  nail.scale.set(0.78, 0.55, 0.38);
  parent.add(nail);
  return { ...definition, bones, joints, tip, nail, isThumb };
}

function createAvatarHand(side, position, facing, colors) {
  const root = new THREE.Group();
  root.position.set(position[0], position[1], position[2]);
  root.rotation.z = facing;
  root.userData.side = side;
  avatarGuideFlag.add(root);
  const skin = new THREE.MeshStandardMaterial({ color: colors.skin, roughness: 0.48 });
  const dorsal = new THREE.MeshStandardMaterial({ color: colors.dorsal, roughness: 0.42, metalness: 0.06 });
  const palmGeometry = new THREE.ExtrudeGeometry(createPalmShape(0.43, 0.56), {
    depth: 0.1,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.026,
    bevelThickness: 0.03,
    curveSegments: 8
  });
  palmGeometry.translate(0, 0, -0.05);
  root.add(new THREE.Mesh(palmGeometry, skin));
  const backPlate = new THREE.Mesh(new THREE.ShapeGeometry(createPalmShape(0.31, 0.38), 10), dorsal);
  backPlate.position.z = 0.085;
  root.add(backPlate);

  const definitions = [
    { name: 'index', x: -0.15, y: 0.21, lengths: [0.17, 0.135, 0.105], spread: -0.08 },
    { name: 'middle', x: -0.05, y: 0.23, lengths: [0.19, 0.15, 0.115], spread: -0.025 },
    { name: 'ring', x: 0.055, y: 0.22, lengths: [0.18, 0.14, 0.11], spread: 0.035 },
    { name: 'pinky', x: 0.15, y: 0.18, lengths: [0.145, 0.11, 0.09], spread: 0.1 }
  ];
  const nail = new THREE.MeshStandardMaterial({ color: 0xffe1d2, roughness: 0.3 });
  const fingers = definitions.map((definition) => createAvatarFinger(root, definition, skin, nail, false));
  fingers.push(createAvatarFinger(root, {
    name: 'thumb', x: -0.18, y: -0.05, lengths: [0.15, 0.12, 0.09], spread: 0
  }, skin, nail, true));
  return { root, fingers, side };
}

function createAvatarHands() {
  avatarGuideRightHand = createAvatarHand('Right', [-0.2, 0, 0.28], -Math.PI / 2, { skin: 0xc98d68, dorsal: 0x1d9e8a });
  avatarGuideLeftHand = createAvatarHand('Left', [0.22, -0.86, 0.28], Math.PI / 2, { skin: 0xdba27e, dorsal: 0x4f80dc });
  avatarGuideRightArm = createAvatarArm('Right', avatarGuideRightHand, 0x3c5a85);
  avatarGuideLeftArm = createAvatarArm('Left', avatarGuideLeftHand, 0x536e9a);
}

function createAvatarArm(side, hand, sleeveColor) {
  const upperMaterial = new THREE.MeshStandardMaterial({ color: sleeveColor, roughness: 0.78 });
  const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xc9906f, roughness: 0.58 });
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.105, 1, 12), upperMaterial);
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.075, 1, 12), skinMaterial);
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), skinMaterial);
  avatarGuideScene.add(upper, forearm, elbow);
  return { side, hand, upper, forearm, elbow };
}

function placeAvatarSegment(mesh, start, end) {
  const direction = new THREE.Vector3().subVectors(end, start);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  mesh.scale.y = direction.length();
}

function updateAvatarArm(arm) {
  avatarGuideFlag.updateMatrixWorld(true);
  const wrist = arm.hand.root.getWorldPosition(new THREE.Vector3());
  const shoulder = new THREE.Vector3(arm.side === 'Right' ? -0.72 : -0.36, 0.24, 0.02);
  const elbow = new THREE.Vector3(
    (shoulder.x + wrist.x) * 0.5 + (arm.side === 'Right' ? -0.18 : 0.18),
    (shoulder.y + wrist.y) * 0.5 + 0.14,
    0.02
  );
  arm.elbow.position.copy(elbow);
  placeAvatarSegment(arm.upper, shoulder, elbow);
  placeAvatarSegment(arm.forearm, elbow, wrist);
}

function animateAvatarFinger(hand, grip, phase) {
  hand.fingers.forEach((finger, fingerIndex) => {
    const { x, y, lengths, spread, isThumb } = finger;
    let cursor = new THREE.Vector3(x, y, 0.09);
    let angle = isThumb ? 0.1 + grip * 0.24 : Math.PI / 2 + spread - grip * 0.5;
    finger.bones.forEach((bone, index) => {
      finger.joints[index].position.copy(cursor);
      angle -= grip * (isThumb ? 0.24 : 0.21);
      const length = lengths[index];
      const next = new THREE.Vector3(
        cursor.x + Math.cos(angle) * length,
        cursor.y + Math.sin(angle) * length,
        cursor.z + Math.sin(phase + fingerIndex) * 0.01
      );
      placeAvatarSegment(bone, cursor, next);
      cursor = next;
    });
    finger.tip.position.copy(cursor);
    finger.nail.position.set(cursor.x, cursor.y + 0.012, cursor.z + 0.02);
  });
}

function createAvatarSpinArrow() {
  avatarGuideArrow = new THREE.Group();
  avatarGuideArrow.position.set(0, 0, -0.55);
  const arc = new THREE.Mesh(
    new THREE.TorusGeometry(0.53, 0.012, 8, 64, Math.PI * 1.58),
    new THREE.MeshBasicMaterial({ color: 0x91eaff, transparent: true, opacity: 0.9 })
  );
  avatarGuideArrow.add(arc);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.16, 12), new THREE.MeshBasicMaterial({ color: 0xd0f7ff }));
  head.position.set(0, 0.53, 0.01);
  head.rotation.z = -Math.PI / 2;
  avatarGuideArrow.add(head);
  avatarGuideScene.add(avatarGuideArrow);
}

// 基礎編用画像マップ
const BASICS_IMAGES = {
  1: 'images/count1.png',
  2: 'images/count2.png',
  3: 'images/count3.png',
  4: 'images/count4.png'
};

// 基礎編の画像を更新する関数
function updateGuideImage(count) {
  const img = document.getElementById('guide-image');
  if (!img) return;
  const src = BASICS_IMAGES[count] || BASICS_IMAGES[1];
  if (img.src !== src) img.src = src;
}

// 外部から画像カウントを更新するグローバル関数
window.updateGuideImage = updateGuideImage;

function setAvatarGuideMode(mode) {
  avatarGuideMode = mode in AVATAR_MODES ? mode : 'off';
  const windowElement = document.getElementById('guide-window');
  const selector = document.getElementById('guide-mode');
  const practiceSelector = document.getElementById('practice-mode');
  if (!windowElement) return;
  windowElement.classList.toggle('is-off', avatarGuideMode === 'off');
  if (avatarGuideMode === 'off') return;
  const config = AVATAR_MODES[avatarGuideMode];
  
  // 基礎編モードの判定（画像表示 vs 3Dキャンバス）
  const guideStage = document.querySelector('.guide-stage');
  const isBasics = config.category === 'basics';
  if (guideStage) {
    guideStage.classList.toggle('use-image', isBasics);
  }
  if (isBasics) {
    updateGuideImage(1);
  }
  document.getElementById('guide-title').textContent = config.title;
  
  // 両方のセレクターを同期
  if (selector && selector.value !== avatarGuideMode) selector.value = avatarGuideMode;
  if (practiceSelector) {
    // practice-modeセレクターの対応するIDを設定
    const practiceId = mode === 'thumb' ? 'thumb-grip' : mode === 'single' ? 'single-spin' : mode;
    if (practiceSelector.value !== practiceId) {
      // オプションが存在するか確認
      const option = practiceSelector.querySelector(`option[value="${practiceId}"]`);
      if (option) practiceSelector.value = practiceId;
    }
  }
  
  document.getElementById('guide-right-badge').textContent = config.badges[0];
  document.getElementById('guide-left-badge').textContent = config.badges[1];
  
  // 基礎編は左手を非表示、スピン編のsingleは左手表示
  const showLeft = avatarGuideMode === 'single';
  document.getElementById('guide-left-badge').hidden = !showLeft;
  if (avatarGuideLeftHand && avatarGuideLeftHand.root) {
    avatarGuideLeftHand.root.visible = showLeft;
  }
  if (avatarGuideLeftArm) {
    avatarGuideLeftArm.upper.visible = showLeft;
    avatarGuideLeftArm.forearm.visible = showLeft;
    avatarGuideLeftArm.elbow.visible = showLeft;
  }
  avatarGuideLastCount = -1;
}

// 外部からモードを設定するためのグローバル関数
window.setAvatarGuideMode = setAvatarGuideMode;

// 外部から同期されるカウント（練習モードからの同期用）
let syncedCount = null;
let syncedCountPhase = 0;

// 練習モードからカウントを同期する関数
window.syncAvatarGuideCount = function(count, phase = 0) {
  syncedCount = count;
  syncedCountPhase = phase;
};

function resizeAvatarGuide() {
  if (!avatarGuideRenderer || !avatarGuideCamera) return;
  const canvas = avatarGuideRenderer.domElement;
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  const halfHeight = 1.55;
  avatarGuideCamera.left = -halfHeight * width / height;
  avatarGuideCamera.right = halfHeight * width / height;
  avatarGuideCamera.top = halfHeight;
  avatarGuideCamera.bottom = -halfHeight;
  avatarGuideCamera.updateProjectionMatrix();
  avatarGuideRenderer.setSize(width, height, false);
}

function animateAvatarGuide() {
  requestAnimationFrame(animateAvatarGuide);
  if (!avatarGuideRenderer || !avatarGuideClock) return;
  const delta = Math.min(avatarGuideClock.getDelta(), 0.05);
  if (avatarGuideMode === 'off') return;
  
  const config = AVATAR_MODES[avatarGuideMode];
  if (!config) return;
  
  let phase, count;
  
  if (config.animationType === 'angle' || config.animationType === 'hold') {
    // 基礎編：練習モードからの同期カウントを使用
    if (syncedCount !== null) {
      count = syncedCount;
      // カウント内の進行度を計算（遷移アニメーション用）
      phase = ((count - 1) + syncedCountPhase) / 4;
    } else {
      // 同期されていない場合は独自タイミング
      const cycleSeconds = AVATAR_CYCLE_SECONDS_ANGLE;
      phase = (avatarGuideClock.elapsedTime % cycleSeconds) / cycleSeconds;
      count = Math.floor(phase * 4) + 1;
    }
    // 角度固定系アニメーション（基礎編）
    animateAngleMode(config, phase, count, delta);
  } else {
    // スピン編：独自タイミング
    const cycleSeconds = AVATAR_CYCLE_SECONDS_SPIN;
    phase = (avatarGuideClock.elapsedTime % cycleSeconds) / cycleSeconds;
    count = Math.floor(phase * 4) + 1;
    // スピン系アニメーション（従来のコード）
    animateSpinMode(config, phase, delta);
  }
  
  // カウント表示更新
  if (count !== avatarGuideLastCount) {
    avatarGuideLastCount = count;
    document.getElementById('guide-count').textContent = String(count);
    document.getElementById('guide-caption').textContent = config.steps[count - 1];
    // 基礎編は画像も更新
    if (config.category === 'basics') {
      updateGuideImage(count);
    }
  }
  
  avatarGuideRenderer.render(avatarGuideScene, avatarGuideCamera);
}

// スピン系モードのアニメーション
function animateSpinMode(config, phase, delta) {
  const spin = phase * Math.PI * 2;
  const twoHand = avatarGuideMode === 'single';
  
  avatarGuideFlag.rotation.z = spin;
  avatarGuideFlag.position.y = 0.015 * Math.sin(spin * 2);
  avatarGuideRightHand.root.rotation.y = 0.15 + Math.sin(spin) * (twoHand ? 0.7 : 1.25);
  avatarGuideRightHand.root.rotation.x = 0.12 * Math.sin(spin + Math.PI / 2);
  animateAvatarFinger(avatarGuideRightHand, twoHand ? 0.78 : 0.48 + 0.42 * (0.5 + 0.5 * Math.sin(spin)), spin);

  if (twoHand) {
    avatarGuideLeftHand.root.rotation.y = -0.12 - Math.sin(spin + Math.PI) * 0.5;
    avatarGuideLeftHand.root.rotation.x = 0.1 * Math.sin(spin + Math.PI);
    animateAvatarFinger(avatarGuideLeftHand, 0.58 + 0.25 * Math.sin(spin + Math.PI / 2), spin + Math.PI);
  }
  
  updateAvatarArm(avatarGuideRightArm);
  if (twoHand) updateAvatarArm(avatarGuideLeftArm);
  avatarGuideArrow.rotation.z = -spin * 0.5;
  avatarGuideArrow.visible = true;
  updateAvatarCloth(delta, spin);
}

// 角度固定系モードのアニメーション（基礎編）
function animateAngleMode(config, phase, count, delta) {
  // スピン矢印を非表示
  if (avatarGuideArrow) avatarGuideArrow.visible = false;
  
  // 現在のカウントに対応する目標角度を取得
  // evaluator.jsと同じ角度定義を使用
  const angleMap = {
    1: 90,    // 垂直
    2: -45,   // 右下45度
    3: -135,  // 左下45度
    4: 0      // 水平
  };
  const targetAngle = angleMap[count] || 0;
  
  // Three.jsのrotation.z: 0=垂直(上向き)、反時計回りが正
  // CSS rotate: 0=右向き、時計回りが正
  // 
  // 目標角度（数学的定義）:
  //   90° = 真上、0° = 右、-45° = 右下、-135° = 左下
  //
  // Three.js変換: rotation.z = (targetAngle - 90) * π/180
  //   90° → 0 (垂直)
  //   0° → -π/2 (-90度、時計回り90度 = 右向き水平)
  //   -45° → -3π/4 (-135度 = 右下向き)
  //   -135° → -5π/4 = 3π/4 (左下向き)
  const targetRad = (targetAngle - 90) * (Math.PI / 180);
  
  // 同期モードの場合は直接目標角度を表示
  let currentRad = targetRad;
  
  // 旗の角度を設定
  avatarGuideFlag.rotation.z = currentRad;
  
  // 手の位置を角度に応じて調整
  const handOffset = Math.sin(currentRad) * 0.05;
  avatarGuideFlag.position.y = handOffset;
  
  // 手のアニメーション（しっかり握った状態）
  avatarGuideRightHand.root.rotation.y = 0.1;
  avatarGuideRightHand.root.rotation.x = 0;
  animateAvatarFinger(avatarGuideRightHand, 0.85, 0); // しっかりグリップ
  
  updateAvatarArm(avatarGuideRightArm);
  updateAvatarCloth(delta, currentRad);
}

// イージング関数
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

// 角度の線形補間（最短経路）
function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function updateAvatarCloth(deltaTime, phase) {
  const positions = avatarGuideClothPositions;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const along = x / AVATAR_SIL_WIDTH;
    const across = avatarGuideBaseY[i] / AVATAR_SIL_HEIGHT;
    const wave = Math.sin(avatarGuideClock.elapsedTime * 4.4 - along * 7 + across * 2 + phase * 0.22);
    positions.setY(i, avatarGuideBaseY[i] + along * 0.04 * wave);
    positions.setZ(i, avatarGuideBaseZ[i] + along * 0.04 * wave + deltaTime * 0.003);
  }
  positions.needsUpdate = true;
  avatarGuideCloth.geometry.computeVertexNormals();
}


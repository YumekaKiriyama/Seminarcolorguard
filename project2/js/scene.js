// カメラ映像に重ねる透過3Dレイヤー
let scene, camera, renderer;
// カメラの軌道と独立した腰原点の座標系。単位はPoseのメートル。
const BODY_VIEW={
  units:3.05, boneRadius:.018, jointRadius:.032, headRadius:.104,
  handRadius:.056, lostMs:500, minSpan:.07, fallbackSpan:.46,
  bone:0x5d82ae, joint:0xbdd7f4, hand:0x18d5ad, center:0x6677cc
};
let bodyView=false, skeleton=null;
const viewOrbits=[null,null];

function toggleBodyView() {
  viewOrbits[Number(bodyView)]={radius:_cameraRadius,theta:_cameraTheta,phi:_cameraPhi};
  bodyView=!bodyView;
  _cameraDrag=null;
  const orbit=viewOrbits[Number(bodyView)];
  if (orbit) {
    _cameraRadius=orbit.radius; _cameraTheta=orbit.theta; _cameraPhi=orbit.phi;
    _applyCameraOrbit();
  } else resetSceneCamera();
  document.getElementById('webcam').style.visibility=bodyView?'hidden':'';
  document.getElementById('pose-overlay').style.visibility=bodyView?'hidden':'';
  const button=document.getElementById('view-toggle');
  button.textContent=bodyView?'カメラ重ね表示':'3Dビュー';
  button.setAttribute('aria-pressed',String(bodyView));
  if (bodyView && !skeleton) skeleton=createSkeleton();
  if (skeleton) skeleton.root.visible=false;
  document.getElementById('world-hint').hidden=!bodyView;
}

function createSkeleton() {
  const root=new THREE.Group();
  const sphere=new THREE.SphereGeometry(1,16,12);
  const cylinder=new THREE.CylinderGeometry(1,1,1,10);
  const materials=new Map();
  function part(geometry,color) {
    if (!materials.has(color)) materials.set(color,new THREE.MeshStandardMaterial({color,roughness:1,metalness:.15}));
    const mesh=new THREE.Mesh(geometry,materials.get(color));
    root.add(mesh);
    return mesh;
  }
  // 33以降は首、腰、左右の握り。手首と拳の間も骨でつなぐ。
  const edges=[[0,33],[11,12],[33,34],[23,24],[11,13],[12,14],[13,15],[14,16],
    [15,35],[16,36],[23,25],[24,26],[25,27],[26,28],[27,29],[28,30],[29,31],[30,32]];
  const joints=new Map();
  for (const i of new Set(edges.flat())) {
    const mesh=part(sphere,i>=35?BODY_VIEW.hand:BODY_VIEW.joint);
    const r=i===0?BODY_VIEW.headRadius:i>=35?BODY_VIEW.handRadius:BODY_VIEW.jointRadius;
    mesh.scale.setScalar(r*BODY_VIEW.units);
    joints.set(i,mesh);
  }
  const bones=edges.map(([a,b])=>({a,b,mesh:part(cylinder,a===33?BODY_VIEW.center:BODY_VIEW.bone)}));
  root.visible=false;
  scene.add(root);
  return {root,joints,bones,span:0,lastSeen:-Infinity,lastGrip:-Infinity,hasPole:false};
}

const boneUp=new THREE.Vector3(0,1,0);
function drawSkeleton(points) {
  for (const [i,mesh] of skeleton.joints) {
    mesh.visible=!!points[i];
    if (mesh.visible) mesh.position.copy(points[i]);
  }
  const radius=BODY_VIEW.boneRadius*BODY_VIEW.units;
  for (const {a,b,mesh} of skeleton.bones) {
    const start=points[a],end=points[b];
    mesh.visible=!!start && !!end && start.distanceToSquared(end)>Number.EPSILON;
    if (!mesh.visible) continue;
    const v=end.clone().sub(start);
    mesh.position.lerpVectors(start,end,.5);
    mesh.scale.set(radius,v.length(),radius);
    mesh.quaternion.setFromUnitVectors(boneUp,v.normalize());
  }
}

function drawWorldPose(p,now) {
  const rig=skeleton;
  const live=poseWorldLandmarks && now-poseWorldTime<BODY.freshMs;
  if (!live) {
    rig.root.visible=now-rig.lastSeen<BODY_VIEW.lostMs;
    flagGroup.visible=rig.root.visible && rig.hasPole;
    document.getElementById('world-hint').hidden=rig.root.visible;
    return;
  }
  // 表示用の関節は低信頼でもPoseの推定座標でつなぐ。旗の実測判定とは分ける。
  const pts=poseWorldLandmarks.map(p=>new THREE.Vector3(-p.x,-p.y,-p.z).multiplyScalar(BODY_VIEW.units));
  const mid=(a,b)=>pts[a] && pts[b] && pts[a].clone().lerp(pts[b],.5);
  pts[33]=mid(11,12);
  pts[34]=mid(23,24);
  const hands=grips.map(g=>g && worldGrip(g)?.multiplyScalar(BODY_VIEW.units));
  const both=hands.every(Boolean);
  if (hands.some(Boolean)) rig.lastGrip=now;
  else if (now-rig.lastGrip>BODY_VIEW.lostMs) rig.hasPole=false;
  const indices=hands.map((h,i)=>h?i:-1).filter(i=>i>=0);
  // 一度計測した握り幅を保持。視点や手の投影幅からスケールを求めない。
  if (!rig.span && both) {
    const span=hands[0].distanceTo(hands[1]);
    if (span>BODY_VIEW.minSpan*BODY_VIEW.units) rig.span=span;
  }
  const axis=poleDirection(p.q);
  const scale=(rig.span || BODY_VIEW.fallbackSpan*BODY_VIEW.units)/(RIGHT_GRIP_Y-LEFT_GRIP_Y);
  const ys=[LEFT_GRIP_Y,RIGHT_GRIP_Y];
  if (indices.length) {
    const tab=new THREE.Vector3();
    for (const i of indices) tab.add(hands[i]).addScaledVector(axis,-ys[i]*scale);
    flagGroup.position.copy(tab.multiplyScalar(1/indices.length));
    flagGroup.quaternion.copy(p.q);
    flagGroup.scale.setScalar(scale);
    rig.hasPole=true;
  }
  // 同一の剛体変換から拳とポール上の握り位置を生成する。
  if (rig.hasPole) ys.forEach((y,i)=>{
    const side=grips[i]?.side ?? (1-(grips[1-i]?.side ?? (1-i)));
    const point=new THREE.Vector3(0,y*flagGroup.scale.y,0)
      .applyQuaternion(flagGroup.quaternion).add(flagGroup.position);
    pts[35+side]=point;
    if (!hands[i]) pts[15+side]=point;
  });
  drawSkeleton(pts);
  rig.lastSeen=now;
  rig.root.visible=true;
  flagGroup.visible=rig.hasPole;
  document.getElementById('world-hint').hidden=rig.hasPole;
}

const VIEW_HEIGHT = 7.5;
const CAMERA_DISTANCE = 12;
const CAMERA_FOV = 2 * Math.atan(VIEW_HEIGHT / (2 * CAMERA_DISTANCE)) * 180 / Math.PI;
const _cameraTarget = new THREE.Vector3(0, 0, 0);
const _screenRaycaster = new THREE.Raycaster();
const _screenNdc = new THREE.Vector2();
const _screenPlaneNormal = new THREE.Vector3(0, 0, 1);
const _screenPlanePoint = new THREE.Vector3();
const _screenPlane = new THREE.Plane();
const _screenHit = new THREE.Vector3();
let _cameraRadius = CAMERA_DISTANCE;
let _cameraTheta = 0;
let _cameraPhi = Math.PI / 2;
let _cameraDrag = null;

function _applyCameraOrbit() {
  camera.position.set(
    _cameraTarget.x + _cameraRadius * Math.sin(_cameraPhi) * Math.sin(_cameraTheta),
    _cameraTarget.y + _cameraRadius * Math.cos(_cameraPhi),
    _cameraTarget.z + _cameraRadius * Math.sin(_cameraPhi) * Math.cos(_cameraTheta)
  );
  camera.lookAt(_cameraTarget);
}

function resetSceneCamera() {
  _cameraRadius = CAMERA_DISTANCE;
  _cameraTheta = 0;
  _cameraPhi = Math.PI / 2;
  _applyCameraOrbit();
}
window.resetSceneCamera = resetSceneCamera;

function initScene() {
  const container = document.getElementById('canvas-container');
  scene = new THREE.Scene();
  scene.background = null;

  const aspect = window.innerWidth / window.innerHeight;
  camera = new THREE.PerspectiveCamera(CAMERA_FOV, aspect, 0.1, 100);
  camera.position.set(0, 0, CAMERA_DISTANCE);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  container.appendChild(renderer.domElement);
  _installCameraControls();
  document.getElementById('view-toggle').addEventListener('click',toggleBodyView);

  scene.add(new THREE.AmbientLight(0xffffff, 1.05));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
  keyLight.position.set(-3, 5, 8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x93dfff, 0.65);
  rimLight.position.set(4, -2, 4);
  scene.add(rimLight);

  window.addEventListener('resize', onWindowResize);
}

function getWorldViewportSize(depth = 0) {
  const visibleHeight = 2 * (CAMERA_DISTANCE - depth) * Math.tan(CAMERA_FOV * Math.PI / 360);
  return {
    width: visibleHeight * (window.innerWidth / window.innerHeight),
    height: visibleHeight
  };
}

// screenX/screenY are normalized CSS viewport coordinates in [0, 1].
function getScreenToWorldPoint(screenX, screenY, z = 0) {
  _screenNdc.set(screenX * 2 - 1, 1 - screenY * 2);
  _screenPlanePoint.set(0, 0, z);
  _screenPlane.setFromNormalAndCoplanarPoint(_screenPlaneNormal, _screenPlanePoint);
  _screenRaycaster.setFromCamera(_screenNdc, camera);
  return _screenRaycaster.ray.intersectPlane(_screenPlane, _screenHit)
    ?.clone()
    || new THREE.Vector3(0, 0, z);
}

function _installCameraControls() {
  window.addEventListener('pointerdown', (event) => {
    if (event.target.closest?.('#left-panel, #right-panel, #camera-controls, #result-panel')) return;
    if (event.button !== 0) return;
    _cameraDrag = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  });

  window.addEventListener('pointermove', (event) => {
    if (!_cameraDrag || _cameraDrag.pointerId !== event.pointerId) return;
    const dx = event.clientX - _cameraDrag.x;
    const dy = event.clientY - _cameraDrag.y;
    _cameraDrag.x = event.clientX;
    _cameraDrag.y = event.clientY;
    _cameraTheta -= dx * 0.006;
    _cameraPhi = THREE.MathUtils.clamp(_cameraPhi + dy * 0.006, 0.12, Math.PI - 0.12);
    _applyCameraOrbit();
  });

  const stopDragging = (event) => {
    if (_cameraDrag?.pointerId === event.pointerId) _cameraDrag = null;
  };
  window.addEventListener('pointerup', stopDragging);
  window.addEventListener('pointercancel', stopDragging);
  window.addEventListener('wheel', (event) => {
    if (event.target.closest?.('#left-panel, #right-panel')) return;
    if (bodyView) event.preventDefault();
    _cameraRadius = THREE.MathUtils.clamp(_cameraRadius + event.deltaY * 0.012, 8, 24);
    _applyCameraOrbit();
  }, { passive: false });
}

function onWindowResize() {
  const aspect = window.innerWidth / window.innerHeight;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
// カメラ正面の平面上で計算。奥行き推定には依存しない。
function gripPlanePoint(p) {
  return {x:(p.x-.5)*VIEW_HEIGHT*camera.aspect,y:(.5-p.y)*VIEW_HEIGHT};
}
// カメラ映像の正面を固定のワールド基準にする。視点操作はカメラだけに反映。
function placePole(p,now) {
  if (bodyView) return drawWorldPose(p,now);
  flagGroup.position.copy(p.position);
  flagGroup.quaternion.copy(p.q);
  flagGroup.scale.setScalar(p.scale);
}
function projectGrip(y) {
  const p=new THREE.Vector3(0,y*flagGroup.scale.y,0)
    .applyQuaternion(flagGroup.quaternion).add(flagGroup.position).project(camera);
  return {x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2};
}

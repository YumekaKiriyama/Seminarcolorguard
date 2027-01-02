// フリームーブ専用。参考動画は独立して再生する。
let flagClock;
const _anglePoleAxis = new THREE.Vector3(0, 1, 0);
const _cameraRightAxis = new THREE.Vector3();
const _cameraUpAxis = new THREE.Vector3();

function _getFlagAngleInCameraView() {
  camera.updateMatrixWorld(true);
  _cameraRightAxis.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _cameraUpAxis.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  _anglePoleAxis.set(0, 1, 0).applyQuaternion(flagGroup.quaternion).normalize();
  return Math.atan2(
    _anglePoleAxis.dot(_cameraUpAxis),
    _anglePoleAxis.dot(_cameraRightAxis)
  ) * 180 / Math.PI;
}

function init() {
  initScene();
  createFlag();
  flagClock = new THREE.Clock();

  if (flagGroup) {
    flagGroup.visible = true;
    flagGroup.position.set(0, 0, 0);
    flagGroup.scale.setScalar(3.2);
  }

  animate();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(flagClock.getDelta(), 0.05);
  const now = performance.now();
  if (!flagGroup) {
    renderer.render(scene, camera);
    return;
  }

  flagGroup.visible = true;
  renderGripPose(now,dt);
  renderer.render(scene,camera);
  markRendered(performance.now(),now);
  if (gripDebug) drawGripDebug(now);
}

// ポール中央を基準に両グリップの奥行きを分配する。
const pole={position:new THREE.Vector3(),q:new THREE.Quaternion(),scale:FLAG_SCALE};
const turnDebug={previous:null,max:0};
let mode='home', recovery=null;

function fitPole(points,indices,q,scale,fitPair) {
  const axis=poleDirection(q);
  if (fitPair) {
    const [left,right]=points;
    const gripSpan=RIGHT_GRIP_Y-LEFT_GRIP_Y;
    const bodySpan=scale*gripSpan;
    // 両拳の奥行き差は既存の3D推定を使い、左右の投影をそれぞれ逆算する。
    const dz=axis.z*bodySpan;
    const k=dz/(2*CAMERA_DISTANCE);
    const delta=new THREE.Vector3(
      right.x*(1-k)-left.x*(1+k),
      right.y*(1-k)-left.y*(1+k),
      dz
    );
    const span=delta.length();
    // 奥行きも含めて握り幅を復元できない場合は、従来の向きと体格基準の長さを保つ。
    if (span>=bodySpan*BODY.minSpanRatio) {
      scale=THREE.MathUtils.clamp(span/gripSpan,ORIENT.minScale,ORIENT.maxScale);
      const direction=delta.normalize();
      const correction=new THREE.Quaternion().setFromUnitVectors(axis,direction);
      q=correction.multiply(q).normalize();
      axis.copy(direction);
    }
  }
  const mid=(LEFT_GRIP_Y+RIGHT_GRIP_Y)*scale/2;
  const position=new THREE.Vector3();
  for (const i of indices) {
    const y=(i?RIGHT_GRIP_Y:LEFT_GRIP_Y)*scale;
    const z=(y-mid)*axis.z;
    // 正面カメラの投影を逆算。視点操作でポールがカメラに追従しないようにする。
    const ray=1-z/CAMERA_DISTANCE;
    position.add(new THREE.Vector3(points[i].x*ray,points[i].y*ray,z))
      .addScaledVector(axis,-y);
  }
  return {position:position.multiplyScalar(1/indices.length),q,scale};
}
function followPole(target,now) {
  // 復帰時の位置だけを補間。向きはクォータニオンのOne Euroに一本化。
  if (now-recoveryAt<BODY.returnMs) {
    if (recovery?.at!==recoveryAt)
      recovery={at:recoveryAt,from:pole.position.clone(),scale:pole.scale};
    const t=Math.max(0,(now-recoveryAt)/BODY.returnMs);
    const mix=t*t*(3-2*t);
    pole.position.lerpVectors(recovery.from,target.position,mix);
    pole.scale=recovery.scale+mix*(target.scale-recovery.scale);
  } else {
    pole.position.copy(target.position);
    pole.scale=target.scale;
  }
  pole.q.copy(sameHemisphere(target.q.clone(),pole.q));
}
function recordTurn() {
  if (!poleOrientation.raw) return;
  if (turnDebug.previous) {
    const radians=turnDebug.previous.angleTo(pole.q);
    turnDebug.max=Math.max(turnDebug.max,radians*180/Math.PI);
  } else turnDebug.previous=new THREE.Quaternion();
  turnDebug.previous.copy(pole.q);
}
function leadMs(g,now) {
  // 結果受信→描画のうち現在までの実経過と、描画処理自体の見込みを分離。
  const age=g.age+Math.max(0,now-g.time)+metrics.renderMs;
  return Math.max(LEAD.minMs,Math.min(LEAD.maxMs,age));
}
function extrapolateGrip(g,now) {
  const aspect=innerWidth/innerHeight;
  const speed=Math.hypot(g.vx*aspect,g.vy);
  if (!speed) return g.point;
  // 急停止をまだ観測できない間も、実測位置を超える予測距離に上限を設ける。
  const gap=((g.raw.x-g.point.x)*g.vx*aspect*aspect+(g.raw.y-g.point.y)*g.vy)/speed;
  const limit=Math.min(LEAD.maxDistance,Math.max(0,gap+LEAD.pastSample));
  const dt=Math.min(leadMs(g,now)/1000,limit/speed);
  return {x:g.point.x+g.vx*dt,y:g.point.y+g.vy*dt};
}
function renderGripPose(now,dt) {
  const fresh=now-lastFrame<BODY.freshMs;
  const pair=fresh && handPairWorldPos;
  const single=fresh && Boolean(grips[0])!==Boolean(grips[1]);
  const estimates=gripMotion.estimates;
  const points=estimates.map((p,i)=>fresh && grips[i]
    ? gripPlanePoint(extrapolateGrip(grips[i],now)) : p);
  const indices=pair ? [0,1] : single ? [grips[0]?0:1] :
    fresh ? [0,1].filter(i=>estimates[i]?.kind==='elbow') : [];
  if (indices.length) {
    mode=pair?'pair':single&&!gripMotion.axis?sides[indices[0]]:'predict';
    const scale=gripMotion.span ? THREE.MathUtils.clamp(
      gripMotion.span/(RIGHT_GRIP_Y-LEFT_GRIP_Y),ORIENT.minScale,ORIENT.maxScale) : pole.scale;
    followPole(fitPole(points,indices,poleOrientation.q,scale,pair && !bodyView),now);
  } else mode=estimates.some(Boolean)?'hold':'home';
  placePole(pole,now);
  if (gripDebug) recordTurn();
  updateFlag(dt,palmRoll.sample(dt,now));

}
window.addEventListener('DOMContentLoaded', init);

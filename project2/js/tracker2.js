// フリームーブ用の握り追跡
const DEBUG_WINDOW_MS=1000;
const DEBUG_MIN_SPAN_MS=900;
const DEBUG_STILL_SPEED=.08; // 画面高/秒
const DEBUG_MEDIA_TOLERANCE_S=.002;
const OEF_MIN_CUTOFF=1.2, OEF_BETA=20.0, OEF_D_CUTOFF=.8;
const GRIP_RESTART_MS=300, MIN_SAMPLE_DT=.004;
// 実測のフレーム年齢に、直近描画の所要時間を加える。距離は画面高単位。
const LEAD={minMs:2,maxMs:60,maxRenderMs:16,maxDistance:.045,pastSample:.002};

const INPUT_MODES={
  1:{width:640,height:480,complexity:0,stride:2},
  2:{width:640,height:480,complexity:1,stride:1},
  3:{width:1280,height:720,complexity:0,stride:2,resize:640}
};
const WORLD_POINT_COUNT=33;
let poseWorldLandmarks=null, poseWorldTime=null;
let inputMode=1, requestedInput=1, inputError='';
const inferenceCanvases={};

function inferenceImage(video,name) {
  const width=INPUT_MODES[inputMode].resize;
  if (!width) return video;
  // 非同期の2モデルが互いの入力を上書きしないようにする。
  const canvas=inferenceCanvases[name] ??= document.createElement('canvas');
  const height=Math.round(width*video.videoHeight/video.videoWidth);
  if (canvas.width!==width || canvas.height!==height) {
    canvas.width=width;
    canvas.height=height;
  }
  canvas.getContext('2d').drawImage(video,0,0,width,height);
  return canvas;
}

async function switchInput(video,key) {
  const next=INPUT_MODES[key], prev=INPUT_MODES[inputMode];
  try {
    if (prev.width!==next.width) {
      const track=video.srcObject.getVideoTracks()[0];
      await track.applyConstraints({width:{exact:next.width},height:{exact:next.height}});
    }
    if (next.complexity!==prev.complexity) _pose.setOptions({modelComplexity:next.complexity});
    inputMode=key;
    inputError='';
    palms=[]; palmTime=-Infinity;
    poseWorldLandmarks=null; poseWorldTime=null;
    Object.assign(metrics,{Pose:newStreamStats(),Hands:newStreamStats(),
      samples:[[],[]],renderMs:0,usedHands:null,capture:null});
    historyAngles.length=0;
  } catch (err) {
    requestedInput=inputMode;
    inputError='設定'+key+'に切替不可 '+err.name;
  }
}

let _poseCamera = null;
let _pose       = null;
let _hands      = null;
let isCameraReady = false;

class OneEuroFilter {
  /**
   * @param {number} minCutoff  最小カットオフ周波数 [Hz]  (= OEF_MIN_CUTOFF)
   * @param {number} beta       速度係数                   (= OEF_BETA)
   * @param {number} dCutoff    微分項カットオフ周波数 [Hz] (= OEF_D_CUTOFF)
   */
  constructor(minCutoff = OEF_MIN_CUTOFF, beta = OEF_BETA, dCutoff = OEF_D_CUTOFF) {
    this.minCutoff = minCutoff;
    this.beta      = beta;
    this.dCutoff   = dCutoff;
    this._x        = null;   // 最後のフィルタ済み値
    this._dx       = 0;      // フィルタ済み速度
    this._lastTime = null;
  }

  /** ローパスフィルタの係数 alpha を計算する */
  _alpha(cutoff, dt) {
    const tau = 1.0 / (2.0 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }

  /**
   * 新しい観測値を入力してフィルタ済み値を返す。
   * @param {number} x         生の観測値
   * @param {number} timestamp performance.now() [ms]
   * @returns {number}
   */
  filter(x, timestamp) {
    if (this._x === null) {
      this._raw = x;
      this._x        = x;
      this._lastTime = timestamp;
      return x;
    }
    const dt = Math.max(0.004, Math.min((timestamp - this._lastTime) / 1000, 0.1));
    this._lastTime = timestamp;

    // 速度を推定してフィルタ
    const dx = (x - this._raw) / dt;
    this._raw=x;
    const aDx = this._alpha(this.dCutoff, dt);
    this._dx  = this._dx + aDx * (dx - this._dx);

    // 速度に応じてカットオフを調整
    const cutoff = this.minCutoff + this.beta * Math.abs(this._dx);
    const a      = this._alpha(cutoff, dt);
    this._x      = this._x + a * (x - this._x);
    return this._x;
  }

  /** 追跡対象を失ったときにリセットする */
  reset() {
    this._x        = null;
    this._dx       = 0;
    this._lastTime = null;
  }
}

function _mapPosePoint(landmark, videoEl) {
  const videoAspect = videoEl.videoWidth && videoEl.videoHeight
    ? videoEl.videoWidth / videoEl.videoHeight : 4 / 3;
  const viewAspect = window.innerWidth / window.innerHeight;
  let x = landmark.x;
  let y = landmark.y;

  // object-fit: cover のクロップを補正してから鏡像化する。
  if (videoAspect > viewAspect) {
    const visibleWidth = viewAspect / videoAspect;
    x = (x - (1 - visibleWidth) / 2) / visibleWidth;
  } else {
    const visibleHeight = videoAspect / viewAspect;
    y = (y - (1 - visibleHeight) / 2) / visibleHeight;
  }
  return { x: 1 - x, y };
}

function startPoseTracking() {
  const videoEl = document.getElementById('webcam');
  const btn     = document.getElementById('start-camera');
  if (btn) { btn.disabled = true; btn.textContent = '起動中...'; }

  videoEl.style.display = 'block';

  // ── [1] modelComplexity: 0 → 推論を軽くして1フレーム当たりの遅延を削減 ──────
  //    smoothLandmarks: false → MediaPipe 内蔵の平滑化を無効化。
  //    OEF が代替するので二重平滑化による位相遅れが解消される。
  _pose = new Pose({
    locateFile: (f) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${f}`
  });
  _pose.setOptions({
    modelComplexity: INPUT_MODES[1].complexity,
    smoothLandmarks: false,     // 旧: true → false（二重平滑化を排除）
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  _pose.onResults(_onPoseResults);

  if (typeof Hands !== 'undefined') {
    _hands = new Hands({ locateFile: (f) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}` });
    _hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 0,
      minDetectionConfidence: 0.55,
      minTrackingConfidence: 0.55
    });
    _hands.onResults(_onHandsResults);
  }

  // ── [2] Pose も Hands と同様にノンブロッキング化 ──────────────────────────
  //    旧: await _pose.send(...) → onFrame がブロックされ、次フレームの
  //        カメラ撮影が Pose 推論の完了を待っていた（追加遅延 ≈ 推論時間）。
  //    新: isPoseProcessing フラグで多重投入を防ぎつつ fire-and-forget にする。
  //        → Pose 推論中も Camera は次フレームを取り込み続けられる。
  // 旧Solutionsの初回ロードでは共有のWASMローダーが競合するため直列化。
  let initialized=false;
  let frameIndex = 0;
  let isPoseProcessing  = false;
  let isHandsProcessing = false;

  watchCapture(videoEl);
  _poseCamera = new Camera(videoEl, {
    onFrame: async () => {
      if (!initialized) {
        try {
          await _pose.initialize();
          if (_hands) await _hands.initialize();
          initialized=true;
        } catch (err) {
          console.error(err);
          if (btn) btn.textContent='モデルの読込失敗・再読み込みしてください';
          return;
        }
      }
      if (gripDebug && requestedInput!==inputMode) {
        if (isPoseProcessing || isHandsProcessing) return;
        await switchInput(videoEl,requestedInput);
        frameIndex=0;
        return;
      }
      if (_pose && !isPoseProcessing) {
        isPoseProcessing = true;
        const image=inferenceImage(videoEl,'Pose');
        markSend(metrics.Pose,videoEl);
        window.perfStats?.poseSent();
        _pose.send({image})
          .catch((err) => console.warn('Pose tracking frame failed:', err))
          .finally(() => { isPoseProcessing = false; });
      }
      if (_hands && frameIndex % INPUT_MODES[inputMode].stride === 0 && !isHandsProcessing) {
        isHandsProcessing = true;
        const image=inferenceImage(videoEl,'Hands');
        if (gripDebug) markSend(metrics.Hands,videoEl);
        _hands.send({image})
          .catch((err) => console.warn('Hand tracking frame failed:', err))
          .finally(() => { isHandsProcessing = false; });
      }
      frameIndex += 1;
    },
    width: INPUT_MODES[1].width, height: INPUT_MODES[1].height
  });
  _poseCamera.start().then(() => {
    isCameraReady = true;
    if (btn) { btn.textContent = '📷 カメラ起動中'; }
    _updateTrackingBadge(true);
  }).catch(err => {
    console.warn('Camera start failed:', err);
    if (btn) { btn.disabled = false; btn.textContent = '📷 カメラを起動'; }
  });

}
function _updateTrackingBadge(active) {
  const badge = document.getElementById('tracking-status');
  if (!badge) return;
  badge.textContent = active ? 'LIVE' : '待機中';
  badge.classList.toggle('is-live', active);
}

const gripDebug = new URLSearchParams(location.search).get('debug') === '1';
if (gripDebug) window.addEventListener('keydown',event=>{
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
      event.target?.isContentEditable || !/^[123]$/.test(event.key)) return;
  requestedInput=Number(event.key);
  inputError='';
});
const sides = ['left','right'];
let palms = [], palmTime = -Infinity;
const dist = (a,b) => Math.hypot((a.x-b.x)*innerWidth/innerHeight,a.y-b.y);
const visible = p => p && (p.visibility ?? 1) > .3;
function _onHandsResults(results) {
  const video = document.getElementById('webcam');
  palmTime = performance.now();
  if (gripDebug) markResult(metrics.Hands,palmTime);
  palms = (results.multiHandLandmarks || []).map((hand,index) => {
    const points = [0,5,9,13,17].map(i => _mapPosePoint(hand[i],video));
    const center = {x:0,y:0};
    for (const p of points) {
      center.x += p.x/5;
      center.y += p.y/5;
    }
    const aspect=video.videoWidth/video.videoHeight;
    const width=VIEW_HEIGHT*Math.max(camera.aspect,aspect);
    const relative=i=>new THREE.Vector3(hand[0].x-hand[i].x,
      (hand[0].y-hand[i].y)/aspect,(hand[0].z??0)-(hand[i].z??0));
    const line=relative(17).sub(relative(5));
    const offset=new THREE.Vector3();
    for (const i of [5,9,13,17]) offset.addScaledVector(relative(i),width/5);
    return {wrist:points[0],center,offset,
      normal:palmNormal(results.multiHandWorldLandmarks?.[index]),
      line:line.length()>ORIENT.minHandSpan ? line.normalize() : null};
  });
}

function observe(lm,video,now) {
  const wrists = [15,16].map(i => visible(lm?.[i]) ? _mapPosePoint(lm[i],video) : null);
  const candidates = now-palmTime < 150 ? palms : [];
  // 同じ Hands 検出を両手に使わない。未検出も候補に含める。
  let best = Infinity, match = [];
  for (const l of [null,...candidates]) for (const r of [null,...candidates]) {
    if (l && l===r) continue;
    const cost = [l,r].reduce((sum,h,i) => sum + (!h ? .105 :
      wrists[i] ? dist(h.wrist,wrists[i]) : Infinity),0);
    if (cost < best) { best=cost; match=[l,r]; }
  }
  return wrists.map((w,i) => {
    if (!w) return null;
    const h=match[i], elbow=lm[13+i];
    // 遮蔽で信頼度が下がった手首を新しい回転の根拠にしない。
    if (!h && (lm[15+i].visibility ?? 1)<BODY.minVisibility) return null;
    const e=visible(elbow) ? _mapPosePoint(elbow,video) : null;
    const offset=e ? Math.min(.28,.065/Math.max(.001,dist(w,e))) : 0;
    const raw=h ? h.center : e ? {x:w.x+(w.x-e.x)*offset,y:w.y+(w.y-e.y)*offset} : w;
    return {raw,w,e,h,side:i,confirmed:!!h && (!wrists[1-i] ||
      dist(h.wrist,w)+.025 < dist(h.wrist,wrists[1-i]))};
  });
}

// MediaPipeの右・下・奥を、鏡像表示の左・上・手前へ変換する。
function worldJoint(index) {
  const p=poseWorldLandmarks?.[index];
  return p && (p.visibility??1)>=BODY.minVisibility ?
    new THREE.Vector3(-p.x,-p.y,-p.z) : null;
}
function worldGrip(g) {
  const wrist=worldJoint(15+g.side);
  if (!wrist) return null;
  const elbow=worldJoint(13+g.side);
  if (g.h) {
    // Handsの相対座標は画像幅単位。Poseの左右の肩からメートルへの換算比を得る。
    const a=worldJoint(11),b=worldJoint(12);
    const width=gripMotion.shoulder;
    if (a && b && width>0) {
      const metersPerUnit=Math.hypot(a.x-b.x,a.y-b.y)/width;
      const offset=g.h.offset.clone().multiplyScalar(metersPerUnit);
      return wrist.add(offset);
    }
    return wrist;
  }
  if (elbow && g.e) {
    const f=dist(g.raw,g.w)/Math.max(ORIENT.minProjection,dist(g.w,g.e));
    wrist.addScaledVector(wrist.clone().sub(elbow),Math.min(ORIENT.wristToGrip,f));
  }
  return wrist;
}
function worldPair(obs) {
  if (!obs.every(Boolean)) return null;
  const [a,b]=obs.map(worldGrip);
  if (!a || !b) return null;
  const axis=b.sub(a);
  return axis.length()>=ORIENT.minWorldSpan ? axis.normalize() : null;
}
function chooseAxis(pair,axis3D,points,now) {
  if (pair && axis3D) return poleOrientation.update(axis3D,'両手 3D',now);
  if (pair) {
    const [a,b]=points;
    return poleOrientation.update(new THREE.Vector3(b.x-a.x,b.y-a.y,0),'両手 2D',now);
  }
  const g=grips.find(Boolean);
  if (g?.h?.line) return poleOrientation.update(g.h.line,'指の付け根 5→17',now);
  if (g) {
    const w=worldJoint(15+g.side), e=worldJoint(13+g.side);
    if (w && e && w.distanceTo(e)>ORIENT.minWorldSpan)
      return poleOrientation.update(w.sub(e),'前腕 3D',now);
    if (g.e && dist(g.w,g.e)>ORIENT.minProjection)
      return poleOrientation.update(new THREE.Vector3((g.w.x-g.e.x)*camera.aspect,g.e.y-g.w.y,0),'前腕 2D',now);
  }
  poleOrientation.source='保持';
}

function preserveSides(obs,now) {
  // 投影が交差しても、3Dで直前のエンド側を維持する。
  const vector=worldPair(obs);
  if (vector && poleOrientation.raw)
    return vector.dot(poleDirection(poleOrientation.raw))<0 ? [obs[1],obs[0]] : obs;
  // 左右の対応には実測履歴だけを使う。長い遮蔽の後はPoseの左右に戻す。
  const cost = order => order.reduce((sum,o,i) => {
    const t=tracks[i];
    if (!o || !t.point || now-t.time>GRIP_RESTART_MS) return sum;
    const dt=Math.min(.08,(now-t.time)/1000);
    return sum+dist(o.raw,{x:t.point.x+t.vx*dt,y:t.point.y+t.vy*dt});
  },0);
  const reverse=[obs[1],obs[0]];
  if (obs.every(Boolean) && tracks.every(t=>t.point && now-t.time<GRIP_RESTART_MS) && cost(reverse)+.035 < cost(obs)) return reverse;
  if (obs.filter(Boolean).length===1 && tracks.every(t=>t.point && now-t.time<GRIP_RESTART_MS)
      && cost(reverse)+.05 < cost(obs)) return reverse;
  return obs;
}

const gripMotion=new GripMotion();
const tracks=sides.map(()=>({fx:new OneEuroFilter(),fy:new OneEuroFilter(),time:-Infinity}));

const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
let handPairWorldPos=null, lastFrame=-Infinity, recoveryAt=-Infinity;
let grips=[null,null];
const historyAngles=[];

function filterGrip(o,i,now) {
  if (!o) return null;
  const t=tracks[i], dt=Math.max(MIN_SAMPLE_DT,(now-t.time)/1000);
  const restart=now-t.time>BODY.freshMs || gripMotion.estimates[i]?.kind!=='measured';
  if (restart) { t.fx.reset(); t.fy.reset(); }
  // Handsの拳と手首の相対距離を最新のPose手首へ移す。
  const raw=o.h ? {x:o.w.x+o.h.center.x-o.h.wrist.x,
                   y:o.w.y+o.h.center.y-o.h.wrist.y} : o.raw;
  const point={x:t.fx.filter(raw.x,now),y:t.fy.filter(raw.y,now)};
  const vx=restart ? 0 : (point.x-t.point.x)/dt;
  const vy=restart ? 0 : (point.y-t.point.y)/dt;
  const speed=restart ? 0 : dist(point,t.point)/dt;
  Object.assign(t,{point,time:now,vx,vy});
  // 握りの基準は最新のPose手首。隔フレームのHandsは相対位置だけに使用。
  const sample=metrics.Pose.latest;
  const age=sample?.capture ?? sample?.inference ?? 0;
  window.perfStats?.grip(i, point, now);
  return {...o,raw,point,speed,vx,vy,time:now,age};
}

function _onPoseResults(results) {
  window.perfStats?.poseDone();
  const now=performance.now();
  markResult(metrics.Pose,now);
  // 腰の中心を原点とするメートル座標。検出なしの場合は古い座標を使わない。
  const world=results.poseWorldLandmarks;
  poseWorldLandmarks=world?.length===WORLD_POINT_COUNT &&
    world.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z))
    ? world.map(({x,y,z,visibility})=>({x,y,z,visibility})) : null;
  poseWorldTime=poseWorldLandmarks ? now : null;
  const video=document.getElementById('webcam'), lm=results.poseLandmarks;
  const candidates=observe(lm,video,now);
  const obs=preserveSides(candidates,now);
  const joint=i=>lm?.[i] && (lm[i].visibility??1)>=BODY.minVisibility
    ? gripPlanePoint(_mapPosePoint(lm[i],video)) : null;
  const elbows=[joint(13),joint(14)];
  if (obs!==candidates) elbows.reverse();
  grips=obs.map((o,i)=>filterGrip(o,i,now));
  const points=grips.map(g=>g && gripPlanePoint(g.point));
  const raw=grips.map(g=>g && gripPlanePoint(g.raw));
  const wrists=grips.map(g=>g && gripPlanePoint(g.w));
  // 片手時は隠れた握りの予測にも同じ3D方向を使う。実測用の速度履歴には書き込まない。
  const singleGrip=points.filter(Boolean).length===1;
  const enteringSingle=singleGrip &&
    gripMotion.estimates.filter(p=>p?.kind==='measured').length!==1;
  if (singleGrip && gripMotion.axis) {
    chooseAxis(false,null,points,now);
    gripMotion.axis=poleDirection(poleOrientation.q);
  }
  const axis3D=worldPair(obs);
  const {pair,returned}=gripMotion.observe(now,points,raw,[joint(11),joint(12)],elbows,wrists,axis3D);
  if (!(singleGrip && gripMotion.axis)) chooseAxis(pair,axis3D,points,now);
  if (returned || (enteringSingle && gripMotion.axis) || (Number.isFinite(lastFrame) && now-lastFrame>BODY.freshMs)) recoveryAt=now;
  lastFrame=now;
  const [l,r]=grips;
  handPairWorldPos=pair ? {left:points[0],right:points[1]} : null;
  const direction=poleDirection(poleOrientation.q);
  if (pair && gripDebug && Math.hypot(direction.x,direction.y)>ORIENT.minProjection)
    historyAngles.push({now,angle:Math.atan2(-direction.x,direction.y),
    raw:Math.atan2((l.raw.x-r.raw.x)*camera.aspect,l.raw.y-r.raw.y)});
  updatePalmSpin(now);
  if (gripDebug) sampleGrips(now);
  const status=document.getElementById('tracking-hint');
  if (status) status.textContent=handPairWorldPos ? '両手を認識中' :
    gripMotion.estimates.some(p=>p?.kind==='rigid'||p?.kind==='elbow') ? '隠れた手の位置を予測中' :
    l || r ? '両手を少し離してカメラに映してください。' : '上半身と両手を画面に入れてください。';
}

// Pose時刻は通常表示でも使用。履歴、Handsの計測と表示はデバッグ時のみ。
function newStreamStats() {
  return {times:[], sent:null, latest:null, drawn:null};
}
const metrics = {
  Pose:newStreamStats(), Hands:newStreamStats(),
  samples:[[],[]], renderMs:0, capture:null, usedHands:null, video:null
};

function watchCapture(video) {
  if (!video.requestVideoFrameCallback || metrics.video===video) return;
  metrics.video=video;
  function frame(_,meta) {
    metrics.capture=meta;
    video.requestVideoFrameCallback(frame);
  }
  video.requestVideoFrameCallback(frame);
}

function markSend(stream,video) {
  const m=metrics.capture, at=performance.now();
  // 同じ映像フレームと照合できない場合は撮影時刻を推定しない。
  const capture=Number.isFinite(m?.captureTime) && m.captureTime>0 && m.captureTime<=at &&
    Math.abs(video.currentTime-m.mediaTime)<=DEBUG_MEDIA_TOLERANCE_S ? m.captureTime : null;
  stream.sent={at,capture};
}

function trimWindow(list,now) {
  while (list.length && now-list[0].at>DEBUG_WINDOW_MS) list.shift();
}

function markResult(stream,at) {
  const sent=stream.sent;
  stream.sent=null;
  stream.latest={at,inference:sent ? at-sent.at : null,
    capture:sent?.capture!=null ? at-sent.capture : null};
  if (!gripDebug) return;
  stream.times.push({at});
  trimWindow(stream.times,at);
}

function sampleGrips(now) {
  // Handsが次の結果で上書きされても、このPoseに使った結果を保持する。
  metrics.usedHands=grips.some(g=>g?.h) ? metrics.Hands.latest : null;
  grips.forEach((g,i)=>{
    const list=metrics.samples[i];
    if (!g) { list.length=0; return; }
    list.push({at:now,raw:g.raw,point:g.point,speed:g.speed});
    trimWindow(list,now);
  });
}

function markRendered(at,start=at) {
  metrics.renderMs=Math.min(LEAD.maxRenderMs,Math.max(0,at-start));
  if (!gripDebug) return;
  // 直前の実測を保持するだけのフレームや、棄却された両手の組は除外。
  if (mode!=='pair' && mode!=='left' && mode!=='right' &&
      !(mode==='predict' && grips.some(Boolean))) return;
  function first(stream,result) {
    if (!result || result.rendered) return;
    result.rendered=true;
    stream.drawn={at,delay:at-result.at};
  }
  first(metrics.Pose,metrics.Pose.latest);
  first(metrics.Hands,metrics.usedHands);
}

function streamLine(name,now) {
  const s=metrics[name];
  trimWindow(s.times,now);
  const r=now-s.latest?.at<=DEBUG_WINDOW_MS ? s.latest : null;
  const drawn=now-s.drawn?.at<=DEBUG_WINDOW_MS ? s.drawn.delay : null;
  const ms=v=>Number.isFinite(v)?v.toFixed(1):'—';
  const fps=s.times.length*1000/DEBUG_WINDOW_MS;
  return name+'  '+fps+' fps　推論 '+ms(r?.inference)+'　結果→描画 '+ms(drawn)+'　撮影→結果 '+ms(r?.capture);
}

function gripLine(i,now) {
  const list=metrics.samples[i];
  trimWindow(list,now);
  const observed=!!grips[i] && now-lastFrame<BODY.freshMs;
  const confidence=gripMotion.confidence(i,now);
  const state=observed?'実測':confidence>0?'予測':'見失い';
  const color=observed?'white':confidence>0?'#71ff98':'#ff8585';
  function sigma(key) {
    const n=list.length;
    const x=list.reduce((v,p)=>v+p[key].x,0)/n;
    const y=list.reduce((v,p)=>v+p[key].y,0)/n;
    return Math.sqrt(list.reduce((v,p)=>v+((p[key].x-x)*innerWidth)**2+
      ((p[key].y-y)*innerHeight)**2,0)/n).toFixed(2);
  }
  let jitter='—';
  if (observed && list.length>=2 && list.at(-1).at-list[0].at>=DEBUG_MIN_SPAN_MS) {
    jitter=list.some(p=>p.speed>DEBUG_STILL_SPEED)?'移動中':sigma('raw')+' → '+sigma('point')+' px';
  }
  return '<span style="color:'+color+'">'+(i?'右':'左')+' '+state+' '+confidence.toFixed(2)+'</span>　'+jitter;
}

function drawGripDebug(now) {
  if (!gripDebug) return;
  const canvas=document.getElementById('hand-overlay');
  if (canvas.width!==innerWidth || canvas.height!==innerHeight) {
    canvas.width=innerWidth; canvas.height=innerHeight;
  }
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,innerWidth,innerHeight);
  if (!bodyView && now-lastFrame<300) grips.forEach((g,i)=>{
    if (!g) return;
    const goal=extrapolateGrip(g,now);
    for (const [p,color,size] of [[g.raw,'#ff6848',8],[g.point,'#00eaff',5],[goal,'#ffef44',3]]) {
      ctx.beginPath(); ctx.fillStyle=color;
      ctx.arc(p.x*innerWidth,p.y*innerHeight,size,0,2*Math.PI); ctx.fill();
    }
    ctx.fillStyle='white'; ctx.font='bold 14px sans-serif';
    ctx.fillText((i?'R':'L')+(g.h?' Hands':' Pose'),goal.x*innerWidth+10,goal.y*innerHeight);
  });
  while (historyAngles.length && historyAngles[0].now<now-1000) historyAngles.shift();
  const sigma=key=>{
    if (historyAngles.length<2) return '—';
    let a=0;
    const data=historyAngles.map((v,i)=>a+=i?wrapAngle(v[key]-historyAngles[i-1][key]):0);
    const mean=data.reduce((x,y)=>x+y,0)/data.length;
    return (Math.sqrt(data.reduce((x,y)=>x+(y-mean)**2,0)/data.length)*180/Math.PI).toFixed(2)+'°';
  };
  // 実際に表示したポール上のグリップ位置（角度補正・補間後）
  if (flagGroup.visible && now-lastFrame<300) [LEFT_GRIP_Y,RIGHT_GRIP_Y].forEach((y,i)=>{
    if (!gripMotion.estimates[i]) return;
    const {x,y:v}=projectGrip(y);
    ctx.beginPath(); ctx.strokeStyle=grips[i] ? 'white' : gripMotion.confidence(i,now)>0 ? '#71ff98' : '#ff8585'; ctx.lineWidth=2;
    ctx.arc(x,v,10,0,2*Math.PI); ctx.stroke();
  });
  const box=document.getElementById('grip-debug');
  box.hidden=false;
  box.style.width='min(94vw, 570px)';
  box.style.lineHeight='1.5';
  const video=document.getElementById('webcam');
  const cfg=INPUT_MODES[inputMode];
  const errors=gripMotion.errors;
  const avg=errors.length ? (errors.reduce((sum,e)=>sum+e.ratio,0)/errors.length).toFixed(3) : '—';
  box.innerHTML=[
    '向き '+poleOrientation.source+'　フレーム間最大 '+turnDebug.max.toFixed(2)+'°'+
      (turnDebug.max>ORIENT.warnDeg?'　<span style="color:#ff8585">⚠ 向きの急変</span>':''),
    '復帰誤差（直近'+errors.length+'回の平均） '+avg+' 肩幅　白 実測・緑 予測・赤 見失い　数値は信頼度',
    '入力 [1/2/3] '+inputMode+'　'+video.videoWidth+'×'+video.videoHeight+
      (cfg.resize?' → '+cfg.resize+'×'+(inferenceCanvases.Pose?.height||'—'):'')+
      '　Pose '+cfg.complexity+'　Hands '+(cfg.stride===1?'毎回':'隔回')+
      '　World '+(poseWorldLandmarks?'33点':'—')+
      (requestedInput!==inputMode?' 切替待ち '+requestedInput:'')+inputError,
    '先読み '+(grips.some(Boolean) && now-lastFrame<BODY.freshMs && !bodyView ?
      leadMs(grips[0]||grips[1],now).toFixed(1)+' ms（'+
      (metrics.Pose.latest?.capture!=null?'撮影':metrics.Pose.latest?.inference!=null?'推論送信':'結果受信')+'起点）':'—'),
    '直近1秒の更新数 ／ 時間は ms（— は未取得）',
    streamLine('Pose',now),streamLine('Hands',now),
    '静止時σ（1秒・観測 → 平滑後）　'+gripLine(0,now)+'　'+gripLine(1,now),
    '赤 観測値　水色 平滑後　黄 外挿　白輪 握り・緑輪 予測',
    '角度σ（1秒） '+sigma('raw')+' → '+sigma('angle')
  ].join('<br>');
}

function palmNormal(world) {
  if (!world) return null;
  const points=[0,5,17].map(i=>world[i]);
  if (!points.every(p=>p && [p.x,p.y,p.z].every(Number.isFinite))) return null;
  const [w,index,little]=points.map(p=>new THREE.Vector3(-p.x,-p.y,-p.z));
  const n=index.sub(w).cross(little.sub(w));
  return n.length()>=ROLL.minArea ? n.normalize() : null;
}
function updatePalmSpin(now) {
  if (palmTime<=palmRoll.last || now-palmTime>ROLL.maxSampleGap) return;
  const inverse=poleOrientation.q.clone().invert();
  const angles=grips.map(g=>{
    if (!g?.confirmed || !g.h.normal) return null;
    const n=g.h.normal.clone().applyQuaternion(inverse);
    if (Math.hypot(n.x,n.z)<ROLL.minProjection) return null;
    return Math.atan2(n.x,n.z);
  });
  palmRoll.observe(angles,palmTime);
}

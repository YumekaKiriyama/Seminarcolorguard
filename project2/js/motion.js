// ポールのローカル +Y がエンドから布への向き。平行移動で軸周りの不要な回転を避ける。
const ORIENT = {
  minCutoff:1.25, beta:2.5, derivativeCutoff:1.5,
  depthCutoff:.55, depthBeta:1.6,
  minWorldSpan:.045, minHandSpan:.008, minProjection:.02,
  warnDeg:30, wristToGrip:.28, minScale:.2, maxScale:14
};
function poleDirection(q) {
  return new THREE.Vector3(0,1,0).applyQuaternion(q);
}
function sameHemisphere(q,previous) {
  if (q.dot(previous)<0) q.set(-q.x,-q.y,-q.z,-q.w);
  return q;
}
class PoleOrientation {
  constructor() {
    this.q=new THREE.Quaternion();
    this.raw=null;
    this.speed=new THREE.Vector3();
    this.time=null;
    this.source='待機';
  }
  update(axis,source,now) {
    if (!axis) return;
    const direction=axis.clone().normalize();
    const prev=this.raw || this.q;
    const before=poleDirection(prev);
    if (this.raw && before.dot(direction)<0) direction.negate();
    // 前姿勢から最短回転を積み上げる。固定上向きとの外積は半周で特異になる。
    const step=new THREE.Quaternion().setFromUnitVectors(before,direction);
    const target=sameHemisphere(step.clone().multiply(prev).normalize(),prev);
    if (!this.raw) this.q.copy(target);
    else {
      const dt=Math.max(MIN_SAMPLE_DT,Math.min(BODY.freshMs,now-this.time)/1000);
      const alpha=fc=>1-1/(1+2*Math.PI*fc*dt);
      const delta=new THREE.Vector3(step.x,step.y,step.z);
      const radians=2*Math.atan2(delta.length(),step.w);
      delta.setLength(radians/dt);
      // 推定元の切替で生じた角度差は手の運動速度に含めない。
      if (source!==this.source || now-this.time>BODY.freshMs) this.speed.set(0,0,0);
      else this.speed.lerp(delta,alpha(ORIENT.derivativeCutoff));
      const speed=this.speed.length();
      const fc=ORIENT.minCutoff+ORIENT.beta*speed;
      // 同じ1回のslerp内で、奥行き成分だけカットオフを低くする。
      const depthFc=ORIENT.depthCutoff+ORIENT.depthBeta*speed;
      const current=poleDirection(this.q);
      const old=this.q.clone();
      const goal=sameHemisphere(target.clone(),old);
      // 相対回転のうち傾きに寄与する軸だけを縮め、画面内回転の応答は保つ。
      const tilt=new THREE.Vector3(current.y,-current.x,0);
      if (tilt.length()>ORIENT.minProjection) {
        tilt.normalize();
        const diff=goal.clone().multiply(old.clone().invert());
        const log=new THREE.Vector3(diff.x,diff.y,diff.z);
        log.setLength(2*Math.atan2(log.length(),diff.w));
        log.addScaledVector(tilt,log.dot(tilt)*(alpha(depthFc)/alpha(fc)-1));
        const angle=log.length();
        goal.setFromAxisAngle(log.normalize(),angle).multiply(old);
      }
      this.q.slerp(goal,alpha(fc)).normalize();
      sameHemisphere(this.q,old);
    }
    this.raw=target;
    this.source=source;
    this.time=now;
  }
}
const poleOrientation=new PoleOrientation();

// 手の法線をポールのローカルXZ面に投影し、ローカルY軸回りだけを抽出。
const ROLL = {
  minArea: .0003, minProjection: .28, stillRad: .04, settleRad: .0005,
  maxSampleGap: 220, minDt:.004
};
const rollAxis=new THREE.Vector3(0,1,0);
class PalmRoll {
  constructor() {
    this.q=new THREE.Quaternion();
    this.target=this.q.clone();
    this.reference=[null,null];
    this.last=-Infinity;
    this.derivative=0;
    this.speed=0;
  }
  // 再検出時は手ごとに基準を取り直す。絶対角を使い、差分ノイズを積算しない。
  observe(angles,at) {
    if (at<=this.last) return;
    const dt=(at-this.last)/1000;
    const current=2*Math.atan2(this.target.y,this.target.w);
    let sum=0,count=0;
    angles.forEach((angle,i)=>{
      if (angle===null || at-this.last>ROLL.maxSampleGap) this.reference[i]=null;
      if (angle===null) return;
      if (this.reference[i]===null) {
        this.reference[i]=angle-current;
        return;
      }
      const delta=angle-this.reference[i]-current;
      sum+=Math.atan2(Math.sin(delta),Math.cos(delta));
      count++;
    });
    this.last=at;
    const delta=count ? sum/count : 0;
    const accepted=Math.abs(delta)>=ROLL.stillRad ? delta : 0;
    const alpha=1-1/(1+2*Math.PI*ORIENT.derivativeCutoff*dt);
    this.derivative+=alpha*(accepted/Math.max(dt,ROLL.minDt)-this.derivative);
    if (accepted) {
      const next=new THREE.Quaternion().setFromAxisAngle(rollAxis,current+accepted);
      this.target.copy(sameHemisphere(next,this.target));
    }
  }
  sample(dt,now) {
    this.speed=0;
    if (dt<=0) return this.q;
    if (now-this.last>ROLL.maxSampleGap) {
      this.reference.fill(null);
      this.derivative=0;
      this.target.copy(this.q);
      return this.q;
    }
    const remaining=this.q.angleTo(this.target);
    if (remaining<=ROLL.settleRad) {
      this.q.copy(sameHemisphere(this.target.clone(),this.q));
      return this.q;
    }
    const cutoff=ORIENT.minCutoff+ORIENT.beta*Math.abs(this.derivative);
    const alpha=1-1/(1+2*Math.PI*cutoff*dt);
    const before=this.q.clone();
    this.q.slerp(sameHemisphere(this.target.clone(),before),alpha).normalize();
    sameHemisphere(this.q,before);
    this.speed=before.angleTo(this.q)/dt;
    return this.q;
  }
}
const palmRoll=new PalmRoll();


// 長さはカメラ正面の平面単位。投影された肩幅を1とする。
const BODY = {
  samples:15, minLength:.035, minVisibility:.55, minSpanRatio:.48,
  holdMs:500, returnMs:100, freshMs:120, recentErrors:10,
  rigidConfidence:.85, elbowConfidence:.6
};
function bodyDistance(a,b) { return Math.hypot(a.x-b.x,a.y-b.y); }
function bodyMedian(list,value) {
  list.push(value);
  if (list.length>BODY.samples) list.shift();
  const sorted=[...list].sort((a,b)=>a-b);
  return sorted[Math.floor(sorted.length/2)];
}
class GripMotion {
  constructor() {
    this.widths=[];
    this.shoulder=0;
    this.span=0;
    this.ratio=0;
    this.axis=null;
    this.arms=[{lengths:[]},{lengths:[]}];
    this.estimates=[null,null];
    this.errors=[];
  }
  measure(shoulders,observed,elbows,wrists,raw,axis3D) {
    const min=BODY.minLength*VIEW_HEIGHT;
    const both=observed.every(Boolean);
    if (shoulders.every(Boolean) && (both || !this.shoulder)) {
      const width=bodyDistance(...shoulders);
      if (width>min) this.shoulder=bodyMedian(this.widths,width);
    }
    observed.forEach((p,i)=>{
      const e=elbows[i], w=wrists[i], arm=this.arms[i];
      if (!p || !e || !w) return;
      const length=bodyDistance(e,w);
      if (length<min) return;
      arm.length=bodyMedian(arm.lengths,length);
      arm.axis={x:(w.x-e.x)/length,y:(w.y-e.y)/length};
      arm.offset={x:raw[i].x-w.x,y:raw[i].y-w.y};
    });
    if (!both) return false;
    const [a,b]=observed, span=bodyDistance(a,b);
    // 奥行き方向では画面上の握り幅がゼロでも3Dの握り幅は変わらない。
    if (!axis3D && span<Math.max(min,this.span*BODY.minSpanRatio)) return false;
    const projected=axis3D ? Math.hypot(axis3D.x,axis3D.y) : 1;
    // 初めて両手が離れた時の握り幅を基準にする。肩を測れるまで実測幅を保持。
    if (!this.span && projected>=BODY.minSpanRatio && span>=min)
      this.span=span/projected;
    if (this.shoulder && this.span) {
      if (!this.ratio) this.ratio=this.span/this.shoulder;
      this.span=this.ratio*this.shoulder;
    }
    this.axis=axis3D || {x:(b.x-a.x)/span,y:(b.y-a.y)/span};
    return true;
  }
  predict(i,other,elbow,now) {
    const arm=this.arms[i], prev=this.estimates[i];
    if (other && this.axis) {
      const d=(i?1:-1)*this.span;
      return {x:other.x+d*this.axis.x,y:other.y+d*this.axis.y,
        kind:'rigid',confidence:BODY.rigidConfidence};
    }
    if (elbow && arm.axis) {
      return {x:elbow.x+arm.axis.x*arm.length+arm.offset.x,
              y:elbow.y+arm.axis.y*arm.length+arm.offset.y,
              kind:'elbow',confidence:BODY.elbowConfidence};
    }
    if (!prev || prev.kind==='hold') return prev;
    return {...prev,kind:'hold',since:now};
  }
  confidence(i,now) {
    const p=this.estimates[i];
    if (!p) return 0;
    const age=p.kind==='hold' ? now-p.since : Math.max(0,now-p.at-BODY.freshMs);
    return p.confidence*Math.max(0,1-age/BODY.holdMs);
  }
  observe(now,points,raw,shoulders,elbows,wrists,axis3D) {
    // 復帰フレームで新しい向き・肩幅を学習する前に答え合わせする。
    const previous=this.estimates;
    let returned=false;
    points.forEach((p,i)=>{
      const old=previous[i];
      if (!p || !old || old.kind==='measured') return;
      returned=true;
      if (!this.shoulder) return;
      this.errors.push({side:i,at:now,ratio:bodyDistance(old,raw[i])/this.shoulder});
      if (this.errors.length>BODY.recentErrors) this.errors.shift();
    });
    const pair=this.measure(shoulders,points,elbows,wrists,raw,axis3D);
    this.estimates=points.map((p,i)=>p ? {...p,kind:'measured',confidence:1,at:now} :
      this.predict(i,points[1-i],elbows[i],now));
    for (const p of this.estimates) if (p && p.kind!=='hold') p.at=now;
    return {pair,returned};
  }
}

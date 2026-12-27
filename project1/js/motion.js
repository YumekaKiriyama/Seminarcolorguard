// 画面平面での短時間の剛体運動。予測値は速度学習に戻さない。
class GripMotion {
  constructor() { this.clear(); }
  clear() { this.last=null; this.anchor=null; this.missing=false; }

  // 最初の120msは等速、その後は滑らかに減速し360msで停止。
  static travel(ms) {
    const t=Math.min(.36,Math.max(0,ms/1000));
    const u=Math.max(0,t-.12)/.24;
    return t-.24*(u**3-.5*u**4);
  }
  static near(angle,reference,period) {
    return angle+Math.round((reference-angle)/period)*period;
  }
  // angle は第1点→第2点。片手技は実測した旗の角度を渡す。
  measure(now,x,y,angle,span=0) {
    const p=this.last;
    const dt=p ? (now-p.time)/1000 : Infinity;
    let vx=0,vy=0,w=0;
    if (p && dt>0 && dt<=.36) {
      const a=1-Math.exp(-dt*20);
      const blend=(old,v,limit)=>old+a*(Math.max(-limit,Math.min(limit,v))-old);
      vx=blend(p.vx,(x-p.x)/dt,9);
      vy=blend(p.vy,(y-p.y)/dt,9);
      w=blend(p.w,(angle-p.angle)/dt,15);
      if (Math.abs(angle-p.angle)<.008) w*=.4;
      if (Math.hypot(x-p.x,y-p.y)<.015) { vx*=.4; vy*=.4; }
    }
    this.last={time:now,x,y,angle,span,vx,vy,w};
    this.missing=false;
    this.anchor=null;
    return this.last;
  }
  observe(now,a,b,minSpan) {
    const p=this.last;
    this.anchor=null;
    this.missing=true;
    if (!a || !b) {
      if (a || b) this.anchor={point:a||b,time:now};
      return null;
    }
    const span=Math.hypot(b.x-a.x,b.y-a.y);
    const recent=p && now-p.time<360;
    // 重なり時は両点の差が小さく、角度・長さが信用できない。
    if (span<minSpan || (recent && span<p.span*.48)) return null;
    let angle=Math.atan2(b.y-a.y,b.x-a.x);
    if (recent) {
      const expected=p.angle+p.w*GripMotion.travel(now-p.time);
      angle=GripMotion.near(angle,expected,Math.PI);
      if (now-p.time<85 && Math.abs(angle-expected)>.95) return null;
    }
    return this.measure(now,(a.x+b.x)/2,(a.y+b.y)/2,angle,span);
  }
  predict(now) {
    const p=this.last;
    if (!p || now-p.time>360) return null;
    const t=GripMotion.travel(now-p.time);
    const angle=p.angle+(Math.abs(p.w)>.24 ? p.w*t : 0);
    const moving=Math.hypot(p.vx,p.vy)>.16;
    let x=p.x+(moving?p.vx*t:0), y=p.y+(moving?p.vy*t:0);
    const dx=Math.cos(angle)*p.span/2, dy=Math.sin(angle)*p.span/2;
    if (this.anchor && now-this.anchor.time<100) {
      // ラベルが反転しても予測に近い端を実測した手に結び付ける。
      const q=this.anchor.point;
      const sign=(q.x-x)*dx+(q.y-y)*dy>=0 ? 1 : -1;
      const ex=q.x-x-sign*dx,ey=q.y-y-sign*dy;
      const weight=Math.min(1,.55*p.span/Math.max(.001,Math.hypot(ex,ey))) *
        Math.min(1,(100-now-this.anchor.time)/40);
      x+=ex*weight; y+=ey*weight;
    }
    return {x,y,angle,span:p.span,left:{x:x-dx,y:y-dy},right:{x:x+dx,y:y+dy}};
  }
}

/* Area-weighted clast position, vertical profiles and reviewed bedding. */
(function(root,f){if(typeof module==='object'&&module.exports)module.exports=f();else root.StructureMethod=f();})(globalThis,function(){
 'use strict';
 const VERSION='structure-20261104',finite=Number.isFinite,EPS=1e-8;
 const labels={massive:'无明显层理',weak:'弱层理或断续层理',traction:'清晰层理',unknown:'不可判读 / 未复核'};
 const point=p=>p&&finite(p.x)&&finite(p.y),line=p=>Array.isArray(p)&&p.length>=2&&p.every(point)&&p.some(q=>Math.hypot(q.x-p[0].x,q.y-p[0].y)>EPS);
 const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
 function parse(value){try{const d=typeof value==='string'?JSON.parse(value):value;return d?.version===VERSION?d:{version:VERSION,top:[],base:[],windows:[],bands:[]};}catch{return {version:VERSION,top:[],base:[],windows:[],bands:[]};}}
 function hash(value){const s=typeof value==='string'?value:JSON.stringify(value);let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);}
 function signature(d,ctx){const {review,...rest}=d;return hash([rest,ctx.roi,ctx.pxPerMm,ctx.width,ctx.height,ctx.imageIdentity||'',(ctx.grains||[]).map(g=>[g.id,g.points])]);}
 function centroid(p){let twice=0,x=0,y=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],c=a.x*b.y-b.x*a.y;twice+=c;x+=(a.x+b.x)*c;y+=(a.y+b.y)*c;}return Math.abs(twice)>EPS?{x:x/(3*twice),y:y/(3*twice),area:Math.abs(twice)/2}:null;}
 function distance(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}
 function lineDistance(p,l){return Math.min(...l.slice(1).map((b,i)=>distance(p,l[i],b)));}
 function inside(p,poly){let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if(distance(p,a,b)<EPS)return true;if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;}return yes;}
 const cross=(a,b)=>a.x*b.y-a.y*b.x,sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
 function intersection(a,b,c,d){const u=sub(b,a),v=sub(d,c),den=cross(u,v);if(Math.abs(den)<EPS)return null;const t=cross(sub(c,a),v)/den,s=cross(sub(c,a),u)/den;return t>=-EPS&&t<=1+EPS&&s>=-EPS&&s<=1+EPS?{x:a.x+t*u.x,y:a.y+t*u.y}:null;}
 function simple(poly){if(poly.length<3||!poly.every(point)||!centroid(poly))return false;for(let i=0;i<poly.length;i++)for(let j=i+1;j<poly.length;j++){if(j===i+1||(i===0&&j===poly.length-1))continue;if(intersection(poly[i],poly[(i+1)%poly.length],poly[j],poly[(j+1)%poly.length]))return false;}return true;}
 function grading(grains,records,raw,scale=1){
  const d=parse(raw),bad=reason=>({method:'Cwp',valid:false,code:'unknown',label:'粒序待量测',reason,cwp:null,H:null,particles:[],bands:[]});
  if(!line(d.top)||!line(d.base))return bad('请描绘贯穿分析区的层顶和层底界线。');
  let base=d.base;const end=p=>Math.hypot(d.top[0].x-p.x,d.top[0].y-p.y);if(end(base.at(-1))<end(base[0]))base=[...base].reverse();
  const strip=[...d.top,...[...base].reverse()];if(!simple(strip))return bad('层顶、层底界线相交或围成无效层体，请修正。');
  const particles=[];for(const r of records.filter(r=>r.included)){
   const c=centroid(grains[r.index].points);if(!c)continue;
   if(!inside(c,strip))return bad('有效砾石质心位于所描绘层顶、层底之间的范围之外，请检查界线范围。');
   const y=lineDistance(c,base),t=lineDistance(c,d.top);particles.push({id:grains[r.index].id,centroid:{x:c.x,y:c.y},areaPx2:c.area,areaMm2:c.area/scale**2,yPx:y,tPx:t,yMm:y/scale,tMm:t/scale});
  }
  if(!particles.length)return bad('分析区内没有完整有效砾石。');
  const Hpx=mean(particles.map(p=>p.yPx+p.tPx)),sumArea=particles.reduce((s,p)=>s+p.areaPx2,0),cwp=particles.reduce((s,p)=>s+p.areaPx2*p.yPx,0)/(Hpx*sumArea);
  if(!(Hpx>EPS&&finite(cwp)&&cwp>=0&&cwp<=1))return bad('Cwp超出有效范围或层厚无效，请复核层界与分析区。');
  const code=cwp<.47?'normal':cwp<=.53?'none':'reverse';
  return {method:'Cwp',valid:true,code,label:({normal:'正粒序',none:'无明显粒序',reverse:'反粒序'})[code],cwp,H:Hpx/scale,Hpx,n:particles.length,sumAreaMm2:sumArea/scale**2,particles,bands:[],reason:'面积质心至上下界线的最短欧氏距离；H为各颗粒(y+t)的算术平均；Cwp=Σ(Ay)/(HΣA)。'};
 }
 function axes(angle){const a=angle*Math.PI/180;return {u:{x:Math.cos(a),y:Math.sin(a)},v:{x:-Math.sin(a),y:Math.cos(a)}};}
 const dot=(p,u)=>p.x*u.x+p.y*u.y;
 function extent(poly,u){const a=poly.map(p=>dot(p,u));return [Math.min(...a),Math.max(...a)];}
 const pos=(s,t,u,v)=>({x:s*u.x+t*v.x,y:s*u.y+t*v.y});
 function params(w){const p=w.params||{};return {smooth:Number(p.smooth),background:Number(p.background),minThickness:Number(p.minThickness),bandWidth:Number(p.bandWidth),count:Number(p.count)};}
 function paramsValid(p){return Number.isInteger(p.smooth)&&p.smooth>=1&&p.smooth<=10001&&p.smooth%2===1&&Number.isInteger(p.background)&&p.background>p.smooth&&p.background<=10001&&p.background%2===1&&finite(p.minThickness)&&p.minThickness>0&&p.minThickness<=10000&&Number.isInteger(p.bandWidth)&&p.bandWidth>=1&&p.bandWidth<=101&&p.bandWidth%2===1&&Number.isInteger(p.count)&&p.count>=2&&p.count<=101;}
 function average(a,window){const s=[0];for(const x of a)s.push(s.at(-1)+x);const r=(window-1)/2;return a.map((_,i)=>{const lo=Math.max(0,i-r),hi=Math.min(a.length,i+r+1);return (s[hi]-s[lo])/(hi-lo);});}
 // Keep custom-mode keys compatible with legacy projects.
 function samplingKey(w,ctx,layer={}){
  if(w.mode==='vertical7')return hash(['vertical7-v1',layer.top,layer.base,w.polygon,w.params,ctx.roi,ctx.pxPerMm,ctx.width,ctx.height,ctx.imageIdentity||'']);
  return hash([w.polygon,w.angle,w.params,ctx.roi,ctx.pxPerMm,ctx.width,ctx.height,ctx.imageIdentity||'']);}
 function sample(image,w,ctx,layer={}){
  const vertical=w.mode==='vertical7';
  if(vertical && (!line(layer.top)||!line(layer.base)))throw Error('请先描绘层顶和层底，再提取垂向剖面。');
  if(vertical && params(w).count!==7)throw Error('垂向取样模式要求 7 条垂向剖面。');
  const p=params(w);if(!paramsValid(p))throw Error('窗口须为奇数像素，背景窗口须大于平滑窗口；剖面数2–101，窄带宽度1–101，最小厚度大于0。');
  if(!simple(w.polygon)||!finite(w.angle))throw Error('请先圈定连续可见窗口并设置局部层面方向。');
  if(!w.polygon.every((a,i)=>visibleLine(a,w.polygon[(i+1)%w.polygon.length],w.polygon,ctx.roi)))throw Error('连续可见窗口须完整位于本层ROI内。');
  const {u,v}=axes(vertical?0:w.angle),[lo,hi]=extent(w.polygon,u),[bottom,top]=extent(w.polygon,v),profiles=[];
  if((top-bottom)*p.count*p.bandWidth>2e7)throw Error('取样量过大，请缩小窗口或减少剖面数、窄带宽度。');
  for(let k=0;k<p.count;k++){
   const s=lo+(k+.5)*(hi-lo)/p.count,segments=[];let run=[];
   // Check each parallel pixel column of the strip against both boundaries.
   const bounds=[];
   if(vertical)for(let b=-(p.bandWidth-1)/2;b<=(p.bandWidth-1)/2;b++){
    const upper=lineHits(layer.top,s+b,u,v),lower=lineHits(layer.base,s+b,u,v);
    if(upper.length!==1||lower.length!==1||upper[0]>=lower[0])
     throw Error('第 '+(k+1)+' 条窄带的层界交点不唯一、缺失或上下颠倒，请核对层界与窗口。');
    bounds.push([upper[0],lower[0]]);
   }
   const first=vertical?Math.ceil(Math.max(bottom,...bounds.map(x=>x[0]))):Math.ceil(bottom);
   const lastRow=vertical?Math.floor(Math.min(top,...bounds.map(x=>x[1]))):Math.floor(top);
   const flush=()=>{if(run.length){const raw=run.map(r=>r.gray),smooth=average(raw,p.smooth),background=average(raw,p.background),diff=smooth.map((x,i)=>x-background[i]),crossings=[];let last=null;
    for(let i=0;i<diff.length;i++){if(Math.abs(diff[i])<EPS)continue;if(last!==null&&diff[last]*diff[i]<0){const f=-diff[last]/(diff[i]-diff[last]),t=run[last].t+f*(run[i].t-run[last].t);crossings.push({t,...pos(s,t,u,v)});}last=i;}
    // Thin adjacent features are flagged, not merged into accepted bedding.
    crossings.forEach((c,i)=>{c.thin=(i>0&&c.t-crossings[i-1].t<p.minThickness)||(i+1<crossings.length&&crossings[i+1].t-c.t<p.minThickness);});
    segments.push({samples:run.map((r,i)=>({...r,smooth:smooth[i],background:background[i],difference:diff[i]})),crossings});run=[];}};
   for(let t=first;t<=lastRow;t++){
    let gray=0,valid=true;for(let b=-(p.bandWidth-1)/2;b<=(p.bandWidth-1)/2;b++){const q=pos(s+b,t,u,v),x=Math.round(q.x),y=Math.round(q.y);if(!inside(q,w.polygon)||!inside(q,ctx.roi)||x<0||y<0||x>=image.width||y>=image.height){valid=false;break;}const z=(y*image.width+x)*4;gray+=.299*image.data[z]+.587*image.data[z+1]+.114*image.data[z+2];}
    if(valid)run.push({t,gray:gray/p.bandWidth});else flush();
   }flush();
   if(vertical&&!segments.some(seg=>seg.samples.length>=p.background))
    throw Error('第 '+(k+1)+' 条剖面的连续有效长度短于背景窗口，请调整取样窗口或背景宽度。');
   profiles.push({index:k+1,s,segments});
  }
  return {mode:vertical?"vertical7":"normal",signature:samplingKey(w,ctx,layer),profiles,createdAt:new Date().toISOString(),parametersPx:p,parametersMm:Object.fromEntries(Object.entries(p).map(([k,v])=>[k,k==='count'?v:v/ctx.pxPerMm]))};
 }
 function lineHits(poly,s,u,v){const hits=[];for(let i=1;i<poly.length;i++){const a=poly[i-1],b=poly[i],sa=dot(a,u),sb=dot(b,u);if(Math.abs(sb-sa)<EPS)continue;const q=(s-sa)/(sb-sa);if(q>=-EPS&&q<=1+EPS){const t=dot(a,v)+q*(dot(b,v)-dot(a,v));if(!hits.some(x=>Math.abs(x-t)<EPS))hits.push(t);}}return hits;}
 function visibleLine(a,b,w,roi){const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)));for(let i=0;i<=n;i++){const q={x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n};if(!inside(q,w)||!inside(q,roi))return false;}return true;}
 function measureBand(b,w,ctx){
  const fail=reason=>({id:b.id,name:b.name||b.id,windowId:w?.id,valid:false,reason});
  if(!w||!simple(w.polygon)||!line(b.upper)||!line(b.lower))return fail('需在连续可见窗口内描绘条带上下界线。');
  for(const l of [b.upper,b.lower])for(let i=1;i<l.length;i++)if(!visibleLine(l[i-1],l[i],w.polygon,ctx.roi))return fail('界线穿出可见窗口或ROI；请按遮挡或中断分段。');
  const {u,v}=axes(w.angle),[wl,wr]=extent(w.polygon,u),a=extent(b.upper,u),c=extent(b.lower,u),left=Math.max(a[0],c[0]),right=Math.min(a[1],c[1]);
  if(!(right>left&&wr>wl))return fail('上下界线没有共同横向延伸范围。');
  for(let i=1;i<b.upper.length;i++)for(let j=1;j<b.lower.length;j++)if(intersection(b.upper[i-1],b.upper[i],b.lower[j-1],b.lower[j]))return fail('上下界线相交，请检查或在尖灭处分别描绘。');
  const samples=[],count=params(w).count;if(!Number.isInteger(count)||count<2||count>101)return fail('请设置有效取样剖面数。');
  for(let k=0;k<count;k++){const s=wl+(k+.5)*(wr-wl)/count,upper=lineHits(b.upper,s,u,v),lower=lineHits(b.lower,s,u,v);if(upper.length!==1||lower.length!==1)continue;const x=pos(s,upper[0],u,v),y=pos(s,lower[0],u,v);if(!visibleLine(x,y,w.polygon,ctx.roi))continue;samples.push({profile:k+1,s,upper:x,lower:y,thicknessPx:Math.abs(upper[0]-lower[0]),thicknessMm:Math.abs(upper[0]-lower[0])/ctx.pxPerMm});}
  const h=samples.map(x=>x.thicknessMm);
  return {id:b.id,name:b.name||b.id,windowId:w.id,windowName:w.name||w.id,valid:true,angle:w.angle,widthPx:wr-wl,widthMm:(wr-wl)/ctx.pxPerMm,lengthPx:right-left,lengthMm:(right-left)/ctx.pxPerMm,P:(right-left)/(wr-wl),samples,n:h.length,meanMm:h.length?mean(h):null,minMm:h.length?Math.min(...h):null,maxMm:h.length?Math.max(...h):null,reason:h.length?'':'没有同时穿过上下界线的有效取样剖面，请增加剖面数。'};
 }
 function bedding(raw,ctx){
  const d=parse(raw),windows=d.windows||[],bands=(d.bands||[]).map(b=>measureBand(b,windows.find(w=>w.id===b.windowId),ctx)),review=d.review;
  const current=review?.signature===signature(d,ctx),code=current&&Object.hasOwn(labels,review.code)?review.code:'unknown';
  const issues=[];if(!windows.length)issues.push('未圈定连续可见窗口');
  if(windows.some(w=>!simple(w.polygon)||!finite(w.angle)||!paramsValid(params(w))))issues.push('窗口或取样参数无效');
  if(windows.some(w=>!w.polygon?.every((a,i)=>visibleLine(a,w.polygon[(i+1)%w.polygon.length],w.polygon,ctx.roi))))issues.push('连续可见窗口须完整位于本层ROI内');
  if(windows.some(w=>w.mode==='vertical7'&&(params(w).count!==7||w.sampling?.profiles?.length!==7||w.sampling?.signature!==samplingKey(w,ctx,d))))
   issues.push('请先按当前界线和参数重新提取 7 条垂向剖面');
  if(bands.some(b=>!b.valid))issues.push('存在无效条带界线');
  if(['weak','traction'].includes(code)&&!bands.some(b=>b.valid))issues.push('请保留确认条带的上下界线');
  if(!review?.note?.trim())issues.push('未记录复核依据');
  if(code!=='unknown'&&!review?.readable)issues.push('观测范围未确认为清楚且充分');
  if(code!=='unknown'&&!review?.calibrated)issues.push('尚未确认取样参数已校准');
  const valid=current&&code!=='unknown'&&!issues.length;
  return {method:'reviewed-boundaries',reviewed:valid,code:valid?code:'unknown',label:valid?labels[code]:labels.unknown,status:valid?'reviewed':'unreviewed',reason:!current?'尚未复核，或图像、ROI、标定、轮廓、界线、参数已有变化，请重新核对。':issues.join('；')||review.note,review:review||null,bands,windows:windows.map(w=>({id:w.id,name:w.name,polygon:w.polygon,angle:w.angle,parametersPx:params(w),parametersMm:Object.fromEntries(Object.entries(params(w)).map(([k,v])=>[k,k==='count'?v:v/ctx.pxPerMm])),mode:w.mode||"normal",samplingCurrent:w.sampling?.signature===samplingKey(w,ctx,d),sampling:w.sampling||null})),warning:'P仅描述延续程度，不设层理类型阈值；类别依据原图及复核界线确定。'};
 }
 return {VERSION,labels,parse,hash,signature,centroid,lineDistance,inside,simple,axes,extent,params,paramsValid,samplingKey,sample,measureBand,grading,bedding};
});

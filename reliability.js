/* Gravel Analyzer v3.4: deterministic geometry and statistical helpers. */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./vendor/polygon-clipping.umd.min.js'));
  else root.GravelMath = factory(root.polygonClipping);
})(typeof globalThis !== 'undefined' ? globalThis : this, function(pc) {
  'use strict';
  const EPS = 1e-8;
  function ring(points) {
    const out = [];
    const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
    for (const p of points || []) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return [];
      const next=[p.x,p.y];
      if(out.length&&same(next,out.at(-1)))continue;
      // A -> B -> A is a zero-area pen retrace, not a crossing polygon.
      // Only the calculation ring is normalized; original annotation points stay intact.
      if(out.length>1&&same(next,out.at(-2))){out.pop();continue;}
      out.push(next);
    }
    if(out.length>1 && out[0][0]===out.at(-1)[0] && out[0][1]===out.at(-1)[1]) out.pop();
    let changed=true;
    while(changed&&out.length>2){
      changed=false;
      if(same(out[0],out.at(-2))){out.pop();out.pop();changed=true;}
      else if(same(out[1],out.at(-1))){out.shift();out.pop();changed=true;}
    }
    return out;
  }
  function areaRing(r) {
    let a=0;
    for(let i=0;i<r.length;i++){const p=r[i],q=r[(i+1)%r.length];a+=p[0]*q[1]-q[0]*p[1];}
    return Math.abs(a)/2;
  }
  function area(mp) { return (mp || []).reduce((s,p)=>s+Math.max(0,areaRing(p[0])-p.slice(1).reduce((v,r)=>v+areaRing(r),0)),0); }
  function cross(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
  function on(a,b,p){return Math.abs(cross(a,b,p))<EPS && p[0]>=Math.min(a[0],b[0])-EPS && p[0]<=Math.max(a[0],b[0])+EPS && p[1]>=Math.min(a[1],b[1])-EPS && p[1]<=Math.max(a[1],b[1])+EPS;}
  function intersects(a,b,c,d){
    const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
    return ((x>EPS&&y<-EPS||x<-EPS&&y>EPS)&&(z>EPS&&w<-EPS||z<-EPS&&w>EPS)) || on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
  }
  function valid(points) {
    const r=ring(points); if(r.length<3 || areaRing(r)<=EPS) return false;
    for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++) {
      if(j===i+1 || i===0&&j===r.length-1) continue;
      if(intersects(r[i],r[(i+1)%r.length],r[j],r[(j+1)%r.length])) return false;
    }
    return true;
  }
  function repairRoiClosure(points) {
    if(valid(points))return {points,repaired:false};
    const r=ring(points),n=r.length;
    if(n<4)return {points,repaired:false};
    const [a,b,c,d]=[r[0],r[1],r[n-2],r[n-1]],ab=[b[0]-a[0],b[1]-a[1]],cd=[d[0]-c[0],d[1]-c[1]];
    const den=ab[0]*cd[1]-ab[1]*cd[0];
    if(Math.abs(den)<=EPS)return {points,repaired:false};
    const ac=[c[0]-a[0],c[1]-a[1]],t=(ac[0]*cd[1]-ac[1]*cd[0])/den,u=(ac[0]*ab[1]-ac[1]*ab[0])/den;
    if(!(t>0&&t<1&&u>0&&u<1))return {points,repaired:false};
    const hit=[a[0]+t*ab[0],a[1]+t*ab[1]],xs=r.map(p=>p[0]),ys=r.map(p=>p[1]);
    const diagonal=Math.hypot(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
    const candidate=[hit,...r.slice(1,-1)],removedArea=Math.abs(cross(a,hit,d))/2;
    // Only a tiny closing overshoot at the start point is repairable here.
    // A real figure-eight or an interior crossing must still be reviewed.
    if(Math.hypot(d[0]-a[0],d[1]-a[1])>diagonal*.01||removedArea>Math.max(EPS,areaRing(candidate)*.0001))return {points,repaired:false};
    const fixed=candidate.map(([x,y])=>({x,y}));
    return valid(fixed)?{points:fixed,repaired:true,reason:'closing-overshoot',removedAreaPx2:removedArea,intersection:{x:hit[0],y:hit[1]}}:{points,repaired:false};
  }
  function key(points) {
    const r=ring(points).map(p=>p.join(',')); if(!r.length)return '';
    const start=r.reduce((best,v,i)=>v<r[best]?i:best,0);
    const forward=r.map((_,i)=>r[(start+i)%r.length]).join(';');
    const backward=r.map((_,i)=>r[(start-i+r.length)%r.length]).join(';');
    return forward<backward?forward:backward;
  }
  function hull(points) {
    const r=ring(points).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const half=pts=>{const h=[];for(const p of pts){while(h.length>=2&&cross(h.at(-2),h.at(-1),p)<=0)h.pop();h.push(p);}return h;};
    return half(r).slice(0,-1).concat(half([...r].reverse()).slice(0,-1));
  }
  function minFeret(points) {
    const h=hull(points); if(h.length<3)return 0;
    let result=Infinity;
    for(let i=0;i<h.length;i++){
      const a=h[i],b=h[(i+1)%h.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!len)continue;
      const nx=-(b[1]-a[1])/len,ny=(b[0]-a[0])/len;
      const projections=h.map(p=>p[0]*nx+p[1]*ny);
      result=Math.min(result,Math.max(...projections)-Math.min(...projections));
    }
    return Number.isFinite(result)?result:0;
  }
  function union(geoms) { const gs=geoms.filter(g=>g?.length);return gs.length?pc.union(...gs):[]; }
  function contains(point,boundary) {
    let inside=false;
    for(let i=0,j=boundary.length-1;i<boundary.length;j=i++){
      const a=boundary[j],b=boundary[i];if(on(a,b,point))return true;
      if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
    }
    return inside;
  }
  function overlapsRoi(points,effective) {
    const r=ring(points);if(!r.length)return false;
    for(const poly of effective){
      if(r.some(p=>contains(p,poly[0])&&!poly.slice(1).some(h=>contains(p,h))))return true;
      for(const boundary of poly){
        if(boundary.some(p=>contains(p,r)))return true;
        for(let i=0;i<r.length;i++)for(let j=0;j<boundary.length;j++)if(intersects(r[i],r[(i+1)%r.length],boundary[j],boundary[(j+1)%boundary.length]))return true;
      }
    }
    return false;
  }
  function geometry(roi, grains, width, height) {
    if(!pc)throw Error('缺少多边形计算库，请完整解压软件包。');
    const roiInput=repairRoiClosure(roi);roi=roiInput.points;
    if(!valid(roi))throw Error('分析区存在真实交叉或不足三个有效顶点，请调整交叉处后闭合。');
    const frame=[[[0,0],[width,0],[width,height],[0,height]]];
    const effective=pc.intersection([ring(roi)],frame),roiArea=area(effective);
    if(roiArea<=EPS)throw Error('分析区没有有效图像面积。');
    const seen=new Set(),records=[];
    for(let index=0;index<grains.length;index++) {
      const g=grains[index];
      if(!valid(g.points)){records.push({index,status:'invalid',area:0,inRoi:overlapsRoi(g.points,effective)});continue;}
      const k=key(g.points);
      if(seen.has(k)){records.push({index,status:'duplicate',area:0,inRoi:overlapsRoi(g.points,effective)});continue;} seen.add(k);
      const poly=[ring(g.points)],originalArea=areaRing(poly[0]);
      const clipped=pc.intersection(poly,effective),clippedArea=area(clipped);
      if(clippedArea<=EPS){records.push({index,status:'outside',area:0,originalArea});continue;}
      let touch=originalArea-clippedArea>Math.max(EPS,originalArea*1e-9);
      if(!touch)for(const p of effective)for(const boundary of p) {
        for(let i=0;i<poly[0].length&&!touch;i++)for(let j=0;j<boundary.length;j++) {
          if(intersects(poly[0][i],poly[0][(i+1)%poly[0].length],boundary[j],boundary[(j+1)%boundary.length])){touch=true;break;}
        }
      }
      records.push({index,status:touch?'boundary':'inside',area:clippedArea,originalArea,clipped});
    }
    return {records,roiArea,effective,roi,roiRepair:roiInput.repaired?roiInput:null};
  }
  function summarize(geo, grains, classes, metric, minSize=0, calibrated=true) {
    const records=geo.records.filter(r=>r.clipped?.length && (!minSize || calibrated&&metric(grains[r.index])>=minSize));
    const combined=union(records.map(r=>r.clipped)),gravelArea=area(combined);
    const summedArea=records.reduce((s,r)=>s+r.area,0);
    const groups=classes.map(def=>({def,records:records.filter(r=>{const d=metric(grains[r.index]);return calibrated&&d>=def.min&&d<def.max;})}));
    const unclassified=calibrated?[]:records;
    if(unclassified.length)groups.push({def:{key:'未标定',color:'#94a3b8'},records:unclassified});
    const unions=groups.map(g=>union(g.records.map(r=>r.clipped)));
    const pairs=[];
    for(let i=0;i<unions.length;i++)for(let j=i+1;j<unions.length;j++)if(unions[i].length&&unions[j].length)pairs.push(pc.intersection(unions[i],unions[j]));
    const ambiguous=union(pairs),ambiguousArea=area(ambiguous);
    const classAreas=groups.map((g,i)=>({key:g.def.key,color:g.def.color,count:g.records.length,area:area(ambiguous.length&&unions[i].length?pc.difference(unions[i],ambiguous):unions[i])}));
    return {gravelArea,summedArea,overlapArea:Math.max(0,summedArea-gravelArea),ambiguousArea,classAreas,records};
  }
  function quantile(sorted,p){if(!sorted.length)return null;const x=(sorted.length-1)*p,a=Math.floor(x),b=Math.ceil(x);return sorted[a]+(sorted[b]-sorted[a])*(x-a);}
  function bootstrapD90(values,replicates=1000) {
    const vals=values.filter(v=>Number.isFinite(v)&&v>0);if(vals.length<2)return null;
    let seed=123456789;
    const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
    const samples=[];
    for(let r=0;r<replicates;r++){const s=Array.from({length:vals.length},()=>vals[Math.floor(random()*vals.length)]).sort((a,b)=>a-b);samples.push(quantile(s,.9));}
    samples.sort((a,b)=>a-b);
    return {low:quantile(samples,.025),high:quantile(samples,.975),replicates,n:vals.length,method:'percentile bootstrap; fixed seed 123456789'};
  }
  function parseTable(text) {
    const rows=[];let row=[],cell='',quoted=false;
    const s=String(text).replace(/^\ufeff/,'');
    for(let i=0;i<s.length;i++){
      const c=s[i];
      if(c==='"'){if(quoted&&s[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
      else if(!quoted&&[',','\t','，',';','；'].includes(c)){row.push(cell.trim());cell='';}
      else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}
      else cell+=c;
    }
    if(quoted)throw Error('CSV引号未闭合。');
    row.push(cell.trim());if(row.some(Boolean))rows.push(row);return rows;
  }
  function number(v){const s=String(v??'').trim();return /^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?\s*(?:mm|毫米)?$/i.test(s)?Number(s.replace(/\s*(?:mm|毫米)$/i,'')):null;}
  function fieldRecords(rows) {
    const header=rows[0]||[],hasHeader=header.some(v=>/编号|中轴|长轴|短轴|粒径|^(?:id|a|b|c)$/i.test(v));
    const find=reg=>header.findIndex(v=>reg.test(String(v).trim()));
    const idx=hasHeader?{id:find(/编号|^(?:id|no\.?)$/i),a:find(/长轴|^a(?:\s*[(/].*)?$|a轴/i),b:find(/中轴|^b(?:\s*[(/].*)?$|b轴|粒径/i),c:find(/短轴|^c(?:\s*[(/].*)?$|c轴/i),lithology:find(/岩性/),roundness:find(/磨圆/),note:find(/备注|说明/)}:null;
    if(idx&&idx.b<0)throw Error('表中缺少中轴b列，未用编号或其他轴替代。');
    const records=[],errors=[];
    rows.slice(hasHeader?1:0).forEach((row,i)=>{
      if(!row.some(v=>String(v).trim()))return;
      let r;
      if(idx)r=Object.fromEntries(Object.entries(idx).map(([k,j])=>[k,j<0?'':row[j]??'']));
      else {
        if(row.length===1 && /\s/.test(row[0].trim())) row=row[0].trim().split(/\s+/);
        if(row.length===1)r={b:row[0]};
        else if(row.length===2)r={id:row[0],b:row[1]};
        else if(row.length===3)r={a:row[0],b:row[1],c:row[2]};
        else r={id:row[0],a:row[1],b:row[2],c:row[3],lithology:row[4],roundness:row[5],note:row.slice(6).join(',')};
      }
      const b=number(r.b);
      if(!(b>0)){errors.push(i+(hasHeader?2:1));return;}
      const record={id:String(r.id??i+1),a:'',b:String(b),c:'',lithology:String(r.lithology??''),roundness:String(r.roundness??''),note:String(r.note??'')};
      for(const k of ['a','c']){const v=number(r[k]);if(v>0)record[k]=String(v);}
      records.push(record);
    });
    return {records,errors};
  }
  // Photos share one contour collection across all regions. Refresh only complete
  // model instances within this ROI. Crossing and unresolvable shapes survive.
  function keepOutsideModelROI(grains,roi) {
    const boundary=ring(roi);
    if(!valid(roi))throw Error('请先闭合有效的层位分析区。');
    return grains.filter(g=>{
      if(!String(g.source||'').startsWith('cellpose-sam'))return true;
      const shape=ring(g.points);
      if(!valid(g.points))return true;
      try{return pc.difference([shape],[boundary]).length>0;}
      catch{return true;}
    });
  }
  return {keepOutsideModelROI,valid,key,minFeret,geometry,summarize,area,quantile,bootstrapD90,parseTable,fieldRecords,repairRoiClosure};
});

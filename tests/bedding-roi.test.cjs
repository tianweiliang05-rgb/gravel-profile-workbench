/* Continuous visible windows replace the retired 6x4-grid classifier. */
const assert=require('node:assert/strict'),S=require('../structure-core'),T=require('../profile-core');
const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const ctx={roi:rect(0,0,100,100),width:100,height:100,pxPerMm:1,grains:[]};
const win=(id,x,w)=>({id,polygon:rect(x,0,w,100),angle:0,params:{smooth:3,background:31,minThickness:3,bandWidth:3,count:5}});
const d={version:S.VERSION,windows:[win('left',0,40),win('right',60,40)],bands:[{id:'left-band',windowId:'left',upper:[{x:0,y:30},{x:40,y:30}],lower:[{x:0,y:40},{x:40,y:40}]},{id:'right-band',windowId:'right',upper:[{x:60,y:30},{x:100,y:30}],lower:[{x:60,y:40},{x:100,y:40}]}]};
d.review={code:'weak',note:'遮挡两侧分别记录，未跨越补线',readable:true,calibrated:true,signature:S.signature(d,ctx)};
let b=S.bedding(d,ctx);assert.equal(b.reviewed,true);assert.deepEqual(b.bands.map(b=>[b.widthMm,b.lengthMm,b.P,b.meanMm]),[[40,40,1,10],[40,40,1,10]]);assert.equal(b.code,'weak');assert.equal(T.classifyDeposit({bedding:b}).details[5].debrisPoints,1);
const outside={...d,windows:[win('left',0,120)]};outside.review={...d.review,signature:S.signature(outside,ctx)};assert.equal(S.bedding(outside,ctx).reviewed,false);
const old={code:'massive',coverage:1,contrast:0,continuity:1};assert.equal(T.classifyDeposit({bedding:old}).details[5].valid,false);
console.log('PASS separate visible-window widths, no gap bridging, no P threshold, ROI bounds and rejection of old grid scores');

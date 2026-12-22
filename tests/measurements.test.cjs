const {test} = require('node:test');
const assert = require('node:assert/strict');
const S = require('../structure-core');
const T = require('../profile-core');
const {inputs, result} = require('../examples/check.cjs');
test('合成筛分样例与说明书一致，缺测列不会按零计入', () => {
  const expected = {total:108,D50:7.77203,Mz:-2.60173,Sd:3.42378,Sk:0.20520,Ku:0.70291,
    R:-1.49953,mu:0.11502,Dc:76.81395,r2:0.99267};
  for (const [key,v] of Object.entries(expected)) assert.ok(Math.abs(result[key]-v)<0.00001,key);
  for(const blank of ['24,,9','24; ;9','24\t\t9']){
    assert.equal(T.laboratory({...inputs,labMasses:inputs.labMasses.replace('24 9',blank)}).valid,false);
  }
});
const point=(x,y)=>({x,y});
const roi=[point(0,0),point(140,0),point(140,120),point(0,120)];
const ctx={roi,width:141,height:121,pxPerMm:2,imageIdentity:'stripes'};
const image={...ctx,data:new Uint8ClampedArray(ctx.width*ctx.height*4)};
for(let y=0;y<ctx.height;y++) image.data.fill(y%20<10?40:220,y*ctx.width*4,(y+1)*ctx.width*4);
function fixture(){
  const w={id:'w',angle:31,polygon:roi,mode:'vertical7',
    params:{smooth:3,background:31,minThickness:3,bandWidth:3,count:7}};
  return {...S.parse(null),windows:[w],top:[point(0,10),point(140,24)],base:[point(0,110),point(140,96)]};
}
test('倾斜层界内的七条垂向剖面等距，由上向下，报告保留模式',()=>{
  const d=fixture(), w=d.windows[0];
  w.sampling=S.sample(image,w,ctx,d);
  assert.deepEqual(w.sampling.profiles.map(p=>p.s),[10,30,50,70,90,110,130]);
  for(const p of w.sampling.profiles){
    const seg=p.segments[0];
    assert.equal(seg.samples[0].t,Math.ceil(10+(p.s+1)/10));
    assert.equal(seg.samples.at(-1).t,Math.floor(110-(p.s+1)/10));
    assert.ok(seg.crossings.length>0 && seg.crossings.every(q=>q.x===p.s && q.y===q.t));
  }
  d.review={code:'massive',readable:true,calibrated:true,note:'仅测试复核状态',signature:S.signature(d,ctx)};
  assert.ok(S.bedding(d,ctx).reviewed);
  assert.equal(S.bedding(d,ctx).windows[0].mode,'vertical7');
  d.top[0].y++;
  d.review.signature=S.signature(d,ctx);
  assert.equal(S.bedding(d,ctx).reviewed,false);
  assert.equal(S.bedding(d,ctx).windows[0].samplingCurrent,false);
});
test('缺界、交点不足和过短窗口给出错误，旧窗口仍支持法线',()=>{
  const d=fixture(),w=d.windows[0];
  assert.throws(()=>S.sample(image,w,ctx),/层顶/);
  assert.throws(()=>S.sample(image,w,ctx,{...d,top:[point(0,10),point(60,12)]}),/交点/);
  assert.throws(()=>S.sample(image,w,ctx,{...d,base:[point(0,30),point(140,32)]}),/长度/);
  delete w.mode;w.params.count=4;
  assert.equal(S.sample(image,w,ctx).profiles.length,4);
});

test('同一照片重新分割时保留邻层、跨界和人工轮廓',()=>{
  const {keepOutsideModelROI}=require('../reliability');
  const grain=(x,source='cellpose-sam-ig2')=>({source,points:[
    point(x,10),point(x+12,10),point(x+12,25),point(x,25)]});
  const outside=grain(150),edge=grain(135),hand=grain(40,'manual');
  assert.deepEqual(keepOutsideModelROI([grain(9),outside,edge,hand],roi),[outside,edge,hand]);
  assert.throws(()=>keepOutsideModelROI([hand],[]));
});

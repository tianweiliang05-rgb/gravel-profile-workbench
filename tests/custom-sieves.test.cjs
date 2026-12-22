const test=require('node:test');
const T=require('../profile-core');
const assert=require('node:assert/strict');
function lab(sieves,extra={},labMasses='10 15 25 30 20'){
 return T.laboratory({labScheme:'custom',labDesign:JSON.stringify({sieves,...extra}),labMasses});
}
test('自定筛孔、开闭端、汇总比例与计算缓存',()=>{
 const a=lab('80 16 4 0.2',{upper:100,lower:0.01,groupCuts:'16 0.2'});
 assert.deepEqual(a.labels,['100–80','80–16','16–4','4–0.2','0.2–0.01']);
 assert.deepEqual(a.groupLabels,['>16','16–0.2','<0.2']);
 assert.deepEqual(a.groups,[25,55,20]);
 assert.equal(a.D50,4);assert.ok(Number.isFinite(a.R));
 const b=lab('80 16 8 0.2');assert.equal(b.D50,8);assert.equal(b.Sd,null);
 assert.deepEqual(b.groups,[]);
 const c=lab('64',{upper:128,lower:0.25},'10 90');
 assert.ok(c.valid);assert.equal(c.fit.valid,false);assert.ok(c.D50<64);
});
test('拒绝重复、倒序、零、缺列、伪汇总节点，允许任意实际最细筛孔',()=>{
 for(const s of ['1 2','3 3','0','-1','NaN','abc',''])assert.throws(()=>T.design({sieves:s}));
 for(const e of [{upper:80},{lower:.5},{skip:[80]},{groupCuts:[20]}])
  assert.equal(lab([80,20.1,16,.2],e).valid,false);
 assert.equal(lab('8 4 2').valid,false);
 const input={labScheme:'custom',labDesign:{sieves:[1,.4,.2]},labMasses:'10 40 40 10'};
 assert.equal(T.laboratory({...input,labMin:'0.12'}).valid,true);
 assert.equal(T.laboratory({...input,labMin:'0.21'}).valid,false);
});
test('旧项目转为自定义分级，保留分录合算结果',()=>{
 const input={labScheme:'separateMassCombinedCurve',labMasses:'24 9 7 10 11 12 6 9 8 5 4 3'};
 const a=T.laboratory(input),b=T.laboratory({...input,...T.inheritDesign(input)});
 assert.deepEqual(a.curve,b.curve);assert.deepEqual(a.fit,b.fit);
 assert.deepEqual(a.groups,b.groups);assert.equal(b.D50,a.D50);
 assert.equal(b.rawCurve.length-b.curve.length,1);
});
test('只沿用区间不变的质量，真实零值也保留',()=>{
 const a=T.design({sieves:'8 4 2 1'}),b=T.design({sieves:'8 4 3 2 1'});
 assert.deepEqual(T.remapMasses(a,b,'0 2 3 4 5'),{value:'0 2 ? ? 4 5',lost:1});
});

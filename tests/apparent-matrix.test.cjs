// Geometry, field evidence and persistence in the 5.3 workflow.
const assert=require('node:assert/strict');
const R=require('../research-core.js');
const T=require('../profile-core.js');
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
const rect=(x,y,w,h,id='g')=>({id,source:'test',points:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}],longPx:Math.hypot(w,h),shortPx:Math.min(w,h)});
const roi=rect(0,0,100,100).points;
const run=(grains,extra={})=>R.analyze({grains,roi,width:100,height:100,pxPerMm:1,...extra});
const grains=[rect(0,0,100,65)],a=run(grains);
test('35 percent is estimated before locking; finalization does not change it',()=>{
  assert.equal(a.matrixFraction,.35);assert.equal(a.matrixArea,3500);
  assert.equal(run(grains,{recognitionFinalized:true}).matrixFraction,a.matrixFraction);
  assert.equal(a.matrixStatus,'estimated');assert.match(a.matrixAssumption,/不另行扣除/);
});
test('union, not sum, is deducted for overlaps',()=>{
  const x=run([rect(0,0,60,65),rect(40,0,60,65,'b')]);assert.equal(x.matrixFraction,.35);assert.equal(x.overlap,1300);
});
test('ROI-clipped boundary area still deducts from matrix',()=>{const x=run([rect(-20,10,40,50)]);assert.equal(x.n,0);assert.equal(x.matrixArea,9000);});
test('zero and full coverage are valid estimates, not missing values',()=>{assert.equal(run([]).matrixFraction,1);assert.equal(run([rect(0,0,100,100)]).matrixFraction,0);});
test('small annotated grains count and physical area respects calibration',()=>{const x=run([rect(10,10,1,1)],{pxPerMm:2,minSize:100,areaMin:100});assert.equal(x.n,1);assert.equal(x.matrixArea,2499.75);assert.equal(x.gravelFraction+x.matrixFraction,1);});
test('annotation and ROI inputs are untouched',()=>{const input={grains,roi,width:100,height:100,pxPerMm:1};const before=JSON.stringify(input);R.analyze(input);assert.equal(JSON.stringify(input),before);});
test('unfinalized saved metadata restores a finite estimate without finalizing',()=>{const x=R.normalizeFinalization({recognitionFinalized:false,matrixRatio:.35});assert.equal(x.matrixRatio,.35);assert.equal(x.recognitionFinalized,false);assert.equal(x.autoClassification,null);});

test('image area alone supplies neither field support nor a genesis label',()=>{
  const e=T.evidence(a,{},true);
  assert.equal(e.support,'未记录');
  assert.equal(e.label,'待综合判识');
  assert.equal(T.evidence(a,{matrixSupport:'mixed'},true).support,'混合支撑');
});
console.log(`Completed ${count} apparent matrix regression cases.`);

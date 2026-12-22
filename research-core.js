/* Portable research workbench 4.0. All outputs are 2D image descriptors. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./reliability.js'),require('./evaluation-core.js'),require('./profile-core.js'),require('./structure-core.js'));else root.Research=factory(root.GravelMath,root.DepositEvaluation,root.ProfileMethod,root.StructureMethod);})(globalThis,function(M,E,T,S){
  'use strict';
  const classes=[{key:'<20',min:0,max:20,color:'#94a3b8'},{key:'20–50',min:20,max:50,color:'#22c55e'},{key:'50–100',min:50,max:100,color:'#f59e0b'},{key:'≥100',min:100,max:Infinity,color:'#ef4444'}];
  const MATRIX_DEFINITION='apparent-matrix-area-v1: ROI minus union of valid annotated gravel polygons; minor non-sediment and unreadable areas ignored';
  const MATRIX_ASSUMPTION='将每层ROI内未被有效砾石轮廓并集覆盖的区域估计为表观基质；深阴影、孔洞、植物、卷尺、工具和遮挡面积按很小处理，不另行扣除。该值是照片二维面积估计，不等于真实基质质量含量、体积分数或基质支撑。';
  function stats(v){
    const s=v.filter(x=>Number.isFinite(x)&&x>0).sort((a,b)=>a-b),q=p=>M.quantile(s,p),p=s.map(x=>-Math.log2(x)).sort((a,b)=>a-b);
    const d10=q(.1),d30=q(.3),d60=q(.6);
    return {n:s.length,d10,d30,d50:q(.5),d60,d84:q(.84),d90:q(.9),dmax:s.at(-1)??null,b10:s.length>=10?s.slice(-10).reduce((a,b)=>a+b,0)/10:null,cu:d10>0&&d60>0?d60/d10:null,cc:d10>0&&d60>0&&d30>0?d30*d30/(d10*d60):null,sigma:s.length?(M.quantile(p,.84)-M.quantile(p,.16))/4+(M.quantile(p,.95)-M.quantile(p,.05))/6.6:null};
  }
  function analyze(input){
    const {grains=[],roi=[],width,height,pxPerMm,metric='feret',areaMin=20,top=270,recognitionFinalized=false}=input;
    const minSize=0; // Legacy project thresholds never discard an annotated gravel.
    if(!(pxPerMm>0&&Number.isFinite(pxPerMm)))throw Error('请完成有效比例尺标定。');
    if(!(areaMin>=0&&Number.isFinite(areaMin)))throw Error('面积参数必须是非负有限数值。');
    if(!['feret','legacy','long'].includes(metric))throw Error('未知的粒径定义，请重新选择。');
    if(!Number.isFinite(top)||top<0||top>360)throw Error('层顶方向应为0到360度。');
    const geo=M.geometry(roi,grains,width,height);
    const sizes=grains.map(g=>metric==='long'?g.longPx/pxPerMm:metric==='legacy'?g.shortPx/pxPerMm:M.minFeret(g.points)/pxPerMm);
    const sizesByGrain=new Map(grains.map((g,i)=>[g,sizes[i]]));
    // Area semantics include all valid annotated gravel, even before locking.
    // The scientific number-distribution threshold does not define matrix.
    const area=M.summarize(geo,grains,classes,g=>sizesByGrain.get(g),0,true);
    const area100=M.summarize(geo,grains,[{key:'≥100',min:100,max:Infinity,color:'#ef4444'}],g=>sizesByGrain.get(g),100,true);
    const area200=M.summarize(geo,grains,[{key:'≥200',min:200,max:Infinity,color:'#991b1b'}],g=>sizesByGrain.get(g),200,true);
    const records=geo.records.map(r=>({...r,id:grains[r.index].id,source:grains[r.index].source,size:sizes[r.index],included:r.status==='inside'&&sizes[r.index]>=minSize}));
    const values=records.filter(r=>r.included).map(r=>r.size);
    const s=stats(values);
    const gravelFraction=Math.max(0,Math.min(1,area.gravelArea/geo.roiArea));
    const remainingFraction=Math.max(0,1-gravelFraction);
    const result={...s,metric,minSize,areaMin,recognitionFinalized:recognitionFinalized===true,matrixDefinition:MATRIX_DEFINITION,matrixStatus:'estimated',matrixAssumption:MATRIX_ASSUMPTION,roiArea:geo.roiArea/(pxPerMm**2),px:gravelFraction,gravelFraction,remainingFraction,residual:remainingFraction,matrixFraction:remainingFraction,matrixArea:remainingFraction*geo.roiArea/(pxPerMm**2),p100:Math.max(0,Math.min(1,area100.gravelArea/geo.roiArea)),p200:Math.max(0,Math.min(1,area200.gravelArea/geo.roiArea)),overlap:area.overlapArea/(pxPerMm**2),ambiguous:area.ambiguousArea/(pxPerMm**2),classAreas:area.classAreas.map(c=>({...c,area:c.area/(pxPerMm**2),fraction:c.area/geo.roiArea})),records,values};
    result.coarse=Object.fromEntries(E.RULES.coarseThresholds.map(threshold=>{
      const c=M.summarize(geo,grains,[{key:String(threshold),min:threshold,max:Infinity}],g=>sizesByGrain.get(g),threshold,true);
      const largest=c.records.reduce((m,r)=>Math.max(m,r.area),0);
      return [threshold,{threshold,fraction:c.gravelArea/geo.roiArea,area:c.gravelArea/(pxPerMm**2),count:c.records.length,largestShare:c.gravelArea?largest/c.gravelArea:0}];
    }));
    result.excluded=Object.fromEntries(['boundary','outside','duplicate','invalid'].map(k=>[k,records.filter(r=>r.status===k&&r.inRoi!==false).length]));
    result.inputAudit={totalContours:grains.length,invalidInPhoto:records.filter(r=>r.status==='invalid').length,duplicateInPhoto:records.filter(r=>r.status==='duplicate').length};
    result.grading=S.grading(grains,records,input.structureData,pxPerMm);
    result.bedding=S.bedding(input.structureData,{...input,roi:input.roi});
    if(geo.roiRepair)result.roiRepair={reason:geo.roiRepair.reason,removedAreaPx2:geo.roiRepair.removedAreaPx2};
    result.warnings=[];
    if(s.n<30)result.warnings.push('有效砾石少于30颗；尾部分位数可能不稳定，相对沉积响应需谨慎解释。30颗仅为工作警示，不是统计充分性的保证。');
    if(result.overlap>result.roiArea*.001)result.warnings.push('存在重叠轮廓；面积已去重，仍需检查是否为误分割。');
    if(result.excluded.invalid||result.excluded.duplicate)result.warnings.push('存在无效或完全重复轮廓，请修正后归档。');
    return result;
  }
  function normalizeFinalization(saved={}){
    const recognitionFinalized=saved.recognitionFinalized===true;
    return {recognitionFinalized,recognitionFinalizedAt:recognitionFinalized&&typeof saved.recognitionFinalizedAt==='string'?saved.recognitionFinalizedAt:null,matrixDefinition:MATRIX_DEFINITION,matrixStatus:'estimated',matrixAssumption:MATRIX_ASSUMPTION,matrixRatio:Number.isFinite(saved.matrixRatio)?Math.max(0,Math.min(1,saved.matrixRatio)):null,autoClassification:recognitionFinalized&&saved.autoClassification&&typeof saved.autoClassification==='object'?saved.autoClassification:null,manualOverride:recognitionFinalized&&saved.manualOverride===true};
  }
  function invalidateFinalization(){return {recognitionFinalized:false,recognitionFinalizedAt:null,matrixDefinition:MATRIX_DEFINITION,matrixRatio:null,autoClassification:null,manualOverride:false};}
  return {analyze,stats,grading:S.grading,compare:()=> '请使用版本化相对沉积响应模块；旧快照的D90与Px不再直接判定强弱',classifyDeposit:E.classifyDeposit,normalizeFinalization,invalidateFinalization,classes,DEPOSIT_SCORING_RULES:E.RULES,MATRIX_DEFINITION,MATRIX_ASSUMPTION};
});

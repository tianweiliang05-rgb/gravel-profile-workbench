/* This adapter keeps the portable edition's manual and local segmentation tools. */
const $r=id=>document.getElementById(id);
const researchIds=['profileId','layerId','sedimentType','matrixSupport','fieldAxes','flowDirection','sizeMetric','sizeMinimum','areaMinimum','topDirection','layerBedding','layerContact','fieldNote','depthTop','depthBase'];
let reviewedSignature='',researchCache=null,archives=[],confidence=null;
const recognitionMutationIds=['modeRoi','finishRoi','modeGrain','finishGrain','modeWand','modeEditBoundary','autoDetectRoi','clearAutoDetected','deleteSelected','simplifySelected','resetAll','undoPoint','floatModeGrain','floatModeWand','floatModeEditBoundary','floatFinishGrain','floatUndoPoint','floatDeleteSelected','deepseekAnalyze','deepseekDetect','routeBVectorizeAi','routeBVectorize','routeBClear','refineAiBoundaries','cellposeRun','cellposeClear'];
const legacyProject=makeProjectData,legacyLoad=loadProjectData,legacyRedline=routeBVectorize;
const legacyRestoreSnapshot=restoreSnapshot;
restoreSnapshot=function(snapshot){legacyRestoreSnapshot(snapshot);if(state.pxPerMm>0&&state.scalePoints.length===2){const [a,b]=state.scalePoints;scaleLength.value=Number((Math.hypot(b.x-a.x,b.y-a.y)/state.pxPerMm/unitToMm(1,scaleUnit.value)).toFixed(6));syncQuickScaleControls();redraw();}};
const formatR=(v,d=1)=>Number.isFinite(v)?v.toFixed(d):'—';
const exportLinks=[];
download=function(filename,content,type){
  const blob=content instanceof Blob?content:new Blob([content],{type});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.textContent=`保存 ${filename}`;
  let tray=$r('exportDownloads');if(!tray){tray=createR('div','export-downloads');tray.id='exportDownloads';$r('sec-export').appendChild(tray);}
  const row=createR('div');row.appendChild(a);tray.prepend(row);exportLinks.push({url,row});
  while(exportLinks.length>5){const old=exportLinks.shift();URL.revokeObjectURL(old.url);old.row.remove();}
  a.click();setStatus(`已生成 ${filename}（${Math.ceil(blob.size/1024)} KB）。若未自动保存，可在成果页点击文件链接。`);
};
function createR(tag,cls,html){const el=document.createElement(tag);if(cls)el.className=cls;if(html)el.innerHTML=html;return el;}
function inputR(id){return $r(id)?.value??'';}
function researchInputs(){return {...Object.fromEntries(researchIds.map(id=>[id,inputR(id)])),sizeMinimum:'0'};}
const restoreInputsWithLegacyThreshold=restoreAnalysisInputs;
restoreAnalysisInputs=function(inputs={}){restoreInputsWithLegacyThreshold({...DepositEvaluation.DEFAULTS,...ProfileMethod.DEFAULTS,...inputs,sizeMinimum:'0'});};
function researchKey(){return JSON.stringify([state.activeLayerId,state.pxPerMm,state.scalePoints,state.roiClosed,state.roi,state.grains.map(g=>[g.id,g.source,g.points]),inputR('sizeMetric'),inputR('areaMinimum'),inputR('topDirection'),!!state.recognitionFinalized,state.recognitionFinalizedAt]);}
let structureSourceCache=null;
function structureImageIdentity(){const source=state.imageDataUrl||'';if(structureSourceCache?.source!==source)structureSourceCache={source,digest:StructureMethod.hash(source)};return state.activeLayerId+':'+structureSourceCache.digest;}
function currentResearch(){const key=JSON.stringify([state.activeLayerId,state.pxPerMm,state.roiClosed,state.roi,state.grains.map(g=>[g.id,g.source,g.points]),inputR('sizeMetric'),inputR('areaMinimum'),inputR('topDirection'),inputR('structureData'),state.recognitionFinalized===true]);if(researchCache?.key===key)return researchCache;let data=null,error='';try{if(!state.image)throw Error('导入原始照片，开始一个层位的分析。');if(!state.roiClosed)throw Error('请圈定并闭合分析区；不默认使用整幅照片。');data=Research.analyze({grains:state.grains,roi:state.roi,width:canvas.width,height:canvas.height,pxPerMm:state.pxPerMm,metric:inputR('sizeMetric'),minSize:Number(inputR('sizeMinimum')),areaMin:Number(inputR('areaMinimum')),top:Number(inputR('topDirection')),structureData:inputR('structureData'),imageIdentity:structureImageIdentity(),recognitionFinalized:state.recognitionFinalized===true});}catch(e){error=e.message;}researchCache={key,data,error};return researchCache;}
function reviewOkay(){return reviewedSignature===researchKey();}
function apparentMatrixMetadata(a){return {matrixDefinition:Research.MATRIX_DEFINITION,matrixStatus:a?'estimated':'unavailable',matrixAssumption:Research.MATRIX_ASSUMPTION,matrixRatio:a?.matrixFraction??null};}
function captureLayer(){const a=currentResearch().data;return {scaleLength:scaleLength.value,scaleUnit:scaleUnit.value,scalePoints:state.scalePoints,pxPerMm:state.pxPerMm,roi:state.roi,roiClosed:state.roiClosed,grains:state.grains.map(g=>({id:g.id,points:g.points,source:g.source})),imbrications:state.imbrications,inputs:researchInputs(),reviewed:reviewOkay(),recognitionFinalized:state.recognitionFinalized===true,recognitionFinalizedAt:state.recognitionFinalizedAt||null,...apparentMatrixMetadata(a),autoClassification:state.recognitionFinalized?state.autoClassification:null,manualOverride:state.recognitionFinalized&&state.manualOverride===true};}
function storeLayer(){const l=state.layers.find(l=>l.id===state.activeLayerId);if(l)l.analysis=JSON.parse(JSON.stringify(captureLayer()));}
function activateResearchLayer(layer){
  const a=layer.analysis||{};
  state.activeLayerId=layer.id;state.image=layer.image;state.imageName=layer.name;state.imageDataUrl=layer.dataUrl;
  canvas.width=layer.image.naturalWidth;canvas.height=layer.image.naturalHeight;
  scaleLength.value=a.scaleLength||100;scaleUnit.value=a.scaleUnit||'mm';
  state.scalePoints=a.scalePoints||[];state.pxPerMm=Number.isFinite(a.pxPerMm)&&a.pxPerMm>0?a.pxPerMm:null;
  state.roi=a.roi||[];state.roiClosed=!!a.roiClosed;state.grains=(a.grains||[]).map(g=>makeGrain(g.points,g.source,g.id));state.imbrications=a.imbrications||[];
  Object.assign(state,Research.normalizeFinalization(a));
  const defaults={profileId:'',layerId:'',sedimentType:'unknown',matrixSupport:'unknown',fieldAxes:'',flowDirection:'0',sizeMetric:'feret',sizeMinimum:'0',areaMinimum:'20',topDirection:'270',layerBedding:'unknown',layerContact:'unknown',fieldNote:'',depthTop:'',depthBase:''};
  restoreAnalysisInputs({...defaults,...a.inputs});
  state.draft=[];state.history=[];state.selectedId=null;state.mode=null;state.draftImbrication=[];state.selectedImbricationId=null;state.boundaryDrag=null;state.isDrawing=false;state.manualShapeDrag=null;state.shapePreview=[];
  state.routeBAnnotatedImage=null;state.routeBLayerId='';$r('alignmentReviewed').checked=false;
  empty.style.display='none';canvas.style.display='block';reviewedSignature=a.reviewed?researchKey():'';confidence=null;
  syncQuickScaleControls();updateScaleInfo();renderLayerList();fitCanvas();redraw();updateResults();
}
setActiveLayer=function(id){const l=state.layers.find(l=>l.id===id);if(!l)return;if(id===state.activeLayerId)return;storeLayer();activateResearchLayer(l);setStatus(`当前原始底图：${l.name}；该图的标定与轮廓独立保存。`);};
drawVisibleImageLayers=function(){if(state.image)ctx.drawImage(state.image,0,0,canvas.width,canvas.height);};
collectAnalysisInputs=researchInputs;
makeProjectData=function(){storeLayer();const d=legacyProject(),active=state.layers.find(s=>s.id===state.activeLayerId)?.analysis||captureLayer();d.version=5;d.software='gravel-profile-workbench-5.6.0';d.layers=d.layers.map(l=>({...l,analysis:state.layers.find(s=>s.id===l.id).analysis}));d.researchArchives=archives;d.recognitionFinalized=active.recognitionFinalized===true;d.recognitionFinalizedAt=active.recognitionFinalizedAt||null;d.matrixDefinition=Research.MATRIX_DEFINITION;d.matrixStatus='estimated';d.matrixAssumption=Research.MATRIX_ASSUMPTION;d.matrixRatio=active.matrixRatio??null;d.autoClassification=active.recognitionFinalized?active.autoClassification:null;d.manualOverride=active.recognitionFinalized&&active.manualOverride===true;return d;};
loadProjectData=async function(data,label){
  await legacyLoad(data,label);archives=Array.isArray(data.researchArchives)?data.researchArchives:[];
  for(const l of state.layers){const saved=data.layers?.find(x=>x.id===l.id);l.analysis=saved?.analysis;}
  const active=state.layers.find(l=>l.id===state.activeLayerId);
  if(!active.analysis){active.analysis={...captureLayer(),inputs:{...researchInputs(),...data.analysisInputs,sizeMetric:'long',sizeMinimum:'0',areaMinimum:'0'},reviewed:false,...Research.normalizeFinalization(data)};}
  activateResearchLayer(active);renderArchives();
  setStatus(data.version===4?'项目已恢复。每张图片保留独立分析。':'旧项目已迁移到当前活动照片；其他图片须独立标定。旧统计口径已标记，须重新复核。');
};
parseDelimitedText=GravelMath.parseTable;
normalizeFieldRows=rows=>GravelMath.fieldRecords(rows).records;
parseFieldAxes=function(){try{return GravelMath.fieldRecords(GravelMath.parseTable(inputR('fieldAxes'))).records.map(r=>Number(r.b));}catch{return [];}};
importFieldFile=async function(file){try{let rows;if(/\.xlsx?$/i.test(file.name)){const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:''});}else rows=GravelMath.parseTable(await file.text());const data=GravelMath.fieldRecords(rows);if(!data.records.length)throw Error('没有有效中轴b记录。');$r('fieldAxes').value=[['id','a','b','c','岩性','磨圆度','备注'],...data.records.map(r=>[r.id,r.a,r.b,r.c,r.lithology,r.roundness,r.note])].map(r=>r.map(csvR).join(',')).join('\n');$r('fieldImportInfo').textContent=`导入${data.records.length}条；拒绝行：${data.errors.join('、')||'无'}。`;updateResults();}catch(e){setStatus(`导入失败：${e.message}`);}};
routeBVectorize=function(){if(!$r('alignmentReviewed').checked){setStatus('请核对红线参考图与原始照片逐点对齐，并勾选配准确认。');return;}const l=state.layers.find(l=>l.id===inputR('routeBLayerSelect'));if(!l||l.id===state.activeLayerId||l.width!==canvas.width||l.height!==canvas.height){setStatus('红线参考图必须与原始照片同尺寸，且不能是当前底图。');return;}legacyRedline();};
// Removed unsupported remote image generation and hydraulic inference paths.
generateAiSedimentReport=testReportApi=()=>setStatus('自动成因报告暂不启用；请使用可追溯研究报告。');
loadReportConfig=()=>{};
photoGrainParameters=function(){return currentResearch().data;};
autoClassifyDeposit=function(){return applyAutoClassification();};
autoIntensity=function(){return autoClassifyDeposit();};
strengthText=function(){return autoClassifyDeposit().label;};
updateParameterResults=function(){return autoClassifyDeposit();};
areaSummary=function(){const a=currentResearch().data;return {roiAreaPx:a?a.roiArea*state.pxPerMm**2:0,roiAreaMm2:a?.roiArea||0,gravelAreaPx:a?a.roiArea*a.gravelFraction*state.pxPerMm**2:0,gravelAreaMm2:a?a.roiArea*a.gravelFraction:0,gravelFraction:a?.gravelFraction||0,matrixAreaPx:a?a.matrixArea*state.pxPerMm**2:null,matrixAreaMm2:a?.matrixArea??null,matrixFraction:a?.matrixFraction??null,remainingFraction:a?.remainingFraction??null,...apparentMatrixMetadata(a)};};
updateWorkspaceBadges=function(){activeLayerBadge.textContent=state.imageName||'未导入照片';visibleLayerBadge.textContent=`图片 ${state.layers.length}`;grainBadge.textContent=`轮廓 ${state.grains.length}`;matrixBadge.textContent=state.recognitionFinalized?'识别已结束':reviewOkay()?'已复核':'待复核';};
function applyAutoClassification() {
  const a=currentResearch().data;
  Object.assign(state,apparentMatrixMetadata(a));
  state.autoClassification=null;
  return ProfileMethod.evidence(a||{},researchInputs(),state.recognitionFinalized===true);
}
function updateRecognitionLockUI(){
  const locked=state.recognitionFinalized===true;
  for(const id of recognitionMutationIds){const el=$r(id);if(el)el.disabled=locked;}
  const btn=$r('recognitionFinalize');if(btn){btn.textContent=locked?'重新识别 / 解锁':'砾石识别结束';btn.classList.toggle('warn',locked);btn.classList.toggle('primary',!locked);}
  const status=$r('recognitionState');if(status){status.textContent=locked?`识别状态：已结束${state.recognitionFinalizedAt?`（${new Date(state.recognitionFinalizedAt).toLocaleString()}）`:''}`:'识别状态：进行中';status.className=`recognition-state ${locked?'locked':'editing'}`;}
  if(locked){state.mode=null;state.draft=[];state.shapePreview=[];state.manualShapeDrag=null;state.boundaryDrag=null;updateModeButtons();}
}
function invalidateRecognitionFinalization(reason='识别结果发生修改',options={}){
  if(!state.recognitionFinalized)return false;
  Object.assign(state,Research.invalidateFinalization());
  reviewedSignature='';confidence=null;researchCache=null;
  updateRecognitionLockUI();updateResults();
  if(!options.silent)setStatus(`${reason}；表观基质估计随当前轮廓更新。`);
  return true;
}
function toggleRecognitionFinalization(){
  if(state.recognitionFinalized){invalidateRecognitionFinalization('已解锁，可继续识别和修改轮廓');return;}
  if(!state.image||!state.roiClosed){setStatus('请先导入照片并闭合ROI，再结束砾石识别。');return;}
  const ok=confirm('是否确认当前分析区内所有可辨识砾石均已完成识别和人工复核？\n\n确认后锁定ROI与砾石轮廓。\n表观基质面积始终估计为ROI减去砾石轮廓并集；深阴影、孔洞、植物、卷尺、工具和遮挡面积按很小处理，不另行扣除。\n该值仍为二维估计，不等于真实基质含量或基质支撑。\n\n如仍有漏检砾石，请取消并继续识别。');
  if(!ok)return;
  state.recognitionFinalized=true;state.recognitionFinalizedAt=new Date().toISOString();state.matrixDefinition=Research.MATRIX_DEFINITION;state.autoClassification=null;state.manualOverride=false;researchCache=null;
  state.mode=null;state.draft=[];state.shapePreview=[];state.manualShapeDrag=null;state.boundaryDrag=null;
  updateRecognitionLockUI();updateResults();reviewedSignature=researchKey();updateResults();
  setStatus('砾石识别已结束：轮廓和ROI已锁定；表观基质仍为二维面积估计。');
}
function ensureRecognitionUnlocked(action='修改识别结果'){
  if(!state.recognitionFinalized)return true;
  setStatus(`识别结果已锁定。请先点击“重新识别 / 解锁”，再${action}。`);return false;
}
const pushHistoryBeforeRecognitionLock=pushHistory;
pushHistory=function(label){
  if(state.recognitionFinalized&&/区域|砾石|边界|识别|红线|重置|撤销|Cellpose/i.test(String(label)))invalidateRecognitionFinalization(`检测到“${label}”`,{silent:true});
  return pushHistoryBeforeRecognitionLock(label);
};
const setModeBeforeRecognitionLock=setMode;
setMode=function(mode){if(['roi','grain','wand','editBoundary'].includes(mode)&&!ensureRecognitionUnlocked('进入识别编辑模式'))return;return setModeBeforeRecognitionLock(mode);};
const handleClickBeforeRecognitionLock=handleClick;
handleClick=function(event){if(state.recognitionFinalized&&['roi','grain','wand','editBoundary'].includes(state.mode)){ensureRecognitionUnlocked('修改ROI或轮廓');return;}return handleClickBeforeRecognitionLock(event);};
const beginBoundaryBeforeRecognitionLock=beginBoundaryEdit;
beginBoundaryEdit=function(event){if(!ensureRecognitionUnlocked('微调边界'))return;return beginBoundaryBeforeRecognitionLock(event);};
const beginFreehandBeforeRecognitionLock=beginFreehand;
beginFreehand=function(event){if(!ensureRecognitionUnlocked('新增砾石'))return;return beginFreehandBeforeRecognitionLock(event);};

function orientationResearch(a){const angles=state.imbrications.map(i=>i.angle).filter(Number.isFinite).sort((x,y)=>x-y);const eligible=a.records.filter(r=>r.included).map(r=>state.grains[r.index]);const reference=Number(inputR('flowDirection'))||0;const differences=eligible.map(g=>acuteAngleDiff(g.angleDeg,reference));return `<details><summary>二维方向测量（仅描述，不参与判别）</summary><p>手动叠瓦测线 ${angles.length} 条；相对照片水平线表观角中值 ${formatR(GravelMath.quantile(angles,.5))}°。</p><p>参考方向 ${reference}°；完整有效砾石 ${eligible.length} 颗。夹角≤30°：${differences.filter(a=>a<=30).length} 颗；夹角≥60°：${differences.filter(a=>a>=60).length} 颗。</p><p class="hint">仅是照片平面的方向描述，不输出织物成因评价，也不参加沉积类型评分。</p></details>`;}

function resultHTML(a){
  const finalized=state.recognitionFinalized===true,matrixName='表观基质面积占比（估计）',matrixValue=`${formatR(a.matrixFraction*100)}%`;
  let field={},fieldError='';try{const parsed=GravelMath.fieldRecords(GravelMath.parseTable(inputR('fieldAxes')));field=Research.stats(parsed.records.map(r=>Number(r.b)));if(parsed.errors.length)fieldError=`野外输入拒绝行：${parsed.errors.join('、')}`;}catch(e){fieldError=e.message;}
  const summaryGrains=state.sharedAnnotationMode?a.records.filter(r=>r.included).map(r=>state.grains[r.index]):state.grains;
  const longAxes=summaryGrains.map(g=>g.longMm).filter(Number.isFinite);
  const avg=longAxes.length?longAxes.reduce((s,v)=>s+v,0)/longAxes.length:null,maxLong=longAxes.length?Math.max(...longAxes):null;
  const metricRows=[['N',a.n,field.n],['D10 / mm',a.d10,field.d10],['D30 / mm',a.d30,field.d30],['D50 / mm',a.d50,field.d50],['D60 / mm',a.d60,field.d60],['D84 / mm',a.d84,field.d84],['D90 / mm',a.d90,field.d90],['Dmax / mm',a.dmax,field.dmax],['最大10颗均值 b10 / mm',a.b10,field.b10],['Cu',a.cu,field.cu],['Cc',a.cc,field.cc],['粗粒样本 σφ',a.sigma,null],['P100 / ROI面积',a.p100*100,null],['P200 / ROI面积',a.p200*100,null]];
  const areaLastName='表观基质（估计）',areaLastHint=Research.MATRIX_ASSUMPTION+(finalized?' 当前轮廓已锁定。':' 当前仍在编辑，漏标或无效砾石轮廓可能使估计偏高。');
  return `<div class="qa-strip ${finalized?'ready':''}">${finalized?'识别状态：已结束':'识别状态：进行中'}</div>
  <p class="hint">${finalized?'轮廓已锁定；表观基质仍为二维面积估计。':'识别尚未确认，统计随轮廓更新。'}</p>
  <div class="research-metrics layer-summary"><div><span>${state.sharedAnnotationMode?'当前层有效砾石数量':'砾石数量'}</span><strong>${state.sharedAnnotationMode?a.n:state.grains.length}</strong></div><div><span>砾石面积占比</span><strong>${formatR(a.gravelFraction*100)}%</strong></div><div><span>${matrixName}</span><strong>${matrixValue}</strong>${finalized?'<small class="confirmed-tag">已人工确认识别完整性</small>':''}</div><div><span>最大长轴</span><strong>${formatR(maxLong)} mm</strong></div><div><span>平均长轴</span><strong>${formatR(avg)} mm</strong></div><div><span>识别状态</span><strong>${finalized?'已结束':'进行中'}</strong></div></div>
  ${state.sharedAnnotationMode?`<p class="hint">整图共用 ${state.grains.length} 个轮廓；本页仅统计当前层ROI。长轴摘要使用本层计入颗粒，粒径统计不设下限，边界剔除与面积裁切沿用原方法。</p>`:''}
  <p class="hint">${a.metric==='feret'?'最小Feret径（推荐）':a.metric==='long'?'最大长轴':'旧版短轴'} · 粒径统计不设下限；完整有效的层内砾石全部计入。面积覆盖、P100与P200使用所有有效轮廓，按ROI裁切并去重。</p>
  <div class="table-wrap"><table><thead><tr><th>图像二维表观粒度参数</th><th>照片二维</th><th>野外b轴</th></tr></thead><tbody>${metricRows.map(r=>`<tr><td>${r[0]}</td><td>${r[0].startsWith('P')&&Number.isFinite(r[1])?`${formatR(r[1],1)}%`:formatR(r[1],2)}</td><td>${formatR(r[2],2)}</td></tr>`).join('')}</tbody></table></div><p class="hint">Cu、Cc、σφ为图像二维表观粒度参数；σφ仅描述图像可识别粗粒样本的表观分选。野外b轴与照片二维径独立统计，未做三维轴长换算。${escapeHtml(fieldError)}</p>
  <details open><summary>质量检查与剔除记录</summary><p>边界颗粒 ${a.excluded.boundary} · 区外 ${a.excluded.outside} · 重复 ${a.excluded.duplicate} · 无效 ${a.excluded.invalid}</p><p>重叠去重面积 ${formatR(a.overlap)} mm²；跨级重叠 ${formatR(a.ambiguous)} mm²。</p><p>${areaLastName} ${formatR(a.remainingFraction*100)}%：${areaLastHint}</p>${a.warnings.map(w=>`<p class="research-warning">${w}</p>`).join('')}</details>
  <details open><summary>分级面积占比（以分析区为分母）</summary><table><tbody>${a.classAreas.map(c=>`<tr><td>${c.key} mm</td><td>${formatR(c.area)} mm²</td><td>${formatR(c.fraction*100)}%</td></tr>`).join('')}<tr><td>跨级重叠，未归类</td><td>${formatR(a.ambiguous)} mm²</td><td>${formatR(a.ambiguous/a.roiArea*100)}%</td></tr><tr><td>${areaLastName}</td><td>${formatR(a.roiArea*a.remainingFraction)} mm²</td><td>${formatR(a.remainingFraction*100)}%</td></tr></tbody></table><p class="hint">${areaLastHint} 砾石面积按ROI裁切并集去重，所有已圈画粒级均从ROI扣除。</p></details>
`;
}
updateResults=function(){if(!$r('researchResult'))return;const {data:a,error}=currentResearch();$r('reviewComplete').checked=reviewOkay();if(confidence?.key!==researchKey())confidence=null;applyAutoClassification();$r('researchResult').innerHTML=a?resultHTML(a)+orientationResearch(a):`<div class="research-empty"><span>准备分析</span><h2>${escapeHtml(error)}</h2><p>完成标定、圈定分析区并复核轮廓后，这里显示可追溯的统计结果。</p></div>`;
  $r('reviewComplete').disabled=state.recognitionFinalized||!a||!a.n||!!(a.excluded.invalid+a.excluded.duplicate);$r('ciResult').textContent=confidence?`D90采样区间：${formatR(confidence.low)}–${formatR(confidence.high)} mm（95%，1000次）`:'尚未计算采样区间。';
  if(a){a.records.forEach((r,i)=>{state.grains[i].grade=Research.classes.find(c=>r.size>=c.min&&r.size<c.max)||Research.classes[0];});redraw();}
  renderResearchGrains(a);updateWorkspaceBadges();updateModeButtons();updateRecognitionLockUI();
};
function renderResearchGrains(a){const tbody=$r('researchGrains');tbody.innerHTML='';for(const [i,g] of state.grains.entries()){const r=a?.records[i];if(state.sharedAnnotationMode&&(!r||r.status==='outside'||r.inRoi===false))continue;const tr=document.createElement('tr');const label=r?({inside:r.included?'纳入':'低于下限',boundary:'边界',outside:'区外',duplicate:'重复',invalid:'无效'}[r.status]):'待标定/ROI';tr.innerHTML=`<td>${i+1}</td><td>${formatR(r?.size)}</td><td>${label}</td><td>${escapeHtml(g.source||'manual')}</td>`;tr.tabIndex=0;tr.title='点击选中轮廓';const select=()=>{state.selectedId=g.id;redraw();setStatus(`已选择第${i+1}个轮廓，可微调或删除。`);};tr.onclick=select;tr.onkeydown=e=>{if(e.key==='Enter')select();};tbody.appendChild(tr);}}
function archiveCurrent(){const {data:a}=currentResearch();if(!state.recognitionFinalized){setStatus('请先点击“砾石识别结束”，锁定识别结果。');return;}if(!a||!reviewOkay()){setStatus('请完成有效统计并人工复核后归档。');return;}if(!inputR('profileId').trim()||!inputR('layerId').trim()){setStatus('请填写剖面编号与层位编号。');return;}const evidence=applyAutoClassification();archives.push({...a,profile:inputR('profileId').trim(),layer:inputR('layerId').trim(),deposit:evidence.conclusion,reviewed:true,sourceImage:state.imageName,sourceLayerId:state.activeLayerId,savedAt:new Date().toISOString(),recognitionFinalized:true,recognitionFinalizedAt:state.recognitionFinalizedAt,gravelAreaPercent:a.gravelFraction*100,matrixAreaPercent:a.matrixFraction*100,cu:a.cu,cc:a.cc,sigmaPhi:a.sigma,p100:a.p100,p200:a.p200,support:inputR('matrixSupport'),bedding:evidence.bedding,profileEvidence:evidence,ci:confidence?.key===researchKey()?{low:confidence.low,high:confidence.high,replicates:1000}:null,analysis:captureLayer()});renderArchives();setStatus('已归档当前层位快照，包含粒度、构造及综合判识。');}
function renderArchives(){
  const target=$r('archiveList');if(!target)return;target.innerHTML='';
  archives.forEach((a,i)=>{
    const div=createR('div','archive-row');
    const matrixLabel=a.matrixDefinition===Research.MATRIX_DEFINITION?'表观基质（估计）':'历史口径基质（载入后重算）';
    div.innerHTML=`<strong>${escapeHtml(a.profile)} / ${escapeHtml(a.layer)}</strong><span>${escapeHtml(a.profileEvidence?.label||'历史归档') }</span><small>${escapeHtml(a.savedAt)} · ${a.recognitionFinalized?'识别已结束':'旧快照/未确认'}</small><p>D90 ${formatR(a.d90)} mm · 砾石 ${formatR((a.gravelFraction??a.px)*100)}% · ${matrixLabel} ${formatR(a.matrixFraction==null?null:a.matrixFraction*100)}% · N ${a.n}</p>`;
    const del=createR('button','','移除快照');del.onclick=()=>{archives.splice(i,1);renderArchives();};
    const restore=createR('button','','载入快照复查');restore.onclick=()=>{const l=state.layers.find(l=>l.id===a.sourceLayerId);if(!l){setStatus('对应原始照片已移除；请先重新导入包含该照片的完整项目。');return;}storeLayer();l.analysis=JSON.parse(JSON.stringify(a.analysis));activateResearchLayer(l);showResearchStep(2);setStatus('已载入归档快照并按当前表观基质口径重算；旧归档本身保持不变。');};
    div.appendChild(restore);div.appendChild(del);target.appendChild(div);
  });
  if(!archives.length)target.textContent='尚未归档层位。完成识别、人工复核后可归档。';
}
function csvR(value){let s=String(value??'');if(/^[=+@-]/.test(s)&&!Number.isFinite(Number(s)))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
function downloadCSV(name,rows){download(name,'\ufeff'+rows.map(r=>r.map(csvR).join(',')).join('\r\n'),'text/csv;charset=utf-8');}
function summaryRow(a=currentResearch().data){if(!a)return null;const c=applyAutoClassification(a);return ['gravel-profile-workbench-5.6.0',inputR('profileId'),inputR('layerId'),state.imageName,state.recognitionFinalized,a.gravelFraction*100,a.matrixFraction*100,a.d10,a.d30,a.d50,a.d60,a.d84,a.d90,a.dmax,a.b10,a.cu,a.cc,a.sigma,a.p100*100,a.p200*100,c.label,c.basis,inputR('matrixSupport'),c.bedding,'estimated',Research.MATRIX_DEFINITION,Research.MATRIX_ASSUMPTION];}
const summaryHeaders=['Software','Profile','Layer','Image','Recognition_Finalized','Gravel_Area_Percent','Apparent_Matrix_Area_Percent','D10','D30','D50','D60','D84','D90','Dmax','B10','Cu','Cc','SigmaPhi','P100','P200','Interpretation','Interpretation_basis','Support','Bedding','Matrix_Status','Matrix_Definition','Matrix_Assumption'];
function exportSummaryCsv(){const row=summaryRow();if(!row){setStatus('没有可导出的有效统计。');return;}downloadCSV(`${baseName()}_层位汇总.csv`,[summaryHeaders,row]);}
function exportSummaryExcel(){const row=summaryRow();if(!row){setStatus('没有可导出的有效统计。');return;}if(!window.XLSX){setStatus('Excel导出库未加载，请使用CSV导出。');return;}const wb=XLSX.utils.book_new(),summary=XLSX.utils.aoa_to_sheet([summaryHeaders,row]);XLSX.utils.book_append_sheet(wb,summary,'层位汇总');XLSX.writeFile(wb,`${baseName()}_层位汇总.xlsx`);setStatus('已导出层位汇总 Excel（图像量测和观察记录）。');}
exportCsv=function(){const a=currentResearch().data;if(!a){setStatus('没有可导出的有效统计。');return;}const summary=summaryRow(a);downloadCSV(`${baseName()}_逐颗粒审计.csv`,[[...summaryHeaders,'序号','原始ID','来源','状态','计入数量','二维粒径mm','长轴px','短轴px','等效径mm','轴比','Circularity','Solidity','Eccentricity','原始面积px2','ROI内面积px2'],...a.records.map((r,i)=>{const g=state.grains[r.index]||{};return [...summary,i+1,r.id,r.source,r.status,r.included,r.size,g.longPx,g.shortPx,g.deMm,g.ratio,g.circularity,g.solidity,g.eccentricity,r.originalArea??0,r.area];})]);};
exportReport=function(){const {data:a,error}=currentResearch();if(!a){setStatus(error);return;}const title=`${inputR('profileId')} / ${inputR('layerId')} 研究记录`;const selected=state.selectedId;state.selectedId=null;redraw();const reportImage=canvas.toDataURL('image/png');state.selectedId=selected;redraw();const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title><style>body{font:15px/1.7 system-ui;max-width:960px;margin:36px auto;color:#203342;padding:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:8px;text-align:left}strong{font-size:22px}.research-metrics{display:flex;gap:30px}.research-metrics span{display:block}details{margin:20px 0}summary{font-weight:bold}.hint{color:#52616b}img{max-width:100%}</style><h1>${escapeHtml(title)}</h1><p>便携研究版5.0 · Cellpose-SAM科研版 · ${new Date().toISOString()} · 原图 ${escapeHtml(state.imageName)}（${canvas.width}×${canvas.height}px）</p><p>标定 ${formatR(state.pxPerMm,6)} px/mm；照片二维表观统计。结果不可换算为质量分数、流速、流量或冲击力。</p>${(resultHTML(a)+orientationResearch(a)).replaceAll('<details>','<details open>')}<p>层位深度：${escapeHtml(inputR('depthTop'))} 至 ${escapeHtml(inputR('depthBase'))} cm；野外记录：${escapeHtml(inputR('fieldNote'))}</p><p>${confidence?.key===researchKey()?`D90 95% bootstrap采样区间 ${formatR(confidence.low)}–${formatR(confidence.high)} mm；1000次，固定随机种子。`:'未计算D90采样区间。'}区间不包含识别、标定、截面与物源误差。</p><h2>标注预览</h2><img src="${reportImage}"><h2>解释范围</h2><p>D90与Px描述同口径层位的相对粗颗粒沉积响应，不能唯一约束事件动力强度。成因需野外沉积证据；历史时序需独立年代资料。请同时保存JSON项目与逐颗粒CSV供复核。</p></html>`;download(`${baseName()}_研究报告.html`,html,'text/html;charset=utf-8');};
function initResearchUI(){
  document.title='剖面砾石分析工作台 · v5.6.0 · 图像量测与粒度分析';
  const header=createR('header','research-header','<div><b>剖面砾石分析工作台</b><span>v5.6.0 · 图像量测与粒度分析</span></div><nav aria-label="分析流程"></nav>');document.body.prepend(header);
  const groups=[['准备','原图、标定与分析区',['sec-layers','sec-scale','sec-roi']],['识别','AI识别、矢量化与复核',['sec-gravel','sec-ai','sec-ops']],['分析','统计口径与野外证据',['sec-field']],['成果','层位比较与成果导出',['sec-export']]];
  const sidebar=document.querySelector('.sidebar');sidebar.querySelector('.brand').hidden=true;
  groups.forEach(([name,title,ids],i)=>{const b=createR('button','',`${i+1}　${name}`);b.dataset.step=i;header.querySelector('nav').appendChild(b);const box=createR('div','research-step');box.id=`step${i}`;box.appendChild(createR('div','step-title',`<small>步骤 ${i+1} / 4</small><h2>${title}</h2>`));sidebar.appendChild(box);ids.forEach(id=>box.appendChild($r(id)));b.onclick=()=>showResearchStep(i);});
  for(const id of ['sec-ai-report']){$r(id).hidden=true;$r(id).querySelectorAll('button').forEach(b=>b.disabled=true);}
  const field=$r('sec-field');field.querySelector('h2').textContent='剖面与层位信息';
  for(const id of ['repSource','manualD','gravelDensity','flowArea']){const el=$r(id);if(el)el.parentElement.hidden=true;}
  // Keep retired IDs for backward project reading, outside the visible workflow.
  field.querySelectorAll('.hint').forEach(e=>e.textContent='野外中轴b与二维照片指标分别保存。支持 b、编号+b、a/b/c、编号+a/b/c；建议使用带表头CSV。');
  $r('matrixSupport').insertAdjacentHTML('afterbegin','<option value="unknown">未记录</option>');$r('matrixSupport').value='unknown';
  const methods=createR('section','section',`<h2>统一统计口径</h2><label>照片粒径定义<select id="sizeMetric"><option value="feret">最小Feret径（推荐）</option><option value="legacy">旧版短轴（历史兼容）</option><option value="long">最大长轴（辅助）</option></select></label><input id="sizeMinimum" type="hidden" value="0"><input id="areaMinimum" type="hidden" value="0"><p class="hint">粒径统计不设下限，所有完整有效的层内砾石均计入；边界与无效轮廓另列。面积、P100与P200沿用ROI裁切、并集去重方法。</p><label>层顶方向<input id="topDirection" type="number" value="270" min="0" max="360" step="1"><small>图像坐标：0°向右，90°向下，270°向上；可输入倾斜层顶方向。</small></label><button id="computeCI">计算D90采样区间</button><p id="ciResult" class="hint"></p><p class="hint">95% bootstrap区间仅反映已识别样本的抽样变异，不含识别、标定和截面误差。</p>`);
  $r('step2').insertBefore(methods,field);
  const observations=createR('section','section',`<h2>沉积结构记录</h2><label>层理<select id="layerBedding"><option value="unknown">未记录</option><option value="massive">块状、无明显层理</option><option value="stratified">清晰层理</option></select></label><p class="hint">层理需依据层内连续沉积构造核实；软件的粒序变化和层位边界不能自动证明层理。</p><label>底部接触<select id="layerContact"><option value="unknown">未记录</option><option value="erosive">侵蚀接触</option><option value="gradual">渐变接触</option></select></label><div class="row"><label>层顶深度 / cm<input id="depthTop" type="number" min="0"></label><label>层底深度 / cm<input id="depthBase" type="number" min="0"></label></div><label>野外证据与不确定性<textarea id="fieldNote" rows="4" placeholder="记录支撑方式、漂浮砾石、层理、接触关系、风化与遮挡；成因结论需独立野外依据。"></textarea></label>`);$r('step2').appendChild(observations);
  const review=createR('section','section',`<h2>轮廓质量复核</h2><p>对照原图检查漏检、粘连、裂隙误识别和边界位置。圆与椭圆工具适合近似勾画，复杂边界请用折线或曲线。</p><label class="check-label"><input id="reviewComplete" type="checkbox"> 已核对原图、比例尺、ROI及每个轮廓</label><p class="hint">标定、轮廓、统计口径或野外记录变更后，复核状态自动失效。半自动结果始终作为候选。</p>`);$r('step1').prepend(review);
  const recognition=createR('section','section recognition-finalization',`<h2>识别确认</h2><p id="recognitionState" class="recognition-state editing">识别状态：进行中</p><button id="recognitionFinalize" class="primary">砾石识别结束</button><p class="hint">表观基质面积按ROI减去砾石轮廓并集实时估计，不要求先确认识别结束。小面积阴影、孔洞、植物、工具及遮挡忽略不另扣；确认只锁定轮廓并生成最终规则判别。</p>`);review.after(recognition);$r('recognitionFinalize').onclick=toggleRecognitionFinalization;
  const alignment=createR('div','ai-alignment','<label class="check-label"><input type="checkbox" id="alignmentReviewed"> 已对照原始照片确认红线位置与颗粒边界对齐</label><p class="hint">红线图只作候选参考，量测底图始终为原始照片。先检查配准，再提取轮廓；提取后仍需逐颗复核。</p>');
  $r('routeBVectorize').parentElement.before(alignment);
  const archive=createR('section','section',`<h2>层位结果库</h2><p class="hint">保存当前层的轮廓、量测结果和观察记录，供后续复查。</p><button id="archiveCurrent" class="primary">归档当前层位快照</button><button id="exportArchives">导出层位汇总CSV</button><div id="archiveList"></div>`);$r('step3').prepend(archive);
  const figureBtn=createR('button','','导出粒径累计曲线 SVG');figureBtn.id='exportFigure';figureBtn.onclick=exportResearchFigure;$r('sec-export').appendChild(figureBtn);
  const summaryCsv=createR('button','','导出层位汇总 CSV');summaryCsv.id='exportSummaryCsv';summaryCsv.onclick=exportSummaryCsv;$r('sec-export').appendChild(summaryCsv);
  const summaryExcel=createR('button','','导出层位汇总 Excel');summaryExcel.id='exportSummaryExcel';summaryExcel.onclick=exportSummaryExcel;$r('sec-export').appendChild(summaryExcel);
  $r('exportReport').textContent='导出研究报告 HTML';$r('exportCsv').textContent='导出逐颗粒审计 CSV';$r('exportProject').textContent='备份完整项目 JSON';$r('sec-export').querySelector('h2').textContent='研究成果与可复现备份';
  const results=document.querySelector('.results');for(const e of [...results.children])e.hidden=true;
  results.appendChild(createR('div','result-heading','<h2>当前层位结果</h2><span>二维描述 · 可追溯统计</span>'));
  results.appendChild(createR('section','section','<div id="researchResult"></div>'));
  results.appendChild(createR('details','section','<summary>逐颗粒审计与选中</summary><div class="table-wrap"><table><thead><tr><th>序号</th><th>粒径mm</th><th>状态</th><th>来源</th></tr></thead><tbody id="researchGrains"></tbody></table></div>'));
  $r('empty').innerHTML='<strong>从一张原始剖面照片开始</strong><p>导入 → 两点标定 → 圈定分析区 → 提取与复核</p><small>支持 JPG、PNG、WEBP；可直接拖入照片</small>';
  $r('showAllLayers').hidden=true;$r('hideInactiveLayers').hidden=true;
  $r('imageImportInfo').textContent='每张照片保留独立标定、ROI和轮廓。画布始终显示当前识别底图，避免不同照片被缩放叠加。';
  $r('sec-ops').querySelector('h2').textContent='编辑与撤销';$r('sec-gravel').querySelector('h2').textContent='本地识别与轮廓编辑';
  // Reparent the existing panel so all input values and later workflow bindings survive.
  const aiPanel=$r('sec-ai');
  const aiDetails=createR('details','section ai-recognition-section','<summary>AI识别与辅助（点击展开 / 收起）</summary>');
  aiDetails.id='aiRecognitionDetails';
  aiPanel.before(aiDetails);aiDetails.appendChild(aiPanel);
  aiPanel.querySelector('h2').hidden=true;
  Object.assign(aiPanel.style,{margin:'12px 0 0',padding:'0',border:'0',background:'transparent'});
  const advanced=createR('details','advanced-controls','<summary>高级识别与显示参数</summary>');const gravel=$r('sec-gravel');const children=[...gravel.children];children.slice(3).forEach(el=>advanced.appendChild(el));gravel.appendChild(advanced);
  $r('fineDetectMode').value='off';
  document.querySelector('.legend').innerHTML='<span>轮廓颜色：当前粒径口径</span>'+Research.classes.map(c=>`<span><i class="swatch" style="background:${c.color}"></i>${c.key} mm</span>`).join('');
  for(const id of researchIds.filter(id=>id!=='sedimentType')){$r(id)?.addEventListener('input',updateResults);$r(id)?.addEventListener('change',updateResults);}
  $r('reviewComplete').onchange=e=>{reviewedSignature=e.target.checked?researchKey():'';updateResults();};
  $r('computeCI').onclick=()=>{const a=currentResearch().data;if(!a||a.n<2){setStatus('至少需要2颗有效砾石，才可计算采样区间。');return;}confidence={...GravelMath.bootstrapD90(a.values),key:researchKey()};updateResults();};
  $r('archiveCurrent').onclick=archiveCurrent;$r('exportArchives').onclick=()=>downloadCSV('层位归档汇总.csv',[['剖面','层位','原图','归档时间','成因判识','判识依据','有效砾石数','Cwp','H_mm','支撑','层理'],...archives.map(a=>[a.profile,a.layer,a.sourceImage,a.savedAt,a.profileEvidence?.label||'历史归档',a.profileEvidence?.basis,a.n,a.grading?.cwp,a.grading?.H,a.profileEvidence?.support||a.support,a.profileEvidence?.bedding||a.bedding])]);
  $r('routeBLayerSelect').addEventListener('change',()=>{$r('alignmentReviewed').checked=false;});
  showResearchStep(0);renderArchives();updateRecognitionLockUI();
}
function showResearchStep(i){document.querySelectorAll('.research-step').forEach((e,j)=>e.hidden=j!==i);document.querySelectorAll('.research-header nav button').forEach((e,j)=>{e.classList.toggle('active',i===j);e.setAttribute('aria-current',i===j?'step':'false');});document.querySelector('.sidebar').scrollTop=0;}
initResearchUI();

function exportResearchFigure(){
 const a=currentResearch().data;if(!a||!a.n){setStatus('请先生成有效统计。');return;}
 const vals=[...a.values].sort((x,y)=>x-y),max=Math.max(...vals)*1.1||1;
 const x=v=>100+v/max*630,y=v=>420-v*330;
 const points=[`${x(0)},${y(0)}`,...vals.flatMap((d,i)=>[`${x(d)},${y(i/vals.length)}`,`${x(d)},${y((i+1)/vals.length)}`]),`${x(max)},${y(1)}`].join(' ');
 const grid=Array.from({length:6},(_,i)=>{const p=i/5;return `<line x1="100" y1="${y(p)}" x2="730" y2="${y(p)}" stroke="#e2e8eb"/><text x="88" y="${y(p)+5}" text-anchor="end">${i*20}</text><text x="${x(max*p)}" y="447" text-anchor="middle">${formatR(max*p,0)}</text>`;}).join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="820" height="570" viewBox="0 0 820 570" role="img" aria-label="按数量加权的经验累计粒径分布"><rect width="820" height="570" fill="white"/><g font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#243b44"><text x="100" y="35" font-size="21">${escapeHtml(inputR('profileId'))} / ${escapeHtml(inputR('layerId'))} 经验累计分布</text><text x="100" y="63">N=${a.n} · ${a.metric} · 不设粒径下限 · ${reviewOkay()?'已复核':'草稿未复核'}</text>${grid}<path d="M100 90 V420 H730" fill="none" stroke="#243b44"/><polyline points="${points}" fill="none" stroke="#0f766e" stroke-width="2.5"/><text x="405" y="480" text-anchor="middle">二维表观粒径 / mm</text><text x="28" y="260" transform="rotate(-90 28 260)" text-anchor="middle">累计数量百分比 / %</text><text x="100" y="518">D90=${formatR(a.d90)} mm；边界颗粒已剔除；无质量加权或三维换算。</text><text x="100" y="544">来源：${escapeHtml(state.imageName)} · portable-research-5.0-cellpose-sam</text></g></svg>`;
 download(`${baseName()}_数量累计粒径.svg`,svg,'image/svg+xml;charset=utf-8');
}

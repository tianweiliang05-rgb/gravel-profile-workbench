/* Adapter for existing regions; never changes contours or reruns inference. */
(function(){
  'use strict';
  const E=DepositEvaluation,esc=escapeHtml,num=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'NA';
  let references=[],scheduled=0;
  const clone=v=>JSON.parse(JSON.stringify(v));
  const field=(id,title,options)=>`<label>${title}<select id="${id}">${options.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>`;
  const yes=[['unknown','未确认'],['yes','已确认'],['no','不适用 / 未通过']];
  const inputsPanel=createR('section','section',`<h2>新体系：逐层证据与保存厚度</h2>
    <p class="hint">支撑方式、层内构造在原有控件填写；以下记录只属于当前层，不自动复制给新层。无需重新识别砾石。</p>
    ${field('geomorphicEvidence','本层对应的地貌环境',[['unknown','未记录'],['debris','泥石流堤 / 舌状体（已证实对应本层）'],['water','河道 / 沙砾坝（已证实对应本层）'],['neutral','已核查，但无方向性证据']])}
    ${field('alternativeOrigin','其他成因线索（冰碛、崩塌、坡积、人工堆积）',[['unknown','尚未核查'],['no','已核查，未发现'],['yes','存在，需专项鉴别']])}
    ${field('sortingUsable','图像表观分选：圈画完整性与粒级覆盖是否适用',yes)}
    <label>证据依据 / 照片或野外记录<textarea id="evidenceNote" rows="3"></textarea></label>
    <label>代表性保存厚度 H / mm<input id="preservedThickness" type="number" min="0" step="any" placeholder="多测线实测中位数；非ROI高度"></label>
    ${field('thicknessStatus','厚度质量',[['unknown','未测量'],['confirmed','代表性保存厚度已核实'],['apparent','仅照片表观厚度'],['truncated','侵蚀截失 / 保存不完整']])}
    <label>厚度测线与来源<textarea id="thicknessNote" rows="2" placeholder="记录各测线、测量位置、单位和保存状态"></textarea></label>
    ${field('responseComparable','同剖面物源、环境、保存与取样口径可比',yes)}
    ${field('thresholdSuitable','已检查32/64/128 mm敏感性与粗颗粒代表性',yes)}
    ${field('fieldDebrisConfirmed','独立野外依据已确认泥石流成因（不改写自动分）',yes)}
    <p class="hint">64 mm是粒级边界候选，不是动力强弱临界值。小于20 mm的有效完整颗粒仍进入D10—D90。厚度不完整时只显示分项，不合成总分。</p>`);
  $r('step2').appendChild(inputsPanel);
  const bedding=$r('layerBedding');bedding.querySelector('[value="stratified"]').textContent='有层理（尚未确认牵引构造）';
  bedding.add(new Option('明确交错 / 波纹等牵引构造','traction'));bedding.add(new Option('已观察，无方向性证据','neutral'));
  for(const [id,value] of Object.entries(E.DEFAULTS)){researchIds.push(id);$r(id).value=value;$r(id).addEventListener('change',()=>{if(!state.image)return;updateResults();DepositRegions.store();DepositRegions.refresh();schedule();});}
  const referencePanel=createR('section','section',`<h2>固定参照：相对沉积响应</h2><p class="hint">参照仅用于当前照片的同一剖面，保存后冻结。修改层数据不会自动移动基准。重建会保留历史参照。默认权重D90/Pc/H = 0.25/0.25/0.50。</p>
    <label>粗颗粒阈值 d_c / mm<select id="responseThreshold"><option>32</option><option selected>64</option><option>128</option></select></label>
    <label>参照 D90,0 / mm<input id="referenceD90" type="number" min="0" step="any"></label>
    <label>参照 Pc,0 / %（分母为层ROI）<input id="referencePc" type="number" min="0" max="100" step="any"></label>
    <label>参照 H0 / mm<input id="referenceH" type="number" min="0" step="any"></label>
    <label>参照来源说明<textarea id="referenceNote" rows="2" placeholder="例如同剖面可比层中位数，或独立先验参照"></textarea></label>
    <button id="deriveResponseReference">用可比层中位数填入（至少3层）</button><button id="freezeResponseReference" class="primary">确认并冻结参照 / 重建</button><p id="referenceState" class="hint"></p>`);
  $r('step3').prepend(referencePanel);
  const results=createR('section','section',`<h2>新评价体系：本图逐层汇总</h2><p class="hint">${esc(E.DISCLAIMER)}</p><button id="jumpEvaluationInputs">填写当前层证据 / 厚度</button><button id="jumpEvaluationReference">建立参照 / 导出报告</button><div id="evaluationResults"></div>`);
  document.querySelector('.results .result-heading').after(results);
  $r('jumpEvaluationInputs').onclick=()=>{showResearchStep(2);inputsPanel.scrollIntoView({block:'start'});};
  $r('jumpEvaluationReference').onclick=()=>{showResearchStep(3);referencePanel.scrollIntoView({block:'start'});};
  const styles=createR('style');styles.textContent='#evaluationResults table{font-size:12px;width:100%;border-collapse:collapse}#evaluationResults td,#evaluationResults th{padding:5px;border-bottom:1px solid #dce4e8;white-space:normal;overflow-wrap:anywhere}#evaluationResults details{margin-top:10px}#evaluationResults summary{cursor:pointer;font-weight:600}';document.head.appendChild(styles);
  function currentContext(row){return {profile:(row.saved.inputs?.profileId||'').trim(),imageId:state.activeLayerId,pxPerMm:state.layers.find(l=>l.id===state.activeLayerId)?.sharedCalibration?.pxPerMm??row.saved.pxPerMm??state.pxPerMm,finalized:row.saved.recognitionFinalized===true,manualOverride:row.saved.manualOverride===true};}
  function referenceFor(context){return references.filter(r=>r.imageId===context.imageId&&r.profile===context.profile).at(-1)||null;}
  function rows(){if(!state.image)return [];return DepositRegions.allRows().map(row=>{const context=currentContext(row),reference=referenceFor(context);return {...row,reference,response:row.data?E.response(row.data,row.saved.inputs||{},row.classification,reference,context):null};});}
  function smallTable(headers,data){return `<div style="overflow-x:auto"><table><thead><tr>${headers.map(x=>`<th>${esc(String(x))}</th>`).join('')}</tr></thead><tbody>${data.map(r=>`<tr>${r.map(x=>`<td>${esc(String(x??'NA'))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
  function summaryHTML(data){return smallTable(['层位','D / W（各6分）','有效组','成因结论','相对响应'],data.map(r=>[r.region.name,r.classification?`${r.classification.debrisScore} / ${r.classification.waterScore}`:'NA',r.classification?`${r.classification.validIndicators}/4`:'NA',r.error||r.classification?.label,r.response?.total==null?'NA（见缺项）':`${num(r.response.total)} · ${r.response.label}`]));}
  function detailHTML(r){
    if(!r.data)return `<p>${esc(r.error||'数据不可用')}</p>`;
    const a=r.data,c=r.classification,s=r.response,i=r.saved.inputs||{};
    return `<p>识别${r.saved.recognitionFinalized?'已确认结束':'尚未确认结束'}；原规则人工覆写：${r.saved.manualOverride?esc(i.sedimentType||'未知'):'无'}。独立野外泥石流确认：${i.fieldDebrisConfirmed==='yes'?'是':'未确认'}。</p>
      ${smallTable(['证据组','记录','泥石流分','牵引水流分','依据'],c.details.map(d=>[d.name,d.displayValue,d.valid?d.debrisPoints:'NA',d.valid?d.waterPoints:'NA',d.reason]))}
      <p>${esc(c.label)}；完整度 ${num(c.completeness*100,0)}%。${esc(c.conflicts.join('；'))}</p><p>证据记录：${esc(i.evidenceNote||'未记录')}；野外原记录：${esc(i.fieldNote||'未记录')}</p>
      ${smallTable(['描述指标','数值'],[['有效完整砾石数',a.n],['D10 / mm',num(a.d10)],['D50 / mm',num(a.d50)],['D90 / mm',num(a.d90)],['Dmax / mm',num(a.dmax)],['表观分选 σφ',num(a.sigma,3)],['表观基质面积 / %',num(a.matrixFraction*100)],['ROI面积 / mm²',num(a.roiArea)],['边界/区外/重复/无效',Object.values(a.excluded).join(' / ')],['粒径口径',a.metric],['保存厚度 H / mm',i.preservedThickness||'NA'],['厚度状态',({confirmed:'已确认',unknown:'未测量',apparent:'仅表观',truncated:'保存不完整'})[i.thicknessStatus]||'未测量']])}
      <p>厚度依据：${esc(i.thicknessNote||'未记录')}</p>
      <h4>粗颗粒阈值敏感性（分母均为本层ROI）</h4>${smallTable(['阈值/mm','面积占比/%','数量（含边界）','最大单颗占本级并集/%'],[32,64,128].map(t=>[t,num(a.coarse[t].fraction*100),a.coarse[t].count,num(a.coarse[t].largestShare*100)]))}
      <h4>相对沉积响应（非动力强度）</h4>${smallTable(['分项','实测值','固定参照','分项分数','权重'],[['D90/mm',num(s.values.d90),num(r.reference?.values?.d90),num(s.parts.d90),'.25'],['Pc/比例',num(s.values.pc,4),num(r.reference?.values?.pc,4),num(s.parts.pc),'.25'],['H/mm',num(s.values.h),num(r.reference?.values?.h),num(s.parts.h),'.50']])}
      <p>合成分数：${num(s.total)}；${esc(s.label)}。主阈值 ${s.threshold} mm。</p><p>${esc(s.reasons.join('；'))}</p><p>${esc(s.warnings.join('；'))}</p>
      ${s.sensitivity.length?smallTable(['厚度权重','响应分数（其余两项平分剩余权重）'],s.sensitivity.map(x=>[num(x.thicknessWeight,3),num(x.index)])):''}
      <p>参照ID：${esc(r.reference?.id||'无')}；参照来源：${esc(r.reference?.note||'无')}。${r.reference?'冻结于 '+esc(r.reference.createdAt):''}</p>
      <p class="hint">${esc(Research.MATRIX_ASSUMPTION)} 数量分位数仅使用完整层内颗粒；边界颗粒按裁切面积进入面积统计，不加入数量分位数。层号不代表时间顺序。</p>`;
  }
  function render(){
    const data=rows();$r('evaluationResults').innerHTML=data.length?summaryHTML(data)+data.map(r=>`<details><summary>${esc(r.region.name)}：评分明细 / 缺项原因</summary>${detailHTML(r)}</details>`).join(''):'导入已有项目后自动按新规则重算，无需重新识别。';
    const row=data.find(r=>r.region.id===state.activeRegionId),ref=row?.reference;
    $r('referenceState').textContent=ref?`当前冻结参照 ${ref.id}；d_c=${ref.threshold} mm；D90,0=${num(ref.values.d90)} mm；Pc,0=${num(ref.values.pc*100)}%；H0=${num(ref.values.h)} mm。表单只是新参照草稿，未冻结不改变结果。`:'当前剖面尚无冻结参照。请先补全层位证据与厚度。';
    for(const id of Object.keys(E.DEFAULTS))$r(id).disabled=!state.image||!!state.regionInferenceBusy;
  }
  function schedule(){if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;render();});}
  const previousResults=updateResults;updateResults=function(){previousResults();schedule();};
  // Existing listeners captured older function objects. Schedule after those run.
  for(const id of researchIds)$r(id)?.addEventListener('change',schedule);
  const prevRestore=restoreAnalysisInputs;restoreAnalysisInputs=function(i){prevRestore(i);schedule();};
  const prevMake=makeProjectData;makeProjectData=function(){const p=prevMake();p.evaluationSystem={version:E.VERSION,references:clone(references),rules:clone(E.RULES),disclaimer:E.DISCLAIMER};return p;};
  const prevLoad=loadProjectData;loadProjectData=async function(data,label){await prevLoad(data,label);references=Array.isArray(data.evaluationSystem?.references)?clone(data.evaluationSystem.references):[];for(const id of ['referenceD90','referencePc','referenceH','referenceNote'])$r(id).value='';render();};
  function contextFromCurrent(){return {profile:inputR('profileId').trim(),imageId:state.activeLayerId,pxPerMm:state.pxPerMm};}
  function freeze(){
    const context=contextFromCurrent(),values={d90:Number(inputR('referenceD90')),pc:Number(inputR('referencePc'))/100,h:Number(inputR('referenceH'))};
    if(!state.image||!context.profile||!Number.isFinite(context.pxPerMm)||context.pxPerMm<=0)throw Error('先导入项目、填写当前剖面编号并完成标定。');
    if(inputR('sizeMetric')!=='feret')throw Error('请先统一为最小Feret径。');
    if(!Object.values(values).every(x=>Number.isFinite(x)&&x>0)||values.pc>1)throw Error('三项参照均须为正数，Pc须在0～100%之间（不含0）。');
    if(!inputR('referenceNote').trim())throw Error('请填写参照来源，不能使用无依据基准。');
    if(!confirm('冻结当前参照？这只建立评分基准，不修改砾石、ROI或其他剖面。若已有参照，新版将替代其用于后续计算，历史参照仍保存在项目内。'))return;
    references.push({version:E.VERSION,id:`REF-${Date.now()}`,createdAt:new Date().toISOString(),...context,metric:'feret',threshold:Number(inputR('responseThreshold')),values,note:inputR('referenceNote').trim(),memberRegionIds:rows().filter(r=>currentContext(r).profile===context.profile).map(r=>r.region.id)});
    render();setStatus('参照已冻结。请导出完整项目JSON保存新字段与参照历史。');
  }
  $r('freezeResponseReference').onclick=()=>{try{freeze();}catch(e){setStatus(e.message);}};
  $r('deriveResponseReference').onclick=()=>{
    const profile=inputR('profileId').trim(),t=Number(inputR('responseThreshold'));
    const eligible=rows().filter(r=>{const i=r.saved.inputs||{};return r.data&&i.profileId?.trim()===profile&&r.saved.recognitionFinalized&&r.data.metric==='feret'&&i.responseComparable==='yes'&&i.thresholdSuitable==='yes'&&i.thicknessStatus==='confirmed'&&i.thicknessNote?.trim()&&Number(i.preservedThickness)>0&&!r.classification.conflicts.length&&(r.classification.classification==='debris'||i.fieldDebrisConfirmed==='yes');});
    if(!profile||eligible.length<3){setStatus('至少需要同剖面3个已确认识别、泥石流成因、可比性、阈值适用性和保存厚度的层位；也可填写有独立依据的固定参照。');return;}
    const median=v=>GravelMath.quantile(v.sort((a,b)=>a-b),.5);
    $r('referenceD90').value=median(eligible.map(r=>r.data.d90));$r('referencePc').value=100*median(eligible.map(r=>r.data.coarse[t].fraction));$r('referenceH').value=median(eligible.map(r=>Number(r.saved.inputs.preservedThickness)));
    $r('referenceNote').value=`本图同剖面可比层中位数（探索性内部参照）：${eligible.map(r=>r.region.name).join('、')}；d_c=${t} mm。`;setStatus('已填入中位数草稿，检查后点击确认并冻结；尚未改变评分基准。');
  };
  function exportData(){DepositRegions.store();return {version:E.VERSION,generatedAt:new Date().toISOString(),image:state.imageName,imageId:state.activeLayerId,rules:E.RULES,disclaimer:E.DISCLAIMER,references:clone(references),layers:rows().map(r=>({id:r.region.id,name:r.region.name,error:r.error,inputs:r.saved.inputs,finalized:r.saved.recognitionFinalized,manualOverride:!!r.saved.manualOverride,classification:r.classification,response:r.response,metrics:r.data?Object.fromEntries(Object.entries(r.data).filter(([k])=>!['records','values'].includes(k))):null}))};}
  function reportFigurePlan(data=rows()){
    // Display-only ownership: greatest intersected area, stable layer order on ties.
    // Geometry keys also deduplicate identical contours stored in independent layers.
    const layer=state.layers.find(l=>l.id===state.activeLayerId),owners=new Map();
    const palette=['#3b6d87','#bd804b','#78658f','#527d65','#a15c75','#687b96'];
    const layers=data.map((row,index)=>({...row,figureColor:palette[index%palette.length]}));
    for(const [index,row] of layers.entries()){
      const grains=layer?.annotationMode==='shared'?layer.sharedGrains:(row.saved.grains||[]);
      for(const record of row.data?.records||[]){
        if(!record.clipped?.length||!(record.area>0)||['invalid','duplicate','outside'].includes(record.status))continue;
        const grain=grains[record.index];if(!grain?.points?.length)continue;
        const key=GravelMath.key(grain.points),previous=owners.get(key);
        if(!previous||record.area>previous.area+Math.max(1e-8,previous.area*1e-10))owners.set(key,{layer:index,area:record.area,clipped:record.clipped,key});
      }
    }
    const calibration=layers.map(r=>layer?.annotationMode==='shared'?layer.sharedCalibration?.pxPerMm:r.saved.pxPerMm);
    const pxPerMm=calibration[0]>0&&calibration.every(v=>Number.isFinite(v)&&Math.abs(v-calibration[0])<=1e-8*calibration[0])?calibration[0]:null;
    return {layers,owners:[...owners.values()],pxPerMm};
  }
  function reportFigureCanvas(data=rows()){
    if(!state.image)throw Error('请先导入已有项目。');
    const plan=reportFigurePlan(data),panelW=Math.min(1200,canvas.width),scale=panelW/canvas.width,panelH=Math.round(canvas.height*scale);
    const margin=22,gap=28,header=64,font=28,c=document.createElement('canvas');
    c.width=2*panelW+2*margin+gap;c.height=panelH+header+margin;
    const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
    g.font=`${font}px "Microsoft YaHei","SimHei",sans-serif`;g.fillStyle='#111';g.textBaseline='alphabetic';
    g.fillText('a  已划定层位范围',margin,42);g.fillText('b  面积归层后的砾石轮廓',margin+panelW+gap,42);
    function path(points,xy=false){g.beginPath();for(const [j,p]of points.entries()){const x=xy?p[0]:p.x,y=xy?p[1]:p.y;j?g.lineTo(x*scale,y*scale):g.moveTo(x*scale,y*scale);}g.closePath();}
    for(let panel=0;panel<2;panel++){
      g.save();g.translate(margin+panel*(panelW+gap),header);g.beginPath();g.rect(0,0,panelW,panelH);g.clip();
      g.drawImage(state.image,0,0,panelW,panelH);g.lineJoin='round';g.lineCap='round';
      if(panel===1){
        g.lineWidth=1.25;
        for(const owner of plan.owners){g.strokeStyle=plan.layers[owner.layer].figureColor;for(const polygon of owner.clipped)for(const ring of polygon){path(ring,true);g.stroke();}}
      }
      g.lineWidth=3;
      for(const row of plan.layers){const roi=row.saved.roi||[];if(!row.saved.roiClosed||roi.length<3)continue;g.strokeStyle=row.figureColor;path(roi);g.stroke();}
      if(panel===0){
        const occupied=[];
        for(const row of plan.layers){
          const roi=row.saved.roi||[];if(!row.saved.roiClosed||roi.length<3)continue;
          let x=Math.max(5,Math.min(...roi.map(p=>p.x))*scale),y=Math.max(5,Math.min(...roi.map(p=>p.y))*scale-font-10);
          for(let tries=0;tries<plan.layers.length&&occupied.some(v=>Math.abs(v-y)<font+12);tries++)y+=font+14;
          y=Math.min(panelH-font-12,y);occupied.push(y);
          const label=String(row.region.name||'未命名层');g.font=`${font}px "Microsoft YaHei","SimHei",sans-serif`;
          const textWidth=g.measureText(label).width,available=panelW-16,labelWidth=Math.min(textWidth,available-12);x=Math.min(x,panelW-labelWidth-16);
          g.fillStyle=row.figureColor;g.fillRect(x,y,labelWidth+12,font+12);g.fillStyle='white';g.fillText(label,x+6,y+font+1,available-12);
        }
        if(plan.pxPerMm){
          const maxMm=panelW*.25/(plan.pxPerMm*scale),power=10**Math.floor(Math.log10(maxMm));
          const length=100<=maxMm?100:[5,2,1].map(v=>v*power).find(v=>v<=maxMm)||power/10;
          const bar=length*plan.pxPerMm*scale,x=panelW*.05,y=panelH-35;
          const label=`${Number(length.toPrecision(6))} mm`;g.font=`${font}px "Microsoft YaHei",sans-serif`;const textW=g.measureText(label).width;
          g.fillStyle='rgba(20,30,35,.74)';g.fillRect(x-6,y-font-17,Math.max(textW,bar)+12,font+14);g.fillStyle='white';g.fillText(label,x,y-9);g.fillRect(x,y,bar,8);
        }
      }
      g.restore();
    }
    return c;
  }
  function reportFigure(){return reportFigureCanvas().toDataURL('image/jpeg',.95);}
  function buildReport(){
    if(!state.image)throw Error('请先导入已有项目。');DepositRegions.store();const data=rows();
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>剖面逐层评价报告</title><style>body{font:14px/1.8 "Microsoft YaHei","SimSun",sans-serif;max-width:1100px;margin:30px auto;color:#243640;padding:20px}h1,h2,h3{break-after:avoid}table{border-collapse:collapse;width:100%;margin:12px 0}td,th{border:1px solid #cbd5df;padding:6px;text-align:left}th{background:#edf4f5}img{max-width:100%}.hint{color:#586774}.layer{page-break-before:always}@media print{button{display:none}body{margin:0;font-size:11pt}@page{size:A4;margin:18mm}tr,img{break-inside:avoid}}</style></head><body><button onclick="window.print()">打印 / 保存PDF</button><h1>剖面逐层成因与相对沉积响应评价报告</h1><p>原图：${esc(state.imageName)}；生成时间：${esc(new Date().toLocaleString())}；版本：${esc(E.VERSION)}</p><p>${esc(E.DISCLAIMER)}</p><h2>层位概览</h2>${summaryHTML(data)}<img alt="左：已划定层位范围；右：面积归层后的砾石轮廓" src="${reportFigure()}"><p>左图为完整原图、层位范围、已保存层名及标定比例尺；右图用同色绘制已有有效砾石轮廓，不显示颗粒编号。跨层颗粒在图示中归于相交面积最大的层（等面积按层列表顺序），仅绘制该层内的裁切部分，完全重复轮廓只绘一次。此归层仅用于插图展示，不修改原始轮廓、数量分位数或面积统计口径；未重新识别，层号不代表年代顺序。若各层标定不一致或缺失，则省略统一比例尺。</p>
    ${data.map(r=>`<section class="layer"><h2>${esc(r.region.name)}</h2>${detailHTML(r)}</section>`).join('')}
    <h2>计算口径与试行规则</h2><p>成因采用支撑方式、层内沉积构造、图像表观分选、地貌环境四组证据，各方向满分6分；至少3组有效，方向分≥4、领先≥2、至少3组同向正证据方可给出候选。泥石流需基质支撑或对应泥石流地貌；牵引水流需明确牵引构造。较强支持还需方向分≥5、领先≥3及对应地貌。冲突或其他成因线索不强制分类。未知为NA，与实测中间范围0分不同。</p><p>分项 s(x)=100x/(x+x₀)；I=0.25s(D90)+0.25s(Pc)+0.50s(H)。I&lt;40为较低响应，40≤I≤60接近参照，I&gt;60为较高响应。缺项不补权。Pc=A(d≥d_c的轮廓在ROI内并集)/A(ROI)。H为有记录的代表性保存厚度，不等于ROI高度或原始事件流深。</p><p>粒径为最小Feret径，数量分位数不设置20 mm或4 px下限；完整层内有效颗粒进入数量统计，边界裁切面积进入面积统计。长轴方向、表观基质面积、Cu、Dmax和粒序不进入上述成因或响应总分。粒序变化不自动等同于层理。</p><p>数据经人工修正不意味着测量误差为零；仍受照片投影、标定、截面、保存与取样偏差影响。固定参照及权重仅用于同剖面探索性比较；需独立样本验证。</p>
    <h2>文献依据与适用边界</h2><ul><li><a href="https://www.usgs.gov/publications/distinguishing-between-debris-flows-and-floods-field-evidence-small-watersheds">Pierson (2005)：泥石流与洪水的野外沉积证据判别</a>。</li><li><a href="https://www.cpedm.com/article/2020/1000-0747-47-2-272.html">张昌民等 (2020)：支撑砾岩成因与沉积特征</a>。</li><li><a href="https://pubs.usgs.gov/of/2010/1283/pdf/ofr20101283.pdf">USGS粒级资料：64 mm粒级界线</a>；不将其解释为动力阈值。</li><li><a href="https://doi.org/10.13101/ijece.9.80">Rickenmann (2016)</a>：泥石流经验关系及尺度背景；不能据二维照片唯一反演动力参数。</li></ul><p>以上文献提供概念依据，不意味着其提出或验证了本软件的分值、权重及等级阈值。本报告须与完整项目JSON及评分JSON一并保存复核。</p></body></html>`;
  }
  function report(){try{download(`${baseName()}_新体系逐层评价报告.html`,buildReport(),'text/html;charset=utf-8');}catch(e){setStatus(e.message);}}
  exportReport=report; // Existing capture listener resolves this global at click time.
  $r('exportReport').textContent='导出新体系逐层报告 HTML / 打印PDF';
  function csv(){const d=exportData();downloadCSV(`${baseName()}_新体系逐层评分.csv`,[['版本','层位','识别确认','泥石流分','牵引水流分','有效组','成因结论','D90_mm','Pc比例','阈值mm','保存厚度mm','D90分','Pc分','H分','相对沉积响应','等级','未评分原因','参照ID','证据记录','厚度来源'],...d.layers.map(r=>[E.VERSION,r.name,r.finalized,r.classification?.debrisScore,r.classification?.waterScore,r.classification?.validIndicators,r.classification?.label,r.response?.values.d90,r.response?.values.pc,r.response?.threshold,r.response?.values.h,r.response?.parts.d90,r.response?.parts.pc,r.response?.parts.h,r.response?.total,r.response?.label,r.response?.reasons.join('；'),r.response?.referenceId,r.inputs?.evidenceNote,r.inputs?.thicknessNote])]);}
  for(const [id,title,fn] of [['exportEvaluationCsv','导出新体系逐层评分 CSV',csv],['exportEvaluationJson','导出新体系评分审计 JSON',()=>download(`${baseName()}_新体系评分审计.json`,JSON.stringify(exportData(),null,2),'application/json;charset=utf-8')]]){const b=createR('button','',title);b.id=id;b.onclick=()=>{if(state.image)fn();else setStatus('请先导入项目。');};$r('sec-export').appendChild(b);}
  document.title='剖面砾石分析工作台 · 新评价体系试行版';document.querySelector('.research-header span').textContent='新评价体系 · 成因证据 / 相对沉积响应 · 无粒径下限';
  const figureButton=createR('button','','导出层位范围—砾石轮廓对照图 PNG');figureButton.id='exportLayerComparison';
  figureButton.onclick=()=>{try{DepositRegions.store();reportFigureCanvas().toBlob(blob=>{if(blob)download(`${baseName()}_层位范围与砾石轮廓对照.png`,blob,'image/png');else setStatus('对照图编码失败，请重试。');},'image/png');}catch(e){setStatus(e.message);}};
  $r('sec-export').appendChild(figureButton);
  window.EvaluationUI={rows,render,buildReport,exportData,freeze,reportFigurePlan,reportFigureCanvas,getReferences:()=>clone(references)};
  render();
})();

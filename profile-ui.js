/* Per-layer measurements, classification and reports. */
(()=>{
 'use strict';
 const T=ProfileMethod,esc=escapeHtml,num=(v,d=4)=>Number.isFinite(v)?v.toFixed(d):'—';
 const table=(heads,rows)=>`<div class="table-wrap"><table><thead><tr>${heads.map(x=>`<th>${esc(String(x))}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${esc(String(x??'—'))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const scheme=()=>T.layerDesign(researchInputs());
 const panel=createR('section','section',`<h2>实验筛分数据</h2>
 <input type="hidden" id="labScheme"><input type="hidden" id="labDesign">
 <p id="gradeSummary"></p><button id="editGrades" class="primary">自定义分级</button>
 <div id="gradeInputs"><p>按从粗到细的顺序填写质量（g）。未检出填 0，缺测留空。</p>
 <div id="labMassGrid" class="lab-grid"></div>
 <label>批量输入质量 / g<textarea id="labMasses" rows="2" placeholder="用空格、逗号或换行分隔"></textarea></label>
 <div class="row"><label>实测最大端点 / mm<input id="labMax" type="number" step="any" min="0" placeholder="选填"></label><label>实测最小端点 / mm<input id="labMin" type="number" step="any" min="0" placeholder="选填"></label></div>
 <p class="hint">实测端点用于室内样品的分位插值，野外最大长轴另填。</p>
 <label>样品编号与实验记录<textarea id="labNote" rows="2"></textarea></label><button id="clearLab">清空本层实验数据</button></div><div id="laboratoryResults"></div>`);
 const editor=createR('dialog','grade-dialog',`
 <form id="gradeForm" autocomplete="off">
 <div class="grade-heading"><h2 id="gradeTitle">自定义粒度分级</h2><button type="button" id="gradeClose" aria-label="关闭">×</button></div>
 <p>每个筛孔分隔两个相邻粒级。直接粘贴一列或一行尺寸，增删数值即可调整分级。</p>
 <label>筛孔尺寸 / mm　从大到小<textarea id="gradeSizes" rows="2" placeholder="例如 64 32 16 8 4 2 1 0.5 0.25 0.063"></textarea></label>
 <div class="grade-ends"><label>最大粒级上界 / mm<input id="gradeUpper" type="text" inputmode="decimal" placeholder="留空为开放端"></label><label>最小粒级下界 / mm<input id="gradeLower" type="text" inputmode="decimal" placeholder="留空为开放端"></label></div>
 <div class="grade-preview" aria-live="polite"><strong id="gradeCount"></strong><div id="gradeLabels"></div></div>
 <details id="gradeExtras"><summary>汇总分界与计算合并（选填）</summary>
 <label>汇总分界 / mm<input id="gradeGroups" placeholder="填写需要另行汇总的筛孔"></label>
 <small>仅按这些筛孔汇总质量百分比，原始粒级保持不变。</small>
 <label>计算时略去的内部筛孔 / mm<input id="gradeSkip" placeholder="留空使用全部筛孔"></label>
 <small>只影响分位插值和模型拟合。两项均按从大到小填写。</small></details>
 <div id="gradeError" role="alert" class="profile-warning"></div>
 <div class="grade-actions"><button id="gradeCancel" type="button">取消</button><button type="submit" id="gradeApply" class="primary">应用到本层</button></div>
 </form>`);
 editor.setAttribute('aria-labelledby','gradeTitle');document.body.append(editor);
 const gradeStyle=createR('style','',`
 .grade-dialog{width:min(580px,94vw);max-height:92vh;overflow:auto;border:1px solid #cedade;border-radius:12px;padding:22px;color:#182f40;background:white;box-shadow:0 16px 64px #16293825}
 .grade-dialog::backdrop{background:#152a3a59}
 .grade-dialog h2{font-size:19px;margin:0}.grade-dialog p,.grade-dialog small{font-size:13px;line-height:1.65;color:#496070}
 .grade-dialog label{display:block;font-size:13px;color:#284457;margin:12px 0 5px}
 .grade-dialog input,.grade-dialog textarea{box-sizing:border-box;display:block;width:100%;padding:9px;margin-top:5px;color:#152f42;font-size:15px;line-height:1.55}
 .grade-heading,.grade-actions{display:flex;align-items:center;justify-content:space-between;gap:10px}
 .grade-heading button{font-size:20px;border:0}.grade-ends{display:grid;grid-template-columns:1fr 1fr;gap:12px}
 .grade-preview{margin:14px 0;padding:14px;background:#f1f8f7;border-radius:8px;color:#175e57;font-size:14px}
 #gradeLabels{display:flex;flex-wrap:wrap;gap:6px;max-height:165px;overflow:auto}
 #gradeLabels span{display:inline-block;margin-top:7px;padding:4px 8px;border:1px solid #b5d9d4;border-radius:5px;background:white;font-variant-numeric:tabular-nums}
 .grade-actions{justify-content:flex-end;margin-top:16px;border-top:1px solid #d7e1e7;padding-top:14px}
 .grade-dialog summary{cursor:pointer;font-size:14px}.grade-dialog button{width:auto}.grade-dialog button.primary{padding:9px 20px}
 #gradeSummary{overflow-wrap:anywhere}#gradeError{padding-top:6px;font-size:13px}
 #gradeInputs[hidden]{display:none}
 `);document.head.append(gradeStyle);
 const edits={sieves:'gradeSizes',upper:'gradeUpper',lower:'gradeLower',groupCuts:'gradeGroups',skip:'gradeSkip'};
 function preview(){
  const msg=$r('gradeError'),labels=$r('gradeLabels'),count=$r('gradeCount');
  msg.textContent='';labels.replaceChildren();
  try{
   const s=T.design(Object.fromEntries(Object.entries(edits).map(([key,id])=>[key,inputR(id)])));
   count.textContent=`${s.sieves.length} 个筛孔 · ${s.labels.length} 个粒级（mm）`;
   for(const text of s.labels){const el=document.createElement('span');el.textContent=text;labels.append(el);}
   $r('gradeApply').disabled=false;
   return s;
  }catch(e){
   count.textContent='输入筛孔后预览粒级';
   if(inputR('gradeSizes').trim())msg.textContent=e.message;
   $r('gradeApply').disabled=true;return null;
  }
 }
 for(const id of Object.values(edits))$r(id).oninput=preview;
 panel.querySelector('#editGrades').onclick=()=>{
  const s=scheme();
  for(const [key,id] of Object.entries(edits)){
   const v=s?.[key];$r(id).value=Array.isArray(v)?v.join(' '):v??'';
  }
  $r('gradeExtras').open=!!(s?.groupCuts.length||s?.skip.length);
  preview();editor.showModal();$r('gradeSizes').focus();
 };
 $r('gradeCancel').onclick=$r('gradeClose').onclick=()=>editor.close();
 $r('gradeForm').onsubmit=event=>{
  event.preventDefault();
  const next=preview();if(!next)return;
  const before=scheme(),remap=T.remapMasses(before,next,inputR('labMasses'));
  if(remap.lost&&!confirm('分级变更将清空 '+remap.lost+' 项无法沿用的质量。相同区间的质量会保留。确认应用？'))return;
  $r('labScheme').value='custom';$r('labDesign').value=next.serialized;
  $r('labMasses').value=remap.value;
  editor.close();syncMasses();changed();
 };

 $r('step2').prepend(panel);
 const summary=createR('section','section',`<h2>层位分析与判识</h2><p>结合粒度、粒序、支撑方式、层理和野外记录填写层位解释。</p><button id="jumpLab" class="primary">录入当前层实验数据</button><button id="jumpInterpretation">填写层位解释</button><button id="profileReport">导出本图逐层报告</button><div id="profileResults"></div>`);
 document.querySelector('.results .result-heading').after(summary);
 const interpretation=createR('section','section',`<h2>野外记录与层位解释</h2><label>野外实测最大砾石长轴 / mm<input id="fieldMaxLong" type="number" min="0" step="any"></label><label>片状砾石或颗粒定向证据<select id="clastOrientation"><option value="unknown">未记录</option><option value="yes">可见定向排列</option><option value="no">未见可靠定向</option></select></label><label>粒序解释（可记录河流淘刷等后期改造）<textarea id="gradingInterpretation" rows="2"></textarea></label><label>沉积类型或层位解释（选填）<input id="profileConclusion" type="text" placeholder="按实际观察填写，如河床砾石层"></label><label>判识依据<textarea id="profileBasis" rows="3" placeholder="结合粒径、分选性、μ、R、粒序、层理、支撑方式及野外现象"></textarea></label>`);
 $r('step2').prepend(interpretation);
 $r('jumpLab').onclick=()=>{showResearchStep(2);panel.scrollIntoView({block:'start'});};
 $r('jumpInterpretation').onclick=()=>{showResearchStep(2);interpretation.scrollIntoView({block:'start'});};
 const style=createR('style');style.textContent='.lab-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.lab-grid input{width:100%}.profile-warning{color:#9a3412}#profileResults td{white-space:normal}#profileResults .table-wrap,#laboratoryResults .table-wrap{max-height:none}.profile-layer-card{padding:10px 0;border-bottom:1px solid #dce4e8}.profile-layer-card p{margin:4px 0}';document.head.appendChild(style);
 for(const id of Object.keys(T.DEFAULTS)){researchIds.push(id);$r(id).value=T.DEFAULTS[id];}
 const manualBedding=$r('layerBedding').parentElement;
 manualBedding.nextElementSibling.hidden=true;
 manualBedding.hidden=true;
 $r('sedimentType').parentElement.hidden=true;
 let displayedScheme='',frame=0;
 function syncMasses(){
  const current=scheme();
  $r('gradeSummary').textContent=current?current.name+' · '+current.labels[0]+' 至 '+current.labels.at(-1)+' mm'+(current.skip.length?' · 计算略去 '+current.skip.join('、')+' mm':''):'请先填写本层的实际筛孔尺寸。';
  $r('gradeInputs').hidden=!current;
  if(!current){displayedScheme='';$r('labMassGrid').replaceChildren();return;}
  if(displayedScheme!==current.serialized){
   $r('labMassGrid').innerHTML=current.labels.map((s,i)=>`<label>${esc(s)} mm<input id="mass${i}" type="number" min="0" step="any" placeholder="筛级质量"></label>`).join('');
   displayedScheme=current.serialized;
   current.labels.forEach((_,i)=>$r(`mass${i}`).addEventListener('change',()=>{
    $r('labScheme').value='custom';$r('labDesign').value=current.serialized;
    $r('labMasses').value=current.labels.map((_,j)=>$r(`mass${j}`).value||'?').join(' ');
    changed();
   }));
  }
  const values=inputR('labMasses').trim().split(/[\s,，;；]+/);
  current.labels.forEach((_,i)=>{const field=$r(`mass${i}`);if(document.activeElement!==field)field.value=values[i]==='?'?'':(values[i]??'');});
 }
 function changed(){
  if(state.image){updateResults();DepositRegions.store();DepositRegions.refresh();}
  schedule();
 }
 for(const id of Object.keys(T.DEFAULTS))$r(id).addEventListener('change',()=>{

  syncMasses();changed();
 });
 $r('clearLab').onclick=()=>{for(const id of ['labMasses','labMax','labMin','labNote'])$r(id).value='';syncMasses();changed();};
 function rows(){return state.image?DepositRegions.allRows():[];}
 function labHTML(l){
  return l.errors.map(s=>`<p class="profile-warning">${esc(s)}</p>`).join('')+
   (l.valid?table(['实验参数','结果','分级'],[['样品质量 / g',num(l.total,2)],['D50 / mm',num(l.D50,2)],['Mz / φ',num(l.Mz,3)],['Sd',num(l.Sd,3),l.sorting],['Sk',num(l.Sk,3),l.skewness],['Ku',num(l.Ku,3),l.kurtosis],['Sahu R',num(l.R,3)],['μ',num(l.fit?.mu)],['Dc / mm',num(l.fit?.Dc,2)],['C',num(l.fit?.C)],['拟合 R²',num(l.fit?.r2)]])+table(['实测粒级 / mm','质量占比 / %'],l.labels.map((s,i)=>[s,num(l.percent[i],2)]))+(l.groups.length?table(['汇总粒级 / mm','质量占比 / %'],l.groupLabels.map((s,i)=>[s,num(l.groups[i],2)])):''):'')+
   l.warnings.map(s=>`<p class="profile-warning">${esc(s)}</p>`).join('');
 }
 function orientation(inputs){return ({yes:'可见定向排列',no:'未见可靠定向'})[inputs?.clastOrientation]||'未记录';}
 function detail(r){
  const e=r.evidence,l=e.lab,g=r.data?.grading;
  return `<p>${esc(e.label)} · ${e.finalized?'轮廓已确认':'轮廓待确认'}${r.error?` · ${esc(r.error)}`:''}</p>${e.basis?`<p>${esc(e.basis)}</p>`:''}${e.fieldMaxInvalid?'<p class="profile-warning">野外最大长轴须为正数。</p>':''}${table(['证据','记录'],[['野外最大长轴 / mm',e.fieldMaxLong],['野外层厚 / cm',e.layerThicknessCm],['Cwp / 粒序',`${num(g?.cwp)} / ${e.grading}`],['粒序解释',e.gradingInterpretation],['支撑方式',e.support],['颗粒定向',orientation(r.saved.inputs)],['层理复核',e.bedding]])}${labHTML(l)}`;
 }
 function render(){
  syncMasses();
  const disabled=!state.image||!!state.regionInferenceBusy;
  const data=rows();
  $r('laboratoryResults').innerHTML=state.image&&scheme()?labHTML(T.laboratory(researchInputs())):'';
  $r('profileResults').innerHTML=data.length?data.map(r=>`<details class="profile-layer-card" ${r.region.id===state.activeRegionId?'open':''}><summary>${esc(r.region.name)}　${esc(r.evidence.label)}</summary>${detail(r)}</details>`).join(''):'导入照片或项目后逐层汇总。';
  for(const id of Object.keys(T.DEFAULTS))$r(id).disabled=disabled;
  $r('editGrades').disabled=disabled;
  $r('clearLab').disabled=disabled;
  const n=scheme()?.labels.length||0;
  for(let i=0;i<n;i++)$r(`mass${i}`).disabled=disabled;
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;render();});}
 const refresh=DepositRegions.refresh;DepositRegions.refresh=function(...args){const result=refresh(...args);schedule();return result;};
 const oldUpdate=updateResults;updateResults=function(...args){const result=oldUpdate(...args);schedule();return result;};
 function exportData(){
  DepositRegions.store();
  return {version:T.VERSION,createdAt:new Date().toISOString(),sourceImage:state.imageName,scope:'当前照片',imageRules:T.IMAGE_RULES,
   layers:rows().map(r=>({id:r.region.id,name:r.region.name,inputs:r.saved.inputs,evidence:r.evidence,
    image:{pxPerMm:r.saved.pxPerMm,roi:r.saved.roi,structure:StructureMethod.parse(r.saved.inputs?.structureData),grading:r.data?.grading,bedding:r.data?.bedding},error:r.error}))};
 }
 function uniqueLabels(labs,key){
  const rank=label=>label.startsWith('>')?Infinity:Number(label.replace(/^</,'').split('–')[0]);
  return [...new Set(labs.flatMap(l=>l.valid?l[key]:[]))].sort((a,b)=>rank(b)-rank(a));
 }
 function byLabel(l,label,key='labels',list='percent'){
  return l.valid?l[list][l[key].indexOf(label)]??null:null;
 }
 function profileTables(data){
  const labs=data.layers.map(r=>r.evidence.lab), heads=['项目',...data.layers.map(r=>r.name)];
  const labels=uniqueLabels(labs,'labels'),groups=uniqueLabels(labs,'groupLabels');
  return {
   '粒度组成': [heads,...labels.map(label=>[label+' mm / %',...labs.map(l=>byLabel(l,label))]),
    ['样品质量 / g',...labs.map(l=>l.valid?l.total:null)],...groups.map(g=>[`汇总 ${g} mm / %`,...labs.map(l=>byLabel(l,g,'groupLabels','groups'))]),
    ['计算略去的筛孔 / mm',...labs.map(l=>l.design?.skip.join('、')||'—')],
    ...labels.map(label=>[label+' mm / g',...labs.map(l=>byLabel(l,label,'labels','mass'))])],
   '粒度参数':[heads,...[['最大粒径（野外长轴）/ mm',r=>r.evidence.fieldMaxLong],['D50 / mm',r=>r.evidence.lab.D50],['Mz / φ',r=>r.evidence.lab.Mz],['Sd',r=>r.evidence.lab.Sd],['Sk',r=>r.evidence.lab.Sk],['Ku',r=>r.evidence.lab.Ku],['μ',r=>r.evidence.lab.fit?.mu],['Dc / mm',r=>r.evidence.lab.fit?.Dc],['拟合 R²',r=>r.evidence.lab.fit?.r2],['Sahu R',r=>r.evidence.lab.R]].map(([k,fn])=>[k,...data.layers.map(fn)])],
   '粒序与构造':[heads,...[['有效砾石数 / 颗',r=>r.image.grading?.n],['Cwp',r=>r.image.grading?.cwp],['平均层厚 H / mm',r=>r.image.grading?.H],['粒序',r=>r.evidence.grading],['粒序解释',r=>r.evidence.gradingInterpretation],['支撑方式',r=>r.evidence.support],['颗粒定向',r=>orientation(r.inputs)],['层理图像复核',r=>r.evidence.bedding],['综合判识',r=>r.evidence.label],['判识依据',r=>r.evidence.basis]].map(([k,fn])=>[k,...data.layers.map(fn)])]
  };
 }
 function flowPlot(data){
  const points=data.layers.filter(r=>r.evidence.lab.fit?.valid&&r.image.grading?.valid);
  if(!points.length)return '';
  const max=Math.max(.001,...points.map(r=>r.evidence.lab.fit.mu*1.10)),X=v=>55+550*v/max,Y=v=>275-240*v;
  return `<h2>μ–Cwp 层位对照图</h2><svg viewBox="0 0 650 325" role="img" aria-label="幂指数与Cwp散点图"><rect x="55" y="35" width="550" height="240" fill="white" stroke="#999"/>
   ${[.47,.53].map(y=>`<line x1="55" x2="605" y1="${Y(y)}" y2="${Y(y)}" stroke="#8b9aa4" stroke-dasharray="5 4"/><text x="17" y="${Y(y)+4}" font-size="11">${y}</text>`).join('')}
   ${[0,.25,.5,.75,1].map(p=>`<text x="${X(max*p)}" y="293" text-anchor="middle" font-size="11">${num(max*p,4)}</text>`).join('')}
   <text x="20" y="26" font-size="13">Cwp</text><text x="44" y="276" font-size="11">0</text><text x="44" y="39" font-size="11">1</text><text x="318" y="313" font-size="13">幂指数 μ</text>
   ${points.map(r=>{const x=X(r.evidence.lab.fit.mu),y=Y(r.image.grading.cwp),label=x>510?x-7:x+7;return `<circle cx="${x}" cy="${y}" r="4.5" fill="${r.evidence.conclusion?'#087668':'#4b5563'}"><title>${esc(r.name+' '+r.evidence.label)}</title></circle><text x="${label}" y="${y-7}" text-anchor="${x>510?'end':'start'}" font-size="11">${esc(r.name)}</text>`;}).join('')}</svg><p>虚线表示 Cwp 粒序分界。绿色表示已记录层位解释和依据，灰色表示记录待完善。</p>`;
 }
 function laboratoryPlot(lab){
  if(!lab.valid||!(lab.curve?.length>=2))return '';
  const min=lab.curve[0].phi,max=lab.curve.at(-1).phi;
  const X=phi=>52+461*(phi-min)/(max-min), Y=p=>223-196*p/100;
  const path=points=>points.map(p=>`${X(p.phi).toFixed(2)},${Y(p.p).toFixed(2)}`).join(' ');
  const f=lab.fit;
  const fitted=f?.valid?Array.from({length:121},(_,i)=>{
   const phi=min+(max-min)*i/120,d=2**(-phi);
   return {phi,p:f.C*d**(-f.mu)*Math.exp(-d/f.Dc)};
  }):[];
  return `<h4>累积筛余曲线</h4><svg viewBox="0 0 545 265" role="img" aria-label="实测与标度模型拟合曲线">
   <rect x="52" y="27" width="461" height="196" fill="white" stroke="#737f88"/>
   ${[0,25,50,75,100].map(p=>`<text x="42" y="${Y(p)+4}" text-anchor="end" font-size="11">${p}</text>`).join('')}
   <svg x="52" y="27" width="461" height="196" viewBox="52 27 461 196" overflow="hidden">
   <polyline points="${path(lab.curve)}" fill="none" stroke="#235686" stroke-width="2"/>
   ${fitted.length?`<polyline points="${path(fitted)}" fill="none" stroke="#ad5321" stroke-width="2" stroke-dasharray="5 3"/>`:''}</svg>
   <text x="52" y="17" font-size="12">累积质量 / %</text><text x="52" y="240" font-size="11">${num(min,2)}</text><text x="513" y="240" text-anchor="end" font-size="11">${num(max,2)}</text><text x="250" y="255" font-size="12">粒度 φ</text>
   </svg><p>蓝色实线为实测筛孔节点，橙色虚线为模型拟合。</p>`;
 }
 function buildReport(){
  const d=exportData(),charts=profileTables(d);
  const tables=Object.entries(charts).map(([name,[heads,...items]])=>`<h2>${name}</h2>${table(heads,items.map(row=>row.map(v=>typeof v==='number'?Number(v.toFixed(4)):v)))}`).join('');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>剖面砾石分析报告</title><style>body{font:15px/1.65 'Microsoft YaHei',sans-serif;max-width:1100px;margin:30px auto;padding:20px;color:#203342}table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #ccc;padding:6px;text-align:left}th{background:#edf2f7}img,svg{max-width:100%}h2,h3,h4{break-after:avoid}tr{break-inside:avoid}p{white-space:pre-wrap}@media print{body{margin:0;padding:0}img{max-height:225mm}}</style><h1>剖面砾石分析报告</h1><p>${esc(d.sourceImage)} · 剖面砾石分析工作台 v${T.SOFTWARE} · ${esc(d.createdAt)}</p>${tables}${flowPlot(d)}
  ${rows().map(r=>`<section><h2>${esc(r.region.name)}</h2>${detail(r)}${StructureUI.report(r)}${StructureUI.reportFigures(r)}${laboratoryPlot(r.evidence.lab)}<h3>实验记录与各筛级质量</h3><p>${esc(r.saved.inputs?.labNote||'')}
${esc(r.evidence.lab.schemeName||'')}。计算略去的筛孔 / mm　${esc(r.evidence.lab.design?.skip.join('、')||'无')}。室内最大端点 ${esc(r.saved.inputs?.labMax||'—')} mm，最小端点 ${esc(r.saved.inputs?.labMin||'—')} mm。</p>${table(['筛级 / mm','质量 / g','质量占比 / %'],(r.evidence.lab.labels||[]).map((s,i)=>[s,r.evidence.lab.mass?.[i],num(r.evidence.lab.percent?.[i],2)]))}${table(['筛孔 / mm','φ','大于筛孔累积质量 / %'],(r.evidence.lab.curve||[]).map(p=>[p.d,num(p.phi),num(p.p)]))}</section>`).join('')}
  <h2>原图标注</h2><img alt="当前照片与层位砾石标注" src="${canvas.toDataURL('image/png')}"><p>归并粒级按实测筛孔节点累加。野外最大长轴单列。层理以原图、候选界线和人工复核为准，η仅描述条带延续。</p></html>`;
 }
 const action=(id,label,fn)=>{const b=createR('button','',label);b.id=id;b.onclick=()=>state.image?fn():setStatus('请先导入照片或项目。');$r('sec-export').appendChild(b);};
 exportReport=function(){if(!state.image){setStatus('请先导入照片或项目。');return;}download(`${baseName()}_剖面分析报告.html`,buildReport(),'text/html;charset=utf-8');};
 $r('profileReport').onclick=()=>exportReport();$r('exportReport').textContent='导出剖面分析报告 HTML / 打印PDF';
 action('exportProfileCSV','导出逐层证据 CSV',()=>{
  const d=exportData();
  const labs=d.layers.map(r=>r.evidence.lab),groups=uniqueLabels(labs,'groupLabels'),labels=uniqueLabels(labs,'labels');
  downloadCSV(`${baseName()}_逐层证据.csv`,[['层位','分级','质量(g)',...groups.map(g=>'汇总 '+g+' mm (%)'),'野外最大长轴(mm)','D50(mm)','Mz','Sd','Sk','Ku','R','μ','Dc(mm)','R²','Cwp','H(mm)','粒序','粒序解释','支撑方式','层理','计算略去的筛孔(mm)',...labels.flatMap(s=>[s+' mm (g)',s+' mm (%)']),'结论','依据'],
   ...d.layers.map(r=>{const e=r.evidence,l=e.lab,g=r.image.grading;return [r.name,l.schemeName,l.total,...groups.map(g=>byLabel(l,g,'groupLabels','groups')),e.fieldMaxLong,l.D50,l.Mz,l.Sd,l.Sk,l.Ku,l.R,l.fit?.mu,l.fit?.Dc,l.fit?.r2,g?.cwp,g?.H,e.grading,e.gradingInterpretation,e.support,e.bedding,l.design?.skip.join("、"),...labels.flatMap(s=>[byLabel(l,s,"labels","mass"),byLabel(l,s)]),e.label,e.basis];})]);
 });
 action('exportProfileExcel','导出剖面结果表 Excel',()=>{
  const book=XLSX.utils.book_new();
  for(const [name,r] of Object.entries(profileTables(exportData())))XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(r),name);
  XLSX.writeFile(book,`${baseName()}_剖面结果表.xlsx`);
 });
 action('exportProfileJSON','导出逐层证据 JSON',()=>download(`${baseName()}_逐层证据.json`,JSON.stringify(exportData(),null,2),'application/json;charset=utf-8'));
 document.title=`剖面砾石分析工作台 · ${T.SOFTWARE}`;
 document.querySelector('.research-header span').textContent=`v${T.SOFTWARE} · 实验粒度 / 粒序与层理 / 综合判识`;
 const oldProject=makeProjectData;makeProjectData=function(){const d=oldProject();d.software=`gravel-profile-workbench-${T.SOFTWARE}`;d.profileMethod={version:T.VERSION,imageRules:T.IMAGE_RULES};return d;};
 window.ProfileUI={rows,render,buildReport,exportData};render();
})();


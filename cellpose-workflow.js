/* Cellpose-SAM / ImageGrains 2.0 direct instance segmentation. */
(function(){
  'use strict';
  let busy=false;
  const $=id=>document.getElementById(id);
  function proxyOrigin(){
    if(location.protocol!=='http:'||!['127.0.0.1','localhost'].includes(location.hostname))
      throw Error('Cellpose-SAM需要本地Python服务。请通过 start_gravel_analyzer.bat 启动软件。');
    return location.origin;
  }
  function setInfo(text,kind=''){
    const el=$('cellposeInfo'); if(el){el.textContent=text;el.dataset.kind=kind;}
    if(typeof setStatus==='function') setStatus(text);
  }
  function number(id,fallback){const v=Number($(id)?.value);return Number.isFinite(v)?v:fallback;}
  function config(){return {
    model:$('cellposeModel')?.value||'ig2_auto',customModelPath:$('cellposeCustomModel')?.value?.trim()||'',
    device:$('cellposeDevice')?.value||'auto',maxEdge:number('cellposeMaxEdge',2400),
    flowThreshold:number('cellposeFlowThreshold',0.4),cellprobThreshold:number('cellposeCellprobThreshold',0),
    minSize:number('cellposeMinSize',15),minMinorPx:number('cellposeMinMinorPx',8),maxSizeFraction:number('cellposeMaxSizeFraction',0.4),
    tileOverlap:number('cellposeTileOverlap',0.1),maxPoints:number('cellposeMaxPoints',260),simplifyEpsilon:number('cellposeSimplify',1.2),
    maxGrains:number('cellposeMaxGrains',3000),replaceExisting:$('cellposeReplace')?.checked!==false
  };}
  function saveConfig(){localStorage.setItem('gravelCellposeConfig',JSON.stringify(config()));setInfo('Cellpose-SAM参数已保存在本机浏览器。');}
  function loadConfig(){try{const c=JSON.parse(localStorage.getItem('gravelCellposeConfig')||'{}');for(const [id,key] of Object.entries({cellposeModel:'model',cellposeCustomModel:'customModelPath',cellposeDevice:'device',cellposeMaxEdge:'maxEdge',cellposeFlowThreshold:'flowThreshold',cellposeCellprobThreshold:'cellprobThreshold',cellposeMinSize:'minSize',cellposeMinMinorPx:'minMinorPx',cellposeMaxSizeFraction:'maxSizeFraction',cellposeTileOverlap:'tileOverlap',cellposeMaxPoints:'maxPoints',cellposeSimplify:'simplifyEpsilon',cellposeMaxGrains:'maxGrains'})){if(c[key]!=null&&$(id))$(id).value=c[key];}if(c.replaceExisting!=null&&$('cellposeReplace'))$('cellposeReplace').checked=!!c.replaceExisting;}catch{}}
  async function jsonFetch(url,body){const r=await fetch(url,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const txt=await r.text();let data;try{data=JSON.parse(txt);}catch{throw Error(txt||`HTTP ${r.status}`);}if(!r.ok||data.ok===false){const msg=typeof data.error==='string'?data.error:(data.error?.message||data.message||`HTTP ${r.status}`);throw Error(msg);}return data;}
  async function checkEnvironment(){try{setInfo('正在检查本地Cellpose/ImageGrains环境…');const s=await jsonFetch(`${proxyOrigin()}/cellpose/status`);const torch=s.torch||{};let msg=`Cellpose ${s.cellpose||'未安装'}；ImageGrains ${s.imagegrains||'未安装'}；设备 ${torch.device_name||'CPU'}。`;msg+=s.ig2_model_found?` 已找到IG2模型：${s.ig2_models[0].split(/[\\/]/).pop()}。`:' 未找到IG2_full_set_cp_SAM权重。';setInfo(msg,s.cellpose&&s.ig2_model_found?'ok':'warn');return s;}catch(e){setInfo(`环境检查失败：${e.message}`,'error');return null;}}
  function scaledRoi(source){if(!state.roiClosed)return null;const sx=source.width/canvas.width,sy=source.height/canvas.height;return state.roi.map(p=>({x:p.x*sx,y:p.y*sy}));}
  async function runSegmentation(){
    if(busy)return;
    try{
      if(typeof ensureRecognitionUnlocked==='function'&&!ensureRecognitionUnlocked('运行Cellpose-SAM识别'))return;
      if(!state.image)throw Error('请先导入原始剖面照片。');
      if(!state.roiClosed)throw Error('请先圈定并闭合目标层位ROI。Cellpose-SAM只在研究ROI内保留实例。');
      const c=config();
      const sourceLayerId=state.activeLayerId,sourceRegionId=state.activeRegionId||null;
      const roiSnapshot=JSON.stringify(state.roi);
      const src=fullImageForApi(c.maxEdge);
      const payload={imageDataUrl:src.dataUrl,roi:scaledRoi(src),model:c.model,customModelPath:c.customModelPath,device:c.device,flowThreshold:c.flowThreshold,cellprobThreshold:c.cellprobThreshold,minSize:c.minSize,minMinorPx:c.minMinorPx,maxSizeFraction:c.maxSizeFraction,tileOverlap:c.tileOverlap,maxPoints:c.maxPoints,simplifyEpsilon:c.simplifyEpsilon,maxGrains:c.maxGrains};
      busy=true;state.regionInferenceBusy=true;window.DepositRegions?.refresh();$('cellposeRun').disabled=true;setInfo('Cellpose-SAM正在分割。首次运行需要加载本地模型，耗时可能更长…');
      const result=await jsonFetch(`${proxyOrigin()}/cellpose/segment`,payload);
      if(state.activeLayerId!==sourceLayerId||(state.activeRegionId||null)!==sourceRegionId)throw Error('当前图片或层位已改变，本次结果未写入其他层位。');
      if(!state.roiClosed||JSON.stringify(state.roi)!==roiSnapshot||state.recognitionFinalized)
        throw Error('分析区或确认状态已改变，未写入本次分割结果。');
      const sx=canvas.width/result.width,sy=canvas.height/result.height;
      const newGrains=[];
      for(const item of result.grains||[]){
        const pts=(item.points||[]).map(([x,y])=>({x:x*sx,y:y*sy}));
        if(pts.length<3)continue;
        const g=makeGrain(pts,result.modelKind==='imagegrains-ig2'?'cellpose-sam-ig2':'cellpose-sam');
        g.modelMetrics={majorAxisPx:item.majorAxisPx*sx,minorAxisPx:item.minorAxisPx*sy,eccentricity:item.eccentricity,solidity:item.solidity,orientationRad:item.orientationRad,model:result.model,device:result.device};
        newGrains.push(g);
      }
      if(!newGrains.length)throw Error('模型未返回可用砾石实例。可降低最小短轴/流误差阈值，或检查模型权重。');
      pushHistory('Cellpose-SAM实例分割');
      if(c.replaceExisting)state.grains=GravelMath.keepOutsideModelROI(state.grains,state.roi);
      state.grains.push(...newGrains);state.selectedId=null;
      state.cellposeLastRun={at:new Date().toISOString(),...result,grains:undefined};
      redraw();updateResults();
      const kind=result.modelKind==='imagegrains-ig2'?'ImageGrains IG2':'Cellpose';
      setInfo(`${kind}分割完成：新增 ${newGrains.length} 颗；原始实例 ${result.rawInstanceCount}；短轴阈值过滤 ${result.filteredByMinorAxis}；${result.device.toUpperCase()}；${result.elapsedSeconds}s。请逐颗复核粘连、漏检、遮挡和边界。`,'ok');
    }catch(e){setInfo(`Cellpose-SAM识别失败：${e.message}`,'error');}
    finally{busy=false;state.regionInferenceBusy=false;window.DepositRegions?.refresh();if($('cellposeRun'))$('cellposeRun').disabled=state.recognitionFinalized===true;if(typeof updateRecognitionLockUI==='function')updateRecognitionLockUI();}
  }
  function clearResults(){
    if(busy)return;
    if(typeof ensureRecognitionUnlocked==='function'&&!ensureRecognitionUnlocked('清除Cellpose结果'))return;
    if(!state.roiClosed)return setInfo('请先闭合当前层位 ROI。');
    let kept;
    try{kept=GravelMath.keepOutsideModelROI(state.grains,state.roi);}
    catch(e){return setInfo(e.message,'error');}
    const n=state.grains.length-kept.length;
    if(!n)return setInfo('当前 ROI 内没有完整的 Cellpose-SAM 轮廓。');
    if(!confirm('清除当前 ROI 内的 '+n+' 个模型轮廓？重叠分析区共用这些轮廓。'))return;
    pushHistory('清除Cellpose-SAM结果');state.grains=kept;state.selectedId=null;
    redraw();updateResults();setInfo('已清除当前 ROI 内 '+n+' 个模型轮廓。');
  }
  function inject(){
    const sec=$('sec-ai'); if(!sec)return;
    sec.querySelector('h2').textContent='5. 智能实例分割与AI辅助';
    const old=sec.querySelector('.subhead'); if(old)old.textContent='生成式AI红线（辅助/兼容）';
    const box=document.createElement('div');box.className='cellpose-panel';box.innerHTML=`
      <div class="subhead">Cellpose-SAM / ImageGrains 2.0（科研默认）</div>
      <p class="hint">直接输出实例掩膜并矢量化，不经过“生成红线→颜色阈值”链路。默认使用 <b>IG2_full_set_cp_SAM</b>；新场景建议用本地标注进一步微调。</p>
      <div class="row"><div><label for="cellposeModel">分割模型</label><select id="cellposeModel"><option value="ig2_auto" selected>ImageGrains 2.0 · IG2专用模型（推荐）</option><option value="cpsam_v2">Cellpose-SAM cpsam_v2（通用）</option><option value="cpsam">Cellpose-SAM cpsam（原版）</option><option value="custom">自定义Cellpose-SAM权重</option></select></div><div><label for="cellposeDevice">计算设备</label><select id="cellposeDevice"><option value="auto" selected>自动（优先GPU）</option><option value="gpu">强制GPU</option><option value="cpu">CPU</option></select></div></div>
      <label for="cellposeCustomModel">自定义模型路径（仅“自定义”时使用）</label><input id="cellposeCustomModel" type="text" placeholder="例如 D:\\models\\my_gravel_model">
      <div class="row"><div><label for="cellposeMaxEdge">推理最大边长 / px</label><input id="cellposeMaxEdge" type="number" min="512" max="8192" step="256" value="2400"></div><div><label for="cellposeMaxGrains">最多实例数</label><input id="cellposeMaxGrains" type="number" min="20" max="10000" step="50" value="3000"></div></div>
      <div class="row"><div><label for="cellposeMinMinorPx">最小短轴 / px</label><input id="cellposeMinMinorPx" type="number" min="0" max="100" step="1" value="8"><small>此项筛选本次模型输出。粒序量测使用层内完整有效的已标注轮廓。</small></div><div><label for="cellposeMinSize">Cellpose最小面积 / px</label><input id="cellposeMinSize" type="number" min="1" max="5000" step="1" value="15"></div></div>
      <details><summary>高级推理参数</summary><div class="row"><div><label for="cellposeFlowThreshold">Flow error阈值</label><input id="cellposeFlowThreshold" type="number" min="0" max="2" step="0.05" value="0.4"></div><div><label for="cellposeCellprobThreshold">Object probability阈值</label><input id="cellposeCellprobThreshold" type="number" min="-6" max="6" step="0.1" value="0"></div></div><div class="row"><div><label for="cellposeMaxSizeFraction">最大对象面积比例</label><input id="cellposeMaxSizeFraction" type="number" min="0.05" max="1" step="0.05" value="0.4"></div><div><label for="cellposeTileOverlap">Tile overlap</label><input id="cellposeTileOverlap" type="number" min="0" max="0.5" step="0.05" value="0.1"></div></div><div class="row"><div><label for="cellposeSimplify">轮廓简化 / px</label><input id="cellposeSimplify" type="number" min="0" max="10" step="0.2" value="1.2"></div><div><label for="cellposeMaxPoints">单颗最多点数</label><input id="cellposeMaxPoints" type="number" min="32" max="1000" step="16" value="260"></div></div></details>
      <label class="checkline"><input id="cellposeReplace" type="checkbox" checked>仅替换当前 ROI 内完整的 Cellpose-SAM 轮廓，保留跨界及人工轮廓</label>
      <div class="toolbar" style="margin-top:8px"><button id="cellposeStatus">检查环境</button><button id="cellposeSave">保存参数</button><button id="cellposeRun" class="primary">Cellpose-SAM识别当前ROI</button><button id="cellposeClear">清除当前 ROI 内模型结果</button></div>
      <p id="cellposeInfo" class="hint">尚未检查环境。推荐先运行安装脚本，再检查IG2模型和GPU状态。</p>`;
    sec.insertBefore(box,old||sec.firstChild.nextSibling);
    $('cellposeStatus').onclick=checkEnvironment;$('cellposeSave').onclick=saveConfig;$('cellposeRun').onclick=runSegmentation;$('cellposeClear').onclick=clearResults;
    loadConfig();
    if(typeof updateRecognitionLockUI==='function')updateRecognitionLockUI();
  }
  // Preserve run metadata in project backups without affecting older project files.
  const prevMake=makeProjectData,prevLoad=loadProjectData;
  makeProjectData=function(){const d=prevMake();d.software='gravel-profile-workbench-5.6.0';d.cellposeLastRun=state.cellposeLastRun||null;return d;};
  loadProjectData=async function(data,label){await prevLoad(data,label);state.cellposeLastRun=data.cellposeLastRun||null;};
  inject();
})();

/* AI output is a reference layer; measurements remain on the original photo. */
let aiBusy=false,pendingAiVectorization=null;
const originalVectorize=routeBVectorize,originalActivate=setActiveLayer;
function aiProxyOrigin(){if(location.protocol!=='http:'||!['127.0.0.1','localhost'].includes(location.hostname))throw Error('AI图片接口需要本地转发服务。请通过 start_gravel_analyzer.bat 启动；直接打开HTML仍可使用人工与本地红线功能。');return location.origin;}
localImageEditFetchEndpoint=function(endpoint){const normalized=normalizeChatEndpoint(endpoint,'openaiImageEdit');if(/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(normalized))return normalized;return `${aiProxyOrigin()}/openai/v1/images/edits?upstream=${encodeURIComponent(normalized)}`;};
localJsonProxyEndpoint=endpoint=>`${aiProxyOrigin()}/proxy-json?upstream=${encodeURIComponent(endpoint)}`;
saveDeepseekConfig=function(){const f=deepseekFields(),config={relayPresetApplied:true};for(const key of ['endpoint','model','format','maxEdge','maxGrains','minGrainPx','boundaryRefine','refineRadius','vertexSpacing','polygonMaxPoints','simplifyEpsilon','prompt'])config[key]=f[key].value;localStorage.setItem('gravelAnalyzerDeepseekConfig',JSON.stringify(config));setDeepseekInfo('接口、模型和提示词已保存；API Key不写入项目或浏览器配置。');};
const QIUQIU_IMAGE_EDIT='https://api.qiuqiutoken.net/v1/images/edits';
const LOCAL_RELAY_MARKER='__GRAVEL_LOCAL_CREDENTIAL__';
loadDeepseekConfig=function(){
  try{
    const storageKey='gravelAnalyzerDeepseekConfig';
    const config=JSON.parse(localStorage.getItem(storageKey)||'{}'),f=deepseekFields();
    const keys=['endpoint','model','format','maxEdge','maxGrains','minGrainPx','boundaryRefine','refineRadius','vertexSpacing','polygonMaxPoints','simplifyEpsilon','prompt'];
    for(const key of keys)if(config[key]!=null)f[key].value=config[key];
    if(!config.relayPresetApplied){
      f.endpoint.value=QIUQIU_IMAGE_EDIT;
      f.model.value='gpt-image-2';
      f.format.value='openaiImageEdit';
      const migrated={relayPresetApplied:true};
      for(const key of keys)migrated[key]=f[key].value;
      localStorage.setItem(storageKey,JSON.stringify(migrated));
    }
  }catch{setDeepseekInfo('已忽略损坏的接口配置，请重新填写。');}
};
const originalAiRedlineRequest=requestAiRedlineImage;
requestAiRedlineImage=async function(prompt,imageDataUrl){
  const f=deepseekFields(),useLocal=f.format.value==='openaiImageEdit'&&normalizeChatEndpoint(f.endpoint.value.trim(),f.format.value)===QIUQIU_IMAGE_EDIT&&!f.apiKey.value.trim();
  if(useLocal){
    const response=await fetch(`${aiProxyOrigin()}/relay/model-check`,{cache:'no-store'});
    const check=await response.json();
    if(!response.ok||check.http_status!==200||!check.gpt_image_2_listed)
      throw Error('当前中转站令牌未开放 gpt-image-2；请将令牌切换到视觉分组后重试。未发送付费图片请求。');
    f.apiKey.value=LOCAL_RELAY_MARKER;
  }
  try{return await originalAiRedlineRequest(prompt,imageDataUrl);}
  finally{if(useLocal&&f.apiKey.value===LOCAL_RELAY_MARKER)f.apiKey.value='';}
};
const originalAiApiTest=testDeepseekApi;
testDeepseekApi=async function(){
  const f=deepseekFields(),useLocal=f.format.value==='openaiImageEdit'&&normalizeChatEndpoint(f.endpoint.value.trim(),f.format.value)===QIUQIU_IMAGE_EDIT&&!f.apiKey.value.trim();
  if(!useLocal)return originalAiApiTest();
  try{
    const health=await checkLocalAiProxy(localImageEditFetchEndpoint(QIUQIU_IMAGE_EDIT));
    if(!health?.relay_credential_configured)throw Error('本机用户凭据库中未找到中转站密钥。');
    const response=await fetch(`${aiProxyOrigin()}/relay/model-check`,{cache:'no-store'});
    const check=await response.json();
    if(!response.ok||check.http_status!==200)throw Error(`中转站模型列表查询未通过（HTTP ${check.http_status||response.status}）。`);
    setDeepseekInfo(check.gpt_image_2_listed
      ?'中转站已连通，令牌列出了 gpt-image-2；可进行实际出图。'
      :'中转站已连通，但此令牌未列出 gpt-image-2。请在中转站将令牌设为支持该模型的视觉分组；本次检查未产生付费出图请求。');
  }catch(error){setDeepseekInfo(`接口配置检查失败：${error.message}`);}
};
setActiveLayer=function(id){const l=state.layers.find(l=>l.id===id);if(l?.referenceOnly){setRouteBAnnotatedFromLayer(id,true);setStatus('这是AI红线参考图。已在AI预览区显示；当前量测底图仍为原始照片。');return;}pendingAiVectorization=null;originalActivate(id);};
routeBVectorize=function(){if(typeof ensureRecognitionUnlocked==='function'&&!ensureRecognitionUnlocked('进行路线B矢量化'))return;const l=state.layers.find(l=>l.id===inputR('routeBLayerSelect'));if(l?.sourceLayerId&&l.sourceLayerId!==state.activeLayerId){setStatus('该红线图对应另一张原图，请先切回其原始照片。');return;}originalVectorize();};
function decodeAiImage(dataUrl){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('API结果图片无法解码。'));img.src=dataUrl;});}
async function prepareAiReference(dataUrl,width,height){const img=await decodeAiImage(dataUrl);const ratio=Math.abs(img.naturalWidth/img.naturalHeight/(width/height)-1);if(ratio>.003)return {dataUrl,compatible:false,resized:false};if(img.naturalWidth===width&&img.naturalHeight===height)return {dataUrl,compatible:true,resized:false};const out=document.createElement('canvas');out.width=width;out.height=height;out.getContext('2d').drawImage(img,0,0,width,height);return {dataUrl:out.toDataURL('image/png'),compatible:true,resized:true};}
runAiRedlineImage=async function(vectorizeAfter=false){
  if(aiBusy){setDeepseekInfo('当前识别正在进行，请等待结果。');return;}
  try{
    if(typeof ensureRecognitionUnlocked==='function'&&!ensureRecognitionUnlocked('运行AI红线识别'))return;
    if(!state.image)throw Error('请先导入原始剖面照片。');
    const f=deepseekFields(),sourceId=state.activeLayerId,sourceRegionId=state.activeRegionId||null,width=canvas.width,height=canvas.height;
    const source=fullImageForApi(Number($r('aiUploadMaxEdge').value)||1536),name=`${baseName()}_AI红线参考.png`;
    aiBusy=true;window.DepositRegions?.refresh();pendingAiVectorization=null;$r('alignmentReviewed').checked=false;
    $r('deepseekAnalyze').disabled=true;$r('deepseekDetect').disabled=true;
    setDeepseekInfo('正在调用您配置的接口生成红线图；原图和已有轮廓保持独立。');
    const prompt=[f.prompt.value.trim(),`输入图为${source.width}×${source.height}像素。保持尺寸、画面比例和每颗砾石的位置不变，只叠加闭合细红线，不添加文字、编号或色块。`].join('\n');
    const returned=await requestAiRedlineImage(prompt,source.dataUrl);
    if(!state.layers.some(l=>l.id===sourceId))throw Error('识别期间原始照片已移除，请重新导入原图后识别。');
    const prepared=await prepareAiReference(returned,width,height);
    const layer=await appendImageLayerFromDataUrl(prepared.dataUrl,name,{setActive:false,visible:false});
    layer.referenceOnly=true;layer.sourceLayerId=sourceId;
    if(state.activeLayerId!==sourceId||(state.activeRegionId||null)!==sourceRegionId){setDeepseekInfo('红线图已保存为参考图层；当前图片或层位已切换，请切回原层位后继续。');return;}
    setRouteBAnnotatedFromLayer(layer.id,false);$r('alignmentReviewed').checked=false;
    const sizeNote=prepared.resized?'已按相同画面比例映射回原图像素尺寸；须检查位置偏移。':'';
    if(!prepared.compatible){setDeepseekInfo('红线图已保存，但画面比例与原图不一致，不能直接矢量化。请调整接口输出后重试；可下载当前结果检查。');return;}
    if(vectorizeAfter)pendingAiVectorization={sourceId,layerId:layer.id};
    setDeepseekInfo(`红线参考图已加入项目，可预览或下载。${sizeNote}${vectorizeAfter?'对照原图勾选配准确认后，将自动提取候选轮廓。':'确认配准后可点击“矢量化红线图”。'}`);
  }catch(e){setDeepseekInfo(`AI识别失败：${e.message}`);}
  finally{aiBusy=false;window.DepositRegions?.refresh();$r('deepseekAnalyze').disabled=state.recognitionFinalized===true;$r('deepseekDetect').disabled=state.recognitionFinalized===true;if(typeof updateRecognitionLockUI==='function')updateRecognitionLockUI();}
};
// Preserve reference identity through JSON save/restore.
const projectWithResearch=makeProjectData,loadWithResearch=loadProjectData;
makeProjectData=function(){const data=projectWithResearch();data.software='gravel-profile-workbench-5.6.0';data.layers=data.layers.map(l=>{const s=state.layers.find(s=>s.id===l.id);return {...l,referenceOnly:!!s.referenceOnly,sourceLayerId:s.sourceLayerId||null};});return data;};
loadProjectData=async function(data,label){await loadWithResearch(data,label);state.layers.forEach(l=>{const s=data.layers?.find(s=>s.id===l.id);l.referenceOnly=!!s?.referenceOnly;l.sourceLayerId=s?.sourceLayerId||null;});const active=state.layers.find(l=>l.id===state.activeLayerId);if(active?.referenceOnly){const source=state.layers.find(l=>l.id===active.sourceLayerId);if(source)originalActivate(source.id);}renderLayerList();};
$r('sec-ai').hidden=false;
$r('sec-ai').querySelectorAll('button').forEach(b=>b.disabled=false);
$r('deepseekAnalyze').textContent='AI识别并保存红线图层';
$r('deepseekDetect').textContent='AI识别 → 配准确认 → 矢量化';
$r('deepseekInfo').textContent='已配置的中转站密钥由本机用户凭据库保存；点击识别会上传当前照片。使用其他接口时仍可在页面中临时填写密钥。';
$r('sec-ai').querySelector('.subhead').textContent='AI识别接口';
const uploadSetting=document.createElement('label');uploadSetting.innerHTML='上传图片最大边长 / px<input id="aiUploadMaxEdge" type="number" min="256" max="8192" step="256" value="1536"><small>压缩仅用于API输入。返回参考图按相同比例映射至原图，需核对配准。</small>';$r('deepseekPrompt').before(uploadSetting);
$r('alignmentReviewed').addEventListener('change',()=>{if(!$r('alignmentReviewed').checked||!pendingAiVectorization)return;const p=pendingAiVectorization;pendingAiVectorization=null;if(p.sourceId===state.activeLayerId&&p.layerId===inputR('routeBLayerSelect'))routeBVectorize();});
const aiShortcut=document.createElement('button');aiShortcut.textContent='AI识别';aiShortcut.id='openAiTools';aiShortcut.onclick=()=>{showResearchStep(1);const panel=$r('aiRecognitionDetails');if(panel)panel.open=true;(panel||$r('sec-ai')).scrollIntoView({block:'start',behavior:'smooth'});};document.querySelector('.quick-workflow-tools').appendChild(aiShortcut);
if(typeof updateRecognitionLockUI==='function')updateRecognitionLockUI();

/* Versioned, exploratory evidence rules. NOT a hydraulic intensity model. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./profile-core.js'));else root.DepositEvaluation=factory(root.ProfileMethod);})(globalThis,function(T){
  'use strict';
  const VERSION='deposit-evidence-response-2026.10-v1';
  const DISCLAIMER='研究者提出的探索性规则，尚非经独立样本验证的通用标准。成因分不是概率；相对沉积响应不是流速、流量、冲击力或事件规模，禁止直接跨剖面排名。';
  const RULES={version:VERSION,support:{matrix:[2,0],mixed:[1,0],clast:[0,1]},bedding:{massive:[1,0],stratified:[0,1],traction:[0,2],neutral:[0,0]},context:{debris:[2,0],water:[0,2],neutral:[0,0]},sorting:{poor:1,goodBelow:.5},decision:{minimumGroups:3,minimumScore:4,minimumMargin:2,minimumPositiveGroups:3},weights:{d90:.25,pc:.25,h:.5},coarseThresholds:[32,64,128]};
  const DEFAULTS={geomorphicEvidence:'unknown',alternativeOrigin:'unknown',sortingUsable:'unknown',evidenceNote:'',preservedThickness:'',thicknessStatus:'unknown',thicknessNote:'',responseComparable:'unknown',thresholdSuitable:'unknown',fieldDebrisConfirmed:'unknown'};
  const yes=v=>v===true||v==='yes';
  const positive=v=>Number.isFinite(v)&&v>0;
  const LABELS={support:{matrix:'基质支撑',mixed:'混合支撑',clast:'颗粒支撑'},bedding:{massive:'确认块状构造',stratified:'有层理但未确认牵引构造',traction:'确认交错/波纹等牵引构造',neutral:'已观察但无方向性证据'},context:{debris:'与本层对应的泥石流堤/舌状体',water:'与本层对应的河道/沙砾坝',neutral:'已核查环境但无方向性证据'}};
  function classifyDeposit(input={}){
    const details=[];
    function cat(key,name,value){const p=RULES[key][value];details.push({key,name,value:value||null,valid:!!p,displayValue:LABELS[key][value]||'未记录 / NA',debrisPoints:p?.[0]||0,waterPoints:p?.[1]||0,reason:p?'同组互斥证据，仅计一次':'缺失证据，不视为反证，也不补零参与完整度'});}
    cat('support','支撑方式',input.support);cat('bedding','层内沉积构造',input.bedding);
    const s=input.sigmaPhi,valid=yes(input.sortingUsable)&&Number.isFinite(s)&&s>=0;
    details.push({key:'sorting',name:'图像表观分选 σφ',value:valid?s:null,valid,displayValue:valid?s.toFixed(3):'未确认适用 / NA',debrisPoints:valid&&s>=1?1:0,waterPoints:valid&&s<.5?1:0,reason:valid?(s>=1?'σφ≥1：差分选弱证据':s<.5?'σφ<0.5：较好分选弱证据':'0.5≤σφ<1：已测得中间范围，双向0分'):'需确认圈画完整性与粒级覆盖；不是全沉积物筛分结果'});
    cat('context','地貌与沉积环境',input.geomorphicEvidence);
    const debrisScore=details.reduce((a,d)=>a+d.debrisPoints,0),waterScore=details.reduce((a,d)=>a+d.waterPoints,0),validIndicators=details.filter(d=>d.valid).length;
    const debrisGroups=details.filter(d=>d.debrisPoints>0).length,waterGroups=details.filter(d=>d.waterPoints>0).length;
    const conflicts=[];
    if(input.bedding==='traction'&&(input.support==='matrix'||input.geomorphicEvidence==='debris'))conflicts.push('明确牵引构造与基质支撑/泥石流地貌证据并存：需复核再搬运、复合沉积或层位混合');
    if(input.geomorphicEvidence==='water'&&input.support==='matrix')conflicts.push('河道地貌与基质支撑并存，需核实是否为河道内泥石流沉积');
    if(yes(input.alternativeOrigin))conflicts.push('存在冰碛、崩塌、坡积或人工堆积等其他成因线索，须专项鉴别');
    let classification='waiting',label='等待砾石识别结束',confidence='待确认';
    if(input.recognitionFinalized===true){
      if(conflicts.length){classification='conflict';label='证据冲突 / 其他成因待核查';confidence='不判级';}
      else if(validIndicators<3){classification='insufficient';label='证据不足（至少3组有效证据）';confidence='不足';}
      else if(debrisScore>=4&&debrisScore-waterScore>=2&&debrisGroups>=3&&(input.support==='matrix'||input.geomorphicEvidence==='debris')){
        classification='debris';confidence=debrisScore>=5&&debrisScore-waterScore>=3&&input.geomorphicEvidence==='debris'?'较强支持':'候选支持';label=`泥石流沉积：${confidence}`;
      }else if(waterScore>=4&&waterScore-debrisScore>=2&&waterGroups>=3&&input.bedding==='traction'){
        classification='flood';confidence=waterScore>=5&&waterScore-debrisScore>=3&&input.geomorphicEvidence==='water'?'较强支持':'候选支持';label=`牵引水流沉积：${confidence}`;
      }else{classification='undetermined';label='成因待定（不强制解释为过渡流）';confidence='不足';}
    }
    return {version:VERSION,debrisScore,waterScore,maximumPerDirection:6,validIndicators,completeness:validIndicators/4,debrisGroups,waterGroups,classification,label,confidence,details,conflicts,provisional:input.recognitionFinalized!==true,disclaimer:DISCLAIMER};
  }
  function classificationInput(a={},inputs={},finalized=false){return {recognitionFinalized:finalized,sigmaPhi:a.sigma,support:inputs.matrixSupport,bedding:inputs.layerBedding,geomorphicEvidence:inputs.geomorphicEvidence,alternativeOrigin:inputs.alternativeOrigin,sortingUsable:inputs.sortingUsable};}
  function score(x,ref){return Number.isFinite(x)&&x>=0&&positive(ref)?100*x/(x+ref):null;}
  function response(a={},inputs={},classification={},reference,context={}){
    const reasons=[],warnings=[];
    const threshold=reference?.threshold??64,coarse=a.coarse?.[threshold],h=Number(inputs.preservedThickness);
    const values={d90:a.d90??null,pc:coarse?.fraction??null,h:positive(h)&&inputs.thicknessStatus==='confirmed'?h:null};
    if(!context.finalized)reasons.push('砾石识别尚未确认结束');
    if(classification.classification!=='debris'&&!yes(inputs.fieldDebrisConfirmed))reasons.push('尚未确认泥石流成因');
    if(context.manualOverride&&inputs.sedimentType!=='debris')reasons.push('人工覆写结论不是泥石流，不能参与泥石流响应合成');
    if(classification.conflicts?.length)reasons.push('成因存在冲突，须先核查');
    if(!yes(inputs.responseComparable))reasons.push('尚未确认同剖面物源、保存与取样口径可比');
    if(!yes(inputs.thresholdSuitable))reasons.push('尚未核查粗颗粒阈值适用性');
    if(a.metric!=='feret')reasons.push('本体系需统一使用最小Feret径');
    if(!values.h)reasons.push('缺少确认的代表性保存厚度（不采用ROI高度）');
    if(!String(inputs.thicknessNote||'').trim())reasons.push('缺少厚度测线/测量来源记录');
    if(!reference)reasons.push('尚未建立固定参照值');
    else{
      if(reference.version!==VERSION)reasons.push('参照版本不兼容');
      if(reference.profile!==context.profile||reference.imageId!==context.imageId)reasons.push('参照不属于当前剖面/照片');
      if(reference.metric!==a.metric)reasons.push('参照粒径口径不一致');
      if(reference.pxPerMm!==context.pxPerMm)reasons.push('标定已变更，请明确重建参照');
      if(!RULES.coarseThresholds.includes(reference.threshold))reasons.push('参照阈值不支持');
      if(!['d90','pc','h'].every(k=>positive(reference.values?.[k])))reasons.push('参照值必须全部为正，禁止零分母或缺项补权');
    }
    if(a.n<30)warnings.push('完整有效砾石少于30颗，D90稳定性有限');
    if(coarse)warnings.push(`阈值≥${threshold} mm：${coarse.count}颗（含边界裁切），最大单颗占该级并集面积${(coarse.largestShare*100).toFixed(1)}%；请结合样本稀疏性检查代表性`);
    const parts=Object.fromEntries(['d90','pc','h'].map(k=>[k,score(values[k],reference?.values?.[k])]));
    if(Object.values(parts).some(v=>v===null))reasons.push('存在缺失指标或无效参照值');
    const total=reasons.length?null:.25*parts.d90+.25*parts.pc+.5*parts.h;
    const sensitivity=total===null?[]:[1/3,.5,2/3].map(w=>({thicknessWeight:w,index:(1-w)/2*(parts.d90+parts.pc)+w*parts.h}));
    return {version:VERSION,threshold,values,parts,weights:RULES.weights,total,label:total===null?'暂不合成总分':total<40?'较低相对沉积响应':total<=60?'接近参照水平':'较高相对沉积响应',reasons:[...new Set(reasons)],warnings,sensitivity,referenceId:reference?.id||null,disclaimer:DISCLAIMER};
  }
  return {VERSION:T.VERSION,RULES:{...RULES,weights:T.WEIGHTS},DEFAULTS:T.DEFAULTS,DISCLAIMER:T.classifyDeposit({}).disclaimer,classifyDeposit:T.classifyDeposit,classificationInput:T.classificationInput,score,response};
});

/* Sieve analysis, grain-size statistics and independent field interpretation. */
(function(root,f){if(typeof module==='object'&&module.exports)module.exports=f(require('./structure-core.js'));else root.ProfileMethod=f(root.StructureMethod);})(globalThis,function(S){
 'use strict';
 const VERSION='profile-analysis-v1';
 const SOFTWARE='5.6.0';
 const LEGACY_SCORE_VERSION='legacy-cwp-reviewed-bedding';
 const SIEVES=[60,40,20,10,5,2,1,.5,.25,.1,.074];
 const SCHEMES={
  standard12:{name:'常规12级（含0.074–0.1 mm）',sieves:SIEVES,upper:null},
  fineMerged120:{name:'细筛合并 11 级（0.074–0.25 mm合并，上界120 mm）',sieves:[60,40,20,10,5,2,1,.5,.25,.074],upper:120},
  legacy11:{name:'旧版11级（0.074–0.25 mm合并）',sieves:[60,40,20,10,5,2,1,.5,.25,.074],upper:null},
  bounded180:{name:'13 级（180 mm上界，含180–120 mm）',sieves:[120,...SIEVES],upper:180},
  bounded120:{name:'12 级（120 mm上界，20–10与10–5分开）',sieves:SIEVES,upper:120},
  separateMassCombinedCurve:{name:'分级录入与合并计算（12级录入，计算时合并20–5 mm）',sieves:SIEVES,upper:120,merge20to5:true},
  coarseMerged120:{name:'11 级（120 mm上界，20–5 mm合并）',sieves:[60,40,20,5,2,1,.5,.25,.1,.074],upper:120},
  coarseMerged200:{name:'实验12级（5–20 mm合并，上限200 mm）',sieves:[120,60,40,20,5,2,1,.5,.25,.1,.074],upper:200}
 };
// Presets are read only for old project files. New records carry the actual boundaries.
 function parseSizes(value,name,optional=false){
  const raw=Array.isArray(value)?value.join(' '):String(value??'').trim();
  if(!raw && optional)return [];
  if(!raw)throw Error('请按从大到小的顺序输入筛孔尺寸。');
  const values=raw.split(/[\s,，;；、]+/);
  if(values.some(s=>! /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)||!Number.isFinite(+s)||+s<=0))
   throw Error(name+'须为大于 0 的数字，单位为 mm。');
  const sizes=values.map(Number);
  if(sizes.some((d,i)=>i>0&&d>=sizes[i-1]))throw Error(name+'须从大到小排列，不能重复。');
  return sizes;
 }
 function intervals(v,upper,lower){
  if(!v.length)return [];
  return [upper?upper+'–'+v[0]:'>'+v[0],...v.slice(1).map((x,i)=>v[i]+'–'+x),lower?v.at(-1)+'–'+lower:'<'+v.at(-1)];
 }
 function design(raw){
  const d=typeof raw==='string'?JSON.parse(raw):raw;
  const sieves=parseSizes(d?.sieves,'筛孔尺寸');
  const endpoint=(v,name)=>{
   if(v==null||String(v).trim()==='')return null;
   const vals=parseSizes(v,name);
   if(vals.length!==1)throw Error(name+'只填写一个值。');
   return vals[0];
  };
  const upper=endpoint(d.upper,'上界'),lower=endpoint(d.lower,'下界');
  if(upper!==null&&upper<=sieves[0])throw Error('上界须大于最大筛孔 '+sieves[0]+' mm。');
  if(lower!==null&&lower>=sieves.at(-1))throw Error('下界须小于最小筛孔 '+sieves.at(-1)+' mm。');
  const groupCuts=parseSizes(d.groupCuts,'汇总分界',true);
  const skip=parseSizes(d.skip,'合并节点',true);
  if([...groupCuts,...skip].some(v=>!sieves.includes(v)))throw Error('汇总分界和合并节点只能选用已输入的筛孔。');
  if(skip.includes(sieves[0])||skip.includes(sieves.at(-1)))throw Error('只能合并内部筛孔，请保留最大和最小筛孔。');
  const labels=intervals(sieves,upper,lower);
  const groupLabels=intervals(groupCuts,null,null);
  const spec={sieves,upper,lower,groupCuts,skip};
  return {...spec,id:'custom',name:'自定义 · '+labels.length+' 级',labels,groupLabels,
   serialized:JSON.stringify(spec)};
 }
 function schemeFor(input={}){
  if(input.labScheme==='custom'||(!input.labScheme&&input.labDesign)){
   try{return design(input.labDesign);}catch{return null;}
  }
  const count=String(input.labMasses||'').trim().split(/[\s,，;；]+/).length;
  const id=input.labScheme||(count===11?'legacy11':'standard12');
  if(!Object.hasOwn(SCHEMES,id))return null;
  const old=SCHEMES[id];
  return {...design({...old,skip:old.merge20to5?[10]:[],groupCuts:[60,20,2,.074]}),id};
 }
 function layerDesign(input={}){
  if(!input.labScheme&&!input.labDesign&&!String(input.labMasses||'').trim())return null;
  return schemeFor(input);
 }
 function inheritDesign(input){
  const s=layerDesign(input);
  return s?{labScheme:'custom',labDesign:s.serialized}:{};
 }
 function remapMasses(before,after,raw){
  if(!String(raw||'').trim())return {value:'',lost:0};
  const tokens=raw.trim().split(/[\s,，;；]+/);
  if(!before||tokens.length!==before.labels.length||/^[,，;；]|[,，;；]$|[,，;；]\s*[,，;；]|\t[ \t]*\t/.test(raw))
   return {value:'',lost:tokens.length};
  if(JSON.stringify(before.labels)===JSON.stringify(after.labels))return {value:raw,lost:0};
  const masses=new Map(before.labels.map((l,i)=>[l,tokens[i]]));
  const lost=before.labels.filter((l,i)=>tokens[i]!=='?'&&!after.labels.includes(l)).length;
  const values=after.labels.map(l=>masses.get(l)??'?');
  return {value:values.every(s=>s==='?')?'':values.join(' '),lost};
 }

 const WEIGHTS=[.1946,.1601,.0637,.0995,.2252,.2568];
 const DEFAULTS={labDesign:'',labScheme:'',labMasses:'',labMax:'',labMin:'',labNote:'',clastOrientation:'unknown',
  fieldMaxLong:'',profileConclusion:'',profileBasis:'',gradingInterpretation:''};
 const finite=Number.isFinite,mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
 const cv=a=>{const m=mean(a);return m>0?Math.sqrt(mean(a.map(x=>(x-m)**2)))/m:0;};
 function solve(A,b){A=A.map((r,i)=>[...r,b[i]]);for(let k=0;k<b.length;k++){let j=k;for(let i=k+1;i<b.length;i++)if(Math.abs(A[i][k])>Math.abs(A[j][k]))j=i;[A[j],A[k]]=[A[k],A[j]];if(Math.abs(A[k][k])<1e-20)return null;const p=A[k][k];for(let c=k;c<=b.length;c++)A[k][c]/=p;for(let i=0;i<b.length;i++)if(i!==k){const q=A[i][k];for(let c=k;c<=b.length;c++)A[i][c]-=q*A[k][c];}}return A.map(r=>r.at(-1));}
 // Multi-start damped Gauss-Newton: residuals are mass percentages, not log P.
 function fitCurve(points){
  const p=points.filter(p=>p.d>0&&p.p>0&&p.p<100);if(p.length<4)return {valid:false,reason:'至少4个非零、非100%的筛孔累积质量点才能拟合'};
  const loss=t=>p.reduce((s,x)=>s+(Math.exp(Math.min(700,t[0]-t[1]*Math.log(x.d)-Math.exp(t[2])*x.d))-x.p)**2,0);
  let best=null;
  for(const mu of [0,.05,.2,.7])for(const dc of [1,10,100,1000]){
   let t=[Math.log(100),mu,Math.log(1/dc)],v=loss(t),lambda=.01;
   for(let k=0;k<200;k++){
    const A=Array.from({length:3},()=>[0,0,0]),b=[0,0,0];
    for(const x of p){const q=Math.exp(Math.min(700,t[0]-t[1]*Math.log(x.d)-Math.exp(t[2])*x.d)),j=[q,-q*Math.log(x.d),-q*Math.exp(t[2])*x.d];for(let i=0;i<3;i++){b[i]+=j[i]*(x.p-q);for(let h=0;h<3;h++)A[i][h]+=j[i]*j[h];}}
    for(let i=0;i<3;i++)A[i][i]+=lambda*(A[i][i]||1);
    const d=solve(A,b);if(!d)break;
    const n=[Math.max(-30,Math.min(30,t[0]+d[0])),Math.max(0,Math.min(10,t[1]+d[1])),Math.max(-18,Math.min(10,t[2]+d[2]))],nv=loss(n);
    if(nv<v){const delta=v-nv;t=n;v=nv;lambda=Math.max(1e-12,lambda/3);if(delta<1e-10)break;}else lambda=Math.min(1e12,lambda*10);
   }
   if(!best||v<best.sse)best={sse:v,t};
  }
  const avg=mean(p.map(x=>x.p)),sst=p.reduce((s,x)=>s+(x.p-avg)**2,0),t=best.t;
  const boundary=t[1]<=1e-7||t[1]>=9.999||t[2]<=-17.99||t[2]>=9.99;
  return {valid:finite(best.sse)&&sst>0,C:Math.exp(t[0]),mu:t[1],Dc:Math.exp(-t[2]),r2:sst?1-best.sse/sst:null,sse:best.sse,n:p.length,boundary,reason:boundary?'参数触及约束边界；μ或Dc可辨识性有限，请核查曲线':'',method:'原始质量百分数非线性最小二乘；C>0，0≤μ≤10，Dc>0；16组初值',points:p};
 }
 const labCache=new Map();
 function laboratory(input={}){const key=JSON.stringify([input.labScheme,input.labDesign,input.labMasses,input.labMax,input.labMin]);if(labCache.has(key))return labCache.get(key);const value=computeLab(input);if(labCache.size>=50)labCache.delete(labCache.keys().next().value);labCache.set(key,value);return value;}
 function computeLab(input={}){
  const result={valid:false,errors:[],warnings:[],quantiles:{},Mz:null,Sd:null,Sk:null,Ku:null,R:null};
  const raw=String(input.labMasses||'').trim();
  if(!raw&&!input.labScheme&&!input.labDesign){result.errors.push('尚未设置筛孔');return result;}
  const scheme=schemeFor(input);if(!scheme){result.errors.push('分级无效，请核对筛孔和上下界');return result;}
  result.scheme=scheme.id;result.schemeName=scheme.name;result.labels=scheme.labels;
  result.design=JSON.parse(scheme.serialized);result.groupLabels=scheme.groupLabels;
  if(!raw){result.errors.push('未录入实验筛级质量');return result;}
  if(/^[,，;；]|[,，;；]$|[,，;；]\s*[,，;；]|\t[ \t]*\t/.test(raw)){
   result.errors.push('存在空筛级，请核对缺测列并明确录入实测零值');return result;
  }
  const tokens=raw.split(/[\s,，;；]+/),mass=tokens.map(Number);
  if(mass.length!==scheme.labels.length||mass.some(x=>!finite(x)||x<0)){result.errors.push(`本层须录入${scheme.labels.length}个非负有限质量值，缺测不能写成0`);return result;}
  const total=mass.reduce((a,b)=>a+b,0);if(!(total>0&&finite(total))){result.errors.push('实验总质量必须大于0且有限');return result;}
  result.valid=true;result.total=total;result.mass=mass;result.percent=mass.map(x=>100*x/total);
  let cumulative=0;const nodes=[];
  for(let i=0;i<scheme.sieves.length;i++){cumulative+=result.percent[i];nodes.push({d:scheme.sieves[i],phi:-Math.log2(scheme.sieves[i]),p:cumulative});}
  const calculationNodes=nodes.filter(x=>!scheme.skip.includes(x.d));
  result.rawCurve=nodes;
  result.curve=calculationNodes;const interpolation=calculationNodes.map(x=>({...x}));
  result.groups=[];
  if(scheme.groupCuts.length){
   const cuts=[0,...scheme.groupCuts.map(d=>scheme.sieves.indexOf(d)+1),mass.length];
   result.groups=cuts.slice(1).map((end,i)=>result.percent.slice(cuts[i],end).reduce((a,b)=>a+b,0));
  }
  if(scheme.upper)interpolation.unshift({d:scheme.upper,phi:-Math.log2(scheme.upper),p:0});
  result.upperBound=scheme.upper;
  if(String(input.labMax??'').trim()){const d=Number(input.labMax);if(!finite(d)||d<=scheme.sieves[0]||(scheme.upper&&d>scheme.upper))result.errors.push(`实测最大端点须大于${scheme.sieves[0]} mm${scheme.upper?'且不超过'+scheme.upper+' mm':''}`);else {if(scheme.upper)interpolation.shift();interpolation.unshift({d,phi:-Math.log2(d),p:0});}}
  result.lowerBound=scheme.lower;
  let lower=scheme.lower;
  if(String(input.labMin??'').trim()){
   const d=Number(input.labMin);
   if(!finite(d)||d<=0||d>=scheme.sieves.at(-1)||(lower!==null&&d<lower))
    result.errors.push('实测最小端点须大于 0、小于 '+scheme.sieves.at(-1)+' mm，且不低于粒级下界');
   else lower=d;
  }
  if(lower)interpolation.push({d:lower,phi:-Math.log2(lower),p:100});
  for(const q of [5,16,25,50,75,84,95]){
   let value=null;for(let i=0;i<interpolation.length;i++){const a=interpolation[i],b=interpolation[i+1];if(Math.abs(q-a.p)<1e-9){value=a.phi;break;}if(b&&q>a.p&&q<b.p){value=a.phi+(q-a.p)/(b.p-a.p)*(b.phi-a.phi);break;}}
   result.quantiles[q]=value;if(value===null)result.warnings.push(`φ${q}位于开放端粒级，需补充实测端点，未外推`);
  }
  const p=result.quantiles,ok=ks=>ks.every(k=>finite(p[k]));
  result.D50=ok([50])?2**(-p[50]):null;
  if(ok([16,50,84]))result.Mz=(p[16]+p[50]+p[84])/3;
  if(ok([5,16,84,95]))result.Sd=(p[84]-p[16])/4+(p[95]-p[5])/6.6;
  if(ok([5,16,50,84,95])&&p[84]>p[16]&&p[95]>p[5])result.Sk=(p[16]+p[84]-2*p[50])/(2*(p[84]-p[16]))+(p[5]+p[95]-2*p[50])/(2*(p[95]-p[5]));
  if(ok([5,25,75,95])&&p[75]>p[25])result.Ku=(p[95]-p[5])/(2.44*(p[75]-p[25]));
  if(['Mz','Sd','Sk','Ku'].every(k=>finite(result[k])))result.R=.7215*result.Mz-.403*result.Sd**2+6.7322*result.Sk+5.2927*result.Ku;
  result.fit=fitCurve(calculationNodes);
  result.sorting=finite(result.Sd)?(result.Sd<.35?'分选极好':result.Sd<.5?'分选好':result.Sd<.71?'分选较好':result.Sd<1?'分选中等':result.Sd<2?'分选较差':result.Sd<=4?'分选很差':'分选极差'):'缺项';
  result.skewness=finite(result.Sk)?(result.Sk<-.3?'极粗偏':result.Sk<-.1?'粗偏':result.Sk<=.1?'近对称':result.Sk<=.3?'细偏':'极细偏'):'缺项';
  result.kurtosis=finite(result.Ku)?(result.Ku<.67?'极宽峰态':result.Ku<.9?'宽峰态':result.Ku<=1.11?'中等峰态':result.Ku<=1.5?'窄峰态':result.Ku<=3?'很窄峰态':'极窄峰态'):'缺项';
  if(result.fit.reason)result.warnings.push(result.fit.reason);
  if(result.errors.length){result.valid=false;for(const k of ['D50','Mz','Sd','Sk','Ku','R'])result[k]=null;result.fit={valid:false,reason:'端点输入有误'};}
  return result;
 }
 const IMAGE_RULES={defaultProfileMode:'vertical7',profileCount:7,grading:'Cwp',normalBelow:.47,ungradedThrough:.53,bedding:'reviewed-boundaries',continuity:'descriptive-only',profileDetection:'smoothed-gray-minus-local-background-zero-crossings',parameters:'calibrated per continuous visible window'};
 const GROUPS=['>60','60–20','20–2','2–0.074','<0.074'];
 const CONCLUSIONS={debris:'泥石流沉积',hyper:'高含沙洪流沉积',flood:'水流沉积',other:'其他沉积'};
 const SUPPORTS={matrix:'基质支撑',mixed:'混合支撑',clast:'颗粒支撑'};
 function evidence(data={},inputs={},finalized=false){
  const lab=laboratory(inputs), g=data.grading, b=data.bedding;
  const positive=(value)=>String(value??'').trim()&&finite(Number(value))&&Number(value)>0?Number(value):null;
  const fieldMaxLong=positive(inputs.fieldMaxLong), top=positive(inputs.depthTop), base=positive(inputs.depthBase);
  const hasTop=top!==null||String(inputs.depthTop??'').trim()==='0';
  const picked=String(inputs.profileConclusion??'').trim();
  const basis=String(inputs.profileBasis??'').trim();
  const conclusion=picked&&basis?picked:'';
  return {lab,fieldMaxLong,fieldMaxInvalid:!!String(inputs.fieldMaxLong??'').trim()&&fieldMaxLong===null,
   layerThicknessCm:hasTop&&base!==null&&base>(top??0)?base-(top??0):null,
   grading:g?.valid?g.label:'待量测',gradingInterpretation:String(inputs.gradingInterpretation??'').trim(),
   bedding:b?.reviewed?b.label:'待复核',support:SUPPORTS[inputs.matrixSupport]||'未记录',
   finalized,picked,conclusion,basis,label:conclusion?conclusion:picked?'待填写判识依据':'待综合判识'};
 }
 function bedding(raw,ctx){return S.bedding(raw,ctx||{roi:[],pxPerMm:1});}
 function classificationInput(a={},i={},finalized=false){return {recognitionFinalized:finalized,lab:laboratory(i),grading:a.grading,bedding:a.bedding,support:i.matrixSupport,clastOrientation:i.clastOrientation};}
 function classifyDeposit(i={}){
  const lab=i.lab||{},details=[],add=(key,name,value,valid,D,F,dm,fm,reason)=>details.push({key,name,value,valid,displayValue:value??'缺项 / NA',debrisPoints:D,waterPoints:F,debrisMax:dm,waterMax:fm,weight:WEIGHTS[details.length],reason});
  const r=lab.R,s=lab.Sd,mu=lab.fit?.valid?lab.fit.mu:null;
  add('R','R值（实验）',finite(r)?r:null,finite(r),r<9.8433?1:0,r>9.8433?1:0,1,1,'R<9.8433：D=1；R>9.8433：F=1；相等双向0');
  add('mu','幂指数 μ（实验）',mu,finite(mu),finite(mu)&&mu<.1?2:0,0,2,0,'μ<0.10：D=2；μ≥0.10：双向0；本项无水流正分');
  add('Sd','分选 Sd（实验）',finite(s)?s:null,finite(s),s>=2?2:s>=1?1:0,s<.71?1:0,2,1,'Sd≥2：D=2；1≤Sd<2：D=1；0.71≤Sd<1：双向0；Sd<0.71：F=1');
  const g=i.grading,gv=g?.method==='Cwp'&&g.valid===true&&finite(g.cwp)&&g.cwp>=0&&g.cwp<=1,gc=gv?(g.cwp<.47?'normal':g.cwp<=.53?'none':'reverse'):'unknown';
  add('grading','粒序（Cwp）',gv?`${g.label}；Cwp=${g.cwp.toFixed(4)}`:null,gv,gc==='reverse'?1:gc==='none'?.5:0,gc==='normal'?1:0,1,1,'0≤Cwp<0.47：正粒序F=1；0.47≤Cwp≤0.53：无明显粒序D=0.5；0.53<Cwp≤1：反粒序D=1。'+(g?.reason||'待描绘层顶和层底界线'));
  const support=i.support,sv=['matrix','mixed','clast'].includes(support);
  add('support','颗粒支撑方式（手选）',({matrix:'基质支撑',mixed:'混合支撑',clast:i.clastOrientation==='yes'?'颗粒支撑且具有明确水流定向':'颗粒支撑但缺少可靠定向证据'})[support],sv,support==='matrix'?2:support==='mixed'?1:0,support==='clast'&&i.clastOrientation==='yes'?1:0,2,1,'基质支撑D=2；混合支撑D=1；颗粒支撑D=0，且仅明确水流定向证据时F=1');
  const b=i.bedding,bc=b?.code,bv=b?.method==='reviewed-boundaries'&&b.reviewed===true&&['massive','weak','traction'].includes(bc);
  add('bedding','层理发育（图像与人工复核）',b?.label,bv,bv&&bc==='massive'?2:bv&&bc==='weak'?1:0,bv&&bc==='traction'?3:0,2,3,'复核后：无明显层理D=2；弱或断续层理D=1；清晰层理F=3。不可判读或未复核按缺项处理。'+(b?.reason||'等待层理复核'));
  const valid=details.filter(x=>x.valid),den=valid.reduce((s,x)=>s+x.weight,0),SD=den?100*valid.reduce((s,x)=>s+x.weight*x.debrisPoints/x.debrisMax,0)/den:null,SF=den?100*valid.reduce((s,x)=>s+x.weight*(x.waterMax?x.waterPoints/x.waterMax:0),0)/den:null,T=den?50+(SD-SF)/2:null;
  const structural=details.slice(3).filter(d=>d.valid),dg=structural.filter(d=>d.debrisPoints>0).length,wg=structural.filter(d=>d.waterPoints>0).length,conflict=dg>0&&wg>0,conflicts=conflict?['粒序、支撑、层理存在相反方向证据，列为待判层位']:[];
  let classification='insufficient',label='证据不足';
  if(valid.length>=4&&!(SD===0&&SF===0)){if(conflict){classification='undetermined';label='待判层位（构造证据相互矛盾）';}else if(T>=60){classification=dg>=2?'debris':'undetermined';label=dg>=2?'泥石流沉积':'待判层位（泥石流构造支持不足2项）';}else if(T<=40){classification=wg>=2?'flood':'undetermined';label=wg>=2?'水流沉积':'待判层位（水流构造支持不足2项）';}else{classification='transition';label='过渡型沉积';}}
  if(!i.recognitionFinalized){classification='waiting';label='暂定评分，等待砾石识别结束';}
  return {version:LEGACY_SCORE_VERSION,SD,SF,T,debrisScore:SD??0,waterScore:SF??0,validIndicators:valid.length,completeness:valid.length/6,classification,label,confidence:i.recognitionFinalized?'历史规则判别':'暂定',details,conflicts,debrisGroups:dg,waterGroups:wg,provisional:!i.recognitionFinalized,denominator:den,lab,disclaimer:'得分不是概率；层理依据原图和界线人工复核，P不设分类阈值。有效指标不足暂按少于4项处理；缺项按有效权重重归一化。μ项水流最高分为0，水流贡献记0并保留该项有效权重。'};
 }
 return {VERSION,SOFTWARE,SIEVES,SCHEMES,schemeFor,design,layerDesign,inheritDesign,remapMasses,WEIGHTS,DEFAULTS,IMAGE_RULES,GROUPS,CONCLUSIONS,evidence,laboratory,fitCurve,bedding,classificationInput,classifyDeposit};
});

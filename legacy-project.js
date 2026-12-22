/* Read pre-5.6 project keys once. Only the current vocabulary is saved.
   Scope migration to application-owned fields. Do not rewrite user content. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.ProjectUpgrade=factory();
})(globalThis,function(){
 'use strict';
 const previous={
  sdg120:'fineMerged120', thesis180:'bounded180', thesis120:'bounded120',
  thesisDlgSplit:'separateMassCombinedCurve',dlg120:'coarseMerged120',dlg200:'coarseMerged200'
 };
 function move(o,oldKey,newKey){
  if(!o||!Object.hasOwn(o,oldKey))return;
  if(!Object.hasOwn(o,newKey))o[newKey]=o[oldKey];
  delete o[oldKey];
 }
 function inputs(source,T){
  if(!source)return source;
  const v={...source};
  if(Object.hasOwn(v,'thesisConclusion')){
   move(v,'thesisConclusion','profileConclusion');
   if(Object.hasOwn(T.CONCLUSIONS,v.profileConclusion))v.profileConclusion=T.CONCLUSIONS[v.profileConclusion];
  }
  move(v,'thesisBasis','profileBasis');
  if(Object.hasOwn(previous,v.labScheme))v.labScheme=previous[v.labScheme];
  if(v.labScheme!=='custom'&&(v.labScheme||String(v.labMasses||'').trim()))
   Object.assign(v,T.inheritDesign(v));
  return v;
 }
 function migrate(data,T){
  const analysis=a=>a?.inputs?{...a,inputs:inputs(a.inputs,T)}:a;
  const out={...data,analysisInputs:inputs(data.analysisInputs,T)};
  if(Array.isArray(data.layers))out.layers=data.layers.map(l=>{
   const saved={...l,analysis:analysis(l.analysis)};
   if(Array.isArray(l.regions))saved.regions=l.regions.map(r=>({...r,analysis:analysis(r.analysis)}));
   return saved;
  });
  if(Array.isArray(data.researchArchives))out.researchArchives=data.researchArchives.map(a=>{
   const entry={...a,analysis:analysis(a.analysis)};
   move(entry,'thesisEvidence','profileEvidence');
   const e=entry.profileEvidence;
   if(e?.lab && Object.hasOwn(previous,e.lab.scheme)){
    const id=previous[e.lab.scheme];
    entry.profileEvidence={...e,lab:{...e.lab,scheme:id,schemeName:T.SCHEMES[id].name}};
   }
   return entry;
  });
  delete out.thesisMethod;
  return out;
 }
 return {inputs,migrate};
});


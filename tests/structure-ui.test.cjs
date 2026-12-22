const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const output=process.env.GRAVEL_TEST_OUTPUT||path.join(__dirname,'structure-ui-evidence');fs.mkdirSync(output,{recursive:true});
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'gravel-ui-'));
const browser=spawn(process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--remote-debugging-port=0','--user-data-dir='+profile,'--headless=new','--disable-gpu',
  '--no-first-run','--disable-background-networking','--no-default-browser-check','about:blank'
],{stdio:'ignore',windowsHide:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  let target;
  for(let i=0;i<160;i++){
    if(browser.exitCode!==null)throw Error('Chrome exited before startup: '+browser.exitCode);
    try {
      const port=Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);
      const res=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)});
      target=(await res.json()).find(t=>t.type==='page'&&t.url==='about:blank');
    }catch{}
    if(target)break;
    await pause(100);
  }
  assert.ok(target,'Chrome did not open the isolated test page. Check CHROME_BIN.');
 const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});let id=0;const pending=new Map(),errors=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const click=id=>ev(`document.getElementById(${JSON.stringify(id)}).click();frame()`);
 const screenshot=async name=>{const {data}=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(data,'base64'));};
 const draw=async (type,points)=>{await ev(`document.querySelector('[data-draw="${type}"]').click()`);for(const [x,y] of points){const q=await ev(`(()=>{const c=document.getElementById('structureCanvas'),r=c.getBoundingClientRect();return {x:r.left+${x}*r.width/c.width,y:r.top+${y}*r.height/c.height};})()`);await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...q});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...q});}await click('structureFinish');};
 await send('Runtime.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1050,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:process.env.GRAVEL_TEST_URL||'http://127.0.0.1:8765/index.html'});
 for(let i=0;i<150;i++){
   if(await ev("document.readyState==='complete' && !!window.ProfileUI && !!window.DepositRegions"))break;
   if(i===149)throw Error('Workbench modules not ready');
   await pause(100);
 }
 await ev(`window.frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.confirm=()=>true;`);
 await ev(`(async()=>{const c=document.createElement('canvas');c.width=400;c.height=400;const x=c.getContext('2d');for(let y=0;y<400;y++){const v=Math.round(128+80*Math.cos(y*Math.PI/40));x.fillStyle='rgb('+v+','+v+','+v+')';x.fillRect(0,y,400,1);}const blob=await new Promise(r=>c.toBlob(r));await loadImageFiles([new File([blob],'层理合成条带.png',{type:'image/png'})]);await frame();state.pxPerMm=2;state.scalePoints=[{x:10,y:390},{x:210,y:390}];state.roi=[{x:5,y:5},{x:395,y:5},{x:395,y:395},{x:5,y:395}];state.roiClosed=true;state.grains=[makeGrain([{x:100,y:150},{x:130,y:150},{x:130,y:180},{x:100,y:180}],'synthetic','A'),makeGrain([{x:200,y:240},{x:220,y:240},{x:220,y:260},{x:200,y:260}],'synthetic','B')];updateResults();DepositRegions.store();window.first=state.activeRegionId;await frame();})()`);
 assert.equal(await ev('currentResearch().data.grading.valid'),false);
 await click('openStructure');await draw('top',[[5,5],[395,5]]);await draw('base',[[5,395],[395,395]]);await click('structureAddWindow');await draw('window',[[10,10],[390,10],[390,390],[10,390]]);await click('structureSample');
 assert.ok((await ev(`document.getElementById('structurePlots').querySelectorAll('svg').length`))>0);
 await click('structureAddBand');await draw('upper',[[20,100],[380,100]]);await draw('lower',[[20,140],[380,140]]);
 await ev(`document.getElementById('structureClass').value='weak';document.getElementById('structureReadable').checked=true;document.getElementById('structureCalibrated').checked=true;document.getElementById('structureNote').value='局部条带 <检查>；在窗口两侧终止';frame()`);
 await screenshot('界线工作区');await click('structureReview');assert.equal(await ev(`document.getElementById('structureEditor').open`),false);
 const first=await ev(`({g:currentResearch().data.grading,b:currentResearch().data.bedding,s:inputR('structureData')})`);assert.equal(first.g.valid,true);assert.equal(first.b.code,'weak');assert.equal(first.b.bands[0].meanMm,20);assert.equal(first.b.windows[0].mode,'vertical7');assert.equal(first.b.windows[0].sampling.profiles.length,7);assert.ok(first.b.windows[0].samplingCurrent);assert.equal(first.b.reviewed,true);
 await ev(`DepositRegions.add();window.second=state.activeRegionId;frame()`);assert.equal(await ev(`inputR('structureData')`),'');await ev(`DepositRegions.select(first);frame()`);assert.equal(await ev(`inputR('structureData')`),first.s);assert.equal(await ev(`currentResearch().data.bedding.reviewed`),true);
 await ev(`(async()=>{window.roundProject=JSON.parse(JSON.stringify(makeProjectData()));await loadProjectData(roundProject,'structure roundtrip');await frame();})()`);assert.equal(await ev(`inputR('structureData')`),first.s);assert.equal(await ev(`currentResearch().data.bedding.reviewed`),true);
 // Nonactive region uses the new data/cache key as well.
 await ev(`DepositRegions.select(second);frame()`);assert.equal(await ev(`ProfileUI.rows().find(r=>r.region.id===first).data.bedding.reviewed`),true);await ev(`DepositRegions.select(first);frame()`);
 await click('openStructure');await ev(`document.getElementById('structureSmooth').value='5';document.getElementById('structureSmooth').dispatchEvent(new Event('change'));frame()`);await click('structureSave');assert.equal(await ev('currentResearch().data.bedding.reviewed'),false);assert.equal(await ev(`currentResearch().data.bedding.windows[0].samplingCurrent`),false);
 await ev(`(async()=>{await loadProjectData(roundProject,'restore tested review');await frame();})()`);
 await ev(`state.pxPerMm=3;updateResults();DepositRegions.store();frame()`);assert.equal(await ev('currentResearch().data.bedding.reviewed'),false);await ev(`state.pxPerMm=2;updateResults();DepositRegions.store();frame()`);assert.equal(await ev('currentResearch().data.bedding.reviewed'),true);
 const report=await ev('ProfileUI.buildReport()');assert.ok(report.includes('7 条垂向剖面'));assert.ok(report.includes('Cwp=')&&report.includes('局部条带 &lt;检查&gt;'));assert.ok(report.includes('灰度剖面')&&report.includes('20.000'));assert.ok(!report.includes('6×4网格'));fs.writeFileSync(path.join(output,'新版方法_合成测试报告.html'),report);
 const audit=await ev('ProfileUI.exportData()');fs.writeFileSync(path.join(output,'新版方法_审计.json'),JSON.stringify(audit,null,2));assert.equal(audit.layers[0].image.structure.version,'structure-20261104');
 await pause(100);assert.deepEqual(errors,[]);fs.writeFileSync(path.join(output,'structure-verification.json'),JSON.stringify({cwp:first.g.cwp,thickness:first.b.bands[0].meanMm,P:first.b.bands[0].P,checks:['canvas drawing','profile extraction','explicit review','per-region isolation','roundtrip','inactive-region cache','parameter invalidation','calibration invalidation','HTML audit export'],runtimeErrors:errors},null,2));console.log('PASS current-profile drawing, profiles, measurement, review, persistence, invalidation, reports and legacy compatibility');ws.close();
}
const timer=setTimeout(()=>{browser.kill();console.error('Browser test timeout');process.exit(1);},75000);
main().finally(()=>{clearTimeout(timer);browser.kill();}).catch(e=>{console.error(e.stack||e);process.exitCode=1;});

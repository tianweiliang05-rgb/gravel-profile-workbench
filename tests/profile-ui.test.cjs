const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const output = process.env.GRAVEL_TEST_OUTPUT || path.join(__dirname, 'profile-ui-evidence');
fs.mkdirSync(output, { recursive: true });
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
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(), errors = [];
  ws.onmessage = event => { const m = JSON.parse(event.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails); if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry); };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const screenshot = async name => { const { data } = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(data, 'base64')); };
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1050, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: process.env.GRAVEL_TEST_URL || 'http://127.0.0.1:8765/index.html' });
  for (let i = 0; i < 150; i++) {
    if (await evaluate("document.readyState==='complete' && !!window.ProfileUI && !!window.DepositRegions")) break;
    if(i===149)throw Error('Workbench modules not ready');
    await pause(100);
  }

  await evaluate(`window.frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.confirm=()=>true;`);
  await evaluate(`(async()=>{const c=document.createElement('canvas');c.width=1000;c.height=800;const x=c.getContext('2d');x.fillStyle='#d9c9a4';x.fillRect(0,0,1000,800);const blob=await new Promise(r=>c.toBlob(r));await loadImageFiles([new File([blob],'合成剖面.png',{type:'image/png'})]);await frame();state.pxPerMm=1;state.scalePoints=[{x:10,y:790},{x:110,y:790}];state.roi=[{x:5,y:5},{x:995,y:5},{x:995,y:795},{x:5,y:795}];state.roiClosed=true;for(let z=0;z<6;z++)for(let col=0;col<4;col++)for(let k=0;k<4;k++){const x=col*240+30+k*45,y=z*125+30+k*6,w=18+z*4,h=w/2;state.grains.push(makeGrain([{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}],'synthetic',z+'-'+col+'-'+k));}updateResults();DepositRegions.store();await frame();window.firstRegion=state.activeRegionId;})()`);
  await evaluate(`showResearchStep(2);$r('jumpLab').click();frame()`);
  assert.equal(await evaluate("document.querySelectorAll('select#labScheme').length"),0);
  await evaluate(`window.setGrades=(sizes,upper='',lower='',groups='',skip='')=>{
    $r('editGrades').click();
    for(const [id,v] of Object.entries({gradeSizes:sizes,gradeUpper:upper,gradeLower:lower,gradeGroups:groups,gradeSkip:skip})){
     $r(id).value=v;$r(id).dispatchEvent(new Event('input'));
    }
    return frame();
  };setGrades('40 40 4')`);
  assert.equal(await evaluate("$r('gradeApply').disabled"),true);
  await evaluate(`$r('gradeCancel').click();setGrades('64 32 16 8 4 2 1 0.5 0.25 0.063','128')`);
  await screenshot('自定义分级');
  await evaluate(`$r('gradeApply').click();frame()`);
  assert.equal(await evaluate("$r('labMassGrid').children.length"),11);
  await evaluate(`document.getElementById('mass0').value='1';document.getElementById('mass0').dispatchEvent(new Event('change'));frame()`);
  assert.equal(await evaluate(`document.getElementById('mass0').value`),'1');
  assert.equal(await evaluate(`ProfileMethod.laboratory(researchInputs()).valid`),false);
  await evaluate(`$r('labDesign').value='';document.getElementById('labScheme').value='legacy11';document.getElementById('labMasses').value='1 2 5 8 12 15 17 15 12 10 3';document.getElementById('labNote').value='<script>bad</script> sample g';document.getElementById('labMasses').dispatchEvent(new Event('change'));document.getElementById('matrixSupport').value='matrix';document.getElementById('matrixSupport').dispatchEvent(new Event('change'));document.getElementById('clastOrientation').value='no';document.getElementById('clastOrientation').dispatchEvent(new Event('change'));frame()`);
  const first=await evaluate(`({lab:researchInputs().labMasses,rows:ProfileUI.rows().length,mu:ProfileUI.rows()[0].evidence.lab.fit.mu,bedding:currentResearch().data.bedding.code})`);
  assert.ok(first.mu>0);assert.equal(first.rows,1);
  await evaluate(`DepositRegions.add();window.secondRegion=state.activeRegionId;frame()`);
  assert.equal(await evaluate(`inputR('labMasses')`),'');
  assert.equal(await evaluate(`inputR('clastOrientation')`),'unknown');
  await evaluate(`DepositRegions.select(firstRegion);frame()`);
  assert.equal(await evaluate(`inputR('labMasses')`),first.lab);
  assert.equal(await evaluate(`inputR('clastOrientation')`),'no');
  await evaluate(`document.getElementById('recognitionFinalize').click();frame()`);
  assert.equal(await evaluate('state.recognitionFinalized'),true);
  const round=await evaluate(`(async()=>{const p=JSON.parse(JSON.stringify(makeProjectData()));await loadProjectData(p,'profile roundtrip');await frame();return {mass:inputR('labMasses'),note:inputR('labNote'),orientation:inputR('clastOrientation'),final:state.recognitionFinalized,regions:DepositRegions.list().length,grains:state.grains.length};})()`);
  assert.equal(round.mass,first.lab);assert.equal(round.note,'<script>bad</script> sample g');assert.equal(round.orientation,'no');assert.equal(round.final,true);assert.equal(round.regions,2);assert.equal(round.grains,96);
  await evaluate(`(()=>{const set=(id,v)=>{$r(id).value=v;$r(id).dispatchEvent(new Event('change'));};set('fieldMaxLong','250');set('profileConclusion','河床砾石层');set('profileBasis','层薄，片状颗粒顺层排列');return frame();})()`);
  assert.equal(await evaluate(`ProfileUI.rows()[0].evidence.label`),'河床砾石层');
  const report=await evaluate('ProfileUI.buildReport()');
  assert.equal(await evaluate("ProfileUI.rows()[0].region.name"),'层位 1');
  assert.ok(report.includes('剖面砾石分析工作台'));
  assert.ok(await evaluate("makeProjectData().software.startsWith('gravel-profile-workbench-')"));
  assert.ok(report.includes('剖面砾石分析报告'));
  assert.ok(await evaluate("document.title.includes('剖面砾石分析工作台') && $r('profileConclusion').type==='text'"));
  const roundText=await evaluate(`(async()=>{const data=JSON.parse(JSON.stringify(makeProjectData()));await loadProjectData(data,'reopen');await frame();return ProfileUI.rows()[0].evidence.label;})()`);
  assert.equal(roundText,'河床砾石层');
  assert.ok(report.includes('累积筛余曲线')&&report.includes('河床砾石层')&&report.includes('野外长轴'));
  assert.ok(report.includes('&lt;script&gt;bad&lt;/script&gt;'));assert.ok(!report.includes('<script>bad</script>'));
  assert.ok(!report.includes('评分')&&!report.includes('SD='));
  fs.writeFileSync(path.join(output,'示例判识报告.html'),report);
  const csv=await evaluate(`(()=>{let rows;const old=downloadCSV;downloadCSV=(n,r)=>rows=r;document.getElementById('exportProfileCSV').click();downloadCSV=old;return rows;})()`);
  assert.equal(csv.length,3);assert.equal(csv[1][8],250);assert.equal(csv[1].at(-2),'河床砾石层');
  const sheets=await evaluate(`(()=>{let sheets;const original=XLSX.writeFile;XLSX.writeFile=book=>sheets=book.SheetNames;$r('exportProfileExcel').click();XLSX.writeFile=original;return sheets;})()`);
  assert.deepEqual(sheets,['粒度组成','粒度参数','粒序与构造']);
  await evaluate(`(()=>{
    const set=(id,v)=>{$r(id).value=v;$r(id).dispatchEvent(new Event('change'));};
    $r('editGrades').click();
    $r('gradeSizes').value='60 40 20 10 5 2 1 0.5 0.25 0.1 0.074';
    $r('gradeUpper').value='120';$r('gradeGroups').value='';
    $r('gradeSizes').dispatchEvent(new Event('input'));$r('gradeApply').click();
    set('labMasses','24 9 7 10 11 12 6 9 8 5 4 3');
    set('labNote','合成练习，质量单位 g');
    set('profileConclusion','河床砾石层');set('profileBasis','底部见冲刷面，局部可见叠瓦状排列。');
    return frame();
  })()`);
  assert.equal(await evaluate('ProfileUI.rows()[0].evidence.lab.total'),108);
  await evaluate(`showResearchStep(2);document.getElementById('labMasses').scrollIntoView({block:'center'});frame()`);await screenshot('实验数据输入');
  await evaluate(`document.getElementById('profileResults').scrollIntoView({block:'start'});frame()`);await screenshot('逐层证据');
  const roundTripSheets = await evaluate(`(() => {
    let names;
    const original = XLSX.writeFile;
    XLSX.writeFile = book => {
      const bytes = XLSX.write(book, {type: 'array', bookType: 'xlsx'});
      names = XLSX.read(bytes, {type: 'array'}).SheetNames;
    };
    try { document.getElementById('exportProfileExcel').click(); }
    finally { XLSX.writeFile = original; }
    return names;
  })()`);
  assert.deepEqual(roundTripSheets, ['粒度组成', '粒度参数', '粒序与构造']);
  await evaluate(`$r('jumpInterpretation').click();frame()`);await screenshot('层位解释');
  const custom=await evaluate(`(async()=>{
    const bak=JSON.parse(JSON.stringify(makeProjectData()));
    await loadProjectData(bak,'custom');await frame();
    const result=ProfileUI.rows()[0].evidence.lab;
    DepositRegions.add();await frame();
    return [result.scheme,result.total,result.labels[0],inputR('labMasses'),JSON.parse(inputR('labDesign')).upper];
  })()`);
  assert.deepEqual(custom,['custom',108,'120–60','',120]);
  await evaluate(`setGrades('32 8 1 0.2','64','0.01','8 1','8')`);
  await evaluate(`$r('gradeApply').click();$r('labMasses').value='10 15 25 30 20';$r('labMasses').dispatchEvent(new Event('change'));frame()`);
  const exported=await evaluate(`(()=>{
    const r=ProfileUI.rows().at(-1).evidence.lab;
    const old=downloadCSV;let rows;downloadCSV=(_,data)=>rows=data;
    $r('exportProfileCSV').click();downloadCSV=old;
    const write=XLSX.writeFile;let sheet;
    XLSX.writeFile=book=>sheet=XLSX.utils.sheet_to_json(book.Sheets['粒度组成'],{header:1});
    $r('exportProfileExcel').click();XLSX.writeFile=write;
    return [r.total,r.groups,r.curve.length,rows.at(-1)[rows[0].indexOf('32–8 mm (g)')],
      rows[1][rows[0].indexOf('32–8 mm (g)')],sheet.find(row=>row[0]==='32–8 mm / %').at(-1),
      ProfileUI.buildReport().includes('0.2–0.01')];
  })()`);
  assert.deepEqual(exported,[100,[25,25,50],3,15,null,15,true]);
  await evaluate(`setGrades('32 8 4 1 0.2','64','0.01','8 1')`);
  await evaluate(`window.confirm=()=>false;$r('gradeApply').click();frame()`);
  assert.equal(await evaluate("inputR('labMasses')"),'10 15 25 30 20');
  await evaluate(`window.confirm=()=>true;$r('gradeApply').click();frame()`);
  assert.equal(await evaluate("inputR('labMasses')"),'10 15 ? ? 30 20');
  console.log('PASS custom grades, mixed exports, migration, per-layer isolation and remapping');
  const example = await evaluate(`(async () => {
    const response = await fetch('examples/合成剖面示例.json');
    if (!response.ok) throw Error('无法读取合成示例');
    const project = await response.json();
    await loadProjectData(project, '合成示例');
    await frame();
    await saveProjectLocal();
    await loadProjectLocal();
    await frame();
    return {photos: makeProjectData().layers.length, grains: state.grains.length};
  })()`);
  assert.equal(example.photos, 2);
  assert.ok(example.grains > 0);
  await pause(100);assert.deepEqual(errors.filter(e=>!/favicon\.ico/.test(e.url||'')),[]);
  fs.writeFileSync(path.join(output,'verification.json'),JSON.stringify({first,round,csvRows:csv.length,reportBytes:Buffer.byteLength(report),runtimeErrors:errors},null,2));
  console.log('PASS laboratory partial input, region isolation, finalization, JSON roundtrip, HTML escaping, report and CSV export; no browser exceptions');ws.close();
}
const timer=setTimeout(()=>{browser.kill();console.error('Browser test timeout');process.exit(1);},75000);
main().finally(()=>{clearTimeout(timer);browser.kill();}).catch(error=>{console.error(error.stack||error);process.exitCode=1;});



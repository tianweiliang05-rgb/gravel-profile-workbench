/* Named analysis regions share a photograph, while the existing analysis engine
   continues to operate on exactly one selected region at a time. */
(() => {
  const clone = value => JSON.parse(JSON.stringify(value));
  const colors = ['#2563eb', '#c2410c', '#7c3aed', '#047857', '#be185d', '#0e7490'];
  const supportLabels = { unknown: '未记录', matrix: '基质支撑', clast: '颗粒支撑', mixed: '混合支撑' };
  const beddingLabels = { unknown: '未记录', massive: '块状、无明显层理', stratified: '有层理（牵引未确认）', traction:'已确认牵引构造', neutral:'已观察，无方向性证据' };
  const calculations = new WeakMap();
  let loading = false, uiFrame = 0, suppressContext = false;
  let importedLayers = new Map(), importingLegacyGrains = null;
  const normalizedRegions = new WeakSet();
  function normalizeRegion(region) {
    if (normalizedRegions.has(region)) return;
    normalizedRegions.add(region);
    const a = region.analysis || (region.analysis = {});
    if (a.inputs) a.inputs.sizeMinimum = '0';
    if (!a.roiClosed) return;
    const repaired = GravelMath.repairRoiClosure(a.roi || []);
    if (repaired.repaired) {
      a.roiInputOriginal = clone(a.roi); a.roi = repaired.points;
      a.roiRepair = { reason: repaired.reason, removedAreaPx2: repaired.removedAreaPx2 };
      a.reviewed = false;
    }
  }
  const imageLayer = () => state.layers.find(layer => layer.id === state.activeLayerId);
  const busy = () => state.regionInferenceBusy || (typeof aiBusy !== 'undefined' && aiBusy);
  const shared = (layer = imageLayer()) => layer?.annotationMode === 'shared';
  function rawGrain(g) { return { id: g.id, source: g.source, points: g.points, ...(g.modelMetrics ? { modelMetrics: g.modelMetrics } : {}) }; }
  function metadata(a = {}) { const { grains, ...rest } = a; return clone(rest); }
  function initializeShared(layer, source) {
    if (Array.isArray(layer.sharedGrains)) return;
    const imported = importedLayers.get(layer.id);
    const records = [], ids = new Map();
    const useCurrent = !imported && !source?.grains && layer.id === state.activeLayerId;
    const sources = imported?.sharedGrains ? [imported.sharedGrains] : [source?.grains || (useCurrent ? state.grains : []), ...(imported?.regions || layer.regions || []).map(r => r.analysis?.grains || [])];
    for (const grains of sources) for (const grain of grains) {
      const old = ids.get(grain.id);
      if (old) {
        if (old.points.length === grain.points.length && old.points.every((p, i) => p.x === grain.points[i].x && p.y === grain.points[i].y)) continue;
        const variant = { ...grain, id: newId() }; records.push(variant); ids.set(variant.id, variant);
      } else { records.push(grain); ids.set(grain.id, grain); }
    }
    layer.sharedGrains = useCurrent ? state.grains : records;
    layer.sharedPrepared = useCurrent;
    layer.sharedRevision = imported?.sharedRevision || 0;
    layer.sharedCalibration = clone(imported?.sharedCalibration || {
      scaleLength: source?.scaleLength || 100, scaleUnit: source?.scaleUnit || 'mm',
      scalePoints: source?.scalePoints || [], pxPerMm: source?.pxPerMm || null
    });
    layer.sharedCount = records.length;
  }
  function invalidateShared(layer) {
    layer.sharedRevision = (layer.sharedRevision || 0) + 1;
    for (const region of layer.regions || []) {
      Object.assign(region.analysis, Research.invalidateFinalization()); region.analysis.reviewed = false;
      if (region.session) region.session.confidence = null;
      if (region.session) region.session.history = [];
      calculations.delete(region);
    }
    Object.assign(state, Research.invalidateFinalization()); reviewedSignature = ''; confidence = null; researchCache = null;
  }
  function syncShared() {
    const layer = imageLayer();
    if (!shared(layer) || !Array.isArray(layer.sharedGrains) || loading) return;
    if (state.grains !== layer.sharedGrains || state.grains.length !== layer.sharedCount) {
      layer.sharedGrains = state.grains; layer.sharedPrepared = true; layer.sharedCount = state.grains.length;
      invalidateShared(layer);
    }
    if (layer.sharedCalibration?.pxPerMm !== state.pxPerMm) {
      for (const g of state.grains) {
        g.areaMm2 = mm2(g.areaPx); g.longMm = mm(g.longPx); g.shortMm = mm(g.shortPx);
        g.deMm = g.areaMm2 == null ? null : 2 * Math.sqrt(g.areaMm2 / Math.PI);
      }
      invalidateShared(layer);
    }
    layer.sharedCalibration = { scaleLength: scaleLength.value, scaleUnit: scaleUnit.value, scalePoints: clone(state.scalePoints), pxPerMm: state.pxPerMm };
  }

  function ensure(layer, analysis = null) {
    if (!layer || layer.referenceOnly) return [];
    const imported = importedLayers.get(layer.id);
    layer.annotationMode ||= imported?.annotationMode || (imported?.regions?.length > 1 ? 'independent' : 'shared');
    if (layer.id === state.activeLayerId) state.sharedAnnotationMode = shared(layer);
    if (!layer.regions?.length && imported?.regions?.length) {
      layer.regions = imported.regions.map(r => ({ ...r, analysis: shared(layer) ? metadata(r.analysis) : clone(r.analysis), session: clone(r.session || {}) }));
      layer.activeRegionId = imported.activeRegionId;
    }
    if (!Array.isArray(layer.regions) || !layer.regions.length) {
      const source = (typeof analysis === 'function' ? analysis() : analysis) || layer.analysis || {};
      if (shared(layer)) initializeShared(layer, source);
      const saved = shared(layer) ? metadata(source) : clone(source);
      const name = String(saved.inputs?.layerId || '').trim() || '层位 1';
      saved.inputs = { ...saved.inputs, layerId: name };
      layer.regions = [{ id: newId(), name, color: colors[0], analysis: saved, session: {} }];
      layer.activeRegionId = layer.regions[0].id;
    }
    if (shared(layer)) initializeShared(layer, layer.analysis || {});
    layer.regions.forEach(normalizeRegion);
    if (!layer.regions.some(region => region.id === layer.activeRegionId)) layer.activeRegionId = layer.regions[0].id;
    return layer.regions;
  }
  function selected(layer = imageLayer()) {
    return ensure(layer).find(region => region.id === layer.activeRegionId);
  }
  function capture() {
    if (shared()) {
      const a = currentResearch().data;
      return clone({ scaleLength: scaleLength.value, scaleUnit: scaleUnit.value, scalePoints: state.scalePoints, pxPerMm: state.pxPerMm,
        roi: state.roi, roiClosed: state.roiClosed, imbrications: state.imbrications, inputs: researchInputs(), reviewed: reviewOkay(),
        recognitionFinalized: state.recognitionFinalized === true, recognitionFinalizedAt: state.recognitionFinalizedAt || null,
        ...apparentMatrixMetadata(a),
        autoClassification: state.autoClassification, manualOverride: state.manualOverride === true, cellposeLastRun: state.cellposeLastRun || null,
        roiInputOriginal: state.roiInputOriginal || null, roiRepair: state.roiRepair || null });
    }
    const analysis = clone(captureLayer());
    analysis.cellposeLastRun = clone(state.cellposeLastRun || null);
    analysis.roiInputOriginal = clone(state.roiInputOriginal || null); analysis.roiRepair = clone(state.roiRepair || null);
    analysis.grains = state.grains.map(g => ({ id: g.id, source: g.source, points: clone(g.points), ...(g.modelMetrics ? { modelMetrics: clone(g.modelMetrics) } : {}) }));
    return analysis;
  }
  function store() {
    const layer = imageLayer();
    if (!layer || layer.referenceOnly || loading) return;
    ensure(layer, capture);
    syncShared();
    const region = selected(layer);
    const name = inputR('layerId').trim();
    if (name) region.name = name;
    region.analysis = capture();
    region.analysis.inputs.layerId = region.name;
    const calculated = currentResearch();
    if (calculated.data) calculations.set(region, { ...calculated, key: analysisKey(region.analysis), analysis: region.analysis });
    region.session = clone({ draft: state.draft, draftImbrication: state.draftImbrication, history: shared(layer) ? [] : state.history,
      selectedId: state.selectedId, selectedImbricationId: state.selectedImbricationId, mode: state.mode,
      confidence: confidence?.key === researchKey() ? confidence : null });
    if (shared(layer)) region.session.history = state.history;
    layer.activeRegionId = region.id;
    layer.analysis = region.analysis; // Retain the original single-region project fields.
    state.activeRegionId = region.id;
    if (shared(layer)) layer.sharedCalibration = clone({ scaleLength: scaleLength.value, scaleUnit: scaleUnit.value, scalePoints: state.scalePoints, pxPerMm: state.pxPerMm });
  }
  storeLayer = store;

  const previousKey = researchKey;
  researchKey = function () {
    if (shared()) return JSON.stringify([state.activeLayerId, state.activeRegionId, imageLayer().sharedRevision || 0,
      state.pxPerMm, state.scalePoints, state.roiClosed, state.roi, researchInputs(), state.imbrications,
      state.recognitionFinalized === true, state.recognitionFinalizedAt]);
    return JSON.stringify([state.activeRegionId || null, previousKey()]);
  };
  const previousCurrent = currentResearch;
  currentResearch = function () {
    if (!shared() || !imageLayer().regions?.length) return previousCurrent();
    const region = selected(), a = snapshot(region), key = analysisKey(a), cached = calculations.get(region);
    if (cached?.key === key) return researchCache = { key: researchKey(), data: cached.data, error: cached.error };
    const result = previousCurrent();
    calculations.set(region, { ...result, key, analysis: a });
    return result;
  };
  const previousActivate = activateResearchLayer;
  activateResearchLayer = function (layer) {
    ensure(layer);
    const region = selected(layer);
    if (!region) return previousActivate(layer);
    const keepView = !loading && state.image === layer.image;
    const view = { scale: state.viewScale, select: $r('zoomSelect').value, left: wrap.scrollLeft, top: wrap.scrollTop };
    state.activeRegionId = region.id;
    layer.analysis = region.analysis;
    pendingAiVectorization = null;
    if (shared(layer)) {
      const a = region.analysis, calibration = layer.sharedCalibration || a;
      const sameImage = state.image === layer.image;
      state.sharedAnnotationMode = true;
      state.activeLayerId = layer.id; state.image = layer.image; state.imageName = layer.name; state.imageDataUrl = layer.dataUrl;
      if (!sameImage || canvas.width !== layer.image.naturalWidth || canvas.height !== layer.image.naturalHeight) {
        canvas.width = layer.image.naturalWidth; canvas.height = layer.image.naturalHeight;
      }
      scaleLength.value = calibration.scaleLength || 100; scaleUnit.value = calibration.scaleUnit || 'mm';
      state.scalePoints = clone(calibration.scalePoints || []); state.pxPerMm = calibration.pxPerMm || null;
      if (!layer.sharedPrepared) {
        if (loading && importingLegacyGrains?.layerId === layer.id && state.grains.length === layer.sharedGrains.length && state.grains.every((g, i) => {
          const saved = layer.sharedGrains[i];
          return g.id === saved.id && g.source === saved.source && g.points.length === saved.points.length && g.points.every((p, j) => p.x === saved.points[j].x && p.y === saved.points[j].y);
        })) {
          state.grains.forEach((g, i) => { if (layer.sharedGrains[i].modelMetrics) g.modelMetrics = layer.sharedGrains[i].modelMetrics; });
          layer.sharedGrains = state.grains;
        } else layer.sharedGrains = layer.sharedGrains.map(g => Object.assign(makeGrain(g.points, g.source, g.id), g.modelMetrics ? { modelMetrics: g.modelMetrics } : {}));
        layer.sharedPrepared = true;
      }
      state.grains = layer.sharedGrains; layer.sharedCount = state.grains.length;
      state.roi = clone(a.roi || []); state.roiClosed = !!a.roiClosed; state.imbrications = clone(a.imbrications || []);
      Object.assign(state, Research.normalizeFinalization(a));
      const defaults = {profileId:'',layerId:region.name,sedimentType:'unknown',matrixSupport:'unknown',fieldAxes:'',flowDirection:'0',sizeMetric:'feret',sizeMinimum:'0',areaMinimum:'20',topDirection:'270',layerBedding:'unknown',layerContact:'unknown',fieldNote:'',depthTop:'',depthBase:''};
      restoreAnalysisInputs({...defaults,...a.inputs});
      state.draft=[];state.history=[];state.selectedId=null;state.mode=null;state.draftImbrication=[];state.selectedImbricationId=null;state.boundaryDrag=null;state.isDrawing=false;state.manualShapeDrag=null;state.shapePreview=[];
      state.routeBAnnotatedImage=null;state.routeBLayerId='';$r('alignmentReviewed').checked=false;
      empty.style.display='none';canvas.style.display='block';reviewedSignature=a.reviewed?researchKey():'';confidence=null;researchCache=null;
      syncQuickScaleControls();updateScaleInfo();renderLayerList();if (!keepView) fitCanvas();updateResults();
    } else { state.sharedAnnotationMode = false; previousActivate(layer); }
    const session = region.session || {};
    state.roiInputOriginal = clone(region.analysis.roiInputOriginal || null); state.roiRepair = clone(region.analysis.roiRepair || null);
    state.draft = clone(session.draft || []);
    state.draftImbrication = clone(session.draftImbrication || []);
    state.history = shared(layer) ? session.history || [] : clone(session.history || []);
    state.selectedId = state.grains.some(g => g.id === session.selectedId) ? session.selectedId : null;
    state.selectedImbricationId = session.selectedImbricationId || null;
    state.mode = state.recognitionFinalized ? null : session.mode || null;
    state.cellposeLastRun = clone(region.analysis.cellposeLastRun || null);
    if (!shared(layer)) state.grains.forEach((g, i) => { if (region.analysis.grains?.[i]?.modelMetrics) g.modelMetrics = clone(region.analysis.grains[i].modelMetrics); });
    confidence = session.confidence ? { ...session.confidence, key: researchKey() } : null;
    if (keepView) {
      if (state.viewScale !== view.scale) setCanvasScale(view.scale, view.select);
      wrap.scrollLeft = view.left; wrap.scrollTop = view.top;
    }
    updateModeButtons(); redraw(); queueRefresh();
  };
  function canChange() {
    if (!state.image) { setStatus('请先导入剖面照片。'); return false; }
    if (busy()) { setStatus('当前层位识别正在进行，请等待完成后再切换或管理层位。'); return false; }
    return true;
  }
  function switchRegion(id) {
    if (!canChange()) return false;
    const layer = imageLayer();
    if (!ensure(layer).some(region => region.id === id)) return false;
    if (layer.activeRegionId === id) return true;
    store(); layer.activeRegionId = id; activateResearchLayer(layer);
    setStatus(shared() ? `当前层位：${selected().name}；使用整图已有砾石，按此层区域分别统计。` : `当前层位：${selected().name}；识别、编辑和统计仅作用于此层。`);
    refresh(); return true;
  }
  function setSupport(id, value) {
    if (!Object.prototype.hasOwnProperty.call(supportLabels, value)) {
      setStatus('支撑方式无效，请从列表选择。'); return false;
    }
    const layer = imageLayer();
    if (!canChange() || !ensure(layer).some(region => region.id === id)) return false;
    // Use the existing layer switch/capture path so each observation stays with
    // its own region, including the established score and manual-override rules.
    if (!switchRegion(id)) return false;
    $r('matrixSupport').value = value;
    $r('matrixSupport').dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  function addRegion() {
    if (!canChange()) return;
    store();
    const layer = imageLayer(), source = selected().analysis;
    let number = layer.regions.length + 1;
    while (layer.regions.some(region => region.name === `层位 ${number}`)) number++;
    const name = `层位 ${number}`;
    const inputs = { ...source.inputs, ...DepositEvaluation.DEFAULTS, ...ProfileMethod.DEFAULTS, ...ProfileMethod.inheritDesign(source.inputs), layerId: name, sedimentType: 'unknown', matrixSupport: 'unknown', fieldAxes: '',
      layerBedding: 'unknown', layerContact: 'unknown', fieldNote: '', depthTop: '', depthBase: '', structureData: '' };
    const region = { id: newId(), name, color: colors[layer.regions.length % colors.length], session: { mode: 'roi' }, analysis: {
      scaleLength: source.scaleLength, scaleUnit: source.scaleUnit, scalePoints: clone(source.scalePoints || []), pxPerMm: source.pxPerMm,
      roi: [], roiClosed: false, ...(shared(layer) ? {} : {grains: []}), imbrications: [], inputs, reviewed: false, ...Research.invalidateFinalization()
    } };
    layer.regions.push(region); layer.activeRegionId = region.id; activateResearchLayer(layer); refresh();
    setStatus(shared(layer) ? `已新增“${name}”。整图 ${state.grains.length} 个已画轮廓继续共用；圈定并闭合此层即可分别分析，无需重新识别。` : `已新增“${name}”。沿边界点击并双击闭合区域；然后在该层识别砾石。`);
    showResearchStep(0);
  }
  function renameRegion(value) {
    if (!canChange()) return false;
    const name = String(value).trim();
    if (!name) { setStatus('层位名称不能为空。'); return false; }
    const region = selected(); region.name = name; $r('layerId').value = name;
    store(); updateResults(); redraw(); refresh();
    setStatus(`当前层位已命名为“${name}”。`); return true;
  }
  function deleteRegion() {
    if (!canChange()) return;
    const layer = imageLayer(), region = selected();
    if (layer.regions.length === 1) { setStatus('至少保留一个层位；可使用原有重置工具清除当前层内容。'); return; }
    if (!confirm(shared(layer) ? `删除“${region.name}”的区域与分析记录？整图已画砾石轮廓全部保留。` : `删除“${region.name}”及该层区域、砾石和分析记录？其他层位保持不变。`)) return;
    const index = layer.regions.indexOf(region);
    layer.regions.splice(index, 1); layer.activeRegionId = layer.regions[Math.min(index, layer.regions.length - 1)].id;
    activateResearchLayer(layer); refresh(); setStatus(`已删除层位“${region.name}”。`);
  }
  function copyContours() {
    if (shared()) { setStatus(`所有层已共用整图 ${state.grains.length} 个轮廓，无需复制或重新识别。`); return; }
    if (!canChange() || !ensureRecognitionUnlocked('复用已有砾石轮廓')) return;
    store();
    const layer = imageLayer(), current = selected(), existing = new Set(state.grains.map(g => JSON.stringify(g.points)));
    const ids = new Set(state.grains.map(g => g.id)), additions = [];
    for (const region of layer.regions) {
      if (region === current) continue;
      for (const grain of region.analysis.grains || []) {
        const key = JSON.stringify(grain.points);
        if (existing.has(key)) continue;
        existing.add(key);
        const id = ids.has(grain.id) ? newId() : grain.id; ids.add(id);
        additions.push(makeGrain(clone(grain.points), grain.source, id));
      }
    }
    if (!additions.length) { setStatus('其他层暂无可复用的新轮廓。'); return; }
    pushHistory('复用其他层砾石轮廓'); state.grains.push(...additions); redraw(); updateResults();
    setStatus(`已复制 ${additions.length} 个轮廓到当前层。按原方法裁切ROI、剔除边界及区外颗粒；其他层不受影响。`);
  }
  function setAnnotationMode(mode) {
    if (!['shared', 'independent'].includes(mode) || !canChange()) return false;
    const layer = imageLayer();
    if (layer.annotationMode === mode) return true;
    store();
    if (mode === 'shared') {
      delete layer.sharedGrains;
      initializeShared(layer, selected().analysis);
      for (const region of layer.regions) { region.analysis = metadata(region.analysis); region.session = {}; }
      layer.annotationMode = mode; invalidateShared(layer);
    } else {
      for (const region of layer.regions) { region.analysis = { ...region.analysis, ...clone(layer.sharedCalibration), grains: clone(layer.sharedGrains.map(rawGrain)) }; region.session = {}; }
      layer.annotationMode = mode;
    }
    activateResearchLayer(layer); refresh();
    setStatus(mode === 'shared' ? '本图所有层现共用已有砾石轮廓，只需分别圈定层区域。' : '已切换为旧版各层独立绘制模式，现有轮廓已保留到各层。');
    return true;
  }

  // ROI-only undo never copies or reconstructs the photograph's contour set.
  let roiHistory = false;
  const previousSnapshot = snapshotGeometry, previousPush = pushHistory, previousRestore = restoreSnapshot;
  snapshotGeometry = function () {
    if (!roiHistory || !shared()) return previousSnapshot();
    return { sharedRoiSnapshot: true, roi: clone(state.roi), roiClosed: state.roiClosed, draft: clone(state.draft),
      selectedId: state.selectedId, draftImbrication: clone(state.draftImbrication), selectedImbricationId: state.selectedImbricationId };
  };
  pushHistory = function (label) {
    const roiOnly = /闭合分析区域|圈定分析区域/.test(String(label));
    if (shared() && !roiOnly && /砾石|边界|识别|红线|重置|Cellpose|半自动|AI导入/i.test(String(label))) invalidateShared(imageLayer());
    roiHistory = roiOnly;
    try { return previousPush(label); } finally { roiHistory = false; }
  };
  restoreSnapshot = function (snapshot) {
    if (!shared() || !snapshot.sharedRoiSnapshot) return previousRestore(snapshot);
    const { sharedRoiSnapshot, ...geometry } = snapshot;
    Object.assign(state, clone(geometry));
    Object.assign(state, Research.invalidateFinalization());
    reviewedSignature = ''; confidence = null; researchCache = null;
    redraw(); updateResults();
  };

  function snapshot(region) {
    if (region !== selected()) return region.analysis || {};
    return { pxPerMm: state.pxPerMm, roi: state.roi, roiClosed: state.roiClosed, grains: state.grains,
      inputs: researchInputs(), recognitionFinalized: state.recognitionFinalized === true, manualOverride: state.manualOverride === true };
  }
  function analysisKey(a) {
    const i = a.inputs || {};
    return shared() ? JSON.stringify([imageLayer().sharedRevision, a.roi, a.roiClosed, canvas.width, canvas.height,
      imageLayer().sharedCalibration?.pxPerMm, i.sizeMetric, i.sizeMinimum, i.areaMinimum, i.topDirection, i.structureData, a.recognitionFinalized]) : a;
  }
  function analyze(region) {
    if (region === selected()) return { ...currentResearch(), analysis: snapshot(region) };
    const a = snapshot(region), key = analysisKey(a);
    const cached = calculations.get(region);
    // Geometry can be cached, but field observations must always come from the
    // current region record, not an older calculation's metadata snapshot.
    if (cached?.key === key) return { ...cached, analysis: a };
    let data = null, error = '';
    try {
      if (!a.roiClosed) throw Error('待圈定区域');
      const inputs = a.inputs || {};
      data = Research.analyze({ grains: shared() ? imageLayer().sharedGrains : (a.grains || []).map(g => makeGrain(g.points, g.source, g.id)), roi: a.roi,
        width: canvas.width, height: canvas.height, pxPerMm: shared() ? imageLayer().sharedCalibration.pxPerMm : a.pxPerMm, metric: inputs.sizeMetric || 'feret',
        minSize: 0, areaMin: Number(inputs.areaMinimum ?? 20), top: Number(inputs.topDirection ?? 270),
        structureData: inputs.structureData, imageIdentity: structureImageIdentity(), recognitionFinalized: a.recognitionFinalized === true });
    } catch (e) { error = e.message; }
    const result = { key, data, error, analysis: a }; calculations.set(region, result); return result;
  }
  function allRows() {
    return ensure(imageLayer()).map(region => {
      const { data: a, error, analysis: saved } = analyze(region), inputs = saved.inputs || {};
      const evidence = ProfileMethod.evidence(a||{},inputs,saved.recognitionFinalized===true);
      return { region, data: a, saved, error, evidence };
    });
  }
  function exportAll() {
    if (!state.image) return;
    store();
    const headers = ['原图','层位','区域ID','状态','统计粒径','数量下限mm','面积下限mm','ROI面积mm2','N','D10','D30','D50','D60','D84','D90','Dmax','Cu','Cc','SigmaPhi','砾石面积占比%','表观基质面积占比%（估计）','P100%','P200%','综合判识','依据','支撑方式','支撑方式代码','层理','层理代码','基质估计状态','基质估计口径','基质估计假设'];
    const rows = allRows().map(({ region, data: a, saved, error, evidence: e }) => [state.imageName, region.name, region.id,
      error || (saved.recognitionFinalized ? '识别已结束' : '未确认识别结束'), saved.inputs?.sizeMetric, 0, saved.inputs?.areaMinimum,
      a?.roiArea, a?.n, a?.d10, a?.d30, a?.d50, a?.d60, a?.d84, a?.d90, a?.dmax, a?.cu, a?.cc, a?.sigma,
      a ? a.gravelFraction * 100 : null, a?.matrixFraction == null ? null : a.matrixFraction * 100,
      a ? a.p100 * 100 : null, a ? a.p200 * 100 : null, e?.label,e?.basis,
      supportLabels[saved.inputs?.matrixSupport] || supportLabels.unknown, saved.inputs?.matrixSupport || 'unknown',
      e.bedding,a?.bedding?.code||'unknown',a?'estimated':null,Research.MATRIX_DEFINITION,Research.MATRIX_ASSUMPTION]);
    downloadCSV(`${baseName()}_全部层位.csv`, [headers, ...rows]);
  }
  const previousMake = makeProjectData, previousLoad = loadProjectData;
  makeProjectData = function () {
    store();
    for (const {region,data:a} of allRows()) Object.assign(region.analysis,apparentMatrixMetadata(a));
    const data = previousMake(); data.version = 6; data.regionSchemaVersion = 1; data.activeRegionId = state.activeRegionId;
    data.layers = data.layers.map(saved => {
      const layer = state.layers.find(l => l.id === saved.id);
      // Keep undo history during region switches, matching the original behavior
      // of omitting potentially huge history snapshots from project backups.
      const regions = layer.referenceOnly ? [] : ensure(layer).map(region => {
        const { history, ...session } = region.session || {};
        return clone({ ...region, analysis: shared(layer) ? metadata(region.analysis) : region.analysis, session });
      });
      if (layer.referenceOnly) return saved;
      if (shared(layer)) {
        data.version = 7; data.regionSchemaVersion = 2;
        return { ...saved, analysis: metadata(saved.analysis), annotationMode: 'shared',
          sharedGrains: layer.sharedGrains.map(rawGrain), sharedCalibration: clone(layer.sharedCalibration), sharedRevision: layer.sharedRevision,
          regions, activeRegionId: layer.activeRegionId };
      }
      return { ...saved, annotationMode: 'independent', regions, activeRegionId: layer.activeRegionId };
    });
    // v7 stores contours once per photograph. The loader below adapts legacy readers.
    if (shared()) data.grains = [];
    data.geometryInputVersion = 2; data.sizeCounting = 'all-valid-complete-no-lower-bound';
    return data;
  };
  loadProjectData = async function (data, label) {
    if (busy()) throw Error('请等待当前识别结束，再导入项目。');
    data=ProjectUpgrade.migrate(data,ProfileMethod);
    loading = true;
    importedLayers = new Map((data.layers || []).map(layer => [layer.id, layer]));
    const active = data.layers?.find(l => l.id === data.activeLayerId) || data.layers?.[0];
    importingLegacyGrains = { layerId: active?.id };
    try {
      const compatibility = { ...data, grains: active?.sharedGrains || data.grains,
        layers: data.layers?.map(l => l.annotationMode === 'shared' ? { ...l, analysis: { ...l.analysis, grains: l.sharedGrains || [] } } : l) };
      await previousLoad(compatibility, label);
      for (const layer of state.layers) {
        const saved = data.layers?.find(l => l.id === layer.id);
        if (!layer.regions?.length && Array.isArray(saved?.regions) && saved.regions.length) layer.activeRegionId = saved.activeRegionId;
        ensure(layer, layer.analysis);
      }
      const layer = imageLayer();
      if (layer) activateResearchLayer(layer);
    } finally { loading = false; importedLayers.clear(); importingLegacyGrains = null; }
    refresh();
    setStatus(shared() ? `项目已恢复：整图 ${state.grains.length} 个已画砾石轮廓完整保留。圈定多个命名层即可分别分析，无需重画或重新识别。` : '项目已恢复：每张照片的命名层位、区域、轮廓和独立分析状态已载入。');
  };
  const previousArchive = archiveCurrent;
  archiveCurrent = function () {
    const count = archives.length; previousArchive();
    if (archives.length > count) {
      const archived = archives.at(-1);
      archived.sourceRegionId = imageLayer()?.activeRegionId || null;
      if (shared()) { archived.analysis = metadata(archived.analysis); archived.sharedRevision = imageLayer().sharedRevision; }
    }
  };
  $r('archiveCurrent').onclick = () => archiveCurrent();
  $r('archiveList').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.textContent !== '载入快照复查') return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!canChange()) return;
    const rows = [...$r('archiveList').querySelectorAll('.archive-row')];
    const archived = archives[rows.indexOf(button.closest('.archive-row'))];
    const layer = state.layers.find(l => l.id === archived?.sourceLayerId);
    if (!layer) { setStatus('对应原始照片已移除；请先导入包含该照片的完整项目。'); return; }
    store(); ensure(layer);
    let region = layer.regions.find(r => r.id === archived.sourceRegionId);
    if (!region && !archived.sourceRegionId) region = layer.regions[0];
    if (!region) {
      region = { id: archived.sourceRegionId || newId(), name: archived.layer || '恢复的层位', color: colors[layer.regions.length % colors.length] };
      layer.regions.push(region);
    }
    region.analysis = shared(layer) ? metadata(archived.analysis) : clone(archived.analysis);
    if (shared(layer) && archived.sharedRevision !== layer.sharedRevision) {
      Object.assign(region.analysis, Research.invalidateFinalization()); region.analysis.reviewed = false;
    }
    region.analysis.inputs = { ...region.analysis.inputs, layerId: region.name }; region.session = {};
    layer.activeRegionId = region.id; activateResearchLayer(layer); showResearchStep(2); refresh();
    setStatus(`已恢复“${region.name}”归档快照。`);
  }, true);

  const previousDrawImages = drawVisibleImageLayers;
  drawVisibleImageLayers = function (exportMode = false) {
    previousDrawImages();
    const layer = imageLayer();
    if (!layer?.regions || exportMode || suppressContext || !$r('showRegionContext')?.checked) return;
    ctx.save();
    for (const region of layer.regions) {
      const active = region.id === layer.activeRegionId, a = active ? { roi: state.roi, roiClosed: state.roiClosed } : region.analysis;
      if (!a?.roi?.length) continue;
      if (active && !a.roiClosed) continue; // Open ROI labels are painted with the transient path.
      const color = region.color || colors[0];
      if (!active) {
        ctx.setLineDash([annotationSize(7), annotationSize(4)]);
        drawPolygon(a.roi, a.roiClosed ? hexToRgba(color, .035) : 'transparent', color, 1.5, a.roiClosed);
        ctx.setLineDash([]);
      }
      const point = { x: Math.min(...a.roi.map(p => p.x)) + annotationSize(70), y: Math.min(...a.roi.map(p => p.y)) + annotationSize(14) };
      drawLabel(point, `${region.name}${active ? '（当前）' : ''}`, color);
    }
    ctx.restore();
  };
  const previousReport = exportReport;
  exportReport = function () { suppressContext = true; try { return previousReport(); } finally { suppressContext = false; redraw(); } };
  // Original click listeners hold the function object from initialization.
  $r('exportReport').addEventListener('click', event => { event.stopImmediatePropagation(); exportReport(); }, true);
  const previousRenderLayers = renderLayerList;
  renderLayerList = function () { previousRenderLayers(); if (state.image) setImageImportInfo(`已导入 ${state.layers.length} 张图片图层。当前识别底图：${state.imageName}`); queueRefresh(); };
  const previousResults = updateResults;
  updateResults = function () { syncShared(); previousResults(); queueRefresh(); };

  function queueRefresh() {
    if (!uiFrame) uiFrame = requestAnimationFrame(() => { uiFrame = 0; refresh(); });
  }
  function beginRoi() {
    cancelAnimationFrame(uiFrame); uiFrame = 0;
    state.roiInputOriginal = null; state.roiRepair = null;
    researchCache = null; reviewedSignature = ''; confidence = null;
    $r('reviewComplete').checked = false; $r('reviewComplete').disabled = true;
    $r('ciResult').textContent = '区域圈画中，闭合后可计算采样区间。';
    $r('researchResult').innerHTML = '<div class="research-empty"><h2>当前层区域正在圈画</h2><p>双击或点击“闭合区域”完成，随后按原方法更新统计。</p></div>';
    for (const row of $r('regionOverview').querySelectorAll('tr')) {
      if (row.dataset.regionId !== state.activeRegionId) continue;
      const cells = row.querySelectorAll('td');
      if (cells[1]) cells[1].textContent = '圈画中';
      for (let i = 2; i < cells.length; i++) cells[i].textContent = '—';
    }
  }
  function refresh() {
    const layer = imageLayer();
    if (layer && !layer.referenceOnly) {
      ensure(layer, capture);
      state.activeRegionId = layer.activeRegionId;
      if (!inputR('layerId').trim()) $r('layerId').value = selected().name;
    }
    const regions = layer && !layer.referenceOnly ? ensure(layer) : [], current = selected(layer), disabled = !state.image || busy();
    for (const id of ['activeRegionSelect', 'regionSelect']) {
      const select = $r(id); select.replaceChildren();
      if (!regions.length) select.add(new Option('请先导入照片', ''));
      for (const region of regions) select.add(new Option(region.name, region.id));
      select.value = current?.id || ''; select.disabled = disabled;
    }
    for (const id of ['addRegion','quickAddRegion','renameRegion','deleteRegion','copyRegionContours']) $r(id).disabled = disabled;
    $r('deleteRegion').disabled ||= regions.length <= 1;
    $r('copyRegionContours').disabled ||= regions.length <= 1 || state.recognitionFinalized;
    $r('copyRegionContours').hidden = shared(layer);
    $r('annotationMode').value = layer?.annotationMode || 'shared'; $r('annotationMode').disabled = disabled;
    $r('sharedContoursHint').textContent = shared(layer) ? `整图已画 ${state.grains.length} 个砾石轮廓，各层自动共用。新增层只需圈边界、命名；切换层后按当前区域分析，无需重新识别。修改砾石轮廓会同步到本图所有层。` : '旧版模式：各层分别保存轮廓与标定。需要分析整图已有砾石时，可改用“整图砾石共用”。';
    $r('exportRegionSummary').disabled = !state.image;
    if (document.activeElement !== $r('regionName')) $r('regionName').value = current?.name || '';
    $r('regionName').disabled = disabled;
    $r('matrixSupport').disabled = disabled;
    $r('regionSupportName').textContent = current ? `当前层：${current.name}` : '请先导入剖面照片';
    const heading = document.querySelector('.result-heading h2');
    if (heading) heading.textContent = current ? `当前层位结果 · ${current.name}` : '当前层位结果';
    const list = $r('regionOverview'); list.replaceChildren();
    if (!regions.length) { list.textContent = '导入照片后可圈画多个命名层位。'; return; }
    for (const { region, data: a, saved, error } of allRows()) {
      const row = document.createElement('tr'); row.dataset.regionId = region.id; row.classList.toggle('selected-region', region === current);
      const label = document.createElement('button'); label.textContent = region.name; label.style.borderLeft = `4px solid ${region.color || colors[0]}`;
      label.onclick = () => switchRegion(region.id); label.disabled = disabled;
      const first = document.createElement('td'); first.appendChild(label);
      const support = document.createElement('select');
      support.className = 'region-support-select'; support.setAttribute('aria-label', `${region.name}的支撑方式`);
      support.title = '选择后切换到该层并独立记录；不修改其他层或砾石轮廓';
      for (const [value, text] of Object.entries(supportLabels)) support.add(new Option(text, value));
      support.value = saved.inputs?.matrixSupport || 'unknown'; support.disabled = disabled;
      support.onchange = () => { if (!setSupport(region.id, support.value)) refresh(); };
      first.appendChild(support); row.appendChild(first);
      const cells = [error || (saved.recognitionFinalized ? '已结束' : '未确认'), a ? String(a.n) : '—', formatR(a?.d90),
        a ? `${formatR(a.gravelFraction * 100)}%` : '—', a?.matrixFraction == null ? '—' : `${formatR(a.matrixFraction * 100)}%`];
      for (const text of cells) { const td = document.createElement('td'); td.textContent = text; row.appendChild(td); }
      list.appendChild(row);
    }
  }

  const section = createR('div', 'region-controls', `<p class="hint" id="sharedContoursHint"></p>
    <label for="regionSelect">当前层位</label><select id="regionSelect"></select>
    <div class="region-name-row"><input id="regionName" aria-label="层位名称" placeholder="输入层位名称"><button id="renameRegion">命名</button></div>
    <div class="toolbar"><button id="addRegion" class="primary">新增层位</button><button id="deleteRegion" class="warn">删除当前层</button></div>
    <button id="copyRegionContours" title="复制本图其他层已有轮廓，按当前ROI使用原统计方法重新分析">复用其他层已有轮廓</button>
    <details><summary>轮廓保存方式</summary><select id="annotationMode" aria-label="轮廓保存方式"><option value="shared">整图砾石共用（圈层分别分析）</option><option value="independent">旧版：各层独立绘制</option></select></details>
    <label class="check-label"><input id="showRegionContext" type="checkbox" checked>同时显示所有层的区域与名称</label>
    <p class="hint">区域允许相邻或重叠，各层独立分析；边界颗粒与区外颗粒沿用原剔除规则。</p>`);
  $r('sec-roi').querySelector('h2').after(section);
  const quick = createR('div', 'region-view-tools', '<label for="activeRegionSelect">层位</label><select id="activeRegionSelect"></select><button id="quickAddRegion">新增层</button>');
  document.querySelector('.topbar .view-tools').appendChild(quick);
  const supportPanel = createR('section', 'section region-support-panel', `<h2>逐层支撑方式标记</h2><p id="regionSupportName" class="region-support-name"></p><p class="hint">按砾石接触关系及野外记录人工选择，各层独立保存。</p>`);
  // Move (rather than clone) the canonical control, retaining all existing
  // score/export listeners and avoiding two contradictory current-layer values.
  const supportField = $r('matrixSupport').parentElement, oldSupportRow = supportField.parentElement;
  supportField.querySelector('label').textContent = '当前层支撑方式（人工记录）';
  supportPanel.appendChild(supportField); oldSupportRow.hidden = true;
  supportPanel.appendChild(createR('p', 'hint', '请通过“成果 → 备份完整项目 JSON”保存。此标记不替代识别结束确认，也不自动填写层理。'));
  const overview = createR('details', 'section region-overview', `<summary>本图各层位分析</summary><p class="hint">各层表观基质面积按ROI减去有效砾石轮廓并集实时估计；小面积阴影、孔洞、植物、工具及遮挡忽略不另扣。支撑方式仍独立人工记录。</p>
    <div class="table-wrap"><table><thead><tr><th>层名 / 支撑方式</th><th>状态</th><th>N</th><th>D90 / mm</th><th>砾石</th><th>表观基质（估计）</th></tr></thead><tbody id="regionOverview"></tbody></table></div><button id="exportRegionSummary">导出本图各层汇总 CSV</button>`);
  overview.open = true;
  document.querySelector('.results .result-heading').after(supportPanel, overview);
  const exportButton = createR('button', '', '导出本图各层位汇总 CSV'); exportButton.onclick = exportAll; $r('sec-export').appendChild(exportButton);
  for (const id of ['regionSelect','activeRegionSelect']) $r(id).onchange = event => { switchRegion(event.target.value); refresh(); };
  $r('addRegion').onclick = $r('quickAddRegion').onclick = addRegion;
  $r('renameRegion').onclick = () => renameRegion($r('regionName').value);
  $r('regionName').onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); renameRegion(event.target.value); } };
  $r('deleteRegion').onclick = deleteRegion; $r('copyRegionContours').onclick = copyContours;
  $r('annotationMode').onchange = event => setAnnotationMode(event.target.value);
  $r('showRegionContext').onchange = () => redraw(); $r('exportRegionSummary').onclick = exportAll;
  $r('layerId').addEventListener('input', () => { const region = selected(); if (region && inputR('layerId').trim()) region.name = inputR('layerId').trim(); queueRefresh(); });
  for (const id of researchIds) $r(id)?.addEventListener('input', queueRefresh);
  $r('matrixSupport').addEventListener('change', () => {
    if (loading || !state.image || !imageLayer() || busy()) return;
    reviewedSignature = ''; confidence = null;
    store(); refresh();
    setStatus(`已记录“${selected().name}”：${supportLabels[inputR('matrixSupport')] || supportLabels.unknown}。其他层和砾石轮廓不变；请备份完整项目 JSON 保存到磁盘。`);
  });
  window.DepositRegions = { add: addRegion, select: switchRegion, rename: renameRegion, remove: deleteRegion, copyContours,
    refresh, store, analyze, allRows, exportAll, beginRoi, setAnnotationMode, setSupport, current: () => selected(), list: () => ensure(imageLayer()) };
  refresh();
})();

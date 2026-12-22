/* Labelme-style immediate vertices and cursor preview, rendered in the viewport. */
(() => {
  const overlay = document.createElement('canvas');
  overlay.id = 'draftOverlay';
  overlay.setAttribute('aria-hidden', 'true');
  wrap.parentElement.appendChild(overlay);
  const context = overlay.getContext('2d');
  let pending = 0, cursor = null;
  const caches = new Map();

  function clear() {
    cancelAnimationFrame(pending);
    pending = 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, overlay.width, overlay.height);
  }
  function paths(points, radius, kind = 'grain') {
    let cache = caches.get(kind);
    const last = points.at(-1);
    if (!cache || cache.points !== points || cache.radius !== radius || points.length < cache.count ||
        (points.length === cache.count && cache.last !== last)) {
      cache = { points, radius, count: 0, line: new Path2D(), vertices: new Path2D(), last: null, minX: Infinity, minY: Infinity };
      caches.set(kind, cache);
    }
    // Append every sample. Frame scheduling limits painting, never point intake.
    for (let i = cache.count; i < points.length; i++) {
      const p = points[i];
      cache.minX = Math.min(cache.minX, p.x); cache.minY = Math.min(cache.minY, p.y);
      if (i === 0) cache.line.moveTo(p.x, p.y);
      else cache.line.lineTo(p.x, p.y);
      cache.vertices.moveTo(p.x + radius, p.y);
      cache.vertices.arc(p.x, p.y, radius, 0, Math.PI * 2);
    }
    cache.count = points.length;
    cache.last = last;
    return cache;
  }
  function render() {
    pending = 0;
    const width = wrap.clientWidth, height = wrap.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    const bufferWidth = Math.max(1, Math.ceil(width * dpr));
    const bufferHeight = Math.max(1, Math.ceil(height * dpr));
    if (overlay.width !== bufferWidth) overlay.width = bufferWidth;
    if (overlay.height !== bufferHeight) overlay.height = bufferHeight;
    overlay.style.width = `${width}px`;
    overlay.style.height = `${height}px`;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, overlay.width, overlay.height);
    if (!state.image || canvas.style.display === 'none') return;

    const imageRect = canvasImageRect();
    const viewRect = wrap.getBoundingClientRect();
    const sx = imageRect.width / canvas.width, sy = imageRect.height / canvas.height;
    const ox = imageRect.left - viewRect.left, oy = imageRect.top - viewRect.top;
    const visualScale = document.getElementById('annotationScaleMode').value === 'image' ? 1 : state.viewScale;
    const radius = getVertexSize() / visualScale;
    context.setTransform(dpr * sx, 0, 0, dpr * sy, dpr * ox, dpr * oy);
    context.save();
    context.beginPath(); context.rect(0, 0, canvas.width, canvas.height); context.clip();
    context.lineJoin = 'round'; context.lineCap = 'round';
    const canPreview = cursor && document.getElementById('panView').getAttribute('aria-pressed') !== 'true' && !canvas.classList.contains('pan-ready');
    if (!state.roiClosed && state.roi.length) {
      const roiPaths = paths(state.roi, radius, 'roi');
      context.lineWidth = getDraftLineWidth() * 1.5 / visualScale;
      context.strokeStyle = '#2563eb'; context.fillStyle = '#2563eb';
      context.stroke(roiPaths.line); context.fill(roiPaths.vertices);
      if (document.getElementById('showRegionContext')?.checked && window.DepositRegions) {
        const region = DepositRegions.current();
        if (region) {
          context.save();
          const size = getLabelSize() / visualScale, text = `${region.name}（当前）`;
          context.font = `bold ${size}px Microsoft YaHei, sans-serif`;
          context.textAlign = 'center'; context.textBaseline = 'middle';
          const width = context.measureText(text).width + 8 / visualScale, height = size + 6 / visualScale;
          const x = roiPaths.minX + 70 / visualScale, y = roiPaths.minY + 14 / visualScale;
          context.fillStyle = 'rgba(255,255,255,.86)'; context.fillRect(x - width / 2, y - height / 2, width, height);
          context.strokeStyle = region.color || '#2563eb'; context.lineWidth = 1 / visualScale;
          context.strokeRect(x - width / 2, y - height / 2, width, height);
          context.fillStyle = region.color || '#2563eb'; context.fillText(text, x, y);
          context.restore();
        }
      }
      if (state.mode === 'roi' && canPreview) {
        const last = state.roi.at(-1);
        context.beginPath(); context.moveTo(last.x, last.y); context.lineTo(cursor.x, cursor.y); context.stroke();
        context.beginPath(); context.arc(cursor.x, cursor.y, radius, 0, Math.PI * 2); context.fill();
      }
    } else caches.delete('roi');
    context.lineWidth = getDraftLineWidth() / visualScale;
    context.strokeStyle = '#0f172a'; context.fillStyle = '#0f172a';
    if (state.draft.length) {
      const draftPaths = paths(state.draft, radius);
      context.stroke(draftPaths.line);
      context.fill(draftPaths.vertices);
      if (state.mode === 'grain' && getManualDrawMode() === 'straight' && canPreview) {
        const last = state.draft.at(-1);
        context.beginPath(); context.moveTo(last.x, last.y); context.lineTo(cursor.x, cursor.y); context.stroke();
        context.beginPath(); context.arc(cursor.x, cursor.y, radius, 0, Math.PI * 2); context.fill();
      }
    } else caches.delete('grain');
    if (state.shapePreview.length) {
      const points = state.shapePreview;
      context.beginPath(); context.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) context.lineTo(points[i].x, points[i].y);
      context.closePath(); context.fillStyle = 'rgba(15,23,42,.08)'; context.fill(); context.stroke();
      context.fillStyle = '#0f172a';
      const size = Math.max(2, getVertexSize() * .75) / visualScale;
      for (let i = 0; i < points.length; i += 8) {
        context.beginPath(); context.arc(points[i].x, points[i].y, size, 0, Math.PI * 2); context.fill();
      }
    }
    context.restore();
  }
  function request() {
    if (!pending) pending = requestAnimationFrame(render);
  }
  draftSurface = { overlay, context, request, clear, render, track(point) { cursor = point; } };
  canvas.addEventListener('pointerleave', () => { cursor = null; request(); });
  wrap.addEventListener('scroll', () => { cursor = null; request(); }, { passive: true });
  wrap.addEventListener('pointerdown', () => { cursor = null; request(); }, true);
  document.getElementById('panView').addEventListener('click', request);
  window.addEventListener('keydown', evt => {
    if (evt.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
    if (evt.key === 'Enter' && !evt.ctrlKey && !evt.altKey && state.mode === 'grain' && state.draft.length >= 3) {
      evt.preventDefault(); closeGrain();
    }
    if (evt.code === 'Space') { cursor = null; request(); }
  });
  new ResizeObserver(request).observe(wrap.parentElement);
  // Remove any old draft pixels once, then leave the image/committed canvas alone.
  redraw();
})();

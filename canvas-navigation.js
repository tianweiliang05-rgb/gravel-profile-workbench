/* View navigation never changes image coordinates or annotation geometry. */
(() => {
  const button = document.getElementById('panView');
  const navigation = { enabled: false, space: false, drag: null, ignoreClick: false };
  const isTextInput = target => target instanceof Element && !!target.closest('input,textarea,select,[contenteditable="true"]');
  function updateCursor() {
    button.classList.toggle('active', navigation.enabled);
    button.setAttribute('aria-pressed', String(navigation.enabled));
    [wrap, canvas].forEach(element => {
      element.classList.toggle('pan-ready', navigation.enabled || navigation.space);
      element.classList.toggle('panning', !!navigation.drag);
    });
  }
  function finishPan(evt) {
    if (!navigation.drag || (evt && evt.pointerId !== navigation.drag.pointerId)) return;
    const pointerId = navigation.drag.pointerId;
    navigation.drag = null;
    if (wrap.hasPointerCapture(pointerId)) wrap.releasePointerCapture(pointerId);
    navigation.ignoreClick = true;
    // A primary-button click follows pointerup synchronously; middle clicks may not.
    setTimeout(() => { navigation.ignoreClick = false; }, 0);
    updateCursor();
  }
  button.addEventListener('click', () => {
    navigation.enabled = !navigation.enabled;
    updateCursor();
    setStatus(navigation.enabled ? '平移：按住鼠标拖动图片，可向上、下、左、右查看。再次点击“平移”恢复标注。' : modeMessage());
  });
  window.addEventListener('keydown', evt => {
    if (!state.image || evt.code !== 'Space' || isTextInput(evt.target)) return;
    if (evt.target.closest?.('button,a') && !wrap.matches(':hover')) return;
    evt.preventDefault();
    navigation.space = true;
    updateCursor();
  });
  window.addEventListener('keyup', evt => {
    if (evt.code !== 'Space') return;
    navigation.space = false;
    updateCursor();
  });
  window.addEventListener('blur', () => {
    navigation.space = false;
    finishPan();
    updateCursor();
  });
  wrap.addEventListener('pointerdown', evt => {
    if (!state.image || (evt.button !== 1 && !(evt.button === 0 && (navigation.enabled || navigation.space)))) return;
    evt.preventDefault();
    evt.stopImmediatePropagation();
    navigation.drag = { pointerId: evt.pointerId, x: evt.clientX, y: evt.clientY, left: wrap.scrollLeft, top: wrap.scrollTop };
    wrap.setPointerCapture(evt.pointerId);
    updateCursor();
  }, true);
  wrap.addEventListener('pointermove', evt => {
    const drag = navigation.drag;
    if (!drag || drag.pointerId !== evt.pointerId) return;
    evt.preventDefault();
    evt.stopImmediatePropagation();
    wrap.scrollLeft = drag.left - (evt.clientX - drag.x);
    wrap.scrollTop = drag.top - (evt.clientY - drag.y);
  }, true);
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => wrap.addEventListener(type, evt => {
    if (!navigation.drag || navigation.drag.pointerId !== evt.pointerId) return;
    evt.preventDefault();
    evt.stopImmediatePropagation();
    finishPan(evt);
  }, true));
  ['click', 'dblclick', 'auxclick'].forEach(type => wrap.addEventListener(type, evt => {
    if (!navigation.enabled && !navigation.space && !navigation.ignoreClick && evt.button !== 1) return;
    evt.preventDefault();
    evt.stopImmediatePropagation();
  }, true));
  wrap.addEventListener('wheel', evt => {
    if (!state.image || !(evt.ctrlKey || evt.metaKey)) return;
    evt.preventDefault();
    const delta = evt.deltaY * (evt.deltaMode === 1 ? 16 : evt.deltaMode === 2 ? wrap.clientHeight : 1);
    setCanvasScale(state.viewScale * Math.exp(-Math.max(-500, Math.min(500, delta)) * 0.002), null, evt);
  }, { passive: false });
  if (typeof ResizeObserver !== 'undefined') {
    let pending;
    new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        if (state.image && document.getElementById('zoomSelect').value === 'fit') fitCanvas();
      });
    }).observe(wrap.parentElement);
  }
  updateCursor();
})();

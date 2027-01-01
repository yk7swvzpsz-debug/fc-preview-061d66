/* Pull to refresh for the home-screen web app. Normal browsers do nothing. */
(function () {
  "use strict";
  var forced = false;
  try { forced = new URLSearchParams(location.search).get("ptr") === "1"; } catch (e) {}
  var media = window.matchMedia ? window.matchMedia("(display-mode: standalone)") : null;
  function enabled() {
    return forced || !!((media && media.matches) || navigator.standalone === true);
  }
  if (!enabled() || document.getElementById("ambrette-ptr-style")) return;

  var THRESHOLD = 70;
  var PASSIVE = { passive: true, capture: true };
  var ACTIVE = { passive: false, capture: true };
  var OPEN = [
    "#ambrette-splash:not(.ambrette-splash-leaving)",
    "#modal:not([hidden])", ".pc:not([hidden])", ".modal.open",
    "#order-modal:not([hidden])", "#req10-modal:not([hidden])",
    ".bag-drawer.open", ".bag-backdrop.open",
    ".flt-drawer.open", ".flt-backdrop.open",
    ".menu-drawer.open", ".menu-backdrop.open",
    "#sort-menu.open", ".brand-menu-wrap.open", "#brand-mega:not([hidden])",
    ".search-open", ".search-dim.is-visible",
    "dialog[open]", "[aria-haspopup][aria-expanded='true']"
  ].join(",");
  var INSIDE = [
    "#modal", ".pc", ".modal", "#bag-drawer", ".bag-drawer", "#flt-drawer",
    ".flt-drawer", "#menu-drawer", ".menu-drawer", "#lightbox",
    "#order-modal", "#req10-modal", "#sort-menu", "#brand-mega",
    "[role='dialog']", "input", "textarea", "select", "[contenteditable='true']"
  ].join(",");

  var style = document.createElement("style");
  style.id = "ambrette-ptr-style";
  style.textContent = [
    "#ambrette-ptr{position:fixed;top:env(safe-area-inset-top,0px);left:0;right:0;height:160px;overflow:hidden;pointer-events:none;z-index:4000;visibility:hidden;contain:layout style;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display',system-ui,sans-serif}",
    "#ambrette-ptr.is-showing{visibility:visible}",
    "#ambrette-ptr .ambrette-ptr-pill{position:absolute;top:8px;left:50%;display:flex;align-items:center;gap:7px;height:36px;padding:0 13px 0 10px;border:1px solid rgba(0,0,0,.10);border-radius:999px;background:#fff;color:#111;box-shadow:0 3px 14px rgba(0,0,0,.14);opacity:0;transform:translate3d(-50%,0,0);white-space:nowrap;font:500 13px/1 -apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display',system-ui,sans-serif;-webkit-user-select:none;user-select:none}",
    "body.dark #ambrette-ptr .ambrette-ptr-pill,html.dark #ambrette-ptr .ambrette-ptr-pill{background:#1c1c1e;color:#f5f5f7;border-color:rgba(255,255,255,.16);box-shadow:0 3px 14px rgba(0,0,0,.45)}",
    "#ambrette-ptr svg{display:block;width:18px;height:18px;flex:none}",
    "#ambrette-ptr .ambrette-ptr-spinner{display:none}",
    "#ambrette-ptr.is-refreshing .ambrette-ptr-arrow{display:none}",
    "#ambrette-ptr.is-refreshing .ambrette-ptr-spinner{display:block;animation:ambrette-ptr-spin .75s linear infinite}",
    "#ambrette-ptr.is-settling .ambrette-ptr-pill{transition:transform .22s ease-out,opacity .22s ease-out}",
    "@keyframes ambrette-ptr-spin{to{transform:rotate(360deg)}}",
    "@media(prefers-reduced-motion:reduce){#ambrette-ptr.is-settling .ambrette-ptr-pill{transition:none}#ambrette-ptr.is-refreshing .ambrette-ptr-spinner{animation-duration:1.5s}}"
  ].join("");

  var wrap = document.createElement("div");
  wrap.id = "ambrette-ptr";
  wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML = '<div class="ambrette-ptr-pill">' +
    '<svg class="ambrette-ptr-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg>' +
    '<svg class="ambrette-ptr-spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="8" opacity=".22"/><path d="M12 4a8 8 0 0 1 8 8"/></svg>' +
    '<span class="ambrette-ptr-label">Pull to refresh</span></div>';
  var pill = wrap.firstChild;
  var arrow = wrap.querySelector(".ambrette-ptr-arrow");
  var label = wrap.querySelector(".ambrette-ptr-label");
  document.head.appendChild(style);
  document.body.appendChild(wrap);

  var tracking = false, pulling = false, refreshing = false, moveAttached = false;
  var startX = 0, startY = 0, touchId = null, distance = 0;
  var frame = 0, settleTimer = 0, suppressUntil = 0;

  function atTop() {
    return (window.scrollY || window.pageYOffset || 0) <= 0 &&
      (document.documentElement.scrollTop || 0) <= 0 &&
      (document.body.scrollTop || 0) <= 0;
  }
  function zoomed() {
    return !!window.visualViewport && window.visualViewport.scale > 1.01;
  }
  function visible(el) {
    if (!el || el.hidden) return false;
    var s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || s.visibility === "collapse") return false;
    return el.getClientRects().length > 0 && parseFloat(s.opacity) !== 0;
  }
  function blocked() {
    var root = document.documentElement, body = document.body;
    if (!enabled()) return true;
    var lists = [root.classList, body.classList];
    for (var i = 0; i < lists.length; i++) {
      for (var j = 0; j < lists[i].length; j++) {
        if (/(^|-)open$/.test(lists[i][j])) return true;
      }
    }
    if (body.style.position === "fixed" || body.style.overflow === "hidden" || root.style.overflow === "hidden") return true;
    if (document.querySelector(OPEN)) return true;
    if (visible(document.getElementById("lightbox")) || visible(document.getElementById("addtohome-page"))) return true;
    var dialogs = document.querySelectorAll("[role='dialog'],[role='alertdialog'],[role='menu'],[role='listbox'],[aria-modal='true']");
    for (var k = 0; k < dialogs.length; k++) {
      if (dialogs[k].getAttribute("aria-hidden") !== "true" && visible(dialogs[k])) return true;
    }
    return false;
  }

  function attachMove() {
    if (!moveAttached) {
      window.addEventListener("touchmove", onMove, ACTIVE);
      moveAttached = true;
    }
  }
  function detachMove() {
    if (moveAttached) {
      window.removeEventListener("touchmove", onMove, ACTIVE);
      moveAttached = false;
    }
  }
  function render() {
    frame = 0;
    if (refreshing) return;
    var progress = Math.min(1, distance / THRESHOLD);
    wrap.className = "is-showing";
    pill.style.opacity = String(Math.min(1, distance / 22));
    pill.style.transform = "translate3d(-50%," + distance.toFixed(2) + "px,0)";
    arrow.style.transform = "rotate(" + Math.round(progress * 180) + "deg)";
    var text = distance >= THRESHOLD ? "Release to refresh" : "Pull to refresh";
    if (label.textContent !== text) label.textContent = text;
  }
  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(render);
  }
  function cancelFrame() {
    if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
  }
  function reset(immediate) {
    var wasPulling = pulling;
    tracking = false;
    pulling = false;
    touchId = null;
    distance = 0;
    detachMove();
    if (refreshing) return;
    cancelFrame();
    if (wasPulling && !immediate) {
      clearTimeout(settleTimer);
      wrap.className = "is-showing is-settling";
      pill.style.opacity = "0";
      pill.style.transform = "translate3d(-50%,0,0)";
      settleTimer = setTimeout(function () {
        if (!tracking && !refreshing) wrap.className = "";
      }, 230);
    } else if (wasPulling || immediate) {
      clearTimeout(settleTimer);
      wrap.className = "";
      pill.style.opacity = "0";
      pill.style.transform = "translate3d(-50%,0,0)";
    }
  }
  function resist(dy) {
    if (dy <= 0) return 0;
    // Follow the finger closely at first, then increase resistance.
    var max = 160;
    return max * (1 - Math.exp((-0.78 * dy) / max));
  }
  function currentTouch(list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].identifier === touchId) return list[i];
    }
    return null;
  }

  function onStart(e) {
    if (refreshing) return;
    if (e.touches.length !== 1) {
      if (tracking) reset(true);
      return;
    }
    if (tracking) reset(true);
    if (!atTop() || zoomed() || blocked()) return;
    var params = location.search;
    if (/[?&]checkout=success(?:&|$)/.test(params)) return;
    var el = e.target;
    if (el && el.nodeType !== 1) el = el.parentElement;
    if (el && el.closest(INSIDE)) return;
    for (var p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      var s = getComputedStyle(p);
      if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return;
    }
    var selection = window.getSelection && window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString()) return;
    clearTimeout(settleTimer);
    wrap.className = "";
    var t = e.touches[0];
    tracking = true;
    pulling = false;
    touchId = t.identifier;
    startX = t.clientX;
    startY = t.clientY;
    distance = 0;
    attachMove();
  }

  function onMove(e) {
    if (!tracking || refreshing) return;
    if (e.touches.length !== 1) { reset(); return; }
    var t = currentTouch(e.touches);
    if (!t) return;
    var dx = t.clientX - startX;
    var dy = t.clientY - startY;
    var ax = Math.abs(dx);

    if (!atTop() || zoomed() || (pulling && blocked())) { reset(); return; }

    if (!pulling) {
      if (dy < -6 || (ax > 8 && ax >= Math.abs(dy))) { reset(); return; }
      if (dy <= 0 || dy <= ax * 1.2) return;
      if (blocked()) { reset(); return; }
      // Stop native overscroll from the first downward movement.
      if (e.cancelable) e.preventDefault();
      if (dy < 6) return;
      pulling = true;
    } else {
      if (ax > 24 && ax > Math.max(dy, 0) * 1.2) { reset(); return; }
      if (e.cancelable && dy >= 0) e.preventDefault();
    }
    distance = resist(dy);
    if (distance > 0) schedule();
    else {
      cancelFrame();
      pill.style.opacity = "0";
      pill.style.transform = "translate3d(-50%,0,0)";
    }
  }

  function onEnd(e) {
    if (!tracking || refreshing) return;
    var t = currentTouch(e.changedTouches);
    if (!t) return;
    var shouldRefresh = pulling && distance >= THRESHOLD && atTop() && !zoomed() && !blocked();
    if (resist(t.clientY - startY) < THRESHOLD) shouldRefresh = false;
    if (!shouldRefresh) { reset(); return; }
    tracking = false;
    pulling = false;
    detachMove();
    refreshing = true;
    suppressUntil = Date.now() + 700;
    cancelFrame();
    clearTimeout(settleTimer);
    wrap.className = "is-showing is-refreshing";
    wrap.setAttribute("data-refreshing", "true");
    pill.style.opacity = "1";
    pill.style.transform = "translate3d(-50%," + Math.min(distance, THRESHOLD) + "px,0)";
    label.textContent = "Refreshing";
    // Allow the refreshing state to paint; keep the URL and existing tab restoration.
    setTimeout(function () { location.reload(); }, 120);
  }
  function onCancel() {
    if (tracking && !refreshing) reset();
  }

  window.addEventListener("touchstart", onStart, PASSIVE);
  window.addEventListener("touchend", onEnd, PASSIVE);
  window.addEventListener("touchcancel", onCancel, PASSIVE);
  window.addEventListener("click", function (e) {
    if (Date.now() < suppressUntil) {
      suppressUntil = 0;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    refreshing = false;
    wrap.removeAttribute("data-refreshing");
    reset(true);
  });
})();

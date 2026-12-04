/* ATLABO Visit us page. Everything here answers the visitor's pointer or scroll:
   - the intro photo is dark, and the pointer lights it like a candle,
   - "Your first Sunday" brightens from before dawn to late morning as the section scrolls
     (wide screens; phones see the four steps as a list),
   - "Copy the address" puts the address on the clipboard. */
(function () {
  "use strict";
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  // The site animates the same on every computer, the way Rocky Creek's site does. To follow the
  // visitor's "reduce motion" setting again, set this back to window.matchMedia("(prefers-reduced-motion: reduce)").matches
  var reduce = false;
  var wide = window.matchMedia("(min-width: 1000px)");

  /* ---------- the candle ---------- */
  var hero = $("[data-lantern]");
  if (hero) {
    var lx = 68, ly = 42, tx = lx, ty = ly, raf = 0;
    var step = function () {
      lx += (tx - lx) * 0.12; ly += (ty - ly) * 0.12;
      hero.style.setProperty("--lx", lx.toFixed(2) + "%");
      hero.style.setProperty("--ly", ly.toFixed(2) + "%");
      raf = Math.abs(tx - lx) + Math.abs(ty - ly) > 0.05 ? requestAnimationFrame(step) : 0;
    };
    hero.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = hero.getBoundingClientRect();
      tx = clamp((e.clientX - r.left) / r.width * 100, 0, 100);
      ty = clamp((e.clientY - r.top) / r.height * 100, 0, 100);
      if (reduce) { lx = tx; ly = ty; hero.style.setProperty("--lx", lx + "%"); hero.style.setProperty("--ly", ly + "%"); return; }
      if (!raf) raf = requestAnimationFrame(step);
    });
    // the light opens once the page has loaded
    var light = function () { hero.classList.add("is-lit"); };
    if (document.readyState === "complete") setTimeout(light, 200); else window.addEventListener("load", function () { setTimeout(light, 200); });
  }

  /* ---------- a Sunday morning ---------- */
  var day = $("[data-day]");
  if (day) {
    var steps = $$("[data-day-steps] > li", day), pics = $$("[data-day-pics] img", day);
    var n = steps.length, current = 0;
    var set = function (i) {
      if (i === current) return;
      current = i;
      steps.forEach(function (li, k) { li.classList.toggle("is-on", k === i); });
      pics.forEach(function (im, k) { im.classList.toggle("is-on", k === i); });
    };
    var size = function () {
      var pin = wide.matches && !reduce;
      day.classList.toggle("is-pinned", pin);
      day.style.height = pin ? (n * 85 + 100) + "vh" : "";
      if (!pin) { day.style.setProperty("--k", "0"); day.classList.remove("is-light"); steps.forEach(function (li) { li.classList.add("is-on"); }); }
      else { steps.forEach(function (li, k) { li.classList.toggle("is-on", k === current); }); }
    };
    var queued = false;
    var frame = function () {
      queued = false;
      if (!day.classList.contains("is-pinned")) return;
      var r = day.getBoundingClientRect();
      var p = clamp(-r.top / Math.max(1, r.height - window.innerHeight), 0, 1);
      // the light comes up through the middle of the morning
      var k = clamp((p - 0.43) / 0.14, 0, 1); k = k * k * (3 - 2 * k);
      day.style.setProperty("--p", p.toFixed(4));
      day.style.setProperty("--k", k.toFixed(4));
      day.classList.toggle("is-light", k > 0.5);
      set(Math.min(n - 1, Math.floor(p * n)));
    };
    var request = function () { if (!queued) { queued = true; requestAnimationFrame(frame); } };
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", function () { size(); request(); });
    if (wide.addEventListener) wide.addEventListener("change", function () { size(); request(); });
    size();
    frame();
  }

  /* ---------- copy the address ---------- */
  $$("[data-copy]").forEach(function (btn) {
    var label = $("[data-copy-label]", btn), text = label ? label.textContent : "";
    btn.addEventListener("click", function () {
      var done = function (ok) {
        if (label) label.textContent = ok ? "Copied" : btn.getAttribute("data-copy");
        clearTimeout(btn._t);
        btn._t = setTimeout(function () { if (label) label.textContent = text; }, 2200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(btn.getAttribute("data-copy")).then(function () { done(true); }, function () { done(false); });
      else done(false);
    });
  });
})();

/* ATLABO About page. Everything here moves only with the visitor's scroll, pointer or taps:
   - the cathedral photo grows from a framed picture to the full screen,
   - the story's years slide sideways while the section is pinned (wide screens),
   - two copies of ተዋሕዶ ("made one") come together into one word,
   - the five pillars open one at a time,
   - the mission picture follows the line being read. */
(function () {
  "use strict";
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  // The site animates the same on every computer, the way Rocky Creek's site does. To follow the
  // visitor's "reduce motion" setting again, set this back to window.matchMedia("(prefers-reduced-motion: reduce)").matches
  var reduce = false;
  var wide = window.matchMedia("(min-width: 900px)");
  var CAL = window.ATLABO_CAL;

  // "Today" in the story, in the Ethiopian calendar
  var ey = $("[data-eth-year]");
  if (ey && CAL) ey.textContent = CAL.geez(CAL.toEthiopic(CAL.today()).year) + " ዓ.ም.";

  var grow = $("[data-grow]");
  var story = $("[data-hscroll]");
  var track = $("[data-hs-track]");
  var bar = $("[data-hs-bar]");
  var merge = $("[data-merge]");

  function sizeStory() {
    if (!story || !track) return;
    var pin = !reduce && wide.matches;
    story.classList.toggle("is-pinned", pin);
    if (!pin) { story.style.height = ""; track.style.transform = ""; return; }
    story._dist = Math.max(0, track.scrollWidth - track.parentNode.clientWidth);
    story.style.height = (window.innerHeight + story._dist) + "px";
  }

  var queued = false;
  function frame() {
    queued = false;
    var vh = window.innerHeight;
    if (grow) {
      var g = grow.getBoundingClientRect();
      var p = reduce ? 1 : clamp(-g.top / Math.max(1, g.height - vh), 0, 1);
      grow.style.setProperty("--p", p.toFixed(4));
    }
    if (story && story.classList.contains("is-pinned")) {
      var s = story.getBoundingClientRect();
      var q = clamp(-s.top / Math.max(1, story._dist), 0, 1);
      track.style.transform = "translate3d(" + (-q * story._dist).toFixed(1) + "px,0,0)";
      if (bar) bar.style.setProperty("--hp", q.toFixed(4));
    }
    if (merge) {
      var m = merge.getBoundingClientRect();
      var k = reduce ? 1 : clamp((vh - m.top) / (vh * 0.85), 0, 1);
      merge.style.setProperty("--m", (1 - Math.pow(1 - k, 2)).toFixed(4));
    }
  }
  var request = function () { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("resize", function () { sizeStory(); request(); });
  if (wide.addEventListener) wide.addEventListener("change", function () { sizeStory(); request(); });
  window.addEventListener("load", function () { sizeStory(); request(); });
  sizeStory();
  frame();

  /* ---------- the five pillars: one open at a time ---------- */
  var pillars = $$(".ab-pillar");
  var openPillar = function (el) {
    pillars.forEach(function (p) {
      var on = p === el && !p.classList.contains("is-open");
      p.classList.toggle("is-open", on);
      $("button", p).setAttribute("aria-expanded", String(on));
    });
  };
  pillars.forEach(function (p, i) {
    var btn = $("button", p), body = $(".ab-pillar__body", p);
    body.id = "pillar-" + (i + 1);
    btn.setAttribute("aria-controls", body.id);
    if (btn.getAttribute("aria-expanded") === "true") p.classList.add("is-open");
    btn.addEventListener("click", function () { openPillar(p); });
  });

  /* ---------- mission: the picture follows the line being read ---------- */
  var items = $$("[data-mission] > li");
  var pics = $$("[data-mission-stack] img");
  var setMission = function (i) {
    items.forEach(function (li, k) { li.classList.toggle("is-on", k === i); });
    pics.forEach(function (img, k) { img.classList.toggle("is-on", k === i); });
  };
  if (items.length && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) setMission(items.indexOf(e.target)); });
    }, { rootMargin: "-46% 0px -46% 0px" });
    items.forEach(function (li) { io.observe(li); });
  }
  items.forEach(function (li, i) {
    li.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") setMission(i); });
  });
})();

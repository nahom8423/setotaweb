/* ==========================================================================
   ATLABO — site behaviour
   Header, menu, reveals, scroll scenes (hero parallax, photo scatter,
   footer wordmark), hover photos, drifting photo reel, tabs, lite YouTube,
   and the live liturgical widgets. No dependencies.
   ========================================================================== */
(function () {
  "use strict";

  window.__atlabo = true;
  var root = document.documentElement;
  root.classList.add("js");
  // The site animates the same on every computer, the way Rocky Creek's site does. To follow the
  // visitor's "reduce motion" setting again, set this back to window.matchMedia("(prefers-reduced-motion: reduce)").matches
  var reduce = false;
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var base = root.getAttribute("data-base") || "";
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var vh = window.innerHeight, vw = window.innerWidth;
  // Phones and tablets: the scroll effects below run as CSS scroll-linked animations (see "Scroll scenes on
  // touch screens" in atlabo.css). Safari on iPhone moves those with the finger, off the main thread, where
  // the JavaScript versions could only update 60 times a second and lagged a little behind the page.
  // Mouse and trackpad computers keep the JavaScript versions, which also smooth the movement out.
  var sda = !finePointer && !!(window.CSS && CSS.supports && CSS.supports("animation-timeline: view()") && CSS.supports("view-timeline-name: --a"));
  if (sda) root.classList.add("sda");

  /* ---------- Header: transparent over the hero, hides on scroll down ---------- */
  var header = $(".site-header");
  var heroEl = $("[data-hero]");
  var menuEl = $("#menu");
  var lastY = window.scrollY;
  // Phones and small tablets: the header is see-through over the photo at the very top and turns solid white as
  // soon as the page moves, with no dark glass in between (that colour swap is what flashed at the top)
  var solidHeader = window.matchMedia("(max-width: 999px)");
  function updateHeader() {
    if (!header) return;
    var y = window.scrollY;
    if (heroEl && solidHeader.matches) {
      header.classList.toggle("is-over", y <= 24);
      header.classList.remove("is-tinted");
    } else if (heroEl) {
      var over = y < heroEl.offsetHeight - header.offsetHeight - 8;
      header.classList.toggle("is-over", over);
      // Once the page moves under a transparent header, give it a dark glass
      // so the nav never sits on top of the page's own text.
      header.classList.toggle("is-tinted", over && y > 24);
    }
    var delta = y - lastY;
    var menuOpen = menuEl && menuEl.classList.contains("is-open");
    if (!menuOpen) {
      if (y < 140) header.classList.remove("is-hidden");
      else if (delta > 6) header.classList.add("is-hidden");
      else if (delta < -6) header.classList.remove("is-hidden");
    }
    lastY = y;
  }
  if (header) {
    header.addEventListener("focusin", function () { header.classList.remove("is-hidden"); });
    updateHeader();
    if (solidHeader.addEventListener) solidHeader.addEventListener("change", updateHeader);
  }

  /* ---------- Menu overlay ---------- */
  var openBtn = $("[data-menu-open]");
  var closeBtn = $("[data-menu-close]");
  var inertTargets = function () { return $$("main, .site-footer, .site-header"); };
  var scrim = $("[data-menu-scrim]");
  // Pin the panel so its close button sits exactly over the menu button it grows out of.
  function placeMenu() {
    var r = openBtn.getBoundingClientRect();
    var pad = 8;
    menuEl.style.setProperty("--mt", Math.max(6, r.top - pad).toFixed(1) + "px");
    menuEl.style.setProperty("--mr", Math.max(6, window.innerWidth - r.right - pad).toFixed(1) + "px");
  }
  function openMenu() {
    if (!menuEl) return;
    header && header.classList.remove("is-hidden");
    placeMenu();
    void menuEl.offsetWidth;
    menuEl.classList.add("is-open");
    scrim && scrim.classList.add("is-open");
    menuEl.removeAttribute("aria-hidden");
    menuEl.removeAttribute("inert");
    openBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("is-locked");
    inertTargets().forEach(function (el) { el.setAttribute("inert", ""); });
    setTimeout(function () { closeBtn && closeBtn.focus(); }, 60);
  }
  function closeMenu(restoreFocus) {
    if (!menuEl || !menuEl.classList.contains("is-open")) return;
    menuEl.classList.remove("is-open");
    scrim && scrim.classList.remove("is-open");
    menuEl.setAttribute("aria-hidden", "true");
    menuEl.setAttribute("inert", "");
    openBtn.setAttribute("aria-expanded", "false");
    document.body.classList.remove("is-locked");
    inertTargets().forEach(function (el) { el.removeAttribute("inert"); });
    if (restoreFocus !== false) openBtn.focus();
  }
  if (menuEl && openBtn) {
    menuEl.setAttribute("inert", "");
    openBtn.addEventListener("click", openMenu);
    closeBtn && closeBtn.addEventListener("click", function () { closeMenu(); });
    scrim && scrim.addEventListener("click", function () { closeMenu(); });
    window.addEventListener("resize", function () { if (menuEl.classList.contains("is-open")) placeMenu(); });
    $$("a", menuEl).forEach(function (a) { a.addEventListener("click", function () { closeMenu(false); }); });
    document.addEventListener("keydown", function (e) {
      if (!menuEl.classList.contains("is-open")) return;
      if (e.key === "Escape") { e.preventDefault(); closeMenu(); }
      if (e.key === "Tab") {
        var f = $$("a[href], button:not([disabled])", menuEl);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
  }

  /* ---------- Word split for headlines ---------- */
  function splitWords(el) {
    var count = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(" ")); return; }
            var outer = document.createElement("span");
            outer.className = "split-word";
            var inner = document.createElement("span");
            inner.textContent = part;
            outer.style.setProperty("--wi", count++);
            outer.appendChild(inner);
            frag.appendChild(outer);
          });
          n.parentNode.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== "BR") {
          walk(n);
        }
      });
    })(el);
  }
  $$("[data-split]").forEach(splitWords);

  /* ---------- Reveal on enter ---------- */
  $$("[data-stagger]").forEach(function (group) {
    var step = parseFloat(group.getAttribute("data-stagger")) || 0.08;
    var start = parseFloat(group.getAttribute("data-stagger-start")) || 0;
    Array.prototype.slice.call(group.children).forEach(function (child, i) {
      if (!child.hasAttribute("data-reveal")) child.setAttribute("data-reveal", "");
      child.style.setProperty("--d", (start + i * step).toFixed(2) + "s");
    });
  });
  var revealables = $$("[data-reveal], [data-reveal-img], [data-split]");
  // with reduced motion the reveals still run; the CSS makes them fades in place
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -10% 0px", threshold: 0.06 });
    revealables.forEach(function (el) { io.observe(el); });
  } else {
    revealables.forEach(function (el) { el.classList.add("is-in"); });
  }
  // Pages that build content in the browser (the blog) hand their new elements to this
  window.ATLABO_reveal = function (els) {
    Array.prototype.forEach.call(els, function (el) { if (io) io.observe(el); else el.classList.add("is-in"); });
  };

  /* ---------- Scroll scenes (one rAF loop, smoothed where it helps) ---------- */
  var scenes = [];
  var running = false;
  function tick() {
    var active = false;
    for (var i = 0; i < scenes.length; i++) if (scenes[i]() === true) active = true;
    if (active) requestAnimationFrame(tick); else running = false;
  }
  function kick() { if (!running) { running = true; requestAnimationFrame(tick); } }

  // Hero: photo drifts slower than the page, copy lifts and fades.
  if (heroEl && !reduce) {
    var heroMedia = $(".hero__media, .pbanner__media", heroEl);
    var heroCopy = $(".hero__content, .pbanner .container", heroEl);
    if (sda) {
      // CSS moves the photo and the copy; how far the copy drifts depends on the hero's height
      var heroSize = function () {
        heroEl.style.setProperty("--hero-drift", (heroEl.offsetHeight * (window.innerWidth < 760 ? 0.04 : 0.14)).toFixed(1) + "px");
      };
      heroSize();
      window.addEventListener("resize", heroSize);
      heroMedia = heroCopy = null;
    }
    scenes.push(function () {
      var h = heroEl.offsetHeight;
      var y = clamp(window.scrollY, 0, h);
      // the home hero tucks into a rounded frame (see .hero clip-path)
      heroEl.style.setProperty("--hs", clamp(y / (h * 0.9), 0, 1).toFixed(4));
      if (heroMedia) heroMedia.style.transform = "translate3d(0," + (y * 0.32).toFixed(1) + "px,0)";
      if (heroCopy) {
        // less drift on phones, where the buttons sit just above the info bar
        heroCopy.style.transform = "translate3d(0," + (y * (window.innerWidth < 760 ? 0.04 : 0.14)).toFixed(1) + "px,0)";
        heroCopy.style.opacity = clamp(1 - y / (h * 0.75), 0, 1).toFixed(3);
      }
      return false;
    });
  }

  // Sticky photo scatter, after the "home sticky" scene on rockycreek.church: as the
  // section scrolls up, the photo cluster grows out of the top-centre and each photo
  // travels out to its place. The copy rises in on its own clock once it is in view.
  $$("[data-scatter]").forEach(function (section) {
    var cluster = $(".scatter__photos", section);
    var copy = $(".scatter__copy", section);
    var photos = $$(".scatter__photo", section);
    if (copy) {
      if ("IntersectionObserver" in window && !reduce) {
        new IntersectionObserver(function (entries) {
          entries.forEach(function (en) { copy.classList.toggle("is-in", en.isIntersecting); });
        }, { rootMargin: "0px 0px -25% 0px" }).observe(section);
      } else copy.classList.add("is-in");
    }
    if (reduce || !cluster || !photos.length) return;
    // data-from="x,y": where the photo starts, x in vw and y in % of its own height
    var from = photos.map(function (ph) {
      var a = (ph.getAttribute("data-from") || "0,0").split(",");
      return { x: parseFloat(a[0]) || 0, y: parseFloat(a[1]) || 0 };
    });
    if (sda) {
      photos.forEach(function (ph, i) { ph.style.setProperty("--fx", from[i].x); ph.style.setProperty("--fy", from[i].y); });
      return;
    }
    var smooth = function (t) { return t * t * (3 - 2 * t); };
    var cur = 0;
    scenes.push(function () {
      var r = section.getBoundingClientRect();
      var h = window.innerHeight;
      // 0 when the section's top is 3/4 down the screen, 1 just after it pins
      var target = clamp((h * 0.75 - r.top) / (h * 0.81), 0, 1);
      cur = lerp(cur, target, 0.085);
      if (Math.abs(cur - target) < 0.0004) cur = target;
      var t = smooth(cur), k = 1 - t;
      cluster.style.opacity = t.toFixed(3);
      cluster.style.transform = "translate3d(0," + (-45 * k).toFixed(2) + "%,0) scale(" + t.toFixed(4) + ")";
      for (var i = 0; i < photos.length; i++) {
        photos[i].style.transform = "translate3d(" + (from[i].x * k).toFixed(2) + "vw," + (from[i].y * k).toFixed(2) + "%,0)";
      }
      return cur !== target;
    });
  });

  // Generic parallax: data-parallax="0.12" moves the element against the scroll.
  $$("[data-parallax]").forEach(function (el) {
    if (reduce) return;
    var f = parseFloat(el.getAttribute("data-parallax")) || 0.1;
    if (sda) {
      // CSS slides it from -reach to +reach while its frame crosses the screen
      el.parentElement.classList.add("sda-px");
      var reach = function () { el.style.setProperty("--px-reach", (f * (window.innerHeight + el.parentElement.offsetHeight) / 2).toFixed(1) + "px"); };
      reach();
      window.addEventListener("resize", reach);
      return;
    }
    scenes.push(function () {
      var r = el.parentElement.getBoundingClientRect();
      if (r.bottom < -200 || r.top > window.innerHeight + 200) return false;
      var off = (r.top + r.height / 2 - window.innerHeight / 2) * -f;
      el.style.transform = "translate3d(0," + off.toFixed(1) + "px,0)";
      return false;
    });
  });

  // Footer wordmark rises into place as the page ends.
  var wm = $(".wordmark__inner");
  if (wm && !reduce && !sda) {
    var wmTarget = 0, wmCur = 60;
    scenes.push(function () {
      var r = wm.parentElement.getBoundingClientRect();
      var p = clamp((window.innerHeight - r.top) / (r.height + 120), 0, 1);
      wmTarget = (1 - easeOut(p)) * 60;
      wmCur = lerp(wmCur, wmTarget, 0.12);
      if (Math.abs(wmCur - wmTarget) < 0.05) wmCur = wmTarget;
      wm.style.setProperty("--wm-y", wmCur.toFixed(2) + "%");
      return wmCur !== wmTarget;
    });
  }

  window.addEventListener("scroll", function () { updateHeader(); kick(); }, { passive: true });
  window.addEventListener("resize", function () { vh = window.innerHeight; vw = window.innerWidth; kick(); });
  kick();

  /* ---------- Lists with a photo that follows the cursor (service times) ---------- */
  $$("[data-tlist]").forEach(function (list) {
    if (reduce || !finePointer) return;
    var wide = window.matchMedia("(min-width: 1000px)");
    var rows = $$("[data-img]", list);
    if (!rows.length) return;
    var fl = document.createElement("div");
    fl.className = "tfloat";
    fl.setAttribute("aria-hidden", "true");
    var img = document.createElement("img");
    img.alt = ""; img.decoding = "async";
    fl.appendChild(img);
    document.body.appendChild(fl);
    var x = 0, y = 0, tx = 0, ty = 0, cx = 0, minX = 0, on = false, raf = 0, src = "", warmed = false;
    // keep the photo clear of the big time the visitor is reading: it rides in the space beside it
    function aim(clientX) { cx = clientX; tx = clamp(cx + 28, minX, window.innerWidth - fl.offsetWidth - 16); }
    function loop() {
      x = lerp(x, tx, 0.15); y = lerp(y, ty, 0.15);
      var tilt = clamp((tx - x) * 0.04, -7, 7);
      fl.style.transform = "translate3d(" + x.toFixed(1) + "px," + (y - fl.offsetHeight * 0.55).toFixed(1) + "px,0) rotate(" + tilt.toFixed(2) + "deg)";
      raf = (on || Math.abs(tx - x) > 0.4 || Math.abs(ty - y) > 0.4) ? requestAnimationFrame(loop) : 0;
    }
    function hide() { on = false; fl.classList.remove("is-on"); }
    list.addEventListener("pointermove", function (e) { aim(e.clientX); ty = e.clientY; if (on && !raf) raf = requestAnimationFrame(loop); });
    rows.forEach(function (row) {
      row.addEventListener("pointerenter", function (e) {
        if (!wide.matches || e.pointerType !== "mouse") return;
        if (!warmed) { warmed = true; rows.forEach(function (r) { new Image().src = r.getAttribute("data-img"); }); }
        var next = row.getAttribute("data-img");
        if (next !== src) { img.src = next; src = next; }
        var t = $(".tlist__time", row);
        minX = t ? t.getBoundingClientRect().right + 32 : 0;
        aim(e.clientX); ty = e.clientY;
        if (!on) { x = tx; y = ty; }
        on = true;
        fl.classList.add("is-on");
        if (!raf) raf = requestAnimationFrame(loop);
      });
    });
    list.addEventListener("pointerleave", hide);
    window.addEventListener("scroll", function () { if (on) hide(); }, { passive: true });
  });

  /* ---------- Drifting, draggable photo reel ---------- */
  $$("[data-reel]").forEach(function (reel) {
    var track = $(".reel__track", reel);
    var originals = Array.prototype.slice.call(track.children);
    if (!originals.length) return;
    originals.forEach(function (n) { var c = n.cloneNode(true); c.setAttribute("aria-hidden", "true"); $$("a,button", c).forEach(function (a) { a.tabIndex = -1; }); track.appendChild(c); });
    originals.forEach(function (n) { var c = n.cloneNode(true); c.setAttribute("aria-hidden", "true"); $$("a,button", c).forEach(function (a) { a.tabIndex = -1; }); track.appendChild(c); });
    var setW = 0;
    function measure() { setW = track.scrollWidth / 3; }
    measure();
    window.addEventListener("resize", measure);
    $$("img", track).forEach(function (img) { if (!img.complete) img.addEventListener("load", measure, { once: true }); });

    var speed = reduce ? 0 : parseFloat(reel.getAttribute("data-speed")) || 34; // px per second
    var x = -setW, v = 0, hover = 1, hoverTarget = 1, dragging = false, visible = true, last = 0;
    var px = 0, pt = 0, movedPx = 0;
    function wrap() { if (setW > 0) { while (x > 0) x -= setW; while (x < -setW * 2) x += setW; } }
    function frame(now) {
      var dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      hover = lerp(hover, hoverTarget, 0.08);
      if (!dragging) {
        x -= speed * hover * dt;
        x += v * dt;
        v *= Math.pow(0.0025, dt);
        if (Math.abs(v) < 2) v = 0;
      }
      wrap();
      track.style.transform = "translate3d(" + x.toFixed(2) + "px,0,0)";
      if (visible) requestAnimationFrame(frame); else last = 0;
    }
    requestAnimationFrame(frame);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) {
        var was = visible; visible = en[0].isIntersecting;
        if (visible && !was) { last = 0; requestAnimationFrame(frame); }
      }).observe(reel);
    }
    if (finePointer) {
      reel.addEventListener("mouseenter", function () { hoverTarget = 0.12; });
      reel.addEventListener("mouseleave", function () { hoverTarget = 1; });
    }
    reel.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      dragging = true; movedPx = 0; px = e.clientX; pt = performance.now(); v = 0;
      reel.classList.add("is-grabbing");
      reel.setPointerCapture && reel.setPointerCapture(e.pointerId);
    });
    reel.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var now = performance.now(), dx = e.clientX - px;
      x += dx; movedPx += Math.abs(dx);
      v = dx / Math.max((now - pt) / 1000, 0.008);
      px = e.clientX; pt = now;
    });
    function end() { if (!dragging) return; dragging = false; reel.classList.remove("is-grabbing"); v = clamp(v, -2400, 2400); }
    reel.addEventListener("pointerup", end);
    reel.addEventListener("pointercancel", end);
    reel.addEventListener("click", function (e) { if (movedPx > 8) { e.preventDefault(); e.stopPropagation(); } }, true);
    reel.addEventListener("focusin", function (e) {
      var item = e.target.closest(".reel__item");
      if (!item) return;
      x = -(item.offsetLeft - 24);
      wrap();
      hoverTarget = 0;
    });
    reel.addEventListener("focusout", function () { hoverTarget = 1; });
  });

  /* ---------- Tabs (Where to begin) ---------- */
  $$("[data-tabs]").forEach(function (box) {
    var tabs = $$('[role="tab"]', box);
    var panels = $$('[role="tabpanel"]', box);
    var current = Math.max(0, tabs.findIndex(function (t) { return t.getAttribute("aria-selected") === "true"; }));
    // wrap each label so the red can sweep across the word (the arrow stays outside it)
    tabs.forEach(function (t) {
      var txt = t.firstChild;
      if (!txt || txt.nodeType !== 3) return;
      var w = document.createElement("span");
      w.className = "steps__word";
      w.setAttribute("data-text", txt.textContent.trim());
      w.textContent = txt.textContent.trim();
      t.replaceChild(w, txt);
    });
    function select(i, focus) {
      if (i === current && !focus) return;
      var prev = panels[current];
      tabs.forEach(function (t, j) {
        var on = i === j;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
      });
      panels.forEach(function (p, j) {
        clearTimeout(p._leave);
        p.classList.remove("is-leaving");
        if (j === i) {
          p.hidden = false;
          p.classList.remove("is-entering"); void p.offsetWidth; p.classList.add("is-entering"); // a crossfade either way
        } else if (p === prev && i !== current) {
          // the card that was showing fades out on top while the new one comes in
          p.classList.add("is-leaving");
          p._leave = setTimeout(function () { p.hidden = true; p.classList.remove("is-leaving"); }, 380);
        } else {
          p.hidden = true;
        }
      });
      current = i;
      if (focus) tabs[i].focus();
    }
    var hoverTimer = 0;
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(i); });
      // like a menu: pointing at a choice shows its card (a short pause so sweeping past does not flicker)
      t.addEventListener("pointerenter", function (e) {
        if (e.pointerType !== "mouse") return;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () { select(i); }, 70);
      });
      t.addEventListener("pointerleave", function () { clearTimeout(hoverTimer); });
      t.addEventListener("keydown", function (e) {
        var k = e.key, n = tabs.length, to = null;
        if (k === "ArrowDown" || k === "ArrowRight") to = (i + 1) % n;
        if (k === "ArrowUp" || k === "ArrowLeft") to = (i - 1 + n) % n;
        if (k === "Home") to = 0;
        if (k === "End") to = n - 1;
        if (to !== null) { e.preventDefault(); select(to, true); }
      });
    });
  });

  /* ---------- Accordion beside a photo: show the photo for the open item ---------- */
  $$("[data-acc]").forEach(function (box) {
    var scope = box.closest("section") || document;
    var imgs = $$("[data-acc-media] img", scope);
    $$("details", box).forEach(function (d) {
      d.addEventListener("toggle", function () {
        if (!d.open) return;
        var key = d.getAttribute("data-key");
        imgs.forEach(function (im) { im.classList.toggle("is-on", im.getAttribute("data-key") === key); });
      });
    });
  });

  /* ---------- Give: "I'd like to give $100 as my tithe, once." Each underlined word can be changed. ---------- */
  var giveForm = $("[data-give]");
  if (giveForm) {
    var amountIn = $("[data-give-amount]", giveForm), mirror = $("[data-give-mirror]", giveForm);
    var amtTok = amountIn.closest(".gs__tok");
    var presets = $$("[data-amt]", giveForm);
    var pickBtn = $("[data-give-open]", giveForm), menu = $("[data-give-menu]", giveForm), word = $("[data-give-word]", giveForm);
    var freqBtn = $("[data-give-freq]", giveForm), freqWord = $("[data-give-freq-word]", giveForm);
    var descEl = $("[data-give-desc]", giveForm), cta = $("[data-give-cta]", giveForm);
    var titheBtn = $("[data-give-tithe-btn]", giveForm), titheBox = $("[data-give-tithe]", giveForm);
    var incomeIn = $("[data-give-income]", giveForm), tenthAmt = $("[data-give-tenth-amt]", giveForm);
    var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
    var toNumber = function (v) { var n = parseFloat(String(v).replace(/[^0-9.]/g, "")); return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
    var clean = function (v) {
      var t = String(v).replace(/[^0-9.]/g, "");
      var dot = t.indexOf(".");
      if (dot !== -1) t = t.slice(0, dot + 1) + t.slice(dot + 1).replace(/\./g, "").slice(0, 2);
      return t.replace(/^0+(?=\d)/, "").slice(0, 8);
    };
    var purpose = function () { return $('input[name="for"]:checked', giveForm); };
    var giveMonthly = false;
    var replay = function (el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

    var syncAmount = function () {
      mirror.textContent = amountIn.value || "0";
      var amt = toNumber(amountIn.value);
      presets.forEach(function (b) { b.setAttribute("aria-pressed", String(Number(b.getAttribute("data-amt")) === amt)); });
      cta.textContent = amt ? "Continue with " + money.format(amt) + (giveMonthly ? " a month" : "") : "Choose an amount";
    };
    // When a choice makes the sentence or the note under it longer or shorter, the parts below slide to
    // their new place instead of jumping there. Each part is measured before and after, then eased back.
    var heroTop = $(".give-hero__top"), gsLine = $(".gs__line", giveForm), gsFoot = $(".gs__foot", giveForm);
    var gsMore = $(".gs__more", giveForm), gsGo = $(".gs__go", giveForm);
    var glide = function (change) {
      var parts = [heroTop, gsLine, gsFoot, gsMore, gsGo].filter(Boolean);
      var before = parts.map(function (el) { return el.getBoundingClientRect().top; });
      change();
      var moved = parts.map(function (el, i) { return before[i] - el.getBoundingClientRect().top; });
      parts.forEach(function (el, i) {
        // the note and the button sit inside the foot, so they only add their own movement to the foot's
        var d = moved[i] - ((el === gsMore || el === gsGo) ? moved[2] : 0);
        if (Math.abs(d) < 1 || !el.animate) return;
        el.animate([{ transform: "translate3d(0," + d.toFixed(1) + "px,0)" }, { transform: "translate3d(0,0,0)" }],
          { duration: 650, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      });
    };
    // each word of the purpose is its own piece, so "monthly contribution" wraps like the rest of the sentence
    var setWords = function (el, text) {
      el.textContent = "";
      text.split(" ").forEach(function (w, i) {
        if (i) el.appendChild(document.createTextNode(" "));
        var sp = document.createElement("span");
        sp.className = "gs__wd"; sp.style.setProperty("--wi", i); sp.textContent = w;
        el.appendChild(sp);
      });
    };
    var syncPurpose = function (animate) {
      var pick = purpose();
      var apply = function () {
        setWords(word, pick.getAttribute("data-word"));
        descEl.textContent = pick.getAttribute("data-desc");
      };
      if (animate) { glide(apply); replay(word, "is-in"); replay(descEl, "is-in"); } else apply();
    };
    var setMonthly = function (on, animate) {
      giveMonthly = on;
      freqBtn.setAttribute("aria-pressed", String(on));
      var apply = function () { freqWord.textContent = on ? "every month" : "once"; syncAmount(); };
      if (animate) { glide(apply); replay(freqWord, "is-in"); } else apply();
    };

    // ?for=tithe&amount=50&freq=monthly comes back from the checkout's "Change" link and from other pages
    var q = new URLSearchParams(location.search);
    var pre = q.get("for");
    if (pre) { var r = $('input[name="for"][value="' + pre.replace(/[^a-z]/g, "") + '"]', giveForm); if (r) r.checked = true; }
    if (q.get("amount")) amountIn.value = clean(q.get("amount"));

    amountIn.addEventListener("input", function () {
      var c = clean(amountIn.value);
      if (c !== amountIn.value) amountIn.value = c;
      syncAmount();
    });
    presets.forEach(function (b) {
      b.addEventListener("click", function () {
        amountIn.value = b.getAttribute("data-amt");
        syncAmount();
        replay(amtTok, "is-pop");
      });
    });

    // purpose menu
    var menuOpen = false;
    var setMenu = function (open, focusBack, focusList) {
      menuOpen = open;
      menu.classList.toggle("is-open", open);
      pickBtn.setAttribute("aria-expanded", String(open));
      if (open) {
        // open upward when there is not enough room below the word
        // open toward whichever side has room; on a short window, the list scrolls inside itself
        menu.classList.remove("is-up");
        menu.style.maxHeight = menu.style.top = menu.style.bottom = "";
        var br = pickBtn.getBoundingClientRect();
        var top = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
        var below = window.innerHeight - br.bottom - 24, above = br.top - top - 24;
        var need = menu.scrollHeight;
        var up = below < need && above > below;
        menu.classList.toggle("is-up", up);
        var room = up ? above : below;
        if (room < need) menu.style.maxHeight = Math.max(160, room) + "px";
        // on phones the list hangs from the whole sentence, so place it against the word's own line
        if (getComputedStyle(menu.parentNode).position === "static") {
          var lr = menu.offsetParent.getBoundingClientRect();
          if (up) { menu.style.top = "auto"; menu.style.bottom = (lr.bottom - br.top + 10) + "px"; }
          else menu.style.top = (br.bottom - lr.top + 10) + "px";
        }
        // keyboard users land on the current choice; a tap leaves focus alone, because a focused form
        // control makes Safari on iPhone draw a solid bar behind its toolbar
        if (focusList) { var c = purpose(); setTimeout(function () { c.focus({ preventScroll: true }); }, 40); }
      }
      else if (focusBack) pickBtn.focus();
    };
    pickBtn.addEventListener("click", function (e) { setMenu(!menuOpen, false, e.detail === 0); });
    menu.addEventListener("change", function () { syncPurpose(true); });
    // a pointer click chooses and closes; arrow keys move through the list, Enter or Space chooses
    menu.addEventListener("click", function (e) { if (e.detail > 0 && e.target.closest(".gs__opt")) setTimeout(function () { setMenu(false, true); }, 0); });
    menu.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); var t = e.target; if (t.matches("input")) { t.checked = true; syncPurpose(true); } setMenu(false, true); }
      if (e.key === "Escape") { e.preventDefault(); setMenu(false, true); }
      if (e.key === "Tab") setMenu(false);
    });
    document.addEventListener("pointerdown", function (e) { if (menuOpen && !menu.contains(e.target) && !pickBtn.contains(e.target)) setMenu(false); });

    freqBtn.addEventListener("click", function () { setMonthly(!giveMonthly, true); });

    // tithe helper: a tenth of what you received
    titheBtn.addEventListener("click", function () {
      var open = titheBox.hidden;
      glide(function () { titheBox.hidden = !open; });
      titheBtn.setAttribute("aria-expanded", String(open));
      if (open) incomeIn.focus();
    });
    incomeIn.addEventListener("input", function () {
      var c = clean(incomeIn.value);
      if (c !== incomeIn.value) incomeIn.value = c;
      tenthAmt.textContent = money.format(Math.round(toNumber(c) * 10) / 100);
    });
    var useTenth = function () {
      var inc = toNumber(incomeIn.value);
      if (!inc) { incomeIn.focus(); return; }
      amountIn.value = String(Math.round(inc * 10) / 100);
      var t = $('input[name="for"][value="tithe"]', giveForm);
      if (!t.checked) { t.checked = true; syncPurpose(true); }
      syncAmount();
      replay(amtTok, "is-pop");
    };
    $("[data-give-tenth]", giveForm).addEventListener("click", useTenth);

    giveForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (document.activeElement === incomeIn) { useTenth(); return; }
      var amt = toNumber(amountIn.value);
      if (!amt) { amountIn.focus(); replay(amtTok, "is-pop"); return; }
      var url = giveForm.getAttribute("action") + "?for=" + purpose().value + "&amount=" + amt + "&freq=" + (giveMonthly ? "monthly" : "once");
      location.href = url;
    });

    setMonthly(q.get("freq") === "monthly", false);
    syncPurpose(false);
    syncAmount();
  }

  /* ---------- Carousel (ministries): arrow buttons, drag or swipe. Nothing moves on its own. ---------- */
  $$("[data-carousel]").forEach(function (box) {
    var track = $("[data-carousel-track]", box);
    var scope = box.closest("section") || box.parentElement;
    var prev = $("[data-carousel-prev]", scope), next = $("[data-carousel-next]", scope);
    var cards = Array.prototype.slice.call(track.children);
    if (cards.length < 2) return;
    var index = 0, x = 0;
    var step = function () { return cards[1].offsetLeft - cards[0].offsetLeft; };
    var perView = function () { return Math.max(1, Math.floor((box.clientWidth + 4) / step() + 0.08)); };
    var maxIndex = function () { return Math.max(0, cards.length - perView()); };
    function go(i, instant) {
      index = clamp(i, 0, maxIndex());
      x = -index * step();
      track.style.transition = instant ? "none" : "";
      track.style.transform = "translate3d(" + x + "px,0,0)";
      if (prev) prev.disabled = index === 0;
      if (next) next.disabled = index >= maxIndex();
      cards.forEach(function (c, k) {
        var shown = k >= index && k < index + perView();
        c.setAttribute("aria-hidden", shown ? "false" : "true");
        if (shown) c.removeAttribute("tabindex"); else c.setAttribute("tabindex", "-1");
      });
    }
    prev && prev.addEventListener("click", function () { go(index - 1); });
    next && next.addEventListener("click", function () { go(index + 1); });
    window.addEventListener("resize", function () { go(index, true); });

    // drag with a mouse, swipe with a finger (vertical scrolling still works on phones)
    var startX = 0, startY = 0, base = 0, drag = false, moved = false;
    track.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      drag = true; moved = false; startX = e.clientX; startY = e.clientY; base = x;
    });
    window.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - startY)) { moved = true; box.classList.add("is-dragging"); track.style.transition = "none"; }
      if (!moved) return;
      var min = -maxIndex() * step(), nx = base + dx;
      if (nx > 0) nx *= 0.3; else if (nx < min) nx = min + (nx - min) * 0.3;
      track.style.transform = "translate3d(" + nx + "px,0,0)";
    });
    var end = function (e) {
      if (!drag) return;
      drag = false; box.classList.remove("is-dragging");
      if (!moved) return;
      var dx = (e.clientX || startX) - startX, s = step();
      var to = Math.round(-(base + dx) / s);
      if (to === index && Math.abs(dx) > 40) to += dx < 0 ? 1 : -1;
      go(to);
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    track.addEventListener("click", function (e) { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
    // keyboard: arrows move the carousel when a card has focus
    track.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); go(index + (e.key === "ArrowRight" ? 1 : -1)); }
    });
    go(0, true);
  });

  /* ---------- Play buttons lean toward the pointer ---------- */
  $$("[data-magnet]").forEach(function (el) {
    el.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", ((e.clientX - r.left - r.width / 2) * 0.32).toFixed(1) + "px");
      el.style.setProperty("--my", ((e.clientY - r.top - r.height / 2) * 0.32).toFixed(1) + "px");
    });
    el.addEventListener("pointerleave", function () { el.style.setProperty("--mx", "0px"); el.style.setProperty("--my", "0px"); });
  });

  /* ---------- Lite YouTube: load the player only when asked ---------- */
  // Sharper thumbnails where a picture is shown large: once the small image has loaded, swap to
  // data-hd-src (tools/build_sermons.py only writes it when the HD file exists).
  var upgradeImg = function (img) {
    var hd = img && img.getAttribute("data-hd-src");
    if (!hd) return;
    var go = function () { if (img.clientWidth * (window.devicePixelRatio || 1) > 640) img.src = hd; };
    if (img.complete && img.naturalWidth) go(); else img.addEventListener("load", go, { once: true });
  };
  window.ATLABO_upgradeImg = upgradeImg;
  $$("img[data-hd-src]").forEach(upgradeImg);

  $$("[data-yt]").forEach(function (box) {
    var btn = $("button", box);
    if (!btn) return;
    btn.addEventListener("click", function () {
      var id = box.getAttribute("data-yt");
      var f = document.createElement("iframe");
      // data-start/data-end: a sermon cut from a livestream plays just that part
      var cutFrom = parseInt(box.getAttribute("data-start"), 10), cutTo = parseInt(box.getAttribute("data-end"), 10);
      f.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?autoplay=1&rel=0&modestbranding=1&playsinline=1" +
        (cutFrom > 0 ? "&start=" + cutFrom : "") + (cutTo > 0 ? "&end=" + cutTo : "");
      f.title = box.getAttribute("data-title") || "YouTube video";
      f.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      f.allowFullscreen = true;
      box.innerHTML = "";
      box.appendChild(f);
    });
  });

  /* ---------- Map: load Google Maps only when the visitor asks ---------- */
  $$("[data-map]").forEach(function (box) {
    var btn = $("[data-map-load]", box);
    if (!btn) return;
    btn.addEventListener("click", function () {
      var f = document.createElement("iframe");
      f.src = "https://www.google.com/maps?q=" + encodeURIComponent(box.getAttribute("data-map")) + "&output=embed";
      f.title = "Map to the cathedral";
      f.loading = "lazy";
      f.referrerPolicy = "no-referrer-when-downgrade";
      box.classList.add("is-loaded");
      box.appendChild(f);
    });
  });

  /* ---------- Message form: composes an email in the visitor's own mail app ---------- */
  $$("form[data-mailto]").forEach(function (form) {
    var to = form.getAttribute("data-mailto");
    var topicSel = form.querySelector("[name=topic]");
    var wanted = new URLSearchParams(location.search).get("topic");
    if (wanted && topicSel && topicSel.querySelector('option[value="' + wanted.replace(/[^a-z-]/gi, "") + '"]')) topicSel.value = wanted;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!form.reportValidity()) return;
      var data = new FormData(form);
      var get = function (k) { return String(data.get(k) || "").trim(); };
      var topic = topicSel ? topicSel.options[topicSel.selectedIndex].text : "Message";
      var subject = topic + " · " + get("name");
      var lines = [get("message"), "", get("name")];
      if (get("phone")) lines.push(get("phone"));
      if (get("email")) lines.push(get("email"));
      location.href = "mailto:" + to + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(lines.join("\n"));
      var status = form.querySelector("[data-form-status]");
      if (status) status.textContent = "Your email app should open with the message ready to send. If nothing opens, write to " + to + ".";
    });
  });

  /* ---------- Small things ---------- */
  $$("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });

  /* ---------- Liturgical widgets ---------- */
  var CAL = window.ATLABO_CAL;
  if (CAL) {
    var today = CAL.today();
    var fmtDay = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
    var fmtLong = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

    $$("[data-today]").forEach(function (box) {
      var eth = CAL.toEthiopic(today);
      var set = function (sel, val) { var el = $(sel, box); if (el) el.textContent = val; };
      set("[data-today-day]", eth.dayGeez);
      set("[data-today-geez]", eth.monthAm + " " + eth.dayGeez + " ፣ " + eth.yearGeez);
      set("[data-today-greg]", fmtLong.format(today));
      var next = CAL.nextService();
      if (next) set("[data-today-next]", next.now ? "Happening now: " + next.short + ", until " + next.time.split(" – ")[1] : "Next: " + next.short + " · " + CAL.relDay(next.dayOffset, next.date) + ", " + next.time.split(" – ")[0]);
    });

    $$("[data-schedule] [data-weekday]").forEach(function (row) {
      if (Number(row.getAttribute("data-weekday")) === today.getUTCDay()) row.classList.add("is-today");
    });

    // Monthly feast days: the next time each Ethiopian day comes round; the soonest is highlighted.
    var monthly = $$("[data-eday]");
    if (monthly.length) {
      var soonest = null;
      monthly.forEach(function (card) {
        var want = Number(card.getAttribute("data-eday"));
        for (var i = 0; i < 40; i++) {
          var d = CAL.addDays(today, i);
          if (CAL.toEthiopic(d).day !== want) continue;
          var when = i === 0 ? "Today" : i === 1 ? "Tomorrow" : fmtDay.format(d);
          var out = $("[data-feast-next]", card);
          if (out) out.textContent = when;
          if (!soonest || i < soonest.i) soonest = { i: i, card: card };
          break;
        }
      });
      if (soonest) soonest.card.classList.add("is-next");
    }

    // Genna and Fasika: the evening the vigil begins (the night before the feast)
    var fmtVigil = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    $$("[data-vigil]").forEach(function (el) {
      var y = today.getUTCFullYear();
      var feastOf = el.getAttribute("data-vigil") === "genna" ? function (yr) { return CAL.utc(yr, 1, 7); } : CAL.pascha;
      var eve = CAL.addDays(feastOf(y), -1);
      if (eve.getTime() < today.getTime()) eve = CAL.addDays(feastOf(y + 1), -1);
      el.textContent = fmtVigil.format(eve);
    });


    /* Home: what the Church keeps today, then the next feasts and fasts. The picture follows the row. */
    var DAY_ICON = { 1: "lideta", 5: "abo", 7: "trinity", 12: "michael", 14: "aregawi", 16: "kidane", 19: "gabriel", 21: "mary", 23: "george", 24: "tekle", 27: "medhanealem", 29: "nativity" };
    var FEAST_ART = { genna: "icon-nativity", kidanemihret: "icon-kidane", filseta: "icon-mary", debretabor: "icon-medhanealem", abo: "icon-abo", fasika: "icon-medhanealem", timket: "procession", ketera: "procession", meskel: "priest-cross", hosanna: "palm", newyear: "hosanna-smile", petros: "altar" };
    var SEASON_ART = { nebiyat: "mother-daughter-candles", lent: "reading-netela", ninevites: "elder-women", apostles: "altar", filseta: "icon-mary" };
    var artSrc = function (name) { return base + "assets/img/" + name + "-1200.webp"; };
    var escH = function (x) { return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var nth = function (n) { var v = n % 100; return n + (v > 10 && v < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); };
    $$("[data-coming]").forEach(function (sec) {
      var list = $("[data-year-list]", sec), fig = $("[data-year-art]", sec), cap = $("[data-year-cap]", sec);
      var imgs = $$("img", fig), front = 0;
      var rows = [];
      var info = CAL.eventsFor(today);
      var feast = info.events.filter(function (e) { return e.kind === "feast"; })[0];
      var saint = CAL.commemoration(info.ethiopian);
      if (feast) {
        rows.push({ date: today, today: true, title: feast.title, am: feast.am, desc: feast.desc, art: FEAST_ART[feast.key] ? artSrc(FEAST_ART[feast.key]) : base + feast.img });
      } else if (saint) {
        var dayArt = DAY_ICON[saint.day] ? "icon-" + DAY_ICON[saint.day] : (info.season && SEASON_ART[info.season.key]) || "candle";
        rows.push({ date: today, today: true, title: saint.en, am: saint.am, desc: "Remembered on the " + nth(saint.day) + " of every Ethiopian month.", art: artSrc(dayArt) });
      }
      CAL.upcoming(today, { limit: 5, minPriority: 90 }).forEach(function (u) {
        var e = u.event, isSeason = !!u.end;
        var art = isSeason ? SEASON_ART[e.key] : FEAST_ART[e.key];
        rows.push({ date: u.date, end: u.end, current: u.current, eth: u.ethiopian, title: e.title, am: e.am, desc: e.desc, art: art ? artSrc(art) : base + e.img });
      });
      rows = rows.slice(0, 5);
      if (!rows.length) return;
      list.innerHTML = rows.map(function (r, i) {
        var n = Math.round((r.date.getTime() - today.getTime()) / 864e5);
        var when = r.today ? "Today" : r.current ? "Now" : fmtDay.format(r.date);
        var geez = r.today ? info.ethiopian.monthAm + " " + info.ethiopian.dayGeez : r.current ? "" : r.eth.monthAm + " " + r.eth.dayGeez;
        var inText = r.current ? "Through " + fmtDay.format(r.end).replace(/^[A-Za-z]+, /, "") : r.today ? "" : n === 1 ? "Tomorrow" : "In " + n + " days";
        var href = base + "services.html?date=" + CAL.ymd(r.current ? today : r.date) + "#calendar";
        return '<li data-reveal style="--d:' + (i * 0.06).toFixed(2) + 's"><a class="yr__row' + (i === 0 ? " is-on" : "") + '" href="' + href + '" data-i="' + i + '">' +
          '<span class="yr__when"><b>' + when + "</b>" + (geez ? '<span class="geez" lang="am">' + geez + "</span>" : "") + "</span>" +
          '<span class="yr__what">' + escH(r.title) + '<span class="geez" lang="am">' + escH(r.am) + "</span></span>" +
          '<span class="yr__in">' + inText + "</span></a></li>";
      }).join("");
      window.ATLABO_reveal(list.children);
      var show = function (i) {
        var r = rows[i];
        if (!r) return;
        $$(".yr__row", list).forEach(function (a) { a.classList.toggle("is-on", a.getAttribute("data-i") === String(i)); });
        cap.innerHTML = '<span class="geez" lang="am">' + escH(r.am) + "</span><b>" + escH(r.title) + "</b><p>" + escH(r.desc || "") + "</p>";
        if (imgs[front].getAttribute("src") === r.art) return;
        var next = imgs[1 - front];
        next.onload = function () { next.classList.remove("is-out"); imgs[front].classList.add("is-out"); front = 1 - front; };
        next.src = r.art;
      };
      show(0);
      $$(".yr__row", list).forEach(function (a) {
        var i = Number(a.getAttribute("data-i"));
        a.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") show(i); });
        a.addEventListener("focus", function () { show(i); });
      });
    });
    $$("[data-upcoming]").forEach(function (box) {
      var limit = Number(box.getAttribute("data-limit")) || 3;
      var minPr = Number(box.getAttribute("data-min-priority")) || 95;
      var items = CAL.upcoming(today, { limit: limit, minPriority: minPr });
      if (!items.length) return;
      box.innerHTML = items.map(function (u) {
        var e = u.event;
        var isSeason = !!u.end;
        var chip = u.current ? "Now" : isSeason ? "Fast begins" : "Feast";
        var when = u.current ? "Through " + fmtDay.format(u.end) : isSeason ? fmtDay.format(u.date) + " – " + fmtDay.format(u.end) : fmtDay.format(u.date);
        var geezDate = u.current ? "" : u.ethiopian.monthAm + " " + u.ethiopian.dayGeez;
        var time = e.time ? '<p class="small muted">' + e.time + "</p>" : "";
        return '<article class="ecard" data-reveal>' +
          '<div class="ecard__media"><img src="' + base + e.img + '" alt="" loading="lazy" decoding="async"><span class="chip chip--light">' + chip + "</span></div>" +
          '<div class="ecard__body"><p class="ecard__date"><span>' + when + "</span>" + (geezDate ? '<span class="geez">' + geezDate + "</span>" : "") + "</p>" +
          "<h3>" + e.title + '<span class="geez">' + e.am + "</span></h3><p>" + e.desc + "</p>" + time + "</div></article>";
      }).join("");
      $$("[data-reveal]", box).forEach(function (el, i) {
        el.style.setProperty("--d", (i * 0.08).toFixed(2) + "s");
        if (typeof io !== "undefined") io.observe(el); else el.classList.add("is-in");
      });
    });
  }
})();

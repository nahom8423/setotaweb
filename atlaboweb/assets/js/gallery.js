/* ==========================================================================
   ATLABO gallery
   - Photo wall (gallery/gallery.html): an endless canvas of every photo, read from
     gallery/gallery.json. Drag, scroll or use the arrow keys to look around; the
     album pills show one album at a time.
   - Album pages (gallery/<album>.html): fade the thumbnails in as they arrive.
   - Both: a lightbox with the full-size photo (arrow keys, swipe, Esc).
   gallery.json, the album pages and the album list come from tools/build_gallery.py.
   ========================================================================== */
(function () {
  "use strict";
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  // Animates the same on every computer; see the note in atlabo.js to follow "reduce motion" again
  var reduce = false;

  /* ---------- Lightbox ---------- */
  var lb = $("[data-lightbox]");
  var box = lb && {
    img: $("[data-lb-img]", lb), title: $("[data-lb-title]", lb), count: $("[data-lb-count]", lb),
    credit: $("[data-lb-credit]", lb), stage: $("[data-lb-stage]", lb), close: $("[data-lb-close]", lb),
    prev: $("[data-lb-prev]", lb), next: $("[data-lb-next]", lb)
  };
  var shown = [], at = 0, opener = null;

  function show(i) {
    at = (i + shown.length) % shown.length;
    var it = shown[at];
    box.img.classList.add("is-loading");
    box.img.src = it.thumb; // already in the cache, so something shows at once
    box.img.alt = "Photo " + (at + 1) + " of " + shown.length + (it.title ? ", " + it.title : "");
    var full = new Image();
    full.onload = function () { if (shown[at] === it) { box.img.src = it.full; box.img.classList.remove("is-loading"); } };
    full.onerror = function () { if (shown[at] === it) box.img.classList.remove("is-loading"); };
    full.src = it.full;
    box.title.textContent = it.title || "";
    box.count.textContent = (at + 1) + " / " + shown.length;
    box.credit.textContent = it.credit ? "Photo: " + it.credit : "";
    var single = shown.length < 2;
    box.prev.hidden = box.next.hidden = single;
    // warm up the neighbours so arrowing through feels instant
    if (!single) [1, -1].forEach(function (d) { (new Image()).src = shown[(at + d + shown.length) % shown.length].full; });
  }

  function openLightbox(list, i, from) {
    if (!lb || !list.length) return;
    shown = list;
    opener = from || document.activeElement;
    lb.classList.add("is-open");
    document.body.classList.add("is-locked");
    show(i);
    box.close.focus({ preventScroll: true });
  }

  function closeLightbox() {
    if (!lb.classList.contains("is-open")) return;
    lb.classList.remove("is-open");
    document.body.classList.remove("is-locked");
    if (opener && opener.focus) opener.focus({ preventScroll: true });
  }

  if (lb) {
    box.close.addEventListener("click", closeLightbox);
    box.prev.addEventListener("click", function () { show(at - 1); });
    box.next.addEventListener("click", function () { show(at + 1); });
    box.stage.addEventListener("click", function (e) { if (e.target === box.stage) closeLightbox(); });
    document.addEventListener("keydown", function (e) {
      if (!lb.classList.contains("is-open")) return;
      if (e.key === "Escape") { e.preventDefault(); closeLightbox(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); show(at - 1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); show(at + 1); }
      else if (e.key === "Tab") {
        // keep focus inside the viewer
        var f = [box.close, box.prev, box.next].filter(function (b) { return !b.hidden; });
        var k = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    });
    // swipe left or right on touch screens
    var sx = null, sy = 0;
    box.stage.addEventListener("pointerdown", function (e) { if (e.pointerType !== "mouse") { sx = e.clientX; sy = e.clientY; } });
    box.stage.addEventListener("pointercancel", function () { sx = null; });
    box.stage.addEventListener("pointerup", function (e) {
      if (sx === null) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) show(at + (dx < 0 ? 1 : -1));
    });
  }

  /* ---------- Album pages ---------- */
  var grid = $("[data-album-grid]");
  if (grid) {
    var albumTitle = grid.getAttribute("data-title") || "";
    var albumCredit = grid.getAttribute("data-credit") || "";
    var buttons = $$("button[data-full]", grid);
    var photos = buttons.map(function (b) {
      return { full: b.getAttribute("data-full"), thumb: $("img", b).getAttribute("src"), title: albumTitle, credit: albumCredit };
    });
    buttons.forEach(function (b, i) {
      b.addEventListener("click", function () { openLightbox(photos, i, b); });
      var img = $("img", b);
      if (!img.complete) {
        img.setAttribute("data-loaded", "0");
        var done = function () { img.setAttribute("data-loaded", "1"); };
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
      }
    });
  }

  /* ---------- Photo wall ---------- */
  var root = $("[data-canvas]");
  if (!root) return;

  var world = $("[data-world]", root);
  var pillbar = $("[data-pills]");
  var hint = $("[data-hint]");
  var openAlbum = $("[data-open-album]");
  var sheet = $("[data-albums]");
  var intro = { title: $("[data-intro-title]"), text: $("[data-intro-text]"), credit: $("[data-intro-credit]") };
  var introTitle = intro.title ? intro.title.textContent : "";
  var introText = intro.text ? intro.text.innerHTML : "";
  var introCredit = intro.credit ? intro.credit.textContent : "";

  var data = null, bySlug = {}, current = "";
  var set = [], list = [], cols = [], C = 1, S = null, pitch = 1;
  var nodes = new Map();
  var ox = 0, oy = 0, tx = 0, ty = 0, vx = 0, vy = 0;
  var dragging = false, moved = 0, lastX = 0, lastY = 0, lastT = 0, running = false;
  var vw = window.innerWidth, vh = window.innerHeight;
  var MARGIN = 360; // keep photos ready this far outside the screen

  var stem = function (n) { return n.replace(/\.[^.]+$/, ""); };
  var mod = function (a, n) { return ((a % n) + n) % n; };
  var shuffle = function (a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  };
  var sizes = function () { return vw < 700 ? { w: 150, gx: 14, gy: 14, cap: 0 } : { w: 232, gx: 32, gy: 30, cap: 46 }; };

  // Lay the photos out in columns. Each column loops on its own height and the columns
  // repeat sideways, so the wall never ends and has no visible seams.
  function build() {
    S = sizes();
    pitch = S.w + S.gx;
    set = [];
    data.albums.forEach(function (a) {
      if (current && a.slug !== current) return;
      a.photos.forEach(function (p) {
        set.push({
          a: a, w: p[1], h: p[2],
          thumb: a.dir + "thumbs/" + encodeURIComponent(stem(p[0])) + ".webp",
          full: a.dir + encodeURIComponent(p[0])
        });
      });
    });
    shuffle(set);
    var n = set.length;
    C = Math.max(1, Math.min(n, Math.max(Math.ceil((vw + 2 * MARGIN) / pitch) + 1, Math.min(44, Math.round(Math.sqrt(n * 1.4))))));
    cols = [];
    for (var c = 0; c < C; c++) cols.push({ items: [], h: 0, phase: 0 });
    set.forEach(function (it, i) {
      var col = cols[0];
      for (var k = 1; k < C; k++) if (cols[k].h < col.h) col = cols[k];
      it.i = i;
      it.y = col.h;
      it.hh = Math.round(S.w * it.h / it.w) + S.cap;
      col.items.push(it);
      col.h += it.hh + S.gy;
    });
    cols.forEach(function (col) { col.phase = -Math.random() * col.h; });
    list = set.map(function (it) {
      return { full: it.full, thumb: it.thumb, title: it.a.title + (it.a.date ? " · " + it.a.date : ""), credit: it.a.credit };
    });
    nodes.forEach(function (el) { el.remove(); });
    nodes.clear();
    tx = ty = 0;
    // glide in from a little way off, once
    ox = reduce ? 0 : 220;
    oy = reduce ? 0 : 140;
  }

  function make(it, x, y) {
    var el = document.createElement("div");
    el.className = "ccard";
    el.setAttribute("data-i", it.i);
    el.style.setProperty("--w", S.w + "px");
    el.style.setProperty("--ar", (it.w / it.h).toFixed(4));
    el.style.transform = "translate3d(" + x + "px," + Math.round(y) + "px,0)";
    var media = document.createElement("div");
    media.className = "ccard__media";
    var img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.draggable = false;
    img.addEventListener("load", function () { img.classList.add("is-in"); });
    img.src = it.thumb;
    if (img.complete && img.naturalWidth) img.classList.add("is-in");
    media.appendChild(img);
    el.appendChild(media);
    if (S.cap) {
      var cap = document.createElement("p");
      cap.className = "ccard__cap";
      var b = document.createElement("b");
      b.textContent = it.a.title;
      var s = document.createElement("span");
      s.textContent = it.a.date || it.a.count + " photos";
      cap.appendChild(b);
      cap.appendChild(s);
      el.appendChild(cap);
    }
    world.appendChild(el);
    return el;
  }

  // Only the photos near the screen are in the page; the rest are added and removed while moving.
  function layout() {
    if (!set.length) return;
    var x0 = -ox - MARGIN, x1 = -ox + vw + MARGIN, y0 = -oy - MARGIN, y1 = -oy + vh + MARGIN;
    var seen = new Set();
    for (var k = Math.floor(x0 / pitch); k <= Math.floor(x1 / pitch); k++) {
      var col = cols[mod(k, C)];
      if (!col.items.length) continue;
      var r0 = Math.floor((y0 - col.phase) / col.h) - 1, r1 = Math.floor((y1 - col.phase) / col.h);
      for (var r = r0; r <= r1; r++) {
        var base = col.phase + r * col.h;
        for (var j = 0; j < col.items.length; j++) {
          var it = col.items[j], y = base + it.y;
          if (y > y1 || y + it.hh < y0) continue;
          var key = k + ":" + r + ":" + it.i;
          seen.add(key);
          if (!nodes.has(key)) nodes.set(key, make(it, k * pitch, y));
        }
      }
    }
    nodes.forEach(function (el, key) { if (!seen.has(key)) { el.remove(); nodes.delete(key); } });
  }

  function tick() {
    if (!dragging) {
      if (Math.abs(vx) > 0.05 || Math.abs(vy) > 0.05) { tx += vx; ty += vy; vx *= 0.93; vy *= 0.93; }
      else vx = vy = 0;
    }
    var ease = reduce ? 1 : 0.15;
    ox += (tx - ox) * ease;
    oy += (ty - oy) * ease;
    if (Math.abs(tx - ox) < 0.1) ox = tx;
    if (Math.abs(ty - oy) < 0.1) oy = ty;
    world.style.transform = "translate3d(" + ox.toFixed(1) + "px," + oy.toFixed(1) + "px,0)";
    layout();
    if (dragging || vx || vy || ox !== tx || oy !== ty) requestAnimationFrame(tick);
    else running = false;
  }
  function wake() { if (!running) { running = true; requestAnimationFrame(tick); } }
  function touched() { if (hint) hint.classList.add("is-gone"); }

  function openCard(card) {
    var i = Number(card.getAttribute("data-i"));
    if (list[i]) openLightbox(list, i, root);
  }
  function middleCard() {
    var cx = vw / 2, cy = vh / 2, best = null, bd = Infinity;
    nodes.forEach(function (el) {
      var r = el.getBoundingClientRect();
      var d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
      if (d < bd) { bd = d; best = el; }
    });
    return best;
  }

  /* Drag, with a little momentum when you let go */
  root.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 || !data) return;
    dragging = true;
    moved = 0;
    vx = vy = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = performance.now();
    try { root.setPointerCapture(e.pointerId); } catch (err) { /* not supported */ }
    root.classList.add("is-grabbing");
    touched();
    wake();
  });
  root.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    var now = performance.now(), dt = Math.max(8, now - lastT);
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    tx += dx;
    ty += dy;
    moved += Math.abs(dx) + Math.abs(dy);
    vx = 0.7 * (dx * 16 / dt) + 0.3 * vx;
    vy = 0.7 * (dy * 16 / dt) + 0.3 * vy;
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = now;
  });
  function release(e) {
    if (!dragging) return;
    dragging = false;
    root.classList.remove("is-grabbing");
    if (performance.now() - lastT > 80) vx = vy = 0;
    if (e.type === "pointerup" && moved < 8) {
      vx = vy = 0;
      var hit = document.elementFromPoint(e.clientX, e.clientY);
      var card = hit && hit.closest && hit.closest(".ccard");
      if (card) openCard(card);
    }
    wake();
  }
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);

  /* Trackpads and mouse wheels move the wall too */
  root.addEventListener("wheel", function (e) {
    if (!data) return;
    e.preventDefault();
    var f = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vh : 1;
    var dx = e.deltaX * f, dy = e.deltaY * f;
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    tx -= dx;
    ty -= dy;
    vx = vy = 0;
    touched();
    wake();
  }, { passive: false });

  root.addEventListener("keydown", function (e) {
    if (!data) return;
    var step = e.shiftKey ? 520 : 200;
    var move = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (move) {
      e.preventDefault();
      tx += move[0];
      ty += move[1];
      touched();
      wake();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      var card = middleCard();
      if (card) openCard(card);
    }
  });

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var wasSmall = vw < 700;
      vw = window.innerWidth;
      vh = window.innerHeight;
      if (data && (vw < 700) !== wasSmall) build();
      wake();
    }, 150);
  });

  /* Album pills: show every photo, or one album */
  function select(slug, first) {
    if (!bySlug[slug]) slug = "";
    current = slug;
    var a = bySlug[slug];
    $$("button", pillbar).forEach(function (b) {
      var on = b.getAttribute("data-album") === slug;
      b.setAttribute("aria-pressed", String(on));
      if (on && !first && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "center", behavior: reduce ? "auto" : "smooth" });
    });
    if (intro.title) intro.title.textContent = a ? a.title : introTitle;
    if (intro.text) {
      if (a) intro.text.textContent = [a.date, a.count + " photos"].filter(Boolean).join(" · ") + (a.description ? ". " + a.description : "");
      else intro.text.innerHTML = introText;
    }
    if (intro.credit) intro.credit.textContent = a ? (a.credit ? "Photos by " + a.credit : "") : introCredit;
    if (openAlbum) {
      openAlbum.hidden = !a;
      if (a) {
        openAlbum.href = a.page;
        openAlbum.setAttribute("aria-label", "Open the " + a.title + " album");
      }
    }
    if (!first) {
      try { history.replaceState(null, "", slug ? "?album=" + encodeURIComponent(slug) : location.pathname); } catch (err) { /* file:// */ }
    }
    if (first || reduce) { build(); wake(); return; }
    world.classList.add("is-fading");
    setTimeout(function () { build(); world.classList.remove("is-fading"); wake(); }, 260);
  }

  function makePills() {
    var add = function (slug, label) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("data-album", slug);
      b.setAttribute("aria-pressed", "false");
      b.textContent = label;
      b.addEventListener("click", function () { if (slug !== current) select(slug); });
      pillbar.appendChild(b);
    };
    pillbar.innerHTML = "";
    add("", "All photos");
    data.albums.forEach(function (a) { add(a.slug, a.title); });
  }

  /* Album list (a side sheet) */
  var sheetOpen = $("[data-albums-open]");
  if (sheet && sheetOpen && typeof sheet.showModal === "function") {
    sheetOpen.addEventListener("click", function () { sheet.showModal(); });
    $("[data-albums-close]", sheet).addEventListener("click", function () { sheet.close(); });
    sheet.addEventListener("click", function (e) { if (e.target === sheet) sheet.close(); });
  } else if (sheetOpen) {
    sheetOpen.hidden = true;
  }

  fetch("gallery.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      data = d;
      data.albums.forEach(function (a) { bySlug[a.slug] = a; });
      makePills();
      select(new URLSearchParams(location.search).get("album") || "", true);
      if (hint) setTimeout(touched, 4500);
    })
    .catch(function () {
      if (intro.title) intro.title.textContent = "The photo wall could not load.";
      if (intro.text) intro.text.textContent = "Please refresh the page, or open an album from the list.";
      if (hint) hint.hidden = true;
      if (sheet && typeof sheet.showModal === "function") sheet.showModal();
    });
})();

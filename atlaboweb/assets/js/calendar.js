/* ==========================================================================
   ATLABO month calendar (services.html#calendar)
   Left: the selected day as a picture (the icon of the saint or feast of the
   day), its Ethiopian date, and its services. Right: a quiet month grid
   (feast and monthly-feast dots, fasting seasons as a soft band) and what is
   coming up. A tile glides to the selected day; the picture cross-fades.
   Needs liturgical.js.
   Markup hooks inside [data-calendar]: [data-cal-title], [data-cal-sub],
   [data-cal-grid], [data-cal-prev], [data-cal-next], [data-cal-today],
   [data-cal-detail], [data-cal-upcoming]. ?date=YYYY-MM-DD preselects a day.
   Keys on the grid: arrows move a day/week, Home/End the week's ends,
   Page Up/Page Down a month. Swipe the grid sideways on a phone.
   ========================================================================== */
(function () {
  "use strict";
  var CAL = window.ATLABO_CAL;
  var root = document.querySelector("[data-calendar]");
  if (!CAL || !root) return;

  var $ = function (s) { return root.querySelector(s); };
  var els = {
    title: $("[data-cal-title]"), sub: $("[data-cal-sub]"), grid: $("[data-cal-grid]"),
    prev: $("[data-cal-prev]"), next: $("[data-cal-next]"), today: $("[data-cal-today]"),
    detail: $("[data-cal-detail]"), upcoming: $("[data-cal-upcoming]")
  };
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DOW = ["S", "M", "T", "W", "T", "F", "S"];
  var DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var DAY = 86400000;
  var fmtLong = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  var fmtHead = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  var fmtShort = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  var fmtWd = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  // The site animates the same on every computer, the way Rocky Creek's site does. To follow the
  // visitor's "reduce motion" setting again, set this back to window.matchMedia("(prefers-reduced-motion: reduce)").matches
  var reduce = false;
  var ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  /* ---------- Pictures ---------- */
  // Icon paintings for the saints remembered on these days of every Ethiopian month
  var DAY_ICON = { 1: "lideta", 5: "abo", 7: "trinity", 12: "michael", 14: "aregawi", 16: "kidane", 19: "gabriel", 21: "mary", 23: "george", 24: "tekle", 27: "medhanealem", 29: "nativity" };
  var FEAST_ART = {
    genna: "icon-nativity", "genna-eve": "icon-nativity", kidanemihret: "icon-kidane", filseta: "icon-mary", debretabor: "icon-medhanealem",
    abo: "icon-abo", fasika: "icon-medhanealem", erget: "icon-medhanealem", paraklitos: "icon-trinity",
    timket: "procession", ketera: "procession", meskel: "priest-cross", hosanna: "palm", holythursday: "elder-women",
    siklet: "elder-women", holysaturday: "candle", newyear: "hosanna-smile", petros: "altar"
  };
  var SEASON_ART = { nebiyat: "mother-daughter-candles", lent: "reading-netela", ninevites: "elder-women", apostles: "altar", filseta: "icon-mary" };
  var WEEK_ART = { 0: "deacons-tsenatsel", 5: "elder-women", 6: "reading-netela" };
  var POS = { procession: "16% 50%", "priest-cross": "55% 30%", palm: "50% 50%", altar: "40% 50%" };
  var ART_ALT = {};

  function mainFeast(info) { return info.events.filter(function (e) { return e.kind === "feast"; })[0] || null; }

  function artFor(info) {
    var f = mainFeast(info);
    if (f && FEAST_ART[f.key]) return FEAST_ART[f.key];
    var eth = info.ethiopian;
    if (eth.month !== 13 && DAY_ICON[eth.day]) return "icon-" + DAY_ICON[eth.day];
    if (info.season && SEASON_ART[info.season.key]) return SEASON_ART[info.season.key];
    return WEEK_ART[info.date.getUTCDay()] || "candle";
  }
  function img(name, size) { return "assets/img/" + name + "-" + size + ".webp"; }

  /* ---------- Words ---------- */
  function ordinal(n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

  // What the day is: a feast, a named Lenten Sunday, the saint of the day, a fast, or just the weekday
  function headline(info) {
    var f = mainFeast(info);
    if (f) return { title: f.title, am: f.am, sub: f.desc };
    var ls = info.events.filter(function (e) { return e.key === "lent-sunday"; })[0];
    if (ls) return { title: ls.title.replace(/^Lenten Sunday:\s*/, "") + ", a Sunday of Great Lent", am: ls.am, sub: "" };
    var c = CAL.commemoration(info.ethiopian);
    if (c) {
      var monthly = info.events.some(function (e) { return e.kind === "monthly"; });
      return { title: c.en, am: c.am, sub: (monthly ? "A monthly feast day, kept on the " : "Remembered on the ") + ordinal(c.day) + " of every Ethiopian month." };
    }
    if (info.season) return { title: info.season.title, am: info.season.am, sub: info.season.desc };
    return { title: DOW_LONG[info.date.getUTCDay()], am: "", sub: "" };
  }

  // Each event's times as rows: "Mahlet 12:00 AM – 6:00 AM · Divine Liturgy ..." -> two rows
  function serviceRows(info) {
    var out = [];
    info.events.forEach(function (e) {
      if (!e.time) return;
      var name = e.kind === "monthly" ? "Monthly feast Liturgy" : (e.short || e.title.replace(/\s*\(.*\)$/, "").replace(/^Lenten Sunday:.*$/, "Divine Liturgy"));
      e.time.split(" · ").forEach(function (seg) {
        var m = seg.match(/^(.*?)\s*(\d{1,2}:\d{2}.*)$/);
        if (m) out.push({ time: m[2], name: m[1] || name });
        else out.push({ time: "", name: seg + " · " + name });
      });
    });
    return out;
  }

  /* ---------- State ---------- */
  var today = CAL.today();
  var selected = today;
  var param = new URLSearchParams(location.search).get("date");
  if (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) {
    var p = param.split("-").map(Number);
    var d0 = CAL.utc(p[0], p[1], p[2]);
    if (!isNaN(d0.getTime())) selected = d0;
  }
  var view = { y: selected.getUTCFullYear(), m: selected.getUTCMonth() };
  function days(a, b) { return Math.round((b.getTime() - a.getTime()) / DAY); }
  function when(date) {
    var n = days(today, date);
    if (n === 0) return "Today";
    if (n === 1) return "Tomorrow";
    if (n === -1) return "Yesterday";
    if (n > 1 && n < 7) return fmtWd.format(date);
    return n > 0 ? "In " + n + " days" : Math.abs(n) + " days ago";
  }

  /* ---------- Month grid ---------- */
  function dayCell(date, outside, i) {
    var info = CAL.eventsFor(date);
    var eth = info.ethiopian;
    var isSel = !outside && CAL.sameDay(date, selected), isToday = CAL.sameDay(date, today);
    var f = mainFeast(info);
    var mark = f && f.pr >= 89 ? "feast" : info.events.some(function (e) { return e.kind === "monthly"; }) ? "monthly" : "";
    var cls = "cal__day" + (outside ? " is-out" : "") + (isToday ? " is-today" : "") + (isSel ? " is-selected" : "");
    var band = "";
    if (info.season) {
      cls += " is-fast";
      if (CAL.sameDay(date, info.season.start)) cls += " fast-s";
      if (CAL.sameDay(date, info.season.end)) cls += " fast-e";
      band = '<span class="cal__band" aria-hidden="true"></span>';
    }
    var h = headline(info);
    var names = info.events.map(function (e) { return e.title; });
    if (info.season) names.unshift(info.season.title);
    if (!f && h.title !== DOW_LONG[date.getUTCDay()] && names.indexOf(h.title) === -1) names.push(h.title);
    var label = fmtLong.format(date) + ", " + eth.labelEn + (names.length ? ". " + names.join(", ") : "");
    return '<button type="button" class="' + cls + '" style="--i:' + i + '" data-date="' + CAL.ymd(date) + '"' + (mark ? ' data-mark="' + mark + '"' : "") +
      (outside ? ' tabindex="-1"' : ' aria-pressed="' + isSel + '" tabindex="' + (isSel ? 0 : -1) + '"') +
      (isToday ? ' aria-current="date"' : "") + ' aria-label="' + esc(label) + '">' + band +
      '<span class="cal__num" aria-hidden="true">' + date.getUTCDate() + "</span>" +
      '<span class="cal__eth geez" lang="am" aria-hidden="true">' + eth.dayGeez + "</span>" +
      "</button>";
  }

  function renderGrid(dir) {
    var first = CAL.utc(view.y, view.m + 1, 1);
    var count = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    var last = CAL.utc(view.y, view.m + 1, count);
    var e1 = CAL.toEthiopic(first), e2 = CAL.toEthiopic(last);
    els.title.innerHTML = MONTHS[view.m] + " <span>" + view.y + "</span>";
    els.sub.textContent = e1.year === e2.year
      ? e1.monthAm + (e1.month !== e2.month ? " – " + e2.monthAm : "") + " " + e2.yearGeez
      : e1.monthAm + " " + e1.yearGeez + " – " + e2.monthAm + " " + e2.yearGeez;

    var html = '<div class="cal__dows" aria-hidden="true">' + DOW.map(function (d) { return "<span>" + d + "</span>"; }).join("") + "</div>";
    html += '<div class="cal__days' + (dir ? (dir > 0 ? " is-next" : " is-prev") : "") + '">';
    var lead = first.getUTCDay(), i = 0;
    for (var a = lead; a > 0; a--) html += dayCell(CAL.addDays(first, -a), true, i++);
    for (var n = 1; n <= count; n++) html += dayCell(CAL.utc(view.y, view.m + 1, n), false, i++);
    var trail = (7 - ((lead + count) % 7)) % 7;
    for (var t = 1; t <= trail; t++) html += dayCell(CAL.addDays(last, t), true, i++);
    html += '<span class="cal__tile" aria-hidden="true"></span></div>';
    els.grid.innerHTML = html;
    if (!els.grid.querySelector('[tabindex="0"]')) {
      var f = els.grid.querySelector(".cal__day.is-today:not(.is-out)") || els.grid.querySelector(".cal__day:not(.is-out)");
      if (f) f.tabIndex = 0;
    }
    placeTile(false);
  }

  // The selection tile glides from day to day (it appears in place after a month change)
  var lastTile = null;
  function placeTile(glide) {
    var tile = els.grid.querySelector(".cal__tile");
    var cell = els.grid.querySelector('.cal__day:not(.is-out)[data-date="' + CAL.ymd(selected) + '"]');
    if (!tile || !cell) { if (tile) tile.style.opacity = "0"; return; }
    var x = cell.offsetLeft + 3, y = cell.offsetTop + 3;
    if (glide && lastTile && !reduce) {
      tile.style.transition = "none";
      tile.style.transform = "translate3d(" + lastTile.x + "px," + lastTile.y + "px,0)";
      void tile.offsetWidth;
      tile.style.transition = "";
    }
    tile.style.width = (cell.offsetWidth - 6) + "px";
    tile.style.height = (cell.offsetHeight - 6) + "px";
    tile.style.transform = "translate3d(" + x + "px," + y + "px,0)";
    tile.style.opacity = "1";
    lastTile = { x: x, y: y };
  }

  /* ---------- The selected day ---------- */
  var feat = null;
  function buildFeature() {
    els.detail.innerHTML =
      '<figure class="calf">' +
        '<div class="calf__media" data-cal-media></div>' +
        '<figcaption class="calf__cap" data-cal-cap></figcaption>' +
      "</figure>" +
      '<div class="calf__info" data-cal-info></div>';
    feat = { media: els.detail.querySelector("[data-cal-media]"), cap: els.detail.querySelector("[data-cal-cap]"), info: els.detail.querySelector("[data-cal-info]"), art: null };
  }

  function setArt(name) {
    if (feat.art === name) return;
    feat.art = name;
    var im = new Image();
    im.alt = "";
    im.decoding = "async";
    im.srcset = img(name, 800) + " 1x, " + img(name, 1200) + " 2x";
    im.src = img(name, 800);
    if (POS[name]) im.style.objectPosition = POS[name];
    feat.media.appendChild(im);
    var show = function () {
      requestAnimationFrame(function () { im.classList.add("is-in"); });
      // once it has faded in, drop the pictures underneath it (never newer ones above it)
      setTimeout(function () {
        if (!im.parentNode) return;
        var prev = im.previousElementSibling;
        while (prev) { var before = prev.previousElementSibling; prev.remove(); prev = before; }
      }, reduce ? 0 : 1100);
    };
    if (im.complete) show(); else { im.onload = show; im.onerror = show; }
  }

  function line(html, cls, k) { return '<span class="calf__line' + (cls ? " " + cls : "") + '" style="--k:' + (k || 0) + '"><span>' + html + "</span></span>"; }

  function renderDetail(animate) {
    var info = CAL.eventsFor(selected);
    var eth = info.ethiopian;
    var isToday = CAL.sameDay(selected, today);
    var h = headline(info);
    setArt(artFor(info));

    var kicker = (isToday ? "<b>Today</b> · " : "<b>" + when(selected) + "</b> · ") + fmtHead.format(selected) +
      (selected.getUTCFullYear() !== today.getUTCFullYear() ? ", " + selected.getUTCFullYear() : "");
    feat.cap.innerHTML =
      line(kicker, "calf__kicker", 0) +
      line('<span class="geez" lang="am">' + eth.monthAm + " " + eth.dayGeez + "</span>", "calf__geez", 1) +
      '<h3 class="calf__title">' + line(esc(h.title), "", 2) + "</h3>" +
      line((h.am ? '<span class="geez" lang="am">' + h.am + "</span>" : "") + (h.am && h.sub ? " · " : "") + esc(h.sub || ""), "calf__sub", 3) +
      line(esc(eth.labelEn), "calf__eth", 4);

    var html = "";
    if (info.season) {
      var s = info.season;
      var nth = days(s.start, selected) + 1, len = days(s.start, s.end) + 1;
      html += '<div class="calf__season"><p><b>' + esc(s.title) + '</b> <span class="geez" lang="am">' + s.am + "</span></p>" +
        "<p>Day " + nth + " of " + len + " · ends " + fmtShort.format(s.end) + "</p>" +
        '<span class="calf__bar" style="--p:' + (nth / len).toFixed(3) + '" aria-hidden="true"></span></div>';
    }
    var rows = serviceRows(info);
    if (rows.length) {
      html += '<ul class="calf__svcs" aria-label="Services">' + rows.map(function (r) {
        return '<li><span class="calf__time">' + esc(r.time) + '</span><span class="calf__svc">' + esc(r.name) + "</span></li>";
      }).join("") + "</ul>";
    } else {
      var nx = null;
      for (var i = 1; i <= 14 && !nx; i++) {
        var dd = CAL.addDays(selected, i), inf = CAL.eventsFor(dd);
        if (serviceRows(inf).length) nx = { date: dd, offset: i, name: inf.events[0].short || inf.events[0].title };
      }
      html += '<div class="calf__none"><p>No service this day.</p>' +
        (nx ? '<button type="button" class="calf__jump" data-go="' + CAL.ymd(nx.date) + '">Next: ' + esc(nx.name) + ", " +
          (nx.offset === 1 ? "the next day" : fmtWd.format(nx.date) + " " + fmtShort.format(nx.date)) + " " + ARROW + "</button>" : "") +
        "</div>";
    }
    feat.info.innerHTML = html;

    if (animate && !reduce) {
      [feat.cap, feat.info].forEach(function (el) { el.classList.remove("is-swap"); void el.offsetWidth; el.classList.add("is-swap"); });
    }
  }

  function renderUpcoming() {
    if (!els.upcoming) return;
    var from = CAL.sameDay(selected, today) || selected.getTime() < today.getTime() ? today : selected;
    var list = CAL.upcoming(CAL.addDays(from, 1), { limit: 3, minPriority: 90, days: 400, includeCurrentSeason: false });
    if (!list.length) { els.upcoming.innerHTML = ""; return; }
    els.upcoming.innerHTML = '<p class="cal__up-label">' + (from === today ? "Coming up" : "After " + fmtShort.format(selected)) + "</p><ul>" +
      list.map(function (u) {
        var info = CAL.eventsFor(u.date);
        var art = u.event.kind === "fast" ? (SEASON_ART[u.event.key] || "candle") : (FEAST_ART[u.event.key] || artFor(info));
        return '<li><button type="button" data-go="' + CAL.ymd(u.date) + '">' +
          '<img src="' + img(art, 240) + '" alt="" loading="lazy" decoding="async">' +
          '<span class="cal__up-name">' + esc(u.event.title) + '<span class="geez" lang="am">' + u.event.am + "</span></span>" +
          '<span class="cal__up-date">' + fmtShort.format(u.date) + "<small>" + when(u.date) + "</small></span>" +
          "</button></li>";
      }).join("") + "</ul>";
  }

  /* ---------- Selecting ---------- */
  function select(date, opts) {
    opts = opts || {};
    var dir = 0;
    var y = date.getUTCFullYear(), m = date.getUTCMonth();
    if (y !== view.y || m !== view.m) {
      dir = y * 12 + m > view.y * 12 + view.m ? 1 : -1;
      view = { y: y, m: m };
    }
    var changed = !CAL.sameDay(date, selected);
    selected = date;
    if (dir) {
      renderGrid(opts.animate === false ? 0 : dir);
    } else {
      // same month: update the cells in place so the tile can glide
      Array.prototype.forEach.call(els.grid.querySelectorAll(".cal__day:not(.is-out)"), function (b) {
        var on = b.getAttribute("data-date") === CAL.ymd(date);
        b.classList.toggle("is-selected", on);
        b.setAttribute("aria-pressed", String(on));
        b.tabIndex = on ? 0 : -1;
      });
      placeTile(true);
    }
    renderDetail(changed && opts.animate !== false);
    renderUpcoming();
    if (opts.remember) {
      try { history.replaceState(null, "", "?date=" + CAL.ymd(date) + "#calendar"); } catch (err) { /* file:// */ }
    }
    if (opts.focus) {
      var b = els.grid.querySelector('.cal__day:not(.is-out)[data-date="' + CAL.ymd(date) + '"]');
      if (b) b.focus({ preventScroll: true });
    }
    if (opts.reveal && window.innerWidth < 1000) {
      var r = els.detail.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.75) els.detail.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  }

  function shiftMonth(delta) {
    var m = view.m + delta, y = view.y + Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    var inView = today.getUTCFullYear() === y && today.getUTCMonth() === m;
    select(inView ? today : CAL.utc(y, m + 1, 1), { remember: true });
  }

  function parse(s) { var q = s.split("-").map(Number); return CAL.utc(q[0], q[1], q[2]); }

  els.grid.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-date]");
    if (!b) return;
    select(parse(b.getAttribute("data-date")), { focus: true, reveal: true, remember: true });
  });
  // Warm the picture for a day before it is clicked
  els.grid.addEventListener("pointerover", function (e) {
    var b = e.target.closest("button[data-date]");
    if (!b || b._warm) return;
    b._warm = true;
    var pre = new Image();
    pre.src = img(artFor(CAL.eventsFor(parse(b.getAttribute("data-date")))), window.devicePixelRatio > 1 ? 1200 : 800);
  });
  root.addEventListener("click", function (e) {
    var b = e.target.closest("[data-go]");
    if (!b) return;
    select(parse(b.getAttribute("data-go")), { remember: true, reveal: true });
  });
  els.grid.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (e.key === "Home") step = -selected.getUTCDay();
    if (e.key === "End") step = 6 - selected.getUTCDay();
    if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      var dm = e.key === "PageUp" ? -1 : 1;
      var t = new Date(Date.UTC(selected.getUTCFullYear(), selected.getUTCMonth() + dm, 1, 12));
      var dim = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
      t.setUTCDate(Math.min(selected.getUTCDate(), dim));
      select(t, { focus: true, remember: true });
      return;
    }
    if (step === undefined) return;
    e.preventDefault();
    select(CAL.addDays(selected, step), { focus: true, remember: true });
  });

  // Swipe sideways on the grid to change month (touch screens)
  var sx = null, sy = 0;
  els.grid.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  els.grid.addEventListener("touchend", function (e) {
    if (sx === null) return;
    var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) > 56 && Math.abs(dy) < 44) shiftMonth(dx < 0 ? 1 : -1);
  }, { passive: true });

  if (els.prev) els.prev.addEventListener("click", function () { shiftMonth(-1); });
  if (els.next) els.next.addEventListener("click", function () { shiftMonth(1); });
  if (els.today) els.today.addEventListener("click", function () { select(today, { focus: true, remember: true }); });
  window.addEventListener("resize", function () { placeTile(false); });

  var fallback = root.querySelector("[data-cal-fallback]");
  if (fallback) fallback.remove();
  buildFeature();
  renderGrid(0);
  renderDetail(false);
  renderUpcoming();
})();

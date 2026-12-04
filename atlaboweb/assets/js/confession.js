/* ==========================================================================
   ATLABO fathers of confession
   - confession.html: the priests, each with his next open time; "Book a time" or
     "Find a father" changes what each card offers; a form asks the church to suggest a father.
   - father.html?f=<slug>: one father. Pick a day and a time and request it, or ask to
     become his confession child.
   Who the fathers are and their hours live in assets/js/fathers.js.
   Requests go to `endpoint` when there is one; until then the visitor's email app opens
   with the request written out to the church office. Nothing is stored on this site.
   ========================================================================== */
(function () {
  "use strict";
  var F = window.ATLABO_FATHERS, CAL = window.ATLABO_CAL;
  if (!F || !CAL) return;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var TZ = "America/New_York";
  var SLOT = F.slotMinutes || 30, AHEAD = F.daysAhead || 21;

  /* ---------- time helpers (all in the cathedral's time zone) ---------- */
  var nowMinutes = function () {
    try {
      var p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date());
      var g = function (t) { var x = p.find(function (q) { return q.type === t; }); return x ? Number(x.value) : 0; };
      return (g("hour") % 24) * 60 + g("minute");
    } catch (e) { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  };
  var toMin = function (hm) { var p = String(hm).split(":"); return Number(p[0]) * 60 + Number(p[1] || 0); };
  var fmtTime = function (m) { var h = Math.floor(m / 60), mm = m % 60, ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return h + ":" + String(mm).padStart(2, "0") + " " + ap; };
  var fmtShort = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  var fmtLong = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  var fmtWk = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
  var fmtMon = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  var today = CAL.today();

  // Open times for one father on one day. Big feast days are left free.
  function slotsFor(f, date) {
    var wd = date.getUTCDay(), isToday = CAL.sameDay(date, today), cut = nowMinutes() + 60, out = [];
    // off: not one of this father's days at all
    if (!(f.hours || []).some(function (h) { return h.day === wd; })) return { off: true, times: [] };
    var feast = CAL.eventsFor(date).events.filter(function (e) { return e.kind === "feast" && e.pr >= 100; })[0];
    if (feast) return { feast: feast.title, times: [] };
    (f.hours || []).forEach(function (h) {
      if (h.day !== wd) return;
      for (var m = toMin(h.from); m + SLOT <= toMin(h.to); m += SLOT) if (!isToday || m >= cut) out.push(m);
    });
    return { times: out.sort(function (a, b) { return a - b; }) };
  }
  function nextOpen(f) {
    for (var i = 0; i < AHEAD; i++) {
      var d = CAL.addDays(today, i), s = slotsFor(f, d);
      if (s.times.length) return { date: d, min: s.times[0], offset: i };
    }
    return null;
  }
  var whenText = function (n) {
    if (!n) return "No open times in the next " + AHEAD + " days";
    var day = n.offset === 0 ? "Today" : n.offset === 1 ? "Tomorrow" : fmtShort.format(n.date);
    return day + ", " + fmtTime(n.min);
  };
  var photo = function (f, sizes) {
    if (f.photo) return '<img src="' + f.photo + '-1200.webp" srcset="' + f.photo + "-800.webp 800w, " + f.photo + '-1200.webp 1200w" sizes="' + sizes + '" alt="' + esc(f.en) + '" decoding="async">';
    return '<span class="cf-mono geez" lang="am" aria-hidden="true">' + esc(f.initial || f.am.charAt(0)) + "</span>";
  };

  /* ---------- sending a request ---------- */
  function readForm(form) {
    var data = {};
    $$("input, select, textarea", form).forEach(function (el) {
      if (!el.name) return;
      if (el.type === "checkbox") data[el.name] = el.checked ? "yes" : "no";
      else if (el.type === "radio") { if (el.checked) data[el.name] = el.value; }
      else data[el.name] = el.value.trim();
    });
    return data;
  }
  function check(form, data) {
    var status = $("[data-cf-status]", form);
    var bad = null;
    if (!data.name) bad = $('[name="name"]', form);
    else if (!data.phone && !data.email) bad = $('[name="phone"]', form);
    $$(".input", form).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    if (bad) {
      bad.setAttribute("aria-invalid", "true");
      bad.focus();
      status.textContent = !data.name ? "Please write your name." : "Please give a phone number or an email so we can reach you.";
      status.className = "form-note is-error";
      return false;
    }
    return true;
  }
  function send(form, subject, lines, payload, done) {
    var status = $("[data-cf-status]", form);
    var finish = function (msg) { status.textContent = msg; status.className = "form-note is-ok"; if (done) done(); };
    if (F.endpoint) {
      status.textContent = "Sending…"; status.className = "form-note";
      fetch(F.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); finish("Sent. The church will be in touch with you."); })
        .catch(function () { status.textContent = "That did not go through. Please call the church office at " + F.officePhone + "."; status.className = "form-note is-error"; });
      return;
    }
    var body = lines.filter(Boolean).join("\n") + "\n\nSent from the cathedral website.";
    window.location.href = "mailto:" + F.office + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    finish("Your email app should open with the request written out to " + F.office + ". Send it from there. If nothing opens, call the office at " + F.officePhone + ".");
  }

  /* ==========================================================================
     The list of fathers
     ========================================================================== */
  var listPage = $("[data-confession-list]");
  if (listPage) {
    var grid = $("[data-father-grid]");
    if (F.sample) $$("[data-sample]").forEach(function (el) { el.hidden = false; });
    grid.innerHTML = F.fathers.map(function (f, i) {
      var href = "father.html?f=" + encodeURIComponent(f.slug);
      return '<article class="cf-card" data-reveal style="--d:' + (i * 0.08).toFixed(2) + 's">' +
        '<a class="cf-card__photo" href="' + href + '" tabindex="-1" aria-hidden="true">' + photo(f, "(min-width: 1000px) 25vw, 50vw") + "</a>" +
        '<div class="cf-card__body">' +
          (f.honorific ? '<p class="cf-card__hon"><span class="geez" lang="am">' + esc(f.honorificAm) + "</span> " + esc(f.honorific) + "</p>" : '<p class="cf-card__hon">&nbsp;</p>') +
          '<h3 class="cf-card__name"><a href="' + href + '">' + esc(f.en) + "</a></h3>" +
          '<p class="cf-card__am geez" lang="am">' + esc(f.am) + "</p>" +
          '<p class="cf-card__lang">' + esc(f.languages.join(" and ")) + "</p>" +
          '<p class="cf-card__next"><span>Next open time</span>' + esc(whenText(nextOpen(f))) + "</p>" +
          '<a class="btn btn--sm cf-card__go" href="' + href + '#book" data-go data-href="' + href + '" data-accepting="' + (f.accepting !== false) + '"><span class="btn__roll"><span>Book a time</span></span></a>' +
        "</div></article>";
    }).join("");
    if (window.ATLABO_reveal) window.ATLABO_reveal(grid.children); else $$(".cf-card", grid).forEach(function (c) { c.classList.add("is-in"); });

    var modeBtns = $$("[data-mode]");
    var setMode = function (mode) {
      modeBtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === mode)); });
      grid.setAttribute("data-mode", mode);
      $$("[data-go]", grid).forEach(function (a) {
        var join = mode === "join";
        var open = a.getAttribute("data-accepting") === "true";
        a.href = a.getAttribute("data-href") + (join ? "#join" : "#book");
        $(".btn__roll > span", a).textContent = join ? (open ? "Ask to be his child" : "Not taking new children") : "Book a time";
        a.classList.toggle("is-off", join && !open);
      });
    };
    modeBtns.forEach(function (b) { b.addEventListener("click", function () { setMode(b.getAttribute("data-mode")); }); });
    $$("[data-path]").forEach(function (b) {
      b.addEventListener("click", function () {
        setMode(b.getAttribute("data-path"));
        $("#fathers").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      });
    });
    if (location.hash === "#join") setMode("join");

    var sForm = $('[data-cf-form="suggest"]');
    if (sForm) sForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = readForm(sForm);
      if (!check(sForm, d)) return;
      send(sForm, "Father of confession: please suggest a father",
        ["I would like the church to suggest a father of confession.", "", "Name: " + d.name, d.phone && "Phone: " + d.phone, d.email && "Email: " + d.email, "Language: " + d.language, d.household && "Others in my household: " + d.household],
        { kind: "suggest", name: d.name, phone: d.phone, email: d.email, language: d.language, household: d.household });
    });
  }

  /* ==========================================================================
     One father
     ========================================================================== */
  var fPage = $("[data-confession-father]");
  if (fPage) {
    var slug = new URLSearchParams(location.search).get("f");
    var f = F.fathers.filter(function (x) { return x.slug === slug; })[0];
    var put = function (k, html) { var el = $('[data-f="' + k + '"]', fPage); if (el) el.innerHTML = html; };
    if (!f) {
      put("name", "Choose a father");
      put("role", '<a class="text-link" href="confession.html#fathers">See all our priests</a>');
      $$(".cf-panel, .cf-tabs, .cf-pro__facts", fPage).forEach(function (el) { el.hidden = true; });
      return;
    }
    if (F.sample) $$("[data-sample]").forEach(function (el) { el.hidden = false; });
    document.title = f.en + " · Fathers of confession · ATLABO Cathedral";
    put("photo", photo(f, "(min-width: 1000px) 34vw, 100vw"));
    put("honorific", f.honorific ? '<span class="geez" lang="am">' + esc(f.honorificAm) + "</span> " + esc(f.honorific) : "");
    put("name", esc(f.en));
    put("am", esc(f.am));
    put("role", esc(f.role || ""));
    put("languages", esc(f.languages.join(" and ")));
    put("next", esc(whenText(nextOpen(f))));

    /* tabs */
    var tabs = $$("[data-tab]", fPage), glideBar = $(".cf-tabs__glide", fPage);
    var placeGlide = function () {
      var on = $('[aria-selected="true"]', $(".cf-tabs", fPage));
      if (!on || !glideBar) return;
      glideBar.style.width = on.offsetWidth + "px";
      glideBar.style.transform = "translateX(" + on.offsetLeft + "px)";
    };
    var openTab = function (name, focus) {
      tabs.forEach(function (t) {
        var on = t.getAttribute("data-tab") === name;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        $("#" + t.getAttribute("aria-controls")).hidden = !on;
        if (on && focus) t.focus();
      });
      placeGlide();
    };
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { openTab(t.getAttribute("data-tab")); history.replaceState(null, "", "#" + t.getAttribute("data-tab")); });
      t.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        openTab(tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length].getAttribute("data-tab"), true);
      });
    });
    window.addEventListener("resize", placeGlide);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeGlide);
    openTab(location.hash === "#join" ? "join" : "book");

    /* days and times */
    var daysEl = $("[data-days]", fPage), timesEl = $("[data-times]", fPage);
    var bForm = $('[data-cf-form="book"]', fPage), go = $("[data-book-go]", fPage);
    var pick = { date: null, min: null };
    var days = [];
    for (var i = 0; i < AHEAD; i++) { var d = CAL.addDays(today, i); days.push({ date: d, s: slotsFor(f, d), eth: CAL.toEthiopic(d) }); }
    // only his days: open ones, plus his usual days that a feast or the hour has closed
    daysEl.innerHTML = days.map(function (x, k) {
      if (x.s.off) return "";
      var open = x.s.times.length > 0;
      var note = open ? x.s.times.length + (x.s.times.length === 1 ? " time" : " times") : x.s.feast ? x.s.feast : k === 0 ? "No times left" : "Closed";
      return '<button type="button" class="cf-day' + (open ? "" : " is-closed") + '" role="option" aria-selected="false" data-k="' + k + '"' + (open ? "" : " disabled") + ">" +
        '<span class="cf-day__wk">' + (k === 0 ? "Today" : fmtWk.format(x.date)) + "</span>" +
        '<span class="cf-day__n">' + x.date.getUTCDate() + "</span>" +
        '<span class="cf-day__mon">' + fmtMon.format(x.date) + ' <span class="geez" lang="am">' + esc(x.eth.monthAm + " " + x.eth.dayGeez) + "</span></span>" +
        '<span class="cf-day__note">' + esc(note) + "</span></button>";
    }).join("");
    var ticket = function () {
      $("[data-ticket-day]", fPage).textContent = pick.date ? fmtLong.format(pick.date) : "No time chosen yet";
      $("[data-ticket-time]", fPage).textContent = pick.min != null ? fmtTime(pick.min) + " – " + fmtTime(pick.min + SLOT) : "";
      $("[data-ticket-with]", fPage).textContent = pick.min != null ? "with " + f.en : "Choose a day and a time.";
      $("[data-ticket]", fPage).classList.toggle("is-set", pick.min != null);
      go.disabled = pick.min == null;
    };
    var chooseDay = function (k) {
      var x = days[k];
      pick.date = x.date; pick.min = null;
      $$(".cf-day", daysEl).forEach(function (b) {
        var on = Number(b.getAttribute("data-k")) === k;
        b.setAttribute("aria-selected", String(on));
        if (!on) return;
        // keep the chosen day in view inside the strip, without moving the page
        var r = b.getBoundingClientRect(), p = daysEl.getBoundingClientRect();
        if (r.left < p.left || r.right > p.right) daysEl.scrollBy({ left: r.left - p.left - 2, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      });
      timesEl.innerHTML = x.s.times.map(function (m) {
        return '<button type="button" class="cf-time" role="option" aria-selected="false" data-m="' + m + '">' + fmtTime(m) + "</button>";
      }).join("");
      $$(".cf-time", timesEl).forEach(function (b, j) {
        b.style.setProperty("--j", j);
        b.addEventListener("click", function () {
          pick.min = Number(b.getAttribute("data-m"));
          $$(".cf-time", timesEl).forEach(function (o) { o.setAttribute("aria-selected", String(o === b)); });
          ticket();
        });
      });
      timesEl.classList.remove("is-in"); void timesEl.offsetWidth; timesEl.classList.add("is-in");
      ticket();
    };
    $$(".cf-day", daysEl).forEach(function (b) { b.addEventListener("click", function () { chooseDay(Number(b.getAttribute("data-k"))); }); });
    var first = days.findIndex(function (x) { return x.s.times.length > 0; });
    if (first >= 0) chooseDay(first); else timesEl.innerHTML = '<p class="cf-empty">No open times in the next ' + AHEAD + " days. Please call the office at " + esc(F.officePhone) + ".</p>";

    // a calendar file for the requested time
    var ics = function (date, min) {
      var pad = function (n) { return String(n).padStart(2, "0"); };
      var stamp = function (m) { return date.getUTCFullYear() + pad(date.getUTCMonth() + 1) + pad(date.getUTCDate()) + "T" + pad(Math.floor(m / 60)) + pad(m % 60) + "00"; };
      var text = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ATLABO Cathedral//Confession//EN", "BEGIN:VEVENT",
        "UID:" + Date.now() + "@atlantaabo.org", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, ""),
        "DTSTART;TZID=" + TZ + ":" + stamp(min), "DTEND;TZID=" + TZ + ":" + stamp(min + SLOT),
        "SUMMARY:Confession with " + f.en, "LOCATION:Mekane Hiwot Abune Gebre Menfes Kidus Cathedral\\, 4575 Stonegate Industrial Blvd\\, Stone Mountain\\, GA 30083",
        "DESCRIPTION:Requested. Waiting for the father or the church office to confirm.", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
      return URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
    };
    bForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (pick.min == null) return;
      var dta = readForm(bForm);
      if (!check(bForm, dta)) return;
      var eth = CAL.toEthiopic(pick.date);
      var when = fmtLong.format(pick.date) + ", " + fmtTime(pick.min);
      send(bForm, "Confession: " + f.en + ", " + fmtShort.format(pick.date) + ", " + fmtTime(pick.min),
        ["I would like to come in for confession.", "", "Father: " + f.en, "Day: " + fmtLong.format(pick.date) + " (" + eth.monthAm + " " + eth.dayGeez + ")", "Time: " + fmtTime(pick.min),
          "", "Name: " + dta.name, dta.phone && "Phone: " + dta.phone, dta.email && "Email: " + dta.email,
          "Already his confession child: " + dta.child, dta.first === "yes" && "This will be my first confession."],
        { kind: "book", father: f.slug, date: CAL.ymd(pick.date), time: fmtTime(pick.min), minutes: SLOT, name: dta.name, phone: dta.phone, email: dta.email, child: dta.child, first: dta.first },
        function () {
          var st = $("[data-cf-status]", bForm);
          var a = document.createElement("a");
          a.className = "link-arrow cf-ics";
          a.href = ics(pick.date, pick.min);
          a.download = "confession-" + CAL.ymd(pick.date) + ".ics";
          a.textContent = "Add " + when + " to your calendar";
          st.appendChild(document.createElement("br"));
          st.appendChild(a);
        });
    });

    /* become his confession child */
    var jForm = $('[data-cf-form="join"]', fPage);
    if (f.accepting === false) {
      $("[data-closed]", fPage).hidden = false;
      $$("input, button", jForm).forEach(function (el) { el.disabled = true; });
    }
    jForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var dj = readForm(jForm);
      if (!check(jForm, dj)) return;
      send(jForm, "Confession child: asking to join " + f.en,
        ["I would like to become a confession child of " + f.en + ".", "", "Name: " + dj.name, dj.phone && "Phone: " + dj.phone, dj.email && "Email: " + dj.email, dj.household && "Others in my household: " + dj.household],
        { kind: "join", father: f.slug, name: dj.name, phone: dj.phone, email: dj.email, household: dj.household });
    });
  }
})();

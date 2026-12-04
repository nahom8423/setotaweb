/* ABO Sunday School: the Pre-K page and the registration form.
 *
 * Every yearly rule lives in CONFIG below; both pages read it.
 *   prekAgeCutoff + prekMinAge  Georgia Pre-K rule: 4 years old by Sept 1
 *   kindergartenAge             5+ by the cutoff gets a soft "older than Pre-K" note
 *   membershipCutoff            family must have joined on or before this date (about six months)
 *   maxChildren                 children per form
 *   submitEndpoint              the Google Apps Script web app that writes to the Sheet (admin.html reads it)
 *
 * The data sent on submit keeps the same shape admin.html and google-apps-script.gs expect.
 */
(function () {
  "use strict";

  var CONFIG = {
    programYearLabel: "2026–2027",
    prekAgeCutoff: "2026-09-01", prekMinAge: 4, kindergartenAge: 5,
    membershipCutoff: "2026-03-01", maxChildren: 3,
    submitEndpoint: "https://script.google.com/macros/s/AKfycby3tcw7plb_AOqpsayMulTtyPiA9QHynYqcl1XbHNwPCnO4ksqWzbOzzBYck9SJN_FTIQ/exec"
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var toDate = function (s) { return s ? new Date(s + "T00:00:00") : null; };
  var fmt = function (s) { return toDate(s).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }); };
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function ageOn(dob, on) {
    var d = toDate(dob), o = toDate(on), a = o.getFullYear() - d.getFullYear(), m = o.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && o.getDate() < d.getDate())) a--;
    return a;
  }
  function childEligibility(dob) {
    if (!dob || isNaN(toDate(dob))) return { status: "none" };
    var age = ageOn(dob, CONFIG.prekAgeCutoff);
    if (age < CONFIG.prekMinAge) return { status: "too_young", age: age };
    if (age >= CONFIG.kindergartenAge) return { status: "too_old", age: age };
    return { status: "eligible", age: age };
  }
  function membershipEligible(since) { if (!since) return null; return toDate(since) <= toDate(CONFIG.membershipCutoff); }

  var ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
  };

  // dates and numbers written into either page
  $$("[data-cfg]").forEach(function (el) {
    var k = el.getAttribute("data-cfg");
    if (k === "membershipCutoff" || k === "prekAgeCutoff") el.textContent = fmt(CONFIG[k]);
    else if (k === "maxChildren") el.textContent = CONFIG.maxChildren + " children";
    else if (CONFIG[k] != null) el.textContent = CONFIG[k];
  });

  /* ======================================================================
     Pre-K page: "is my child old enough?"
     ====================================================================== */
  var checkIn = $("[data-age-check]"), checkOut = $("[data-age-answer]");
  if (checkIn && checkOut) {
    var cutoff = fmt(CONFIG.prekAgeCutoff);
    var answer = function () {
      var v = checkIn.value, r = childEligibility(v);
      if (r.status === "none" || toDate(v) > new Date()) { checkOut.removeAttribute("data-tone"); checkOut.innerHTML = '<p>Pick a birthday and we’ll tell you straight away.</p>'; return; }
      var go = '<a class="link-arrow" href="register.html">Begin registration ' + ICON.arrow + "</a>";
      if (r.status === "eligible") {
        checkOut.setAttribute("data-tone", "ok");
        checkOut.innerHTML = "<strong>Ready for Pre-K.</strong><p>Your child will be " + r.age + " on " + cutoff + ", just right for this year’s class.</p>" + go;
      } else if (r.status === "too_young") {
        checkOut.setAttribute("data-tone", "no");
        checkOut.innerHTML = "<strong>Not quite yet.</strong><p>Children need to be " + CONFIG.prekMinAge + " by " + cutoff + (r.age > 0 ? ", and yours will be " + r.age : "") + ". We’d love to welcome them next year.</p>";
      } else {
        checkOut.setAttribute("data-tone", "warn");
        checkOut.innerHTML = "<strong>Older than Pre-K.</strong><p>Your child will be " + r.age + " by " + cutoff + ". You can still register, and the office will find the right class.</p>" + go;
      }
    };
    checkIn.max = new Date().toISOString().slice(0, 10);
    checkIn.addEventListener("change", answer);
    checkIn.addEventListener("input", answer);
  }

  /* ======================================================================
     Registration
     ====================================================================== */
  var form = $("[data-reg]");
  if (!form) return;

  var STEP_NAMES = ["Start", "Family", "Children", "Pickup", "Review"];
  var panels = $$(".panel", form);
  var stepsNav = $("[data-steps]");
  var stepBtns = $$("button[data-go]", stepsNav);
  var stepFill = $(".rsteps__fill", stepsNav);
  var stepNow = $(".rsteps__now", stepsNav);
  var passCol = $("[data-pass-col]");
  var current = 0;

  var field = function (n) { return $('[data-f="' + n + '"]', form); };
  var getF = function (n) { var el = field(n); return el ? el.value.trim() : ""; };
  var setF = function (n, v) { var el = field(n); if (el && v != null) { el.value = v; clearBad(el); } };

  /* ---------- steps ---------- */
  function paintSteps() {
    stepBtns.forEach(function (b, i) {
      b.classList.toggle("is-done", i < current && current < 5);
      if (i === current) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      b.disabled = !(i < current && current < 5);
    });
    var pct = current >= 4 ? 100 : (current / 4) * 100;
    stepFill.style.width = pct + "%";
    stepNow.innerHTML = current < 5 ? "Step " + (current + 1) + " of 5 <span>· " + STEP_NAMES[current] + "</span>" : "Done";
    if (stepsNav.parentNode) stepsNav.parentNode.hidden = current === 5;
    passCol.classList.toggle("is-hidden-sm", current !== 5);
    paintPass();
  }
  function goTo(step, quiet) {
    var back = step < current;
    current = step;
    if (step === 4) renderReview();
    panels.forEach(function (p) {
      var on = +p.getAttribute("data-step") === step;
      p.classList.toggle("is-on", on);
      p.classList.toggle("is-back", on && back);
      p.hidden = !on;
    });
    paintSteps();
    if (quiet) return;
    var top = $(".reg__top").getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > top + 10) window.scrollTo({ top: top, behavior: reduce ? "auto" : "smooth" });
    var h = $('.panel[data-step="' + step + '"] h2', form);
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }
  stepBtns.forEach(function (b) { b.addEventListener("click", function () { var i = +b.getAttribute("data-go"); if (i < current) goTo(i); }); });
  form.addEventListener("click", function (e) {
    var ed = e.target.closest("[data-edit]");
    if (ed) { e.preventDefault(); goTo(+ed.getAttribute("data-edit")); }
  });

  /* ---------- checking fields ---------- */
  function markBad(el, msg) {
    var f = el.closest(".field"); if (!f) return;
    var err = $(".field__err", f);
    if (!err) { err = document.createElement("p"); err.className = "field__err"; f.appendChild(err); }
    err.textContent = msg;
    f.classList.remove("is-bad"); void f.offsetWidth; f.classList.add("is-bad");
    el.setAttribute("aria-invalid", "true");
  }
  function clearBad(el) { var f = el.closest(".field"); if (f) f.classList.remove("is-bad"); el.removeAttribute("aria-invalid"); }
  form.addEventListener("input", function (e) { if (e.target.matches("input, select")) clearBad(e.target); });
  form.addEventListener("change", function (e) { if (e.target.matches("input, select")) clearBad(e.target); });

  function validate(step) {
    var panel = $('.panel[data-step="' + step + '"]', form), first = null;
    $$("input[required], select[required]", panel).forEach(function (el) {
      if (el.offsetParent === null) return;
      var v = el.value.trim();
      if (!v) markBad(el, "Required");
      else if (el.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) markBad(el, "Enter a valid email");
      else if (el.type === "tel" && v.replace(/\D/g, "").length < 10) markBad(el, "Enter a 10-digit phone number");
      else return;
      first = first || el;
    });
    if (first) { first.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" }); first.focus({ preventScroll: true }); }
    return !first;
  }

  /* ---------- step 1: find your family ---------- */
  var members = window.ABO_MEMBERS || [];
  var hasRoster = members.length > 0;
  $$("[data-roster]").forEach(function (el) { el.hidden = !hasRoster; });
  $$("[data-no-roster]").forEach(function (el) { el.hidden = hasRoster; });

  var look = $("[data-lookup]"), menu = $("[data-lookup-menu]"), found = $("[data-found]");
  var matches = [], active = -1;
  var yearOf = function (s) { return s ? String(toDate(s).getFullYear()) : ""; };
  function match(q) {
    q = q.trim(); if (!q) return [];
    if (/^\d+$/.test(q)) {
      return members.filter(function (m) { return String(m.id) === q; })
        .concat(members.filter(function (m) { return String(m.id) !== q && String(m.id).indexOf(q) === 0; })).slice(0, 8);
    }
    var ql = q.toLowerCase(), starts = [], has = [];
    members.forEach(function (m) {
      var full = (m.firstName + " " + m.lastName).toLowerCase();
      if (m.firstName.toLowerCase().indexOf(ql) === 0 || m.lastName.toLowerCase().indexOf(ql) === 0 || full.indexOf(ql) === 0) starts.push(m);
      else if (full.indexOf(ql) > -1) has.push(m);
    });
    return starts.concat(has).slice(0, 8);
  }
  function hl(text, q) { var i = text.toLowerCase().indexOf(q.toLowerCase()); if (!q || i < 0) return esc(text); return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + q.length)) + "</mark>" + esc(text.slice(i + q.length)); }
  function showMenu(open) { menu.hidden = !open; look.setAttribute("aria-expanded", String(open)); }
  function setActive(i) { active = i; $$(".find__item", menu).forEach(function (it, j) { it.classList.toggle("is-active", j === i); if (j === i) it.scrollIntoView({ block: "nearest" }); }); }
  function renderMenu() {
    var q = look.value.trim(); matches = match(q); active = -1;
    if (!q) { showMenu(false); return; }
    if (!matches.length) { menu.innerHTML = '<p class="find__empty">No one by that name or number. Check the spelling, or continue as a new family below.</p>'; showMenu(true); return; }
    var num = /^\d+$/.test(q);
    menu.innerHTML = matches.map(function (m, i) {
      var e = membershipEligible(m.memberSince);
      var pill = e === true ? '<span class="pill pill--ok">Member</span>' : e === false ? '<span class="pill pill--no">Joined recently</span>' : '<span class="pill">On file</span>';
      var name = num ? esc(m.firstName + " " + m.lastName) : hl(m.firstName + " " + m.lastName, q);
      return '<button type="button" class="find__item" role="option" data-i="' + i + '"><span><b>' + name + "</b><small>#" + esc(m.id) + (m.memberSince ? " · member since " + yearOf(m.memberSince) : "") + "</small></span>" + pill + "</button>";
    }).join("");
    showMenu(true);
  }
  function pick(i) {
    var m = matches[i]; if (!m) return;
    look.value = m.firstName + " " + m.lastName; showMenu(false);
    setF("par_first", m.firstName); setF("par_last", m.lastName);
    setF("member_id", m.id); setF("member_since", m.memberSince || "");
    var e = membershipEligible(m.memberSince);
    found.innerHTML = '<div class="found' + (e === false ? " is-bad" : "") + '"><span class="found__mark">' + (e === false ? ICON.alert : ICON.check) + "</span><p><b>" + esc(m.firstName + " " + m.lastName) + "</b>, member #" + esc(m.id) + "." +
      (e === false ? " This membership is newer than six months, so the office will need to confirm." : " We’ve filled in the parent’s name for you.") + '</p><button type="button" class="remove" data-unpick aria-label="Clear">' + ICON.x + "</button></div>";
    if (!$(".kid", kidsList)) addKid(true);
    updateBanner(); paintPass();
  }
  if (look) {
    look.addEventListener("input", renderMenu);
    look.addEventListener("focus", function () { if (look.value.trim()) renderMenu(); });
    look.addEventListener("blur", function () { setTimeout(function () { showMenu(false); }, 150); });
    look.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" && matches.length) { e.preventDefault(); if (menu.hidden) renderMenu(); setActive(Math.min(active + 1, matches.length - 1)); }
      else if (e.key === "ArrowUp" && matches.length) { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
      else if (e.key === "Enter") { e.preventDefault(); if (!matches.length) matches = match(look.value); if (matches.length) pick(active < 0 ? 0 : active); }
      else if (e.key === "Escape") showMenu(false);
    });
    menu.addEventListener("mousedown", function (e) { var it = e.target.closest(".find__item"); if (it) { e.preventDefault(); pick(+it.getAttribute("data-i")); } });
    menu.addEventListener("mousemove", function (e) { var it = e.target.closest(".find__item"); if (it) setActive(+it.getAttribute("data-i")); });
    found.addEventListener("click", function (e) {
      if (!e.target.closest("[data-unpick]")) return;
      found.innerHTML = ""; look.value = ""; setF("member_id", ""); setF("member_since", ""); updateBanner(); look.focus();
    });
  }
  // without the member list (the public site), families type their Member ID and the month they joined
  var mId = $("[data-member-id]"), mSince = $("[data-member-since]");
  if (mId) mId.addEventListener("input", function () { setF("member_id", mId.value.trim()); });
  if (mSince) {
    mSince.max = new Date().toISOString().slice(0, 7);
    mSince.addEventListener("change", function () { setF("member_since", mSince.value ? mSince.value + "-01" : ""); updateBanner(); });
  }
  $("[data-new-family]").addEventListener("click", function () {
    setF("member_id", ""); setF("member_since", "");
    if (found) found.innerHTML = ""; if (look) look.value = ""; if (mId) mId.value = ""; if (mSince) mSince.value = "";
    updateBanner(); if (!$(".kid", kidsList)) addKid(true); goTo(1);
  });

  /* ---------- step 2: family ---------- */
  var banner = $("[data-member-banner]");
  function updateBanner() {
    if (membershipEligible(getF("member_since")) !== false) { banner.innerHTML = ""; return; }
    banner.innerHTML = '<div class="notice">' + ICON.alert + '<div><b>Not yet eligible</b><p>Pre-K is open to families who have been members since ' + fmt(CONFIG.membershipCutoff) + ' or earlier. If you think this is a mistake, please call the church office.</p></div></div>';
  }
  $("[data-is-parent]").addEventListener("change", function (e) {
    if (!e.target.checked) return;
    setF("par_first", getF("reg_first")); setF("par_last", getF("reg_last")); setF("par_rel", ["Mother", "Father", "Guardian"].indexOf(getF("reg_rel")) > -1 ? getF("reg_rel") : "");
    setF("par_phone", getF("reg_phone")); setF("par_email", getF("reg_email")); paintPass();
  });
  var coBtn = $("[data-coparent-toggle]"), coBlock = $("[data-coparent]");
  coBtn.addEventListener("click", function () {
    var open = coBlock.hidden; coBlock.hidden = !open;
    coBtn.setAttribute("aria-expanded", String(open));
    coBtn.querySelector("span").textContent = open ? "Remove the second parent" : "Add a second parent or guardian";
    coBtn.querySelector("i").style.transform = open ? "rotate(45deg)" : "";
  });

  /* ---------- step 3: children ---------- */
  var kidsList = $("[data-kids]"), addKidBtn = $("[data-add-kid]"), kidsMax = $("[data-kids-max]");
  var kidN = 0;
  function kidHTML(n) {
    var id = "k" + n;
    return '<div class="kid__head"><h3>Child <span data-kid-num>1</span></h3><span class="pill" data-kid-pill>Birthday needed</span>' +
      '<button type="button" class="remove" data-kid-remove aria-label="Remove this child">' + ICON.x + "</button></div>" +
      '<div class="form-grid form-grid--2">' +
      '<div class="field"><label for="' + id + 'f">First name <span class="field__req">*</span></label><input class="input" id="' + id + 'f" data-c="firstName" autocomplete="off" required></div>' +
      '<div class="field"><label for="' + id + 'l">Last name <span class="field__req">*</span></label><input class="input" id="' + id + 'l" data-c="lastName" autocomplete="off" required></div>' +
      '<div class="field"><label for="' + id + 'd">Date of birth <span class="field__req">*</span></label><input class="input" type="date" id="' + id + 'd" data-c="dob" required><p class="kid__age" data-kid-age></p></div>' +
      '<div class="field"><label for="' + id + 'g">Gender <span class="field__opt">(optional)</span></label><select class="select" id="' + id + 'g" data-c="gender"><option value="">Choose</option><option>Female</option><option>Male</option></select></div>' +
      '<div class="field"><label for="' + id + 'm">Child’s Member ID <span class="field__opt">(if any)</span></label><input class="input" id="' + id + 'm" data-c="memberId" inputmode="numeric" placeholder="e.g. 142"></div>' +
      '<div class="field"><label for="' + id + 'p">Came to Sunday School last year?</label><select class="select" id="' + id + 'p" data-c="priorYear"><option value="">Choose</option><option value="true">Yes</option><option value="false">No</option></select></div>' +
      '<div class="field span-2"><label for="' + id + 'a">Allergies</label><input class="input" id="' + id + 'a" data-c="allergies" placeholder="e.g. peanuts, dairy. Write “none” if none."></div>' +
      '<div class="field span-2"><label for="' + id + 'n">Anything our teachers should know? <span class="field__opt">(optional)</span></label><input class="input" id="' + id + 'n" data-c="notes" placeholder="Medical needs, comfort items, nicknames…"></div>' +
      "</div>";
  }
  function refreshKids() {
    var kids = $$(".kid", kidsList);
    kids.forEach(function (k, i) { $("[data-kid-num]", k).textContent = i + 1; $("[data-kid-remove]", k).hidden = kids.length < 2; });
    var full = kids.length >= CONFIG.maxChildren;
    addKidBtn.hidden = full;
    kidsMax.textContent = full ? "That’s the most for one form (" + CONFIG.maxChildren + "). For more children, please call the office." : "";
    paintPass();
  }
  function kidElig(k) {
    var r = childEligibility($('[data-c="dob"]', k).value), pill = $("[data-kid-pill]", k), age = $("[data-kid-age]", k), cut = fmt(CONFIG.prekAgeCutoff);
    var cls = "pill", txt = "Birthday needed", note = "", tone = "";
    if (r.status === "eligible") { cls += " pill--ok"; txt = "Pre-K · age " + r.age; note = "Will be " + r.age + " on " + cut + "."; }
    else if (r.status === "too_young") { cls += " pill--no"; txt = "Too young"; note = "Must be " + CONFIG.prekMinAge + " by " + cut + ". This child can join next year."; tone = "is-no"; }
    else if (r.status === "too_old") { cls += " pill--warn"; txt = "Age " + r.age; note = "Will be " + r.age + " by " + cut + ", older than Pre-K. The office will confirm the class."; tone = "is-warn"; }
    if (pill.textContent !== txt) { pill.className = cls + " is-new"; pill.textContent = txt; }
    age.className = "kid__age " + tone; age.textContent = note;
  }
  function addKid(quiet, data) {
    if ($$(".kid", kidsList).length >= CONFIG.maxChildren) return;
    var k = document.createElement("div"); k.className = "kid"; kidN++;
    k.innerHTML = kidHTML(kidN);
    if (quiet) k.style.animation = "none";
    kidsList.appendChild(k);
    if (data) Object.keys(data).forEach(function (key) { var el = $('[data-c="' + key + '"]', k); if (el) el.value = data[key]; });
    $('[data-c="dob"]', k).max = new Date().toISOString().slice(0, 10);
    $('[data-c="dob"]', k).addEventListener("change", function () { kidElig(k); paintPass(); });
    $('[data-c="firstName"]', k).addEventListener("input", paintPass);
    $('[data-c="lastName"]', k).addEventListener("input", paintPass);
    $("[data-kid-remove]", k).addEventListener("click", function () {
      k.classList.add("is-leaving");
      setTimeout(function () { k.remove(); refreshKids(); }, reduce ? 0 : 320);
    });
    kidElig(k); refreshKids();
    if (!quiet) $('[data-c="firstName"]', k).focus({ preventScroll: false });
  }
  addKidBtn.addEventListener("click", function () { addKid(false); });

  /* ---------- step 4: emergency and pickup ---------- */
  var whoN = 0;
  function addWho(kind, quiet) {
    var list = $(kind === "emergency" ? "[data-emergency]" : "[data-pickup]");
    var row = document.createElement("div"); row.className = "who"; whoN++;
    var id = "w" + whoN;
    row.innerHTML = '<div class="who__top"><span>' + (kind === "emergency" ? "Emergency contact" : "Pickup person") + '</span><button type="button" class="remove" data-who-remove aria-label="Remove">' + ICON.x + "</button></div>" +
      '<div class="form-grid">' +
      '<div class="field"><label for="' + id + 'n">Full name <span class="field__req">*</span></label><input class="input" id="' + id + 'n" data-k="name" autocomplete="off" required></div>' +
      '<div class="field"><label for="' + id + 'r">Relationship <span class="field__req">*</span></label><input class="input" id="' + id + 'r" data-k="relation" placeholder="e.g. Aunt" required></div>' +
      '<div class="field"><label for="' + id + 'p">Phone <span class="field__req">*</span></label><input class="input" type="tel" id="' + id + 'p" data-k="phone" autocomplete="off" placeholder="(404) 555-0100" required></div>' +
      "</div>";
    if (quiet) row.style.animation = "none";
    list.appendChild(row);
    $("[data-who-remove]", row).addEventListener("click", function () {
      if ($$(".who", list).length < 2) return;
      row.classList.add("is-leaving");
      setTimeout(function () { row.remove(); refreshWho(list); paintPass(); }, reduce ? 0 : 320);
    });
    $('[data-k="name"]', row).addEventListener("input", paintPass);
    refreshWho(list);
    if (!quiet) $('[data-k="name"]', row).focus();
    paintPass();
  }
  function refreshWho(list) { var rows = $$(".who", list); rows.forEach(function (r) { $("[data-who-remove]", r).hidden = rows.length < 2; }); }
  $("[data-add-emergency]").addEventListener("click", function () { addWho("emergency"); });
  $("[data-add-pickup]").addEventListener("click", function () { addWho("pickup"); });

  /* ---------- gather everything (same shape as before) ---------- */
  function collect() {
    var children = $$(".kid", kidsList).map(function (k) {
      var g = function (key) { return $('[data-c="' + key + '"]', k).value.trim(); };
      return { firstName: g("firstName"), lastName: g("lastName"), dob: g("dob"), gender: g("gender"), memberId: g("memberId"), priorYear: g("priorYear"), allergies: g("allergies"), notes: g("notes"), elig: childEligibility(g("dob")) };
    });
    var people = function (sel) {
      return $$(".who", $(sel)).map(function (r) { return { name: $('[data-k="name"]', r).value.trim(), relation: $('[data-k="relation"]', r).value.trim(), phone: $('[data-k="phone"]', r).value.trim() }; }).filter(function (c) { return c.name; });
    };
    var photo = $('input[name="photo"]:checked', form);
    return {
      registrant: { firstName: getF("reg_first"), lastName: getF("reg_last"), relationship: getF("reg_rel"), phone: getF("reg_phone"), email: getF("reg_email") },
      parent: { firstName: getF("par_first"), lastName: getF("par_last"), relationship: getF("par_rel"), phone: getF("par_phone"), email: getF("par_email") },
      coParent: coBlock.hidden ? null : { firstName: getF("co_first"), lastName: getF("co_last"), relationship: getF("co_rel"), phone: getF("co_phone"), email: getF("co_email") },
      memberId: getF("member_id"), memberSince: getF("member_since"),
      address: { street: getF("addr"), city: getF("city"), state: getF("state"), zip: getF("zip") },
      children: children, emergency: people("[data-emergency]"), pickups: people("[data-pickup]"),
      pickupPassword: getF("pickup_pw"), photoConsent: photo ? photo.value : "", programYear: CONFIG.programYearLabel
    };
  }

  /* ---------- the pass ---------- */
  var pass = $("[data-pass]");
  function pillFor(e) {
    if (e.status === "eligible") return '<span class="pill pill--ok">Pre-K · ' + e.age + "</span>";
    if (e.status === "too_young") return '<span class="pill pill--no">Too young</span>';
    if (e.status === "too_old") return '<span class="pill pill--warn">Age ' + e.age + "</span>";
    return '<span class="pill">Birthday?</span>';
  }
  var lastKids = "";
  function paintPass() {
    if (!pass) return;
    var d = collect();
    var fam = [d.parent.firstName, d.parent.lastName].join(" ").trim() || [d.registrant.firstName, d.registrant.lastName].join(" ").trim();
    var famEl = $("[data-pass-family]", pass);
    famEl.textContent = fam ? fam + (d.memberId ? " · #" + d.memberId : "") : "Your family";
    famEl.classList.toggle("is-empty", !fam);
    var kids = d.children.filter(function (c) { return c.firstName || c.dob; });
    var kidsHTML = kids.length ? kids.map(function (c) { return '<div class="pass__kid"><b>' + esc(c.firstName || "Your child") + "</b>" + pillFor(c.elig) + "</div>"; }).join("") : '<p class="is-empty">Added in step 3</p>';
    if (kidsHTML !== lastKids) { $("[data-pass-kids]", pass).innerHTML = kidsHTML; lastKids = kidsHTML; }
    var pick = d.pickups.length, em = d.emergency.length;
    var pickEl = $("[data-pass-pickup]", pass);
    pickEl.textContent = pick || em ? (pick ? pick + " pickup " + (pick === 1 ? "person" : "people") : "No pickup yet") + (em ? " · " + em + " emergency" : "") : "Added in step 4";
    pickEl.classList.toggle("is-empty", !(pick || em));
    $("[data-pass-step]", pass).textContent = current < 5 ? "Step " + (current + 1) + " of 5" : "Registered";
  }
  form.addEventListener("input", function (e) { if (e.target.matches('[data-f^="par_"], [data-f^="reg_"]')) paintPass(); });

  /* ---------- review ---------- */
  function dl(pairs) { return "<dl>" + pairs.map(function (p) { return "<dt>" + esc(p[0]) + "</dt><dd>" + (p[1] ? esc(p[1]) : "—") + "</dd>"; }).join("") + "</dl>"; }
  function card(title, step, inner) { return '<section class="rv"><div class="rv__head"><h3>' + esc(title) + '</h3><a href="#" class="rv__edit" data-edit="' + step + '">Edit</a></div>' + inner + "</section>"; }
  function renderReview() {
    var d = collect(), a = d.address, h = "";
    h += card("Filled in by", 1, dl([["Name", d.registrant.firstName + " " + d.registrant.lastName], ["Relationship", d.registrant.relationship], ["Phone", d.registrant.phone], ["Email", d.registrant.email]]));
    var fam = [["Parent / guardian", (d.parent.firstName + " " + d.parent.lastName).trim() + (d.parent.relationship ? " (" + d.parent.relationship + ")" : "")], ["Phone", d.parent.phone], ["Email", d.parent.email]];
    if (d.coParent && d.coParent.firstName) fam.push(["Second parent", (d.coParent.firstName + " " + d.coParent.lastName).trim() + (d.coParent.relationship ? " (" + d.coParent.relationship + ")" : "")], ["Phone", d.coParent.phone]);
    fam.push(["Member ID", d.memberId], ["Member since", d.memberSince ? fmt(d.memberSince) : ""], ["Address", [a.street, a.city, (a.state + " " + a.zip).trim()].filter(Boolean).join(", ")]);
    h += card("Family", 1, dl(fam));
    h += card("Children (" + d.children.length + ")", 2, d.children.map(function (c) {
      return '<div class="rv__kid"><div class="rv__kid-name">' + esc((c.firstName + " " + c.lastName).trim() || "Child") + pillFor(c.elig) + "</div>" +
        dl([["Birthday", c.dob ? fmt(c.dob) : ""], ["Gender", c.gender], ["Last year", c.priorYear === "true" ? "Yes" : c.priorYear === "false" ? "No" : ""], ["Allergies", c.allergies], ["Notes", c.notes]]) + "</div>";
    }).join(""));
    var ppl = d.emergency.map(function (c) { return ["Emergency · " + c.relation, c.name + ", " + c.phone]; })
      .concat(d.pickups.map(function (c) { return ["Pickup · " + c.relation, c.name + ", " + c.phone]; }));
    ppl.push(["Pickup password", d.pickupPassword ? "Set" : "Not set"], ["Photos", d.photoConsent]);
    h += card("Emergency & pickup", 3, dl(ppl));
    $("[data-review]").innerHTML = h;
  }

  /* ---------- next / back ---------- */
  $$("[data-next]", form).forEach(function (b) {
    b.addEventListener("click", function () {
      if (current === 1) {
        if (!validate(1)) return;
        if (membershipEligible(getF("member_since")) === false) { updateBanner(); banner.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
      }
      if (current === 2) {
        if (!$(".kid", kidsList)) addKid(true);
        if (!validate(2)) return;
      }
      if (current === 3) {
        if (!$(".who", $("[data-emergency]"))) addWho("emergency");
        if (!$(".who", $("[data-pickup]"))) addWho("pickup");
        if (!validate(3)) return;
      }
      if (current === 0 && !$(".kid", kidsList)) addKid(true);
      if (current < 4) goTo(current + 1);
    });
  });
  $$("[data-back]", form).forEach(function (b) { b.addEventListener("click", function () { if (current > 0) goTo(current - 1); }); });

  /* ---------- submit ---------- */
  var errBox = $("[data-submit-error]");
  $$(".consent", form).forEach(function (c) { c.addEventListener("change", function () { errBox.innerHTML = ""; }); });
  function issues() {
    var d = collect(), out = [];
    if (membershipEligible(d.memberSince) === false) out.push("Your family doesn’t yet meet the six-month membership rule.");
    if (!d.children.length) out.push("Add at least one child.");
    d.children.forEach(function (c, i) { if (c.elig.status === "too_young") out.push((c.firstName || "Child " + (i + 1)) + " isn’t old enough for Pre-K this year. Please remove them from this form."); });
    if (!d.emergency.length) out.push("Add at least one emergency contact.");
    if (!d.pickups.length) out.push("Add at least one pickup person.");
    if (!$$(".consent", form).every(function (c) { return c.checked; })) out.push("Tick all three boxes above.");
    return out;
  }
  var submitBtn = $("[data-submit]");
  submitBtn.addEventListener("click", function () {
    var list = issues();
    if (list.length) {
      errBox.innerHTML = '<div class="notice">' + ICON.alert + "<div><b>Almost there</b><ul>" + list.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul></div></div>";
      errBox.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      return;
    }
    submitBtn.disabled = true;
    submitBtn.setAttribute("aria-busy", "true");
    $(".btn__roll > span", submitBtn).textContent = "Sending…";
    var payload = collect();
    var ref = "ABO-PK-" + new Date().getFullYear() + "-" + Math.random().toString(36).slice(2, 7).toUpperCase();
    payload.reference = ref; payload.submittedAt = new Date().toISOString();
    try { var all = JSON.parse(localStorage.getItem("abo_prek_registrations") || "[]"); all.push(payload); localStorage.setItem("abo_prek_registrations", JSON.stringify(all)); } catch (e) {}
    var finish = function () {
      window._lastPayload = payload;
      $("[data-ref]").textContent = ref;
      $("[data-pass-ref]", pass).textContent = ref;
      goTo(5);
      pass.classList.add("is-stamped");
    };
    if (CONFIG.submitEndpoint) {
      fetch(CONFIG.submitEndpoint, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) })
        .catch(function () {}).then(finish);
    } else finish();
  });
  $("[data-print]").addEventListener("click", function () { window.print(); });
  $("[data-download]").addEventListener("click", function () {
    var p = window._lastPayload; if (!p) return;
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }));
    a.download = (p.reference || "abo-prek-registration") + ".json"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  $("[data-again]").addEventListener("click", function () { location.reload(); });

  /* ---------- start ---------- */
  addWho("emergency", true); addWho("pickup", true);
  goTo(0, true);
})();

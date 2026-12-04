/* ATLABO checkout: shows the gift chosen on donate.html and how to pay for it.
   Today card payments are taken on the church's existing giving page (atlantaabo.org/Donate),
   so the page shows those steps. When a payment processor is connected, set CONFIG.processor and
   the full checkout below is shown instead; its secure card or bank form mounts in [data-co-element].
   Add ?preview=1 to the URL to see the full checkout as a design preview. Nothing is charged or sent. */
(function () {
  "use strict";

  var CONFIG = {
    processor: null,                       // e.g. { name: "Stripe", publishableKey: "pk_live_…", intentUrl: "/api/give" }
    handoffUrl: "https://atlantaabo.org/Donate",
    // Processing fees used for "cover the fee". Set these to the church's actual rates.
    fees: {
      card: { pct: 0.022, fixed: 0.30 },      // nonprofit card rate
      bank: { pct: 0.008, fixed: 0, cap: 5 }  // ACH bank debit
    }
  };

  var PURPOSES = {
    tithe:    { name: "Tithe", word: "tithe", am: "አስራት", form: "Tithe", desc: "A tenth of what God has given you, offered back through His Church." },
    monthly:  { name: "Monthly contribution", word: "monthly contribution", am: "ወርሀዊ አስተዋጽዖ", form: "Monthly Contribution Due", desc: "The regular monthly gift that sustains the life of the parish." },
    oblation: { name: "Oblation", word: "oblation", am: "መባዕ", form: "Oblation", desc: "An offering brought to the church in thanksgiving or for a feast." },
    pledge:   { name: "Pledge", word: "pledge", am: "ቃል የተገባ", form: "Pledge Fulfillment", desc: "Completing a pledge you have made to the church." },
    vow:      { name: "Vow", word: "vow", am: "ስዕለት", form: "Vow", desc: "Fulfilling a vow made in prayer." },
    fithat:   { name: "Fithat", word: "fithat offering", am: "ፍትሀት", form: "Wake", desc: "An offering for prayers for the departed." }
  };

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  // The site animates the same on every computer, the way Rocky Creek's site does. To follow the
  // visitor's "reduce motion" setting again, set this back to window.matchMedia("(prefers-reduced-motion: reduce)").matches
  var reduce = false;
  var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  var short = function (n) { return n % 1 ? money.format(n) : money.format(n).replace(/\.00$/, ""); };
  var set = function (sel, text) { $$(sel).forEach(function (el) { el.textContent = text; }); };

  // ---- the gift, from the URL
  var q = new URLSearchParams(location.search);
  var key = (q.get("for") || "tithe").replace(/[^a-z]/g, "");
  var p = PURPOSES[key] || PURPOSES.tithe;
  if (!PURPOSES[key]) key = "tithe";
  var amount = Math.round(Math.max(0, parseFloat(q.get("amount")) || 0) * 100) / 100;
  if (!amount) amount = 100;
  amount = Math.min(amount, 99999999);
  var monthly = q.get("freq") === "monthly";
  var preview = q.get("preview") === "1";
  var mode = CONFIG.processor || preview ? "pay" : "handoff";

  var edit = "donate.html?for=" + key + "&amount=" + amount + "&freq=" + (monthly ? "monthly" : "once") + "#give";
  $$("[data-co-edit]").forEach(function (a) { a.href = edit; });

  set("[data-co-name]", p.name);
  set("[data-co-am]", p.am);
  set("[data-co-desc]", p.desc);
  set("[data-co-giftamt]", short(amount));
  set("[data-co-formname]", p.form + " (" + p.am + ")");
  set("[data-co-plain]", amount % 1 ? amount.toFixed(2) : String(amount));
  $("[data-co-per]").hidden = !monthly;
  $("[data-co-total-per]").hidden = !monthly;
  $("[data-co-monthlynote]").hidden = !monthly;
  $("[data-co-handoff]").href = CONFIG.handoffUrl;
  document.title = short(amount) + " " + p.word + " · Checkout · ATLABO Cathedral";

  // ---- totals: the fee covered depends on how they pay
  var form = $('[data-co-view="pay"]');
  var cover = $("[data-co-cover]");
  var method = function () { var m = $('input[name="method"]:checked', form); return m ? m.value : "card"; };
  var feeFor = function (m) {
    var f = CONFIG.fees[m] || CONFIG.fees.card;
    var fee = (amount + f.fixed) / (1 - f.pct) - amount;   // so that after the fee the church receives the full gift
    if (f.cap) fee = Math.min(fee, f.cap);
    return Math.ceil(fee * 100) / 100;
  };
  var total = function () { return mode === "pay" && cover.checked ? amount + feeFor(method()) : amount; };

  var amountEl = $("[data-co-amount]");
  var shown = amount;
  var countTo = function (to) {
    // the big number counts to its new value
    if (reduce || Math.abs(to - shown) < 0.01) { shown = to; amountEl.textContent = short(to); return; }
    var from = shown, t0 = performance.now(), dur = 520;
    shown = to;
    (function tick(now) {
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      var v = from + (to - from) * e;
      amountEl.textContent = k < 1 ? money.format(v) : short(to);
      if (k < 1) requestAnimationFrame(tick);
    })(t0);
  };

  var render = function () {
    var fee = feeFor(method());
    var covered = mode === "pay" && cover.checked;
    set("[data-co-coveramt]", money.format(fee));
    set("[data-co-gift]", money.format(amount));
    set("[data-co-fee]", money.format(fee));
    $("[data-co-feeline]").hidden = !covered;
    set("[data-co-total]", money.format(total()));
    set("[data-co-paylabel]", "Give " + money.format(total()) + (monthly ? " a month" : ""));
    countTo(total());
  };

  amountEl.textContent = short(amount);
  $$("[data-co-view]").forEach(function (v) { v.hidden = v.getAttribute("data-co-view") !== mode; });
  $("[data-co-preview]").hidden = !preview;

  if (mode === "pay") {
    form.addEventListener("change", function (e) {
      if (e.target.name === "method") {
        $$("[data-co-mock]").forEach(function (m) { m.hidden = m.getAttribute("data-co-mock") !== method(); });
      }
      render();
    });

    var errorEl = $("[data-co-error]");
    var payBtn = $("[data-co-pay]");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var bad = $$("input[required]", form).filter(function (i) { return !i.value.trim() || (i.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.value.trim())); });
      $$(".fld", form).forEach(function (f) { f.classList.remove("is-bad"); });
      bad.forEach(function (i) { i.closest(".fld").classList.add("is-bad"); });
      if (bad.length) {
        errorEl.hidden = false;
        errorEl.textContent = bad[0].type === "email" && bad[0].value ? "Please check your email address." : "Please fill in your name and email.";
        bad[0].focus();
        return;
      }
      errorEl.hidden = true;
      if (CONFIG.processor && !preview) {
        // Connect the processor here: create the payment on the server (CONFIG.processor.intentUrl),
        // confirm it with the processor's form in [data-co-element], then call done().
        errorEl.hidden = false;
        errorEl.textContent = "Online payments are not connected yet.";
        return;
      }
      payBtn.classList.add("is-busy");
      payBtn.disabled = true;
      setTimeout(function () { done(); }, 1100);
    });
  }

  function done() {
    var first = $("#co-first").value.trim() || "friend";
    set("[data-co-first]", first);
    set("[data-co-email]", $("#co-email").value.trim());
    set("[data-co-r-for]", p.name + (monthly ? ", every month" : ""));
    set("[data-co-r-amt]", money.format(total()));
    set("[data-co-r-method]", method() === "bank" ? "Bank account" : "Card");
    set("[data-co-r-date]", new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date()));
    set("[data-co-r-ref]", (preview ? "PREVIEW-" : "ATL-") + Math.random().toString(36).slice(2, 8).toUpperCase());
    $$("[data-co-view]").forEach(function (v) { v.hidden = v.getAttribute("data-co-view") !== "done"; });
    $$("[data-co-edit]").forEach(function (a) { a.hidden = a.classList.contains("co__change"); });
    var main = $("#co-main");
    main.focus({ preventScroll: true });
    window.scrollTo({ top: main.getBoundingClientRect().top + window.scrollY - 10, behavior: reduce ? "auto" : "smooth" });
  }

  $("[data-co-print]").addEventListener("click", function () { window.print(); });

  render();
  document.documentElement.classList.add("co-ready");
})();

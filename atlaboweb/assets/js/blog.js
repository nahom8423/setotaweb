/* ==========================================================================
   ATLABO blog
   - Blog index (blog/blog.html): latest post, search and the numbered list.
   - Post page (blog/blogpagetemp.html?post=<id>&lang=en|am|both): one post,
     in English, Amharic, or both side by side.
   Posts come from window.BLOG_POSTS (blog/posts-data.js, the Amharic originals)
   and window.BLOG_TRANSLATIONS (blog/blog-i18n.js, the English versions).
   The reading language comes from ?lang= or the visitor's last choice.
   ========================================================================== */
(function () {
  "use strict";
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var reveal = function (els) { if (window.ATLABO_reveal) window.ATLABO_reveal(els); else els.forEach(function (el) { el.classList.add("is-in"); }); };
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var KEY = "atlabo_blog_lang";
  var TR = window.BLOG_TRANSLATIONS || {};
  var UI = {
    en: {
      latest: "Latest", read: "Read the post", search: "Search the blog", posts: " posts",
      none: "No posts match that search. Try another word.",
      back: "Back to the blog", next: "Read this next.", all: "All posts", blog: "Blog",
      empty: "The English version of this post is coming soon."
    },
    am: {
      latest: "የቅርብ ጊዜ", read: "ሙሉ ጽሁፉን አንብብ", search: "ርዕሶችን ፈልግ", posts: " ጽሁፎች",
      none: "ምንም ጽሁፍ አልተገኘም። ሌላ ቃል በመጠቀም እንደገና ይፈልጉ።",
      back: "ወደ ብሎግ ተመለስ", next: "ቀጣይ ያንብቡ", all: "ሁሉም ጽሁፎች", blog: "ብሎግ",
      empty: "የአማርኛ ይዘት በቅርቡ ይጨመራል።"
    }
  };
  var ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  // Posts, without exact duplicates (same title and text)
  var seen = {};
  var POSTS = (Array.isArray(window.BLOG_POSTS) ? window.BLOG_POSTS : []).filter(function (p) {
    var k = (p.title || "") + "\n" + (p.content || []).join("\n");
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  });

  // localStorage can be blocked (private browsing, strict settings)
  var save = function (v) { try { localStorage.setItem(KEY, v); } catch (e) { /* ignore */ } };
  var load = function () { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  var MODES = { en: 1, am: 1, both: 1 };
  var mode = (function () {
    var q = new URLSearchParams(location.search).get("lang");
    if (MODES[q]) { save(q); return q; }
    var s = load();
    return MODES[s] ? s : "en";
  })();
  // the index and the list read in one language; "both" lists in English
  var listLang = function () { return mode === "am" ? "am" : "en"; };

  // Only show real dates, not placeholders like "Post 2" or "Recent Post"
  var realDate = function (s) { return /\b(19|20)\d{2}\b/.test(s || "") ? s : ""; };

  function local(p, l) {
    var t = TR[p.id] || {};
    var am = Array.isArray(p.content) && p.content.length ? p.content : null;
    var en = Array.isArray(t.content_en) && t.content_en.length ? t.content_en : null;
    if (l === "am") {
      return {
        title: p.title, titleLang: "am", alt: t.title_en || "", altLang: "en",
        excerpt: p.excerpt, excerptLang: "am", date: realDate(p.date), read: t.readTime_en || p.readTime || "",
        content: am, lang: "am", am: am, en: en
      };
    }
    return {
      title: t.title_en || p.title, titleLang: t.title_en ? "en" : "am", alt: t.title_en ? p.title : "", altLang: "am",
      excerpt: t.excerpt_en || p.excerpt, excerptLang: t.excerpt_en ? "en" : "am",
      date: realDate(t.date_en || p.date), read: t.readTime_en || p.readTime || "",
      content: en, lang: "en", am: am, en: en
    };
  }

  var href = function (p) { return "blogpagetemp.html?post=" + encodeURIComponent(p.id) + "&lang=" + mode; };
  // web-sized copies made by tools/build_blog_images.py; the original is the fallback
  var sized = function (src, w) { return String(src || "").replace(/\.(png|jpe?g|webp)$/i, "-" + w + ".webp"); };
  var picture = function (src, w, lazy) {
    return '<img src="' + esc(sized(src, w)) + '" data-fallback="' + esc(src) + '" alt="" decoding="async"' + (lazy ? ' loading="lazy"' : "") + ">";
  };
  var fallbacks = function (scope) {
    $$("img[data-fallback]", scope).forEach(function (img) {
      img.addEventListener("error", function () {
        var f = img.getAttribute("data-fallback");
        img.removeAttribute("data-fallback");
        if (f && img.getAttribute("src") !== f) img.src = f;
      }, { once: true });
    });
  };
  var haystack = function (p) {
    var t = TR[p.id] || {};
    return [p.title, p.excerpt, t.title_en, t.excerpt_en].join(" ").toLowerCase();
  };
  var two = function (n) { return (n < 10 ? "0" : "") + n; };

  function row(p, i) {
    var L = local(p, listLang());
    var n = POSTS.indexOf(p) + 1;
    return '<li data-reveal style="--d:' + (Math.min(i, 6) * 0.05).toFixed(2) + 's" data-search="' + esc(haystack(p)) + '">' +
      '<a class="bl__row" href="' + href(p) + '" data-img="' + esc(sized(p.image, 640)) + '">' +
      '<span class="bl__thumb arch" aria-hidden="true">' + picture(p.image, 640, true) + "</span>" +
      '<span class="bl__n"><b>' + two(n) + "</b>" + (L.read ? "<span>" + esc(L.read) + "</span>" : "") + "</span>" +
      '<span class="bl__t" lang="' + L.titleLang + '">' + esc(L.title) + "</span>" +
      '<span class="bl__x" lang="' + L.excerptLang + '">' + esc(L.excerpt) + "</span>" +
      '<span class="bl__r">' + esc(L.read) + "</span>" +
      '<span class="bl__go" aria-hidden="true">' + ARROW + "</span>" +
      "</a></li>";
  }

  function setToggles(scope, value) {
    $$("[data-lang]", scope).forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === value)); });
  }

  /* Arched preview that follows the cursor over a list (desktop, mouse only) */
  function peek(list) {
    if (reduce || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    var wide = window.matchMedia("(min-width: 1000px)");
    var fl = document.createElement("div");
    fl.className = "bpeek arch";
    fl.setAttribute("aria-hidden", "true");
    var img = document.createElement("img");
    img.alt = ""; img.decoding = "async";
    fl.appendChild(img);
    document.body.appendChild(fl);
    var lerp = function (a, b, t) { return a + (b - a) * t; };
    var x = 0, y = 0, tx = 0, ty = 0, on = false, raf = 0, src = "", warmed = false, minX = 0, cur = null;
    // keep the preview clear of the title the visitor is reading: it rides beside it
    function titleEdge(r) {
      var t = $(".bl__t", r);
      if (!t) return 0;
      var range = document.createRange();
      range.selectNodeContents(t);
      return range.getBoundingClientRect().right + 40;
    }
    function aim(e) {
      tx = Math.min(Math.max(e.clientX + 32, minX), window.innerWidth - fl.offsetWidth - 16);
      ty = e.clientY - fl.offsetHeight * 0.55;
    }
    function loop() {
      x = lerp(x, tx, 0.16); y = lerp(y, ty, 0.16);
      var tilt = Math.max(-6, Math.min(6, (tx - x) * 0.04));
      fl.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) rotate(" + tilt.toFixed(2) + "deg)";
      raf = (on || Math.abs(tx - x) > 0.4 || Math.abs(ty - y) > 0.4) ? requestAnimationFrame(loop) : 0;
    }
    function hide() { on = false; cur = null; fl.classList.remove("is-on"); }
    list.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse" || !wide.matches) return;
      var r = e.target.closest && e.target.closest(".bl__row");
      if (!r) { hide(); return; }
      if (!warmed) { warmed = true; $$(".bl__row", list).forEach(function (a) { new Image().src = a.getAttribute("data-img"); }); }
      if (r !== cur) { cur = r; minX = titleEdge(r); }
      var next = r.getAttribute("data-img");
      if (next !== src) { img.src = next; src = next; }
      aim(e);
      if (!on) { x = tx; y = ty; on = true; fl.classList.add("is-on"); }
      if (!raf) raf = requestAnimationFrame(loop);
    });
    list.addEventListener("pointerleave", hide);
    window.addEventListener("scroll", function () { if (on) hide(); }, { passive: true });
  }

  /* ---------- Blog index ---------- */
  var index = $("[data-blog-index]");
  if (index) {
    var featWrap = $("[data-blog-featured-wrap]", index);
    var feat = $("[data-blog-featured]", index);
    var grid = $("[data-blog-grid]", index);
    var search = $("[data-blog-search]", index);
    var empty = $("[data-blog-empty]", index);
    var status = $("[data-blog-status]", index);
    var count = $("[data-blog-count]", index);

    var filter = function () {
      var terms = (search && search.value || "").toLowerCase().split(/\s+/).filter(Boolean);
      var shown = 0;
      $$("li", grid).forEach(function (c) {
        var hay = c.getAttribute("data-search") || "";
        var ok = !terms.length || terms.every(function (t) { return hay.indexOf(t) !== -1; });
        c.hidden = !ok;
        if (ok) shown++;
      });
      var l = listLang();
      if (empty) { empty.hidden = !terms.length || shown > 0; empty.textContent = UI[l].none; empty.setAttribute("lang", l); }
      if (status) status.textContent = terms.length ? shown + " of " + POSTS.length + " posts match" : "";
    };

    var renderIndex = function () {
      var l = listLang();
      setToggles(index, l);
      if (search) search.placeholder = UI[l].search;
      if (count) count.textContent = POSTS.length ? two(POSTS.length) + UI[l].posts : "";
      if (count) count.setAttribute("lang", l);
      if (!POSTS.length) { if (featWrap) featWrap.hidden = true; return; }
      var p = POSTS[0], L = local(p, l);
      feat.innerHTML =
        '<a class="blead" href="' + href(p) + '">' +
        '<span class="arch" data-reveal-img>' + picture(p.image, 1200, false) + "</span>" +
        '<span class="blead__body">' +
        '<span class="blead__kicker" data-reveal' + (l === "am" ? ' lang="am"' : "") + "><b>" + esc(UI[l].latest) + "</b>" +
        [L.date, L.read].filter(Boolean).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</span>" +
        '<h2 lang="' + L.titleLang + '" data-reveal style="--d:.08s">' + esc(L.title) + "</h2>" +
        (L.alt ? '<span class="blead__alt" lang="' + L.altLang + '" data-reveal style="--d:.14s">' + esc(L.alt) + "</span>" : "") +
        '<span class="blead__excerpt" lang="' + L.excerptLang + '" data-reveal style="--d:.2s">' + esc(L.excerpt) + "</span>" +
        '<span class="btn btn--ink" data-reveal style="--d:.26s"' + (l === "am" ? ' lang="am"' : "") + '><span class="btn__roll"><span>' + esc(UI[l].read) + "</span></span></span>" +
        "</span></a>";
      grid.innerHTML = POSTS.map(row).join("");
      fallbacks(index);
      filter();
      reveal($$("[data-reveal], [data-reveal-img]", feat).concat($$("[data-reveal]", grid)));
    };

    if (search) search.addEventListener("input", filter);
    $$("[data-lang]", index).forEach(function (b) {
      b.addEventListener("click", function () {
        var v = b.getAttribute("data-lang");
        if (v === listLang()) return;
        mode = v;
        save(v);
        renderIndex();
      });
    });
    renderIndex();
    peek(grid);
  }

  /* ---------- Post page ---------- */
  var page = $("[data-blog-post]");
  if (!page) return;

  var P = function (name) { return $('[data-p="' + name + '"]', page); };
  var wanted = new URLSearchParams(location.search).get("post");
  var post = POSTS.filter(function (p) { return p.id === wanted; })[0] || (wanted ? null : POSTS[0]);

  // A short line with no closing punctuation is a section heading in these posts
  var isHead = function (t) { t = String(t || "").trim(); return t.length > 0 && t.length < 80 && !/[.!?…።፧!?"”»›'’)]$/.test(t); };
  // Scripture references (John 3:16, 1 Cor 3:16,17 / ዮሐ 3፥1), run on escaped text
  var REF_EN = /\b((?:[1-3] )?[A-Z][a-z]{1,11}\.? \d{1,3}:\d{1,3}(?:\s?[-–,]\s?\d{1,3})*)/g;
  var REF_AM = /((?:[1-3]ኛ? ?)?[ሀ-ፚ]{1,6} ?\d{1,3}[፥፡:] ?\d{1,3}(?:\s?[-–,]\s?\d{1,3})*)/g;
  var refs = function (html, l) { return html.replace(l === "am" ? REF_AM : REF_EN, '<span class="ref">$1</span>'); };
  var block = function (text, l) {
    var tag = isHead(text) ? "h2" : "p";
    return "<" + tag + ' lang="' + l + '">' + refs(esc(text), l) + "</" + tag + ">";
  };

  var first = true;
  function renderPost() {
    setToggles(page, mode);
    if (!post) {
      P("title").textContent = "This post could not be found.";
      P("body").innerHTML = '<p>It may have moved. <a class="text-link" href="blog.html">See all posts</a>.</p>';
      $$(".bpost-tools, .bcover, .bend__row .bshare", page).forEach(function (el) { el.hidden = true; });
      return;
    }
    var l = mode === "am" ? "am" : "en";
    var L = local(post, l);
    document.title = L.title + " · Blog · ATLABO Cathedral";
    P("crumb-home").textContent = UI[l].blog;
    P("meta").textContent = [L.date, L.read].filter(Boolean).join(" · ");
    P("title").textContent = L.title;
    P("title").setAttribute("lang", L.titleLang);
    var alt = P("alt");
    alt.hidden = !L.alt;
    alt.textContent = L.alt;
    alt.setAttribute("lang", L.altLang);

    var cover = P("cover");
    if (cover && post.image && cover.getAttribute("data-src") !== post.image) {
      cover.setAttribute("data-src", post.image);
      cover.setAttribute("data-fallback", post.image);
      cover.src = sized(post.image, 1200);
      fallbacks(cover.parentNode);
    }

    var body = P("body");
    var html = "";
    if (mode === "both" && L.am && L.en) {
      body.removeAttribute("lang");
      html = '<div class="bpair bpair--head" aria-hidden="true"><span lang="am">አማርኛ</span><span>English</span></div>';
      for (var i = 0; i < Math.max(L.am.length, L.en.length); i++) {
        html += '<div class="bpair">' + (L.am[i] != null ? block(L.am[i], "am") : "<div></div>") + (L.en[i] != null ? block(L.en[i], "en") : "<div></div>") + "</div>";
      }
      body.setAttribute("data-mode", "both");
    } else {
      var content = L.content || (mode === "both" ? (L.en || L.am) : null);
      var cl = L.content ? L.lang : (content === L.am ? "am" : l);
      body.setAttribute("lang", content ? cl : l);
      body.setAttribute("data-mode", content ? cl : "none");
      html = content ? content.map(function (t) { return block(t, cl); }).join("") : "<p>" + esc(UI[l].empty) + "</p>";
    }
    body.innerHTML = html;
    if (!first && !reduce) {
      body.classList.remove("is-swap");
      void body.offsetWidth;
      body.classList.add("is-swap");
    }

    var back = P("back-label");
    if (back) { back.textContent = UI[l].back; back.setAttribute("lang", l); }
    var all = P("all-label");
    if (all) { all.textContent = UI[l].all; all.setAttribute("lang", l); }

    var idx = POSTS.indexOf(post);
    var next = [1, 2, 3].map(function (d) { return POSTS[(idx + d) % POSTS.length]; }).filter(function (p, k, a) { return p !== post && a.indexOf(p) === k; });
    if (next.length) {
      P("next-title").textContent = UI[l].next;
      P("next-title").setAttribute("lang", l);
      P("next").innerHTML = next.map(row).join("");
      fallbacks(P("next"));
      reveal($$("[data-reveal]", P("next")));
      P("next-wrap").hidden = false;
    }
    try { history.replaceState(null, "", "?post=" + encodeURIComponent(post.id) + "&lang=" + mode); } catch (e) { /* file:// */ }
    first = false;
  }

  $$("[data-lang]", page).forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-lang");
      if (v === mode) return;
      mode = v;
      save(v);
      renderPost();
    });
  });
  renderPost();
  reveal([P("title")]);
  peek(P("next"));

  /* Reading progress: a thin red line across the top, driven by scroll */
  var bar = $("[data-readbar]", page);
  var art = $("article", page);
  if (bar && art) {
    var ticking = false;
    var update = function () {
      ticking = false;
      var r = art.getBoundingClientRect();
      var total = r.height - window.innerHeight * 0.6;
      var p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
      bar.style.transform = "scaleX(" + p.toFixed(4) + ")";
    };
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* Share: native share sheet where available, otherwise copy the link */
  var shareStatus = $("[data-share-status]", page);
  $$("[data-share]", page).forEach(function (share) {
    share.addEventListener("click", function () {
      if (navigator.share) {
        navigator.share({ title: document.title, url: location.href }).catch(function () {});
        return;
      }
      var done = function (msg) { if (shareStatus) shareStatus.textContent = msg; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(location.href).then(function () { done("Link copied."); }, function () { done("Copy this link: " + location.href); });
      } else {
        done("Copy this link: " + location.href);
      }
    });
  });
})();

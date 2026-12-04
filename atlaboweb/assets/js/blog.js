/* ==========================================================================
   ATLABO blog
   - Blog index (blog/blog.html): featured post, search and post cards.
   - Post page (blog/blogpagetemp.html?post=<id>&lang=en|am): one post.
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

  var KEY = "atlabo_blog_lang";
  var TR = window.BLOG_TRANSLATIONS || {};
  var UI = {
    en: {
      featured: "Featured", read: "Read the post", search: "Search the blog",
      none: "No posts match that search. Try another word.",
      back: "Back to the blog", next: "Read this next.",
      empty: "The English version of this post is coming soon."
    },
    am: {
      featured: "ተለይቶ የቀረበ", read: "ሙሉ ጽሁፉን አንብብ", search: "ርዕሶችን ፈልግ",
      none: "ምንም ጽሁፍ አልተገኘም። ሌላ ቃል በመጠቀም እንደገና ይፈልጉ።",
      back: "ወደ ብሎግ ተመለስ", next: "ቀጣይ ያንብቡ",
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
  var lang = (function () {
    var q = new URLSearchParams(location.search).get("lang");
    if (q === "en" || q === "am") { save(q); return q; }
    return load() === "am" ? "am" : "en";
  })();

  // Only show real dates, not placeholders like "Post 2" or "Recent Post"
  var realDate = function (s) { return /\b(19|20)\d{2}\b/.test(s || "") ? s : ""; };

  function local(p) {
    var t = TR[p.id] || {};
    if (lang === "en") {
      var hasEn = Array.isArray(t.content_en) && t.content_en.length > 0;
      return {
        title: t.title_en || p.title, titleLang: t.title_en ? "en" : "am",
        excerpt: t.excerpt_en || p.excerpt, excerptLang: t.excerpt_en ? "en" : "am",
        date: realDate(t.date_en || p.date), read: t.readTime_en || p.readTime || "",
        content: hasEn ? t.content_en : null, lang: "en"
      };
    }
    return {
      title: p.title, titleLang: "am", excerpt: p.excerpt, excerptLang: "am",
      date: realDate(p.date), read: "", content: Array.isArray(p.content) && p.content.length ? p.content : null, lang: "am"
    };
  }

  var href = function (p) { return "blogpagetemp.html?post=" + encodeURIComponent(p.id) + "&lang=" + lang; };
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
  var metaLine = function (L) {
    return '<p class="scard__meta">' + [L.date, L.read].filter(Boolean).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</p>";
  };
  var haystack = function (p) {
    var t = TR[p.id] || {};
    return [p.title, p.excerpt, t.title_en, t.excerpt_en].join(" ").toLowerCase();
  };

  function card(p, i) {
    var L = local(p);
    return '<a class="pcard" href="' + href(p) + '" data-reveal style="--d:' + (Math.min(i, 5) * 0.06).toFixed(2) + 's" data-search="' + esc(haystack(p)) + '">' +
      '<div class="pcard__media">' + picture(p.image, 640, true) + "</div>" +
      metaLine(L) +
      '<h3 lang="' + L.titleLang + '">' + esc(L.title) + "</h3>" +
      '<p class="pcard__excerpt" lang="' + L.excerptLang + '">' + esc(L.excerpt) + "</p></a>";
  }

  function setToggles() {
    $$("[data-lang]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === lang)); });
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

    var filter = function () {
      var terms = (search && search.value || "").toLowerCase().split(/\s+/).filter(Boolean);
      var shown = 0;
      $$(".pcard", grid).forEach(function (c, i) {
        var hay = c.getAttribute("data-search") || "";
        // the first post is already the featured one, so it joins the grid only while searching
        var ok = terms.length ? terms.every(function (t) { return hay.indexOf(t) !== -1; }) : i > 0;
        c.hidden = !ok;
        if (ok) shown++;
      });
      if (featWrap) featWrap.hidden = terms.length > 0;
      if (empty) { empty.hidden = !terms.length || shown > 0; empty.textContent = UI[lang].none; }
      if (status) status.textContent = terms.length ? shown + " of " + POSTS.length + " posts match" : "";
    };

    var renderIndex = function () {
      setToggles();
      if (search) search.placeholder = UI[lang].search;
      if (!POSTS.length) { if (featWrap) featWrap.hidden = true; return; }
      var p = POSTS[0], L = local(p);
      feat.innerHTML =
        '<a class="pfeature" href="' + href(p) + '" data-reveal>' +
        '<div class="pfeature__media">' + picture(p.image, 1200, false) + "</div>" +
        '<div class="pfeature__body">' +
        '<span class="chip"' + (lang === "am" ? ' lang="am"' : "") + ">" + esc(UI[lang].featured) + "</span>" +
        '<h2 class="h2" lang="' + L.titleLang + '">' + esc(L.title) + "</h2>" +
        metaLine(L) +
        '<p class="pfeature__excerpt" lang="' + L.excerptLang + '">' + esc(L.excerpt) + "</p>" +
        '<span class="link-arrow"' + (lang === "am" ? ' lang="am"' : "") + ">" + esc(UI[lang].read) + " " + ARROW + "</span>" +
        "</div></a>";
      grid.innerHTML = POSTS.map(card).join("");
      fallbacks(index);
      filter();
      reveal($$("[data-reveal]", feat).concat($$("[data-reveal]", grid)));
    };

    if (search) search.addEventListener("input", filter);
    $$("[data-lang]", index).forEach(function (b) {
      b.addEventListener("click", function () {
        var v = b.getAttribute("data-lang");
        if (v === lang) return;
        lang = v;
        save(v);
        renderIndex();
      });
    });
    renderIndex();
  }

  /* ---------- Post page ---------- */
  var page = $("[data-blog-post]");
  if (!page) return;

  var P = function (name) { return $('[data-p="' + name + '"]', page); };
  var wanted = new URLSearchParams(location.search).get("post");
  var post = POSTS.filter(function (p) { return p.id === wanted; })[0] || (wanted ? null : POSTS[0]);

  function renderPost() {
    setToggles();
    if (!post) {
      P("title").textContent = "This post could not be found.";
      P("body").innerHTML = '<p>It may have moved. <a class="text-link" href="blog.html">See all posts</a>.</p>';
      $$(".post-tools, .post-cover", page).forEach(function (el) { el.hidden = true; });
      return;
    }
    var L = local(post);
    document.title = L.title + " · Blog · ATLABO Cathedral";
    P("crumb").textContent = L.title;
    P("title").textContent = L.title;
    P("title").setAttribute("lang", L.titleLang);
    P("meta").innerHTML = [L.date, L.read].filter(Boolean).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("");

    var cover = P("cover");
    if (cover && post.image) {
      cover.setAttribute("data-fallback", post.image);
      cover.src = sized(post.image, 1200);
      fallbacks(cover.parentNode);
    }

    var body = P("body");
    body.innerHTML = "";
    body.setAttribute("lang", L.content ? L.lang : lang);
    (L.content || [UI[lang].empty]).forEach(function (text) {
      var p = document.createElement("p");
      p.textContent = text;
      body.appendChild(p);
    });

    var back = P("back-label");
    if (back) { back.textContent = UI[lang].back; back.setAttribute("lang", lang); }

    var i = POSTS.indexOf(post);
    var next = [1, 2, 3].map(function (d) { return POSTS[(i + d) % POSTS.length]; }).filter(function (p, k, a) { return p !== post && a.indexOf(p) === k; });
    if (next.length) {
      P("next-title").textContent = UI[lang].next;
      P("next-title").setAttribute("lang", lang);
      P("next").innerHTML = next.map(card).join("");
      fallbacks(P("next"));
      reveal($$("[data-reveal]", P("next")));
      P("next-wrap").hidden = false;
    }
    try { history.replaceState(null, "", "?post=" + encodeURIComponent(post.id) + "&lang=" + lang); } catch (e) { /* file:// */ }
  }

  $$("[data-lang]", page).forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-lang");
      if (v === lang) return;
      lang = v;
      save(v);
      renderPost();
    });
  });
  renderPost();

  /* Share: native share sheet where available, otherwise copy the link */
  var share = $("[data-share]", page);
  var shareStatus = $("[data-share-status]", page);
  if (share) {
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
  }
})();

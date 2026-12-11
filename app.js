/* יוסי הנגר – תצוגת האתר וממשק הניהול.
   מבנה הנתונים ב-Firebase:
   albums/{id}  : cats[], caption, photoIds[] (לפי הסדר), cover, pos{cat: מספר}  (מספר גבוה = מוקדם יותר)
   photos/{id}  : album, note, w, h, tw, th
   thumbs/{id}, full/{id} : data (התמונה עצמה) */
(function () {
  'use strict';

  // ===== פרטים שאפשר לשנות =====
  var CONFIG = {
    phoneIntl: '972532223896',
    phoneShow: '053-2223896',
    adminEmails: ['yosi.s.stern@gmail.com', 'michalidt@gmail.com'],
    googleClientId: '581203547696-56dc792pu0730ljakc09vrkfhfjed4sb.apps.googleusercontent.com'
  };
  var INBOX = 'inbox';
  var CATS = [
    { id: INBOX, title: 'למיון', intro: 'רק המנהל רואה את הקטגוריה הזאת. כל תמונה חדשה נכנסת לכאן כאלבום נפרד.', hidden: true },
    { id: 'tables', title: 'שולחנות', intro: 'שולחנות סלון, שולחנות אפוקסי, שולחנות משחק כמו שחמט/שש-בש, שולחנות בר' },
    { id: 'seating', title: 'כיסאות, שרפרפים וספסלים', intro: 'כיסאות ילדים, שרפרפים מעוצבים, ספסלי ישיבה ואחסון' },
    { id: 'storage', title: 'ארונות, מדפים ואחסון', intro: 'ארונות נעליים, מדפים צפים, פתרונות אחסון לנישות, חזיתות ודלתות' },
    { id: 'games', title: 'משחקים וצעצועי עץ', intro: 'משחקי חשיבה, צעצועים לילדים ופריטים מיוחדים מעץ' },
    { id: 'outdoor', title: 'עבודות חוץ וגינה', intro: 'שערי עץ, גדרות, מעמדים לעציצים וריהוט חוץ' },
    { id: 'custom', title: 'פריטים מיוחדים בהתאמה אישית', intro: "בסיסים מוגבהים למכשירי חשמל, חיפויים וכל פתרון יצירתי אחר לבית, בוצ'ר, קרשי חיתוך" },
    { id: 'workshops', title: 'סדנאות והדרכות', intro: 'תמונות אווירה ויצירות של משתתפים מהסדנאות בנגריית מסה ומהחוגים' }
  ];
  // =============================

  var CAT = {}; CATS.forEach(function (c) { CAT[c.id] = c; });
  var $ = function (id) { return document.getElementById(id); };
  function wa(text) { return 'https://wa.me/' + CONFIG.phoneIntl + (text ? '?text=' + encodeURIComponent(text) : ''); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  document.querySelectorAll('[data-wa]').forEach(function (a) { a.href = wa('היי יוסי, ראיתי את האתר שלך ואשמח לשמוע פרטים'); });
  $('tel').textContent = CONFIG.phoneShow;

  var B = null;
  var photos = {}, albumsRaw = [], albums = {};
  var gotPhotos = false, gotAlbums = false, loaded = false;
  var admin = null, current = 'all';
  var thumbCache = {}, fullCache = {};
  var selectMode = false, selected = {};
  var migratedPids = {};   // key "albumId|catId" -> true

  function toast(t, ms) {
    var e = $('toast'); e.textContent = t; e.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { e.hidden = true; }, ms || 3200);
  }
  function visibleCats() { return CATS.filter(function (c) { return admin || !c.hidden; }); }

  /* ---------- dialogs ---------- */
  document.querySelectorAll('dialog').forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    d.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { d.close(); }); });
  });
  $('about-open').addEventListener('click', function () { $('about').showModal(); });

  /* ---------- data ---------- */
  function rebuild() {
    albums = {};
    var used = {};
    albumsRaw.forEach(function (a) {
      var ids = (a.photoIds || []).filter(function (id) { return photos[id]; });
      ids.forEach(function (id) { used[id] = true; });
      albums[a.id] = { id: a.id, cats: (a.cats || []).filter(function (c) { return CAT[c]; }), caption: a.caption || '',
        photoIds: ids, cover: ids.indexOf(a.cover) >= 0 ? a.cover : ids[0], pos: a.pos || {}, rawIds: a.photoIds || [] };
    });
    // תמונות מהגרסה הקודמת (בלי אלבום): כל אחת מוצגת כאלבום של תמונה אחת
    Object.keys(photos).forEach(function (pid) {
      if (used[pid]) return;
      var p = photos[pid];
      if (p.album || migratedPids[pid]) return;   // שייכת לאלבום (גם אם עוד לא נטען)
      var cats = (p.cats || []).filter(function (c) { return CAT[c]; });
      if (!cats.length) cats = [INBOX];
      var pos = {}; cats.forEach(function (c) { pos[c] = p.order || 0; });
      albums['legacy-' + pid] = { id: 'legacy-' + pid, legacy: true, cats: cats, caption: p.caption || '', photoIds: [pid], cover: pid, pos: pos, rawIds: [pid] };
    });
  }
  function albumsIn(cid) {
    return Object.keys(albums).map(function (k) { return albums[k]; })
      .filter(function (a) { return a.photoIds.length && a.cats.indexOf(cid) >= 0; })
      .sort(function (x, y) { return ((y.pos[cid] || 0) - (x.pos[cid] || 0)) || (x.id < y.id ? -1 : 1); });
  }

  /* ---------- rendering ---------- */
  function renderRail() {
    var rail = $('rail'); rail.innerHTML = '';
    var pub = {};
    visibleCats().forEach(function (c) { if (!c.hidden) albumsIn(c.id).forEach(function (a) { pub[a.id] = 1; }); });
    var items = [{ id: 'all', title: 'הכל', n: Object.keys(pub).length }].concat(visibleCats().map(function (c) { return { id: c.id, title: c.title, n: albumsIn(c.id).length, hidden: c.hidden }; }));
    items.forEach(function (it) {
      if (it.id !== 'all' && !it.n && !admin && loaded) return;
      var b = el('button', 'chip' + (it.hidden ? ' hidden-cat' : ''), it.title); b.type = 'button';
      b.appendChild(el('span', null, String(it.n)));
      b.setAttribute('aria-pressed', String(it.id === current));
      b.addEventListener('click', function () { setCat(it.id, true); });
      rail.appendChild(b);
    });
  }

  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (ents) {
    ents.forEach(function (en) { if (en.isIntersecting) { io.unobserve(en.target); loadThumb(en.target); } });
  }, { rootMargin: '600px 0px' }) : null;
  function thumb(id) {
    if (thumbCache[id]) return Promise.resolve(thumbCache[id]);
    return B.getThumb(id).then(function (s) { if (s) thumbCache[id] = s; return s; });
  }
  function loadThumb(img) {
    if (!B) return;
    thumb(img.dataset.id).then(function (src) {
      if (!src) return;
      img.onload = function () { img.classList.add('in'); };
      img.src = src; if (img.complete) img.classList.add('in');
    }).catch(function () {});
  }
  function lazyImg(pid, alt) {
    var img = new Image(); img.alt = alt || ''; img.decoding = 'async'; img.dataset.id = pid;
    if (io) io.observe(img); else loadThumb(img);
    return img;
  }

  function colCount() { var w = window.innerWidth; return w >= 1020 ? 4 : w >= 700 ? 3 : 2; }
  var lastCols = colCount();
  window.addEventListener('resize', function () { var c = colCount(); if (c !== lastCols) { lastCols = c; renderMain(); } });

  function card(a, cat, list, idx) {
    var cover = photos[a.cover], key = a.id + '|' + cat.id;
    var c = el('div', 'card' + (selected[key] ? ' sel' : ''));
    var open = el('button', 'open'); open.type = 'button';
    open.setAttribute('aria-label', (a.caption ? a.caption + ' – ' : '') + (a.photoIds.length > 1 ? 'אלבום של ' + a.photoIds.length + ' תמונות' : 'הגדלת התמונה'));
    var ph = el('span', 'ph');
    ph.style.aspectRatio = (cover.tw || 4) + ' / ' + (cover.th || 3);
    ph.appendChild(lazyImg(a.cover, a.caption || cat.title));
    if (a.photoIds.length > 1) {
      var n = el('span', 'n'); n.innerHTML = '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/></svg>';
      n.appendChild(document.createTextNode(String(a.photoIds.length))); ph.appendChild(n);
    }
    open.appendChild(ph);
    if (a.caption) open.appendChild(el('span', 't', a.caption));
    open.addEventListener('click', function () {
      if (selectMode) { toggleSel(key); return; }
      openLb(cat, a);
    });
    c.appendChild(open);
    if (admin && selectMode) { var sb = el('span', 'selbox', selected[key] ? '✓' : ''); c.appendChild(sb); }
    if (admin && !selectMode) {
      var e = el('button', 'edit-btn'); e.type = 'button';
      e.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg><span class="lbl">עריכה</span>';
      e.setAttribute('aria-label', 'עריכת האלבום');
      e.addEventListener('click', function () { openEditor(a.id, cat.id); });
      c.appendChild(e);
      var ord = el('div', 'ord');
      var up = el('button', null, '→'); up.type = 'button'; up.title = 'הקדמה'; up.setAttribute('aria-label', 'הקדמת האלבום'); up.disabled = idx === 0;
      var dn = el('button', null, '←'); dn.type = 'button'; dn.title = 'הזזה אחורה'; dn.setAttribute('aria-label', 'הזזת האלבום אחורה'); dn.disabled = idx === list.length - 1;
      up.addEventListener('click', function () { reorderAlbum(cat.id, list, idx, idx - 1); });
      dn.addEventListener('click', function () { reorderAlbum(cat.id, list, idx, idx + 1); });
      ord.appendChild(up); ord.appendChild(dn); c.appendChild(ord);
    }
    return c;
  }

  function grid(list, cat) {
    var n = colCount(), wrap = el('div', 'grid-cols'), cols = [], hs = [];
    for (var i = 0; i < n; i++) { var d = el('div'); cols.push(d); hs.push(0); wrap.appendChild(d); }
    list.forEach(function (a, i) {
      var k = 0; for (var j = 1; j < n; j++) if (hs[j] < hs[k] - 0.01) k = j;   // העמודה הכי קצרה, מימין
      var p = photos[a.cover]; hs[k] += (p.th || 3) / (p.tw || 4) + (a.caption ? 0.15 : 0) + 0.06;
      cols[k].appendChild(card(a, cat, list, i));
    });
    return wrap;
  }

  function renderMain() {
    var main = $('main'); main.innerHTML = '';
    if (!loaded) { main.appendChild(el('p', 'empty', B === null && loaded ? '' : 'טוען עבודות...')); return; }
    if (!B) { main.appendChild(el('p', 'empty', 'האתר בהקמה. בקרוב יעלו כאן העבודות של יוסי.')); return; }
    var shown = 0;
    visibleCats().forEach(function (cat) {
      if (current !== 'all' && cat.id !== current) return;
      var list = albumsIn(cat.id);
      if (!list.length && current === 'all' && !admin) return;
      if (!list.length && current === 'all' && cat.hidden) return;
      shown++;
      var sec = el('section', 'cat'); sec.id = 'sec-' + cat.id;
      var head = el('div', 'cat-head');
      head.appendChild(el('h2', null, cat.title));
      head.appendChild(el('p', null, cat.intro));
      sec.appendChild(head);
      if (!list.length) sec.appendChild(el('p', 'empty', admin ? (cat.hidden ? 'אין תמונות שמחכות למיון.' : 'עוד אין אלבומים בקטגוריה הזאת.') : 'בקרוב יעלו כאן עבודות.'));
      else sec.appendChild(grid(list, cat));
      main.appendChild(sec);
    });
    if (!shown) main.appendChild(el('p', 'empty', 'בקרוב יעלו כאן העבודות של יוסי.'));
  }

  function render() { renderRail(); renderMain(); renderBulk(); if ($('ed').open) renderEditor(); }

  function setCat(id, scroll) {
    current = id;
    try { history.replaceState(null, '', id === 'all' ? location.pathname + location.search : '#' + id); } catch (e) {}
    render();
    if (scroll) {
      var r = document.querySelector('.rail');
      window.scrollTo({ top: Math.max(0, r.getBoundingClientRect().top + window.scrollY - 1), behavior: 'smooth' });
      var on = $('rail').querySelector('[aria-pressed="true"]');
      if (on && on.scrollIntoView) on.scrollIntoView({ inline: 'center', block: 'nearest' });
    }
  }
  window.addEventListener('hashchange', function () { var h = location.hash.slice(1); setCat(CAT[h] ? h : 'all', false); });

  /* ---------- lightbox ---------- */
  var lb = $('lb'), lbImg = $('lb-img'), S = null, lastFocus = null;
  function getFull(id) {
    if (fullCache[id]) return fullCache[id];
    fullCache[id] = B.getFull(id).catch(function () { delete fullCache[id]; return null; });
    return fullCache[id];
  }
  function show(i) {
    var n = S.ids.length; S.i = (i + n) % n;
    var pid = S.ids[S.i], my = S.i, p = photos[pid] || {};
    if (window.__zReset) window.__zReset();
    lbImg.src = thumbCache[pid] || '';
    if (!thumbCache[pid]) thumb(pid).then(function (s) { if (S && S.i === my && lbImg.src.indexOf('data:') !== 0 && s) lbImg.src = s; });
    lbImg.alt = S.a.caption || S.cat.title;
    $('lb-sub').textContent = n > 1 ? (S.i + 1) + ' / ' + n : '';
    var cap = $('lb-cap'); cap.textContent = '';
    if (S.a.caption) cap.appendChild(el('b', null, S.a.caption));
    if (p.note) cap.appendChild(document.createTextNode(p.note));
    getFull(pid).then(function (src) { if (S && S.i === my && src) lbImg.src = src; });
    if (n > 1) getFull(S.ids[(S.i + 1) % n]);
  }
  function openLb(cat, a) {
    var ids = a.photoIds.slice();
    S = { cat: cat, a: a, ids: ids, i: 0 }; lastFocus = document.activeElement;
    $('lb-title').textContent = cat.title;
    $('lb-prev').hidden = $('lb-next').hidden = ids.length < 2;
    $('lb-wa').href = wa(a.caption
      ? 'היי יוסי, ראיתי באתר את "' + a.caption.split('\n')[0] + '" ואשמח לשמוע פרטים'
      : 'היי יוסי, ראיתי באתר עבודה בקטגוריה "' + cat.title + '" ואשמח לשמוע פרטים');
    lb.hidden = false; document.body.style.overflow = 'hidden';
    show(Math.max(0, ids.indexOf(a.cover))); $('lb-close').focus();
  }
  function closeLb() { if (window.__zReset) window.__zReset(); lb.hidden = true; document.body.style.overflow = ''; lbImg.removeAttribute('src'); if (lastFocus && lastFocus.focus) lastFocus.focus(); S = null; }
  $('lb-close').addEventListener('click', closeLb);
  $('lb-prev').addEventListener('click', function () { show(S.i - 1); });
  $('lb-next').addEventListener('click', function () { show(S.i + 1); });
  lb.addEventListener('click', function (e) { if (e.target === lb || e.target.id === 'stage') closeLb(); });
  document.addEventListener('keydown', function (e) {
    if (lb.hidden || !S) return;
    if (e.key === 'Escape') closeLb();
    else if (e.key === 'ArrowLeft') show(S.i + 1);
    else if (e.key === 'ArrowRight') show(S.i - 1);
    else if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') {
      var r = $('stage').getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (e.key === '0') zTo(1, cx, cy, true); else zTo(Z.s * (e.key === '-' ? 1 / 1.5 : 1.5), cx, cy, true);
    }
  });
  /* הגדלה: דאבל-קליק / הקשה כפולה, צביטה בטלפון, גלגלת בעכבר, וגרירה כשהתמונה מוגדלת */
  var stage = $('stage'), Z = { s: 1, x: 0, y: 0 }, ptrs = {}, G = null, lastTap = null;
  var MAXZ = 5;
  function zApply(anim) {
    lbImg.style.transition = anim ? 'transform .2s ease' : 'none';
    lbImg.style.transform = Z.s === 1 ? '' : 'translate(' + Z.x + 'px,' + Z.y + 'px) scale(' + Z.s + ')';
    stage.classList.toggle('zoomed', Z.s > 1);
  }
  function zClamp() {
    var r = lbImg.getBoundingClientRect(), bw = lbImg.offsetWidth, bh = lbImg.offsetHeight;
    var nw = lbImg.naturalWidth || bw, nh = lbImg.naturalHeight || bh, k = Math.min(bw / nw, bh / nh);
    var cw = nw * k * Z.s, ch = nh * k * Z.s;
    var mx = Math.max(0, (cw - bw) / 2), my = Math.max(0, (ch - bh) / 2);
    Z.x = Math.max(-mx, Math.min(mx, Z.x)); Z.y = Math.max(-my, Math.min(my, Z.y));
  }
  function zCenter(cx, cy) { var r = stage.getBoundingClientRect(); return { x: cx - (r.left + r.width / 2), y: cy - (r.top + r.height / 2) }; }
  function zTo(ns, cx, cy, anim) {
    ns = Math.max(1, Math.min(MAXZ, ns));
    var c = zCenter(cx, cy), f = ns / Z.s;
    Z.x = c.x - (c.x - Z.x) * f; Z.y = c.y - (c.y - Z.y) * f; Z.s = ns;
    if (ns === 1) { Z.x = 0; Z.y = 0; }
    zClamp(); zApply(anim);
  }
  function zReset() { Z = { s: 1, x: 0, y: 0 }; zApply(false); }
  function zToggle(cx, cy) { if (Z.s > 1) { Z = { s: 1, x: 0, y: 0 }; zApply(true); } else zTo(2.5, cx, cy, true); }
  window.__zReset = zReset;
  try { if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) $('lb-hint').textContent = 'דאבל-קליק או גלגלת להגדלה'; } catch (err) {}

  function pts() { return Object.keys(ptrs).map(function (k) { return ptrs[k]; }); }
  stage.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('button')) return;
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var p = pts();
    if (p.length === 2) {
      var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1;
      G = { pinch: true, d0: d, s0: Z.s, moved: true };
    } else if (p.length === 1) {
      G = { pinch: false, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    }
  });
  stage.addEventListener('pointermove', function (e) {
    if (!ptrs[e.pointerId] || !G) return;
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var p = pts();
    if (G.pinch && p.length >= 2) {
      var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1;
      zTo(G.s0 * d / G.d0, (p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2, false);
    } else if (!G.pinch && p.length === 1) {
      if (Math.abs(e.clientX - G.sx) > 8 || Math.abs(e.clientY - G.sy) > 8) G.moved = true;
      if (Z.s > 1) { Z.x += e.clientX - G.lx; Z.y += e.clientY - G.ly; zClamp(); zApply(false); }
      G.lx = e.clientX; G.ly = e.clientY;
    }
  });
  function ptrEnd(e) {
    if (!ptrs[e.pointerId]) return;
    delete ptrs[e.pointerId];
    var left = pts().length;
    if (!G) return;
    if (G.pinch) { if (left === 0) { G = null; if (Z.s < 1.05) { Z = { s: 1, x: 0, y: 0 }; zApply(true); } } return; }
    var g = G; G = null;
    if (e.type === 'pointercancel' || !S) return;
    var dx = e.clientX - g.sx;
    if (Z.s === 1 && g.moved && Math.abs(dx) > 50 && S.ids.length > 1) { show(S.i + (dx < 0 ? 1 : -1)); return; }
    if (!g.moved && e.pointerType !== 'mouse') {   // הקשה כפולה בטלפון
      var now = Date.now();
      if (lastTap && now - lastTap.t < 320 && Math.abs(e.clientX - lastTap.x) < 30 && Math.abs(e.clientY - lastTap.y) < 30) {
        lastTap = null; zToggle(e.clientX, e.clientY);
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
  }
  stage.addEventListener('pointerup', ptrEnd);
  stage.addEventListener('pointercancel', ptrEnd);
  stage.addEventListener('dblclick', function (e) { if (e.target.closest && e.target.closest('button')) return; e.preventDefault(); zToggle(e.clientX, e.clientY); });
  stage.addEventListener('wheel', function (e) {
    if (lb.hidden) return;
    e.preventDefault();
    zTo(Z.s * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY, false);
  }, { passive: false });

  /* ---------- sign in ---------- */
  function authError(err) {
    var code = (err && err.code) || (err && err.message) || 'שגיאה';
    if (code === 'auth/cancelled-popup-request') return;
    if (code === 'auth/popup-closed-by-user') return toast('חלון ההתחברות נסגר לפני שההתחברות הסתיימה. נסו שוב.', 6000);
    if (code === 'auth/unauthorized-domain') return toast('הכתובת של האתר לא אושרה ב-Firebase (Authorized domains)', 6000);
    toast('הכניסה נכשלה: ' + code, 8000);
  }
  window.reportAuthError = authError;
  var gisReady = null;
  function loadGis() {
    if (gisReady) return gisReady;
    gisReady = new Promise(function (res, rej) {
      if (window.google && google.accounts && google.accounts.id) return res();
      var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = function () { res(); }; s.onerror = function () { gisReady = null; rej(new Error('gis-load')); };
      document.head.appendChild(s);
    });
    return gisReady;
  }
  var useGis = CONFIG.googleClientId && CONFIG.googleClientId.indexOf('PASTE') < 0;
  function popupSignIn() { B.signIn().catch(authError); }
  $('admin-login').addEventListener('click', function () {
    if (!B) return toast('ממשק הניהול עוד לא מחובר');
    if (admin) return;
    if (!useGis) return popupSignIn();
    loadGis().then(function () {
      google.accounts.id.initialize({
        client_id: CONFIG.googleClientId,
        callback: function (resp) { $('login').close(); toast('מתחבר...'); B.signInWithIdToken(resp.credential).catch(authError); },
        ux_mode: 'popup', auto_select: false, use_fedcm_for_button: true
      });
      var box = $('gbtn'); box.innerHTML = '';
      google.accounts.id.renderButton(box, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'he', width: 260 });
      $('login').showModal();
    }, function () { popupSignIn(); });
  });
  $('login-alt').addEventListener('click', function () { $('login').close(); popupSignIn(); });
  $('abar-out').addEventListener('click', function () { B.signOut(); });

  function onAuth(user) {
    var email = user && user.email ? user.email.toLowerCase() : null;
    if (email && CONFIG.adminEmails.indexOf(email) < 0) { toast('החשבון ' + email + ' לא מורשה לנהל את האתר', 5000); B.signOut(); return; }
    admin = email;
    document.body.classList.toggle('admin', !!admin);
    $('abar').hidden = !admin; $('admin-login').hidden = !!admin;
    $('abar-who').textContent = admin || '';
    if (!admin) { selectMode = false; selected = {}; if (CAT[current] && CAT[current].hidden) current = 'all'; }
    if (admin) { useGis && loadGis().catch(function () {}); migrate(); }
    render();
  }

  /* ---------- writes ---------- */
  function run(ops, okText) {
    return B.commit(ops).then(function () { if (okText) toast(okText); },
      function (e) { console.error(e); toast('השמירה נכשלה: ' + ((e && e.code) || 'שגיאה'), 6000); throw e; });
  }
  // אלבום מהגרסה הקודמת הופך לאלבום אמיתי לפני כל שינוי
  function realize(a, ops) {
    if (!a.legacy) return a.id;
    migratedPids[a.photoIds[0]] = true;
    if (a.legacyTarget && ops.some(function (o) { return o.id === a.legacyTarget; })) return a.legacyTarget;
    var id = B.newId('albums'), pid = a.photoIds[0];
    ops.push({ op: 'set', col: 'albums', id: id, data: { cats: a.cats, caption: a.caption, photoIds: [pid], cover: pid, pos: a.pos } });
    ops.push({ op: 'update', col: 'photos', id: pid, data: { album: id } });
    a.legacyTarget = id;
    return id;
  }
  var migrating = false;
  function migrate() {
    if (migrating || !admin || !B) return;
    var legacy = Object.keys(albums).map(function (k) { return albums[k]; }).filter(function (a) { return a.legacy; });
    if (!legacy.length) return;
    migrating = true;
    var ops = []; legacy.forEach(function (a) { realize(a, ops); });
    B.commit(ops).then(function () { migrating = false; }, function (e) { console.error(e); migrating = false; });
  }
  function albumData(a) { return { cats: a.cats, caption: a.caption, photoIds: a.photoIds, cover: a.cover, pos: a.pos }; }
  function updAlbum(a, patch, ops) {
    var id = realize(a, ops);
    if (a.legacy) {   // הרשומה נוצרה הרגע: מעדכנים את מה שנכתב
      var setOp = ops.filter(function (o) { return o.op === 'set' && o.id === id; })[0];
      Object.keys(patch).forEach(function (k) { setOp.data[k] = patch[k]; });
    } else ops.push({ op: 'update', col: 'albums', id: id, data: patch });
  }
  function maxPos(cid) { var m = 0; albumsIn(cid).forEach(function (a) { m = Math.max(m, a.pos[cid] || 0); }); return Math.max(m + 1, Date.now()); }
  function withPos(a, cid, v) { var p = {}; Object.keys(a.pos).forEach(function (k) { p[k] = a.pos[k]; }); p[cid] = v; return p; }

  function reorderAlbum(cid, list, from, to) {
    if (to < 0 || to >= list.length) return;
    var a = list[from], b = list[to], pa = a.pos[cid] || 0, pb = b.pos[cid] || 0;
    if (pa === pb) { pa = pb + (to < from ? 1 : -1); }
    var ops = [];
    updAlbum(a, { pos: withPos(a, cid, pb) }, ops);
    updAlbum(b, { pos: withPos(b, cid, pa) }, ops);
    run(ops);
  }

  function moveAlbumsToCat(items, target, copy) {
    var ops = [], np = maxPos(target), done = {};
    items.forEach(function (it) {
      var a = albums[it.aid]; if (!a || done[a.id + (copy ? '' : it.from)]) return;
      done[a.id + (copy ? '' : it.from)] = 1;
      var cats = a.cats.slice();
      if (!copy) cats = cats.filter(function (c) { return c !== it.from; });
      if (cats.indexOf(target) < 0) cats.push(target);
      if (!cats.length) cats = [target];
      var pos = withPos(a, target, a.cats.indexOf(target) >= 0 ? a.pos[target] : np++);
      updAlbum(a, { cats: cats, pos: pos }, ops);
      a.cats = cats; a.pos = pos;
    });
    return ops;
  }

  function deleteAlbumOps(a, ops) {
    a.photoIds.forEach(function (pid) { ['photos', 'thumbs', 'full'].forEach(function (c) { ops.push({ op: 'delete', col: c, id: pid }); }); });
    if (!a.legacy) ops.push({ op: 'delete', col: 'albums', id: a.id });
  }

  /* ---------- upload ---------- */
  var pending = [], prevUrls = [];
  function pickFiles() { $('up-files').click(); }
  $('abar-add').addEventListener('click', pickFiles);
  $('up-again').addEventListener('click', function () { $('up').close(); pickFiles(); });
  $('up-files').addEventListener('change', function () {
    var files = Array.prototype.slice.call(this.files || []); this.value = '';
    if (!files.length) return;
    pending = files;
    prevUrls.forEach(URL.revokeObjectURL); prevUrls = [];
    var box = $('up-prev'); box.innerHTML = '';
    files.forEach(function (f) { var u = URL.createObjectURL(f); prevUrls.push(u); var im = new Image(); im.src = u; im.alt = ''; box.appendChild(im); });
    $('up-h').textContent = files.length === 1 ? 'הוספת תמונה' : 'הוספת ' + files.length + ' תמונות';
    $('up').showModal();
  });
  $('up-go').addEventListener('click', function () {
    if (!pending.length) return;
    var files = pending; pending = [];
    $('up').close();
    uploadAll(files);
  });
  function uploadAll(files) {
    var prog = $('abar-progress'), ok = 0, bad = 0, i = 0, base = maxPos(INBOX);
    $('abar-add').disabled = true;
    (function next() {
      if (i >= files.length) {
        prog.textContent = ''; $('abar-add').disabled = false;
        toast(ok + ' תמונות נוספו ל"למיון"' + (bad ? ' · ' + bad + ' לא הצליחו' : ''), 5000);
        if (ok && current !== INBOX && current !== 'all') setCat(INBOX, true);
        return;
      }
      var f = files[i]; i++;
      prog.textContent = 'מעלה ' + i + ' מתוך ' + files.length + '...';
      prepare(f).then(function (r) {
        var pid = B.newId('photos'), aid = B.newId('albums'), pos = {}; pos[INBOX] = base + (files.length - i) + 1; // הראשונה שנבחרה תופיע ראשונה
        thumbCache[pid] = r.thumb;
        return B.commit([
          { op: 'set', col: 'full', id: pid, data: { data: r.full } },
          { op: 'set', col: 'thumbs', id: pid, data: { data: r.thumb } },
          { op: 'set', col: 'photos', id: pid, data: { album: aid, note: '', w: r.w, h: r.h, tw: r.tw, th: r.th, created: Date.now() } },
          { op: 'set', col: 'albums', id: aid, data: { cats: [INBOX], caption: '', photoIds: [pid], cover: pid, pos: pos } }
        ]);
      }).then(function () { ok++; }, function (e) { bad++; console.error(e); }).then(next);
    })();
  }
  function loadImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { res(im); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('unreadable')); };
      im.src = url;
    });
  }
  function scaled(im, max, q, limit) {
    var w = im.naturalWidth, h = im.naturalHeight, s = Math.min(1, max / Math.max(w, h)), out;
    for (var k = 0; k < 6; k++) {
      var cw = Math.round(w * s), ch = Math.round(h * s);
      var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cw, ch); cx.drawImage(im, 0, 0, cw, ch);
      out = { src: cv.toDataURL('image/jpeg', q), w: cw, h: ch };
      if (out.src.length <= limit) return out;
      s *= 0.85; q = Math.max(0.55, q - 0.06);
    }
    return out;
  }
  function prepare(file) {
    return loadImage(file).then(function (im) {
      var full = scaled(im, 1400, 0.82, 850000), th = scaled(im, 560, 0.72, 120000);
      return { full: full.src, thumb: th.src, w: full.w, h: full.h, tw: th.w, th: th.h };
    });
  }

  /* ---------- bulk select ---------- */
  function selItems() { return Object.keys(selected).map(function (k) { var p = k.split('|'); return { aid: p[0], from: p[1] }; }).filter(function (it) { return albums[it.aid]; }); }
  function toggleSel(key) { if (selected[key]) delete selected[key]; else selected[key] = true; renderMain(); renderBulk(); }
  function setSelectMode(on) { selectMode = on; selected = {}; render(); }
  function renderBulk() {
    if (!admin) return;
    $('abar-main').hidden = selectMode; $('abar-bulk').hidden = !selectMode;
    var n = selItems().length;
    $('abar-title').textContent = selectMode ? (n ? 'נבחרו ' + n : 'לחצו על תמונות כדי לבחור') : 'מצב ניהול';
    $('abar-who').textContent = selectMode ? '' : admin;
    ['bk-move', 'bk-copy', 'bk-del'].forEach(function (id) { $(id).disabled = !n; });
    $('bk-merge').disabled = uniqAlbums(selItems()).length < 2;
  }
  function uniqAlbums(items) { var seen = {}, out = []; items.forEach(function (it) { if (!seen[it.aid]) { seen[it.aid] = 1; out.push(albums[it.aid]); } }); return out; }
  $('abar-select').addEventListener('click', function () { setSelectMode(true); });
  $('bk-cancel').addEventListener('click', function () { setSelectMode(false); });

  var catCb = null;
  function chooseCat(title, exclude, cb) {
    $('catdlg-h').textContent = title;
    fillCatSelect($('catdlg-sel'), exclude);
    catCb = cb; $('catdlg').showModal();
  }
  $('catdlg-ok').addEventListener('click', function () { var v = $('catdlg-sel').value; $('catdlg').close(); if (catCb && v) catCb(v); });

  $('bk-move').addEventListener('click', function () {
    chooseCat('העברה לקטגוריה', null, function (t) {
      var items = selItems(); run(moveAlbumsToCat(items, t, false), items.length + ' הועברו ל"' + CAT[t].title + '"'); setSelectMode(false);
    });
  });
  $('bk-copy').addEventListener('click', function () {
    chooseCat('העתקה לקטגוריה', null, function (t) {
      var items = selItems(); run(moveAlbumsToCat(items, t, true), items.length + ' הועתקו ל"' + CAT[t].title + '"'); setSelectMode(false);
    });
  });
  $('bk-del').addEventListener('click', function () {
    var list = uniqAlbums(selItems()), n = 0; list.forEach(function (a) { n += a.photoIds.length; });
    if (!confirm('למחוק ' + n + ' תמונות מהאתר? הן יימחקו מכל הקטגוריות.')) return;
    var ops = []; list.forEach(function (a) { deleteAlbumOps(a, ops); });
    run(ops, 'נמחקו ' + n + ' תמונות'); setSelectMode(false);
  });
  $('bk-merge').addEventListener('click', function () {
    // לפי סדר ההופעה באתר
    var items = selItems(), order = [];
    visibleCats().forEach(function (c) { albumsIn(c.id).forEach(function (a) { if (order.indexOf(a.id) < 0) order.push(a.id); }); });
    var list = uniqAlbums(items).sort(function (x, y) { return order.indexOf(x.id) - order.indexOf(y.id); });
    if (list.length < 2) return;
    var main = list[0], ops = [], ids = [], cap = '';
    list.forEach(function (a) { ids = ids.concat(a.photoIds); if (!cap && a.caption) cap = a.caption; });
    var mainId = realize(main, ops);
    var setOrUpd = { photoIds: ids, cover: main.cover, caption: main.caption || cap };
    updAlbum(main, setOrUpd, ops);
    list.slice(1).forEach(function (a) {
      a.photoIds.forEach(function (pid) { ops.push({ op: 'update', col: 'photos', id: pid, data: { album: mainId } }); });
      if (!a.legacy) ops.push({ op: 'delete', col: 'albums', id: a.id });
    });
    run(ops, 'נוצר אלבום עם ' + ids.length + ' תמונות').then(function () {
      setSelectMode(false);
      setTimeout(function () { if (albums[mainId]) openEditor(mainId, (items[0] && items[0].from) || main.cats[0]); }, 300);
    });
  });

  function fillCatSelect(sel, exclude, pick) {
    sel.innerHTML = '';
    CATS.forEach(function (c) {
      if (exclude && exclude.indexOf(c.id) >= 0) return;
      var o = el('option', null, c.title); o.value = c.id; if (c.id === pick) o.selected = true; sel.appendChild(o);
    });
  }

  /* ---------- album editor ---------- */
  var E = null;   // {aid, from, sel:{pid:true}}
  function edMsg(t) { $('ed-msg').textContent = t || ''; }
  function openEditor(aid, from) {
    E = { aid: aid, from: from, sel: {} };
    edMsg('');
    $('ed-cap').value = albums[aid] ? albums[aid].caption : '';
    renderEditor();
    if (!$('ed').open) $('ed').showModal();
  }
  function edAlbum() {
    if (!E) return null;
    var a = albums[E.aid];
    if (!a) { // אלבום ישן שהומר: עוברים לאלבום החדש
      var alt = Object.keys(albums).map(function (k) { return albums[k]; }).filter(function (x) { return x.photoIds.indexOf(E.aid.replace('legacy-', '')) >= 0; })[0];
      if (alt) { E.aid = alt.id; a = alt; }
    }
    return a;
  }
  function renderEditor() {
    var a = edAlbum();
    if (!a || !a.photoIds.length) { $('ed').close(); E = null; return; }
    Object.keys(E.sel).forEach(function (pid) { if (a.photoIds.indexOf(pid) < 0) delete E.sel[pid]; });
    $('ed-h').textContent = a.photoIds.length > 1 ? 'עריכת אלבום (' + a.photoIds.length + ' תמונות)' : 'עריכת תמונה';
    var box = $('ed-photos'); box.innerHTML = '';
    a.photoIds.forEach(function (pid, i) {
      var b = el('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(!!E.sel[pid]));
      b.setAttribute('aria-label', 'תמונה ' + (i + 1));
      b.appendChild(lazyImg(pid, ''));
      b.lastChild.classList.add('in');
      b.appendChild(el('span', 'num', String(i + 1)));
      if (pid === a.cover) b.appendChild(el('span', 'cv', 'מובילה'));
      b.addEventListener('click', function () { if (E.sel[pid]) delete E.sel[pid]; else E.sel[pid] = true; renderEditor(); });
      box.appendChild(b);
    });
    var sel = a.photoIds.filter(function (pid) { return E.sel[pid]; });
    $('ed-pact').hidden = !sel.length;
    $('ed-sel').textContent = sel.length === 1 ? 'נבחרה תמונה ' + (a.photoIds.indexOf(sel[0]) + 1) : 'נבחרו ' + sel.length + ' תמונות';
    var one = sel.length === 1, idx = one ? a.photoIds.indexOf(sel[0]) : -1;
    $('ph-cover').hidden = !one || sel[0] === a.cover;
    $('ph-earlier').hidden = $('ph-later').hidden = !one || a.photoIds.length < 2;
    $('ph-earlier').disabled = idx === 0; $('ph-later').disabled = idx === a.photoIds.length - 1;
    $('ph-split').hidden = sel.length === a.photoIds.length;
    $('ph-note-wrap').hidden = $('ph-note-save').hidden = !one;
    if (one && $('ph-note').dataset.pid !== sel[0]) { $('ph-note').value = (photos[sel[0]] || {}).note || ''; $('ph-note').dataset.pid = sel[0]; }
    // קטגוריות
    var cb = $('ed-cats'); cb.innerHTML = '';
    a.cats.forEach(function (cid) {
      var chip = el('span', 'incat', CAT[cid].title);
      if (a.cats.length > 1) {
        var x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', 'הסרה מ' + CAT[cid].title);
        x.addEventListener('click', function () {
          var ops = []; updAlbum(a, { cats: a.cats.filter(function (c) { return c !== cid; }) }, ops);
          run(ops).then(function () { edMsg('הוסר מ"' + CAT[cid].title + '"'); if (E.from === cid) E.from = a.cats.filter(function (c) { return c !== cid; })[0]; });
        });
        chip.appendChild(x);
      }
      cb.appendChild(chip);
    });
    fillCatSelect($('ed-target'), a.cats);
    $('ed-move').disabled = $('ed-copy').disabled = !$('ed-target').options.length;
  }
  function edSel() { var a = edAlbum(); return a ? a.photoIds.filter(function (pid) { return E.sel[pid]; }) : []; }

  $('ed-save').addEventListener('click', function () {
    var a = edAlbum(), ops = []; updAlbum(a, { caption: $('ed-cap').value.trim() }, ops);
    run(ops).then(function () { edMsg('התיאור נשמר'); });
  });
  $('ed-copy').addEventListener('click', function () {
    var t = $('ed-target').value, a = edAlbum();
    run(moveAlbumsToCat([{ aid: a.id, from: E.from }], t, true)).then(function () { edMsg('הועתק ל"' + CAT[t].title + '". האלבום מופיע עכשיו בשתי הקטגוריות.'); });
  });
  $('ed-move').addEventListener('click', function () {
    var t = $('ed-target').value, a = edAlbum();
    run(moveAlbumsToCat([{ aid: a.id, from: E.from }], t, false)).then(function () { E.from = t; edMsg('הועבר ל"' + CAT[t].title + '"'); });
  });
  $('ed-del').addEventListener('click', function () {
    var a = edAlbum();
    if (!confirm(a.photoIds.length > 1 ? 'למחוק את האלבום ואת כל ' + a.photoIds.length + ' התמונות שבו?' : 'למחוק את התמונה מהאתר?')) return;
    var ops = []; deleteAlbumOps(a, ops);
    run(ops, 'נמחק').then(function () { $('ed').close(); });
  });
  $('ph-cover').addEventListener('click', function () {
    var a = edAlbum(), s = edSel(); if (s.length !== 1) return;
    var ops = []; updAlbum(a, { cover: s[0] }, ops); run(ops).then(function () { edMsg('התמונה המובילה עודכנה'); });
  });
  function shiftPhoto(d) {
    var a = edAlbum(), s = edSel(); if (s.length !== 1) return;
    var ids = a.photoIds.slice(), i = ids.indexOf(s[0]), j = i + d;
    if (j < 0 || j >= ids.length) return;
    ids[i] = ids[j]; ids[j] = s[0];
    var ops = []; updAlbum(a, { photoIds: ids }, ops); run(ops);
  }
  $('ph-earlier').addEventListener('click', function () { shiftPhoto(-1); });
  $('ph-later').addEventListener('click', function () { shiftPhoto(1); });
  $('ph-note-save').addEventListener('click', function () {
    var s = edSel(); if (s.length !== 1) return;
    run([{ op: 'update', col: 'photos', id: s[0], data: { note: $('ph-note').value.trim() } }]).then(function () { edMsg('ההערה נשמרה'); });
  });
  $('ph-del').addEventListener('click', function () {
    var a = edAlbum(), s = edSel();
    if (!confirm(s.length > 1 ? 'למחוק ' + s.length + ' תמונות?' : 'למחוק את התמונה?')) return;
    var ops = [];
    if (s.length === a.photoIds.length) { deleteAlbumOps(a, ops); return run(ops, 'נמחק').then(function () { $('ed').close(); }); }
    var rest = a.photoIds.filter(function (pid) { return s.indexOf(pid) < 0; });
    updAlbum(a, { photoIds: rest, cover: rest.indexOf(a.cover) >= 0 ? a.cover : rest[0] }, ops);
    s.forEach(function (pid) { ['photos', 'thumbs', 'full'].forEach(function (c) { ops.push({ op: 'delete', col: c, id: pid }); }); });
    E.sel = {};
    run(ops, 'נמחק');
  });

  // העברת תמונות לאלבום אחר / לאלבום חדש
  function movePhotos(src, pids, target) {   // target: {aid} או {newIn: catId}
    var ops = [], rest = src.photoIds.filter(function (pid) { return pids.indexOf(pid) < 0; });
    var srcId = realize(src, ops), tid;
    if (target.newIn) {
      tid = B.newId('albums'); var pos = {}; pos[target.newIn] = maxPos(target.newIn);
      ops.push({ op: 'set', col: 'albums', id: tid, data: { cats: [target.newIn], caption: '', photoIds: pids, cover: pids[0], pos: pos } });
    } else {
      var t = albums[target.aid]; tid = realize(t, ops);
      updAlbum(t, { photoIds: t.photoIds.concat(pids) }, ops);
    }
    pids.forEach(function (pid) { ops.push({ op: 'update', col: 'photos', id: pid, data: { album: tid } }); });
    if (!rest.length) { if (!src.legacy) ops.push({ op: 'delete', col: 'albums', id: srcId }); else ops = ops.filter(function (o) { return !(o.op === 'set' && o.id === srcId); }); }
    else updAlbum(src, { photoIds: rest, cover: rest.indexOf(src.cover) >= 0 ? src.cover : rest[0] }, ops);
    return { ops: ops, empty: !rest.length };
  }
  $('ph-split').addEventListener('click', function () {
    var a = edAlbum(), s = edSel(); if (!s.length) return;
    var r = movePhotos(a, s, { newIn: E.from || a.cats[0] });
    E.sel = {};
    run(r.ops, s.length > 1 ? 'התמונות הוצאו לאלבום חדש' : 'התמונה הוצאה לאלבום נפרד');
  });
  $('ph-move').addEventListener('click', function () {
    var s = edSel(); if (!s.length) return;
    fillCatSelect($('pick-cat'), null, E.from || edAlbum().cats[0]);
    renderPick(); $('pick').showModal();
  });
  $('pick-cat').addEventListener('change', renderPick);
  function renderPick() {
    var cid = $('pick-cat').value, src = edAlbum(), g = $('pick-grid'); g.innerHTML = '';
    var nb = el('button'); nb.type = 'button';
    var na = el('span', 'newalb', '+'); nb.appendChild(na); nb.appendChild(el('span', null, 'אלבום חדש'));
    nb.addEventListener('click', function () { doMove({ newIn: cid }, 'אלבום חדש ב"' + CAT[cid].title + '"'); });
    g.appendChild(nb);
    albumsIn(cid).forEach(function (a) {
      if (a.id === src.id) return;
      var b = el('button'); b.type = 'button';
      var im = lazyImg(a.cover, ''); b.appendChild(im);
      b.appendChild(el('span', null, a.caption ? a.caption.split('\n')[0] : (a.photoIds.length > 1 ? a.photoIds.length + ' תמונות' : 'תמונה אחת')));
      b.addEventListener('click', function () { doMove({ aid: a.id }, 'האלבום שנבחר'); });
      g.appendChild(b);
    });
  }
  function doMove(target, label) {
    var a = edAlbum(), s = edSel(); if (!s.length) return;
    var r = movePhotos(a, s, target);
    $('pick').close(); E.sel = {};
    run(r.ops, (s.length > 1 ? s.length + ' תמונות הועברו ל' : 'התמונה הועברה ל') + label).then(function () { if (r.empty) $('ed').close(); });
  }

  /* ---------- start ---------- */
  var h0 = location.hash.slice(1); current = CAT[h0] && !CAT[h0].hidden ? h0 : 'all';
  render();

  function refresh() {
    if (!gotPhotos || !gotAlbums) return;
    loaded = true; rebuild(); render(); migrate();
  }
  window.startApp = function (backend) {
    B = backend;
    if (!B) { loaded = true; render(); return; }
    var fail = function (err) { console.error(err); loaded = true; render(); toast('לא הצלחנו לטעון את העבודות', 5000); };
    B.onPhotos(function (list) { photos = {}; list.forEach(function (p) { photos[p.id] = p; }); gotPhotos = true; refresh(); }, fail);
    B.onAlbums(function (list) { albumsRaw = list; gotAlbums = true; refresh(); }, fail);
    B.onAuth(onAuth);
  };
  if (window.__backend !== undefined) window.startApp(window.__backend);
})();

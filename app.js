/* יוסי הנגר – תצוגת האתר וממשק הניהול.
   הנתונים (תמונות, תיאורים, קטגוריות) נשמרים ב-Firebase דרך backend.js. */
(function () {
  'use strict';

  // ===== פרטים שאפשר לשנות =====
  var CONFIG = {
    phoneIntl: '972532223896',
    phoneShow: '053-2223896',
    adminEmails: ['yosi.s.stern@gmail.com', 'michalidt@gmail.com'],
    // Web client ID מ-Firebase: Authentication → Sign-in method → Google → Web SDK configuration
    googleClientId: '581203547696-56dc792pu0730ljakc09vrkfhfjed4sb.apps.googleusercontent.com'
  };
  var CATS = [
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

  var B = null;            // backend
  var photos = [];         // [{id, caption, cats, tw, th, order}]
  var loaded = false;
  var admin = null;        // signed-in admin email
  var current = 'all';
  var thumbCache = {}, fullCache = {};

  function toast(t, ms) {
    var e = $('toast'); e.textContent = t; e.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { e.hidden = true; }, ms || 3200);
  }

  /* ---------- dialogs ---------- */
  document.querySelectorAll('dialog').forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    d.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { d.close(); }); });
  });
  $('about-open').addEventListener('click', function () { $('about').showModal(); });

  /* ---------- rendering ---------- */
  function inCat(cid) { return photos.filter(function (p) { return p.cats.indexOf(cid) >= 0; }); }

  function renderRail() {
    var rail = $('rail'); rail.innerHTML = '';
    var uniq = photos.filter(function (p) { return p.cats.some(function (c) { return CAT[c]; }); }).length;
    var items = [{ id: 'all', title: 'הכל', n: uniq }].concat(CATS.map(function (c) { return { id: c.id, title: c.title, n: inCat(c.id).length }; }));
    items.forEach(function (it) {
      if (it.id !== 'all' && !it.n && !admin && loaded) return;
      var b = el('button', 'chip', it.title); b.type = 'button';
      var s = el('span', null, String(it.n)); b.appendChild(s);
      b.setAttribute('aria-pressed', String(it.id === current));
      b.addEventListener('click', function () { setCat(it.id, true); });
      rail.appendChild(b);
    });
  }

  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (ents) {
    ents.forEach(function (en) { if (en.isIntersecting) { io.unobserve(en.target); loadThumb(en.target); } });
  }, { rootMargin: '600px 0px' }) : null;

  function loadThumb(img) {
    var id = img.dataset.id;
    var done = function (src) { img.src = src; img.onload = function () { img.classList.add('in'); }; if (img.complete) img.classList.add('in'); };
    if (thumbCache[id]) return done(thumbCache[id]);
    if (!B) return;
    B.getThumb(id).then(function (src) { if (src) { thumbCache[id] = src; done(src); } }).catch(function () {});
  }

  function card(p, cat, list, idx) {
    var c = el('div', 'card');
    var open = el('button', 'open'); open.type = 'button';
    open.setAttribute('aria-label', (p.caption ? p.caption + ' – ' : '') + 'הגדלת התמונה');
    var ph = el('span', 'ph');
    ph.style.aspectRatio = (p.tw || 4) + ' / ' + (p.th || 3);
    var img = new Image(); img.alt = p.caption || cat.title; img.decoding = 'async'; img.dataset.id = p.id;
    ph.appendChild(img); open.appendChild(ph);
    if (p.caption) open.appendChild(el('span', 't', p.caption));
    open.addEventListener('click', function () { openLb(cat, list, idx); });
    c.appendChild(open);
    if (admin) {
      var e = el('button', 'edit-btn'); e.type = 'button';
      e.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>עריכה';
      e.addEventListener('click', function () { openEditor(p, cat.id); });
      c.appendChild(e);
    }
    if (io) io.observe(img); else loadThumb(img);
    return c;
  }

  function renderMain() {
    var main = $('main'); main.innerHTML = '';
    if (!loaded) { main.appendChild(el('p', 'empty', 'טוען עבודות...')); return; }
    if (!B) { main.appendChild(el('p', 'empty', 'האתר בהקמה. בקרוב יעלו כאן העבודות של יוסי.')); return; }
    var shown = 0;
    CATS.forEach(function (cat) {
      if (current !== 'all' && cat.id !== current) return;
      var list = inCat(cat.id);
      if (!list.length && current === 'all' && !admin) return;
      shown++;
      var sec = el('section', 'cat'); sec.id = 'sec-' + cat.id;
      var head = el('div', 'cat-head');
      head.appendChild(el('h2', null, cat.title));
      head.appendChild(el('p', null, cat.intro));
      sec.appendChild(head);
      if (!list.length) {
        sec.appendChild(el('p', 'empty', admin ? 'עוד אין תמונות בקטגוריה הזאת. לחצו "הוספת תמונות" בסרגל למטה.' : 'בקרוב יעלו כאן עבודות.'));
      } else {
        var grid = el('div', 'grid');
        list.forEach(function (p, i) { grid.appendChild(card(p, cat, list, i)); });
        sec.appendChild(grid);
      }
      main.appendChild(sec);
    });
    if (!shown) main.appendChild(el('p', 'empty', 'בקרוב יעלו כאן העבודות של יוסי.'));
  }

  function render() { renderRail(); renderMain(); }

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
  function show(i) {
    var n = S.list.length; S.i = (i + n) % n;
    var p = S.list[S.i], my = S.i;
    lbImg.src = thumbCache[p.id] || '';
    lbImg.alt = p.caption || S.cat.title;
    $('lb-sub').textContent = n > 1 ? (S.i + 1) + ' / ' + n : '';
    $('lb-cap').textContent = p.caption || '';
    $('lb-wa').href = wa(p.caption
      ? 'היי יוסי, ראיתי באתר את "' + p.caption.split('\n')[0] + '" ואשמח לשמוע פרטים'
      : 'היי יוסי, ראיתי באתר עבודה בקטגוריה "' + S.cat.title + '" ואשמח לשמוע פרטים');
    getFull(p.id).then(function (src) { if (S && S.i === my && src) lbImg.src = src; });
    var nx = S.list[(S.i + 1) % n]; if (nx && nx !== p) getFull(nx.id);
  }
  function getFull(id) {
    if (fullCache[id]) return fullCache[id];
    fullCache[id] = B.getFull(id).catch(function () { delete fullCache[id]; return null; });
    return fullCache[id];
  }
  function openLb(cat, list, i) {
    S = { cat: cat, list: list, i: 0 }; lastFocus = document.activeElement;
    $('lb-title').textContent = cat.title;
    $('lb-prev').hidden = $('lb-next').hidden = list.length < 2;
    lb.hidden = false; document.body.style.overflow = 'hidden';
    show(i); $('lb-close').focus();
  }
  function closeLb() { lb.hidden = true; document.body.style.overflow = ''; lbImg.removeAttribute('src'); if (lastFocus && lastFocus.focus) lastFocus.focus(); S = null; }
  $('lb-close').addEventListener('click', closeLb);
  $('lb-prev').addEventListener('click', function () { show(S.i - 1); });
  $('lb-next').addEventListener('click', function () { show(S.i + 1); });
  lb.addEventListener('click', function (e) { if (e.target === lb || e.target.id === 'stage') closeLb(); });
  document.addEventListener('keydown', function (e) {
    if (lb.hidden || !S) return;
    if (e.key === 'Escape') closeLb();
    else if (e.key === 'ArrowLeft') show(S.i + 1);
    else if (e.key === 'ArrowRight') show(S.i - 1);
  });
  var sx = null, stage = $('stage');
  stage.addEventListener('pointerdown', function (e) { sx = e.clientX; });
  stage.addEventListener('pointerup', function (e) {
    if (sx == null || !S) return; var dx = e.clientX - sx; sx = null;
    if (Math.abs(dx) > 50 && S.list.length > 1) show(S.i + (dx < 0 ? 1 : -1));
  });

  /* ---------- admin: sign in ---------- */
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
  if (useGis) loadGis().catch(function () {});

  function popupSignIn() { B.signIn().catch(authError); }

  $('admin-login').addEventListener('click', function () {
    if (!B) return toast('ממשק הניהול עוד לא מחובר');
    if (admin) return;
    if (!useGis) return popupSignIn();
    loadGis().then(function () {
      google.accounts.id.initialize({
        client_id: CONFIG.googleClientId,
        callback: function (resp) {
          $('login').close();
          toast('מתחבר...');
          B.signInWithIdToken(resp.credential).catch(authError);
        },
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
    if (email && CONFIG.adminEmails.indexOf(email) < 0) {
      toast('החשבון ' + email + ' לא מורשה לנהל את האתר', 5000);
      B.signOut(); return;
    }
    admin = email;
    document.body.classList.toggle('admin', !!admin);
    $('abar').hidden = !admin;
    $('admin-login').hidden = !!admin;
    $('abar-who').textContent = admin || '';
    render();
  }

  /* ---------- admin: upload ---------- */
  function fillCatSelect(sel, exclude, pick) {
    sel.innerHTML = '';
    CATS.forEach(function (c) {
      if (exclude && exclude.indexOf(c.id) >= 0) return;
      var o = el('option', null, c.title); o.value = c.id; if (c.id === pick) o.selected = true; sel.appendChild(o);
    });
  }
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
    files.forEach(function (f) {
      var u = URL.createObjectURL(f); prevUrls.push(u);
      var im = new Image(); im.src = u; im.alt = ''; box.appendChild(im);
    });
    $('up-h').textContent = files.length === 1 ? 'הוספת תמונה' : 'הוספת ' + files.length + ' תמונות';
    $('up-hint').textContent = files.length > 1
      ? 'התיאור יופיע מתחת לכל ' + files.length + ' התמונות. אפשר לשנות אותו אחר כך לכל תמונה בנפרד.'
      : 'אפשר לשנות את התיאור אחר כך.';
    fillCatSelect($('up-cat'), null, CAT[current] ? current : $('up-cat').value || 'tables');
    $('up-cap').value = '';
    $('up').showModal();
  });
  $('up-go').addEventListener('click', function () {
    if (!pending.length) return;
    var files = pending; pending = [];
    $('up').close();
    uploadAll(files, $('up-cat').value, $('up-cap').value.trim());
  });

  function uploadAll(files, cat, cap) {
    var prog = $('abar-progress'), ok = 0, bad = 0, i = 0;
    $('abar-add').disabled = true;
    var base = Date.now();
    (function next() {
      if (i >= files.length) {
        prog.textContent = '';
        $('abar-add').disabled = false;
        toast(ok + ' תמונות נוספו ל"' + CAT[cat].title + '"' + (bad ? ' · ' + bad + ' לא הצליחו' : ''), 5000);
        return;
      }
      var f = files[i]; i++;
      prog.textContent = 'מעלה ' + i + ' מתוך ' + files.length + '...';
      prepare(f).then(function (r) {
        return B.addPhoto({ full: r.full, thumb: r.thumb, w: r.w, h: r.h, tw: r.tw, th: r.th, cats: [cat], caption: cap, order: base + i });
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
      var full = scaled(im, 1400, 0.82, 850000);   // מתחת למגבלה של 1MB למסמך
      var th = scaled(im, 560, 0.72, 120000);
      return { full: full.src, thumb: th.src, w: full.w, h: full.h, tw: th.w, th: th.h };
    });
  }

  /* ---------- admin: edit ---------- */
  var E = null;
  function edMsg(t) { $('ed-msg').textContent = t || ''; }
  function openEditor(p, fromCat) {
    E = { p: p, from: fromCat };
    $('ed-img').src = thumbCache[p.id] || '';
    $('ed-cap').value = p.caption || '';
    edMsg(''); renderEdCats();
    $('ed').showModal();
  }
  function renderEdCats() {
    var box = $('ed-cats'); box.innerHTML = '';
    E.p.cats.forEach(function (cid) {
      if (!CAT[cid]) return;
      var chip = el('span', 'incat', CAT[cid].title);
      if (E.p.cats.length > 1) {
        var x = el('button'); x.type = 'button'; x.setAttribute('aria-label', 'הסרה מ' + CAT[cid].title); x.textContent = '×';
        x.addEventListener('click', function () {
          save({ cats: E.p.cats.filter(function (c) { return c !== cid; }) }, 'הוסרה מ"' + CAT[cid].title + '"');
        });
        chip.appendChild(x);
      }
      box.appendChild(chip);
    });
    fillCatSelect($('ed-target'), E.p.cats);
    var none = !$('ed-target').options.length;
    $('ed-move').disabled = $('ed-copy').disabled = none;
  }
  function save(patch, okText) {
    var p = E.p;
    edMsg('שומר...');
    return B.updatePhoto(p.id, patch).then(function () {
      Object.keys(patch).forEach(function (k) { p[k] = patch[k]; });
      if (E && E.p.id === p.id) { Object.keys(patch).forEach(function (k) { E.p[k] = patch[k]; }); renderEdCats(); edMsg(okText); }
      render();
    }, function (e) { console.error(e); edMsg('השמירה נכשלה. נסו שוב.'); });
  }
  $('ed-save').addEventListener('click', function () { save({ caption: $('ed-cap').value.trim() }, 'התיאור נשמר'); });
  $('ed-copy').addEventListener('click', function () {
    var t = $('ed-target').value;
    save({ cats: E.p.cats.concat([t]) }, 'התמונה הועתקה ל"' + CAT[t].title + '". היא מופיעה עכשיו בשתי הקטגוריות.');
  });
  $('ed-move').addEventListener('click', function () {
    var t = $('ed-target').value, from = E.from;
    var cats = E.p.cats.filter(function (c) { return c !== from; }).concat([t]);
    save({ cats: cats }, 'התמונה הועברה ל"' + CAT[t].title + '"').then(function () { E.from = t; });
  });
  $('ed-del').addEventListener('click', function () {
    if (!confirm('למחוק את התמונה מהאתר? היא תימחק מכל הקטגוריות.')) return;
    var p = E.p;
    edMsg('מוחק...');
    B.deletePhoto(p.id).then(function () { $('ed').close(); toast('התמונה נמחקה'); },
      function (e) { console.error(e); edMsg('המחיקה נכשלה. נסו שוב.'); });
  });

  /* ---------- start ---------- */
  var h0 = location.hash.slice(1); current = CAT[h0] ? h0 : 'all';
  render();

  window.startApp = function (backend) {
    B = backend;
    if (!B) { loaded = true; render(); return; }
    B.onPhotos(function (list) {
      photos = list.map(function (p) { p.cats = Array.isArray(p.cats) ? p.cats : []; return p; });
      loaded = true;
      if (E && !photos.some(function (p) { return p.id === E.p.id; }) && $('ed').open) $('ed').close();
      if (E) { var fresh = photos.find(function (p) { return p.id === E.p.id; }); if (fresh) E.p = fresh; }
      render();
    }, function (err) {
      console.error(err); loaded = true; render(); toast('לא הצלחנו לטעון את העבודות', 5000);
    });
    B.onAuth(onAuth);
  };
  if (window.__backend !== undefined) window.startApp(window.__backend);
})();

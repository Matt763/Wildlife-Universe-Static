/* Wildlife Universe: reactions and comments under an article. Talks to the Worker in engage-worker/ (data-endpoint on each section).
   Everything here is progressive: until the Worker answers, the two sections stay hidden and the article is read as usual.
   Nothing is stored in the browser until the reader reacts, likes or comments. */
(function () {
  'use strict';
  var doc = document;
  var $ = function (s, c) { return (c || doc).querySelector(s); };
  var parts = Array.prototype.slice.call(doc.querySelectorAll('[data-engage]'));
  if (!parts.length) return;
  var API = (parts[0].getAttribute('data-endpoint') || '').replace(/\/$/, '') + '/v1';
  var SLUG = parts[0].getAttribute('data-slug') || '';
  if (API === '/v1' || !SLUG) return;
  var reactBox = $('[data-engage="react"]');
  var commentBox = $('[data-engage="comments"]');
  var EDIT_MIN = 30; // minutes a reader can edit; the Worker has the final say
  var KINDS = ['like', 'amazed', 'sad', 'angry'];
  var TS_KEY = (commentBox && commentBox.getAttribute('data-ts')) || '';

  /* ---------- Cloudflare Turnstile: a free, cookie-less check that a person is posting. The script loads only when someone starts typing. ---------- */
  var tsApi = null;
  function tsLoad() {
    if (tsApi) return tsApi;
    tsApi = new Promise(function (ok, no) {
      if (window.turnstile) return ok(window.turnstile);
      var s = doc.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
      s.onload = function () { ok(window.turnstile); }; s.onerror = function () { tsApi = null; no(new Error('check')); };
      doc.head.appendChild(s);
    });
    return tsApi;
  }
  // returns { prepare(), token(), reset() } for one form; the widget stays invisible unless Cloudflare needs to ask something
  function tsFor(form, siteKey) {
    var box = null, id = null, tok = '', waiters = [];
    function done(t) { tok = t || ''; if (tok) waiters.splice(0).forEach(function (w) { w(tok); }); }
    function prepare() {
      if (!siteKey || id !== null) return;
      id = -1;
      tsLoad().then(function (t) {
        box = doc.createElement('div'); box.className = 'ts-box'; form.appendChild(box);
        id = t.render(box, { sitekey: siteKey, appearance: 'interaction-only', callback: done, 'expired-callback': function () { tok = ''; }, 'error-callback': function () { tok = ''; } });
      }, function () { id = null; });
    }
    function token() {
      if (!siteKey) return Promise.resolve('');
      prepare();
      if (tok) return Promise.resolve(tok);
      return new Promise(function (ok, no) { waiters.push(ok); setTimeout(function () { no(new Error('check')); }, 20000); });
    }
    function reset() { tok = ''; try { if (window.turnstile && typeof id === 'string') window.turnstile.reset(id); } catch (e) { /* the next try renders again */ } }
    form.addEventListener('focusin', prepare, { once: true });
    form.addEventListener('pointerdown', prepare, { once: true });
    return { prepare: prepare, token: token, reset: reset };
  }

  /* ---------- the browser's own memory: a random visitor id, the name last used, and the secrets for the reader's own comments ---------- */
  function store(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch (e) { /* blocked: everything still works, just without memory */ }
    return null;
  }
  function cidIfAny() { var v = store('wu_cid'); return v && /^[A-Za-z0-9-]{16,64}$/.test(v) ? v : ''; }
  function cid() {
    var v = cidIfAny();
    if (!v) {
      v = window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
      store('wu_cid', v);
    }
    return v;
  }
  function readMine() { try { var o = JSON.parse(store('wu_mine') || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function saveMine(o) {
    var ids = Object.keys(o).sort(function (a, b) { return (o[b].at || 0) - (o[a].at || 0); });
    ids.slice(60).forEach(function (id) { delete o[id]; });
    store('wu_mine', JSON.stringify(o));
  }
  var mine = readMine();

  /* ---------- helpers ---------- */
  function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function ico(name) {
    var s = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    var u = doc.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '/assets/icons.svg#' + name);
    s.appendChild(u);
    return s;
  }
  function btn(cls, iconName, label) {
    var b = el('button', cls); b.type = 'button';
    if (iconName) b.appendChild(ico(iconName));
    if (label) b.appendChild(el('span', null, label));
    return b;
  }
  // An error's text is shown as it is, so it is always one of ours: the Worker's own plain sentence, or one of these two.
  function call(path, opts) {
    return fetch(API + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(typeof j.error === 'string' && j.error ? j.error : 'Something went wrong. Try again.'); e.status = r.status; throw e; }
        return j;
      });
    }, function () { throw new Error('Connection failed. Check your internet and try again.'); });
  }
  function post(path, body) { return call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  // Big numbers. full(128406) is "128,406" in the reader's own number style; short(1284061) is "1.2M", for places with little room
  // (a reaction button on a phone is 60px wide). short() rounds down, so it never shows more than there is.
  var NF = null; try { NF = new Intl.NumberFormat(); } catch (e) {}
  function full(n) { n = Number(n) || 0; return NF ? NF.format(n) : String(n); }
  function short(n) {
    n = Number(n) || 0;
    if (n < 10000) return full(n);
    var u = n < 1e6 ? [1e3, 'K'] : n < 1e9 ? [1e6, 'M'] : [1e9, 'B'], v = n / u[0];
    return String(v < 100 ? Math.floor(v * 10) / 10 : Math.floor(v)) + u[1];
  }
  function count(n, one, many) { return full(n) + ' ' + (n === 1 ? one : many); }
  function ago(ts) {
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    var m = Math.round(s / 60); if (m < 60) return plural(m, 'minute', 'minutes') + ' ago';
    var h = Math.round(m / 60); if (h < 24) return plural(h, 'hour', 'hours') + ' ago';
    var d = Math.round(h / 24); if (d < 30) return plural(d, 'day', 'days') + ' ago';
    var mo = Math.round(d / 30); if (mo < 12) return plural(mo, 'month', 'months') + ' ago';
    return plural(Math.round(mo / 12), 'year', 'years') + ' ago';
  }
  function dateText(ts) { try { return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return new Date(ts).toISOString(); } }

  /* ---------- state ---------- */
  var S = { stats: { c: 0, r: { like: 0, amazed: 0, sad: 0, angry: 0 } }, comments: [], liked: {}, reaction: null, more: false, next: 0, cursor: '', loaded: false };
  var loading = null;
  // The address of a page of conversations. rl: how many replies come with each one (the rest are fetched when a reader opens them).
  // before: the cursor of the page before; a Worker that sends no cursor is asked by offset, as before.
  function pageUrl(next) {
    var q = ['rl=' + REPLIES_FIRST], c = cidIfAny();
    if (next) q.push(S.cursor ? 'before=' + encodeURIComponent(S.cursor) : 'offset=' + S.next);
    if (c) q.push('cid=' + encodeURIComponent(c));
    return '/posts/' + encodeURIComponent(SLUG) + '?' + q.join('&');
  }
  function takePage(j) { S.more = !!j.more; S.next = j.next || S.next; S.cursor = j.cursor || ''; }

  function load() {
    if (loading) return loading;
    loading = call(pageUrl(false), { headers: { Accept: 'application/json' } }).then(function (j) {
      S.stats = j.stats || S.stats; S.comments = j.comments || []; S.next = 0; takePage(j); S.reaction = j.mine || null;
      S.liked = {}; (j.liked || []).forEach(function (id) { S.liked[id] = true; });
      S.loaded = true;
      pruneMine();
      showReactions(); showComments();
      if (location.hash === '#comments' && commentBox) commentBox.scrollIntoView();
    }, function () { loading = null; /* stay hidden; try again at the next scroll */ });
    return loading;
  }
  // forget secrets of comments that are gone from this article (deleted, hidden) so the browser keeps no dead keys; a held comment is kept
  function pruneMine() {
    var seen = {};
    S.comments.forEach(function (c) { seen[c.id] = 1; (c.replies || []).forEach(function (r) { seen[r.id] = 1; }); });
    var changed = false;
    Object.keys(mine).forEach(function (id) {
      var m = mine[id];
      if (m.s !== SLUG) return;
      if (seen[id]) { if (m.st === 'pending') { m.st = 'approved'; changed = true; } return; }
      if (m.st === 'pending' && Date.now() - (m.at || 0) < 14 * 86400000) return; // still waiting for review
      if (!S.more) { delete mine[id]; changed = true; } // not on a later page: gone
    });
    if (changed) saveMine(mine);
  }

  /* ---------- reactions ---------- */
  function totalReactions() { var r = S.stats.r; return r.like + r.amazed + r.sad + r.angry; }
  function showReactions() {
    if (!reactBox) return;
    reactBox.hidden = false;
    var note = $('[data-note]', reactBox);
    KINDS.forEach(function (k) {
      var b = $('[data-r="' + k + '"]', reactBox);
      b.setAttribute('aria-pressed', S.reaction === k ? 'true' : 'false');
      var n = S.stats.r[k], num = $('[data-n]', b);
      num.textContent = short(n); num.title = n >= 10000 ? full(n) : '';
    });
    var t = totalReactions();
    $('[data-total]', reactBox).textContent = t ? count(t, 'reaction', 'reactions') : 'Be the first to react';
    if (note && !note.textContent) note.textContent = '';
  }
  function react(kind) {
    var note = $('[data-note]', reactBox);
    var next = S.reaction === kind ? null : kind;
    var before = { r: JSON.parse(JSON.stringify(S.stats.r)), mine: S.reaction };
    // show it at once, then let the Worker's numbers replace ours
    if (S.reaction) S.stats.r[S.reaction] = Math.max(0, S.stats.r[S.reaction] - 1);
    if (next) S.stats.r[next] += 1;
    S.reaction = next; note.textContent = ''; showReactions();
    post('/posts/' + encodeURIComponent(SLUG) + '/react', { cid: cid(), type: next }).then(function (j) {
      S.stats = j.stats; S.reaction = j.reaction; showReactions();
    }, function (e) {
      S.stats.r = before.r; S.reaction = before.mine; showReactions(); note.textContent = e.message;
    });
  }
  if (reactBox) reactBox.addEventListener('click', function (e) {
    var b = e.target.closest('[data-r]');
    if (b && reactBox.contains(b)) react(b.getAttribute('data-r'));
  });

  /* ---------- comments ---------- */
  var check = { token: function () { return Promise.resolve(''); }, reset: function () {} };
  var form, list, status, moreBtn, countEl, nameIn, bodyIn, sendBtn, cancelBtn, parentIn, charsEl, formHome;
  function setStatus(msg, bad) { status.textContent = msg || ''; status.classList.toggle('is-bad', !!bad); }

  function showComments() {
    if (!commentBox) return;
    if (!form) {
      form = $('.eng-form', commentBox); list = $('[data-list]', commentBox); status = $('[data-status]', commentBox);
      moreBtn = $('[data-more]', commentBox); countEl = $('[data-count]', commentBox);
      nameIn = form.elements.name; bodyIn = form.elements.body; parentIn = form.elements.parent;
      sendBtn = $('.eng-form__send', form); cancelBtn = $('[data-cancel]', form); charsEl = $('[data-chars]', form); formHome = form.parentNode;
      check = tsFor(form, TS_KEY);
      form.dataset.t = String(Date.now());
      nameIn.value = store('wu_name') || '';
      bodyIn.addEventListener('input', function () { charsEl.textContent = bodyIn.value.length + ' / 1500'; });
      form.addEventListener('submit', submit);
      cancelBtn.addEventListener('click', function () { setReply(null); });
      moreBtn.addEventListener('click', more);
      list.addEventListener('click', onListClick);
    }
    commentBox.hidden = false;
    renderList();
  }
  // A busy article can hold more comments than a page should ever draw at once, so:
  //   - conversations come 20 at a time and "Show more" only adds the new ones (it used to redraw the whole list on every press);
  //   - a conversation shows its first REPLIES_FIRST replies, and the rest REPLIES_STEP at a time when asked;
  //   - a conversation that slipped onto the next page because someone posted meanwhile is not drawn twice.
  var REPLIES_FIRST = 3, REPLIES_STEP = 20;
  var openReplies = {};   // conversation id -> how many replies the reader has opened
  var shownEl = null;
  function paintCount() {
    countEl.textContent = '(' + full(S.stats.c) + ')';
    if (!shownEl) { shownEl = el('p', 'eng-comments__shown'); shownEl.setAttribute('role', 'status'); moreBtn.parentNode.insertBefore(shownEl, moreBtn); }
    shownEl.textContent = S.more ? 'Showing the newest ' + count(S.comments.length, 'conversation', 'conversations') : '';
    shownEl.hidden = !S.more;
    moreBtn.hidden = !S.more;
  }
  function renderList() {
    paintCount();
    list.textContent = '';
    // comments of this browser that are still waiting for review: only the writer sees them
    Object.keys(mine).filter(function (id) { return mine[id].s === SLUG && mine[id].st === 'pending'; }).sort(function (a, b) { return mine[b].at - mine[a].at; }).forEach(function (id) {
      list.appendChild(pendingEl(id, mine[id]));
    });
    S.comments.forEach(function (c) { list.appendChild(commentEl(c, false)); });
    if (!S.comments.length && !list.children.length) list.appendChild(el('p', 'eng-list__empty', 'No comments yet. Be the first to share what you think.'));
  }
  function pendingEl(id, m) {
    var li = el('article', 'eng-c eng-c--pending'); li.dataset.id = id;
    li.appendChild(el('div', 'eng-c__avatar', (m.n || '?').slice(0, 1).toUpperCase()));
    var main = el('div', 'eng-c__main');
    var head = el('div', 'eng-c__head'); head.appendChild(el('strong', 'eng-c__name', m.n || 'You'));
    head.appendChild(el('span', 'eng-c__badge', 'Waiting for review'));
    main.appendChild(head);
    main.appendChild(el('p', 'eng-c__body', m.b || ''));
    main.appendChild(el('p', 'eng-c__hint', 'Only you can see this until a moderator approves it.'));
    var act = el('div', 'eng-c__actions'); var d = btn('eng-c__act eng-c__act--danger', 'trash', 'Delete'); d.dataset.act = 'delete'; act.appendChild(d); main.appendChild(act);
    li.appendChild(main);
    return li;
  }
  function commentEl(c, isReply) {
    var li = el('article', 'eng-c' + (isReply ? ' eng-c--reply' : '') + (isReply && c.own ? ' eng-c--fresh' : '') + (c.deleted ? ' eng-c--gone' : '') + (c.team ? ' eng-c--team' : '')); li.dataset.id = c.id; li.id = 'comment-' + c.id;
    var own = mine[c.id] && mine[c.id].s === SLUG && !c.deleted;
    li.appendChild(el('div', 'eng-c__avatar', c.deleted ? '·' : (c.name || '?').slice(0, 1).toUpperCase()));
    var main = el('div', 'eng-c__main');
    if (!c.deleted) {
      var head = el('div', 'eng-c__head');
      head.appendChild(el('strong', 'eng-c__name', c.name));
      if (c.team) head.appendChild(el('span', 'eng-c__badge eng-c__badge--team', 'Team'));
      if (own) head.appendChild(el('span', 'eng-c__badge eng-c__badge--you', 'You'));
      var t = el('time', 'eng-c__time', ago(c.at)); t.setAttribute('datetime', new Date(c.at).toISOString()); t.title = dateText(c.at); head.appendChild(t);
      if (c.edited) head.appendChild(el('span', 'eng-c__edited', 'edited'));
      main.appendChild(head);
    }
    main.appendChild(el('p', 'eng-c__body', c.body));
    if (!c.deleted) {
      var act = el('div', 'eng-c__actions');
      var lk = btn('eng-c__act eng-c__act--like', 'heart', short(c.likes || 0)); lk.dataset.act = 'like'; lk.setAttribute('aria-pressed', S.liked[c.id] ? 'true' : 'false'); lk.setAttribute('aria-label', 'Like this comment (' + full(c.likes || 0) + ')');
      act.appendChild(lk);
      if (!isReply) { var rp = btn('eng-c__act', 'reply', 'Reply'); rp.dataset.act = 'reply'; act.appendChild(rp); }
      if (own) {
        var canEdit = Date.now() - c.at < EDIT_MIN * 60000 && !(c.replies && c.replies.length);
        if (canEdit) { var ed = btn('eng-c__act', 'edit', 'Edit'); ed.dataset.act = 'edit'; act.appendChild(ed); }
        var dl = btn('eng-c__act eng-c__act--danger', 'trash', 'Delete'); dl.dataset.act = 'delete'; act.appendChild(dl);
      }
      main.appendChild(act);
    }
    if (!isReply) {
      main.appendChild(el('div', 'eng-c__slot'));
      var ul = el('div', 'eng-c__replies');
      var all = c.replies || [], open = Math.min(all.length, Math.max(REPLIES_FIRST, openReplies[c.id] || 0));
      all.slice(0, open).forEach(function (r) { ul.appendChild(commentEl(r, true)); });
      if (replyTotal(c) > open) ul.appendChild(moreRepliesBtn(replyTotal(c) - open));
      if (ul.children.length) main.appendChild(ul);
    }
    li.appendChild(main);
    return li;
  }

  function moreRepliesBtn(left) {
    var b = btn('eng-c__act eng-c__morereplies', 'reply', 'Show ' + (left > REPLIES_STEP ? full(REPLIES_STEP) + ' more replies (' + full(left) + ' left)' : count(left, 'more reply', 'more replies')));
    b.dataset.act = 'replies';
    return b;
  }
  // how many replies a conversation has: the Worker's count, or what is here when an older Worker sent them all
  function replyTotal(c) { return Math.max(c.replyCount || 0, (c.replies || []).length); }
  // Opens the next REPLIES_STEP replies of one conversation in place and puts the keyboard on the first new one. Replies that are not
  // in the page yet are fetched from the Worker first, starting after the last one it sent (top.last). A reply the reader has just
  // posted (own, class eng-c--fresh) stays at the end where they saw it: older replies are put in before it.
  function showReplies(b, id) {
    var f = find(id); if (!f) return;
    var top = f.top, ul = b.parentNode;
    var from = ul.querySelectorAll('.eng-c--reply:not(.eng-c--fresh)').length;
    function split() { var all = top.replies || []; return { rest: all.filter(function (r) { return !r.own; }), own: all.filter(function (r) { return r.own; }) }; }
    function reveal() {
      var p = split(), to = Math.min(p.rest.length, from + REPLIES_STEP), first = null, anchor = ul.querySelector('.eng-c--fresh');
      openReplies[id] = to + p.own.length;
      b.remove();
      p.rest.slice(from, to).forEach(function (r) { var n = commentEl(r, true); if (!first) first = n; ul.insertBefore(n, anchor); });
      var left = replyTotal(top) - p.own.length - to;
      if (left > 0) ul.insertBefore(moreRepliesBtn(left), anchor);
      if (first) { var t = first.querySelector('button'); if (t) t.focus({ preventScroll: true }); }
    }
    if (split().rest.length >= from + REPLIES_STEP || replyTotal(top) <= (top.replies || []).length) return reveal();
    b.disabled = true;
    if (!top.last) { var l = split().rest.pop(); top.last = l ? l.at + '.' + l.id : ''; }
    call('/comments/' + id + '/replies' + (top.last ? '?after=' + encodeURIComponent(top.last) : ''), {}).then(function (j) {
      var p = split(), got = {}; p.rest.forEach(function (r) { got[r.id] = true; });
      var fresh = (j.replies || []).filter(function (r) { return !got[r.id]; });
      // the Worker also sends the reply this reader posted a moment ago; the copy already on screen (own) is the one that stays
      var mine = {}; p.own.forEach(function (r) { mine[r.id] = true; });
      top.replies = p.rest.concat(fresh.filter(function (r) { return !mine[r.id]; }), p.own);
      if (j.cursor) top.last = j.cursor;
      if (!j.more) top.replyCount = top.replies.length;
      reveal();
    }, function (e) { b.disabled = false; setStatus(e.message, true); });
  }

  function find(id) {
    for (var i = 0; i < S.comments.length; i++) {
      var c = S.comments[i];
      if (c.id === id) return { c: c, top: c };
      for (var j = 0; j < (c.replies || []).length; j++) if (c.replies[j].id === id) return { c: c.replies[j], top: c };
    }
    return null;
  }
  function onListClick(e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var li = b.closest('.eng-c'); var id = Number(li.dataset.id); var act = b.getAttribute('data-act');
    if (act === 'replies') showReplies(b, id);
    else if (act === 'like') like(b, id);
    else if (act === 'reply') setReply(id, li);
    else if (act === 'edit') startEdit(li, id);
    else if (act === 'delete') confirmDelete(b, id);
  }

  function like(b, id) {
    var f = find(id); if (!f) return;
    var on = !S.liked[id];
    var was = f.c.likes || 0;
    if (on) S.liked[id] = true; else delete S.liked[id];
    f.c.likes = Math.max(0, was + (on ? 1 : -1));
    paintLike(b, f.c);
    post('/comments/' + id + '/like', { cid: cid(), on: on }).then(function (j) {
      f.c.likes = j.likes; paintLike(b, f.c);
    }, function (e) {
      if (on) delete S.liked[id]; else S.liked[id] = true; f.c.likes = was; paintLike(b, f.c); setStatus(e.message, true);
    });
  }
  function paintLike(b, c) {
    b.setAttribute('aria-pressed', S.liked[c.id] ? 'true' : 'false');
    b.setAttribute('aria-label', 'Like this comment (' + full(c.likes || 0) + ')');
    b.lastChild.textContent = short(c.likes || 0);
  }

  // the one form moves under the comment being answered
  function setReply(id, li) {
    if (id && li) {
      var slot = $('.eng-c__slot', li);
      slot.appendChild(form);
      parentIn.value = String(id);
      bodyIn.placeholder = 'Write your reply'; sendBtn.lastChild.textContent = 'Post reply'; cancelBtn.hidden = false;
      var who = find(id); form.setAttribute('aria-label', 'Reply to ' + (who ? who.c.name : 'this comment'));
      bodyIn.focus();
    } else {
      formHome.insertBefore(form, formHome.querySelector('.eng-list'));
      parentIn.value = ''; bodyIn.placeholder = ''; sendBtn.lastChild.textContent = 'Post comment'; cancelBtn.hidden = true; form.removeAttribute('aria-label');
    }
    setStatus('');
  }

  function submit(e) {
    e.preventDefault();
    var name = nameIn.value.replace(/\s+/g, ' ').trim(); var body = bodyIn.value.trim();
    if (name.length < 2) { setStatus('Please enter your name (at least 2 letters).', true); nameIn.focus(); return; }
    if (body.length < 3) { setStatus('Please write a comment first.', true); bodyIn.focus(); return; }
    sendBtn.disabled = true; setStatus('Sending…');
    var parent = parentIn.value ? Number(parentIn.value) : null;
    check.token().then(function (tt) {
      return post('/posts/' + encodeURIComponent(SLUG) + '/comments', { name: name, body: body, parent: parent || undefined, cid: cid(), website: form.elements.website.value, ts: Number(form.dataset.t), tt: tt });
    }).then(function (j) {
      check.reset();
      store('wu_name', name);
      if (j.id && j.token) { mine[j.id] = { s: SLUG, t: j.token, at: Date.now(), n: name, b: body, st: j.status === 'approved' ? 'approved' : 'pending' }; saveMine(mine); }
      bodyIn.value = ''; charsEl.textContent = '0 / 1500';
      if (j.status === 'approved' && j.comment) {
        var c = { id: j.comment.id, name: j.comment.name, body: j.comment.body, at: j.comment.at, likes: 0, replies: [] };
        if (parent) { var f = find(parent); if (f) { var had = replyTotal(f.top); c.own = true; f.top.replies = (f.top.replies || []).concat([c]); f.top.replyCount = had + 1; openReplies[f.top.id] = f.top.replies.length; } } else S.comments.unshift(c);
        S.stats.c += 1;
        setReply(null); renderList(); setStatus('Thank you. Your comment is published.');
        var fresh = doc.getElementById('comment-' + c.id); if (fresh) fresh.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else if (j.status === 'duplicate') {
        setStatus('You already posted this comment.');
      } else {
        setReply(null); renderList(); setStatus('Thank you. Your comment is waiting for review and will appear once it is approved.');
      }
    }, function (err) { check.reset(); setStatus(err.message === 'check' ? 'The security check did not finish. Please try again.' : err.message, true); }).then(function () { sendBtn.disabled = false; });
  }

  function startEdit(li, id) {
    var f = find(id); if (!f) return;
    var p = $('.eng-c__body', li); var act = $('.eng-c__actions', li);
    var ta = el('textarea', 'eng-c__edit'); ta.rows = 4; ta.maxLength = 1500; ta.value = f.c.body; ta.setAttribute('aria-label', 'Edit your comment');
    var row = el('div', 'eng-c__editrow');
    var save = btn('eng-form__send eng-c__save', null, 'Save'); var cancel = btn('eng-form__cancel', null, 'Cancel');
    var msg = el('span', 'eng-c__editmsg'); msg.setAttribute('role', 'status');
    row.appendChild(save); row.appendChild(cancel); row.appendChild(msg);
    p.replaceWith(ta); act.hidden = true; act.after(row); ta.focus();
    cancel.addEventListener('click', function () { renderList(); });
    save.addEventListener('click', function () {
      var text = ta.value.trim();
      if (text.length < 3) { msg.textContent = 'Please write a comment first.'; return; }
      save.disabled = true; msg.textContent = 'Saving…';
      post('/comments/' + id + '/edit', { token: mine[id].t, body: text }).then(function (j) {
        if (j.status === 'pending') {
          mine[id].st = 'pending'; mine[id].b = text; saveMine(mine);
          S.comments = S.comments.filter(function (c) { return c.id !== id; }); S.comments.forEach(function (c) { c.replies = (c.replies || []).filter(function (r) { return r.id !== id; }); });
          S.stats.c = Math.max(0, S.stats.c - 1); renderList(); setStatus('Your edit is waiting for review and will appear once it is approved.');
        } else {
          f.c.body = j.comment.body; if (j.comment.edited) f.c.edited = j.comment.edited; renderList(); setStatus('Your comment was updated.');
        }
      }, function (e) { msg.textContent = e.message; save.disabled = false; });
    });
  }

  function confirmDelete(b, id) {
    if (!b.dataset.sure) {
      b.dataset.sure = '1'; var old = b.lastChild.textContent; b.lastChild.textContent = 'Tap again to delete'; b.classList.add('is-sure');
      setTimeout(function () { if (b.isConnected) { delete b.dataset.sure; b.lastChild.textContent = old; b.classList.remove('is-sure'); } }, 4000);
      return;
    }
    b.disabled = true;
    var m = mine[id];
    post('/comments/' + id + '/delete', { token: m ? m.t : '' }).then(function () {
      delete mine[id]; saveMine(mine); setStatus('Your comment was deleted.');
      return call(pageUrl(false), {}).then(function (j) {
        S.stats = j.stats; S.comments = j.comments || []; S.next = 0; takePage(j); renderList();
      });
    }).catch(function (e) {
      if (e.status === 404) { delete mine[id]; saveMine(mine); renderList(); } // already gone
      else { b.disabled = false; setStatus(e.message, true); }
    });
  }

  function more() {
    moreBtn.disabled = true;
    call(pageUrl(true), {}).then(function (j) {
      var have = {}; S.comments.forEach(function (x) { have[x.id] = true; });
      var fresh = (j.comments || []).filter(function (x) { return !have[x.id]; });
      S.comments = S.comments.concat(fresh); takePage(j);
      if (j.stats) S.stats = j.stats;
      (j.liked || []).forEach(function (id) { S.liked[id] = true; });
      var first = null;
      fresh.forEach(function (x) { var n = commentEl(x, false); if (!first) first = n; list.appendChild(n); });
      paintCount();
      // the button has moved down the page: leave the keyboard on the first new comment, not on a button that is no longer where it was
      if (first && doc.activeElement === moreBtn) { first.tabIndex = -1; first.focus({ preventScroll: true }); }
    }, function (e) { setStatus(e.message, true); }).then(function () { moreBtn.disabled = false; });
  }

  /* ---------- start: load when a section comes near the screen (or at once for a link to #comments) ---------- */
  var start = function () { load(); };
  if (location.hash === '#comments' || !('IntersectionObserver' in window)) start();
  else {
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); start(); }
    }, { rootMargin: '700px 0px' });
    // the sections start hidden (and a hidden box never counts as on screen), so watch the area that holds them
    io.observe(parts[0].parentNode || parts[0]);
  }
})();

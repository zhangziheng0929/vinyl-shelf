/**
 * Vinyl Shelf — 主逻辑
 * 竖向弧形唱片架 / 手势惯性 / 选中弹出 / 深链跳转 / 歌单导入
 */
(function () {
  'use strict';

  var CONFIG = window.VINYL_CONFIG || {};

  var SPACING = 150;   // 每张唱片在 Y 轴上的基准间距（px）
  var DEPTH = 42;      // 每偏离一格在 Z 轴上的进退
  var BASE_TILT = 60;  // 焦点唱片的倾角（度）
  var TILT_STEP = 2;   // 每偏离一格继续增大的倾角
  var Y_OFFSET = -160; // 整条唱片架相对舞台中心上移
  var MAX_D = 5.2;     // 超过这个距离就不再渲染

  var els = {
    stage: document.getElementById('stage'),
    world: document.getElementById('world'),
    plName: document.getElementById('plName'),
    plNameText: document.getElementById('plNameText'),
    plMeta: document.getElementById('plMeta'),
    plWrap: document.getElementById('plWrap'),
    plBackdrop: document.getElementById('plBackdrop'),
    plList: document.getElementById('plList'),
    plClose: document.getElementById('plClose'),
    plImport: document.getElementById('plImport'),
    counter: document.getElementById('counter'),
    detail: document.getElementById('detail'),
    detailBackdrop: document.getElementById('detailBackdrop'),
    dCover: document.getElementById('dCover'),
    dKicker: document.getElementById('dKicker'),
    dTitle: document.getElementById('dTitle'),
    dArtist: document.getElementById('dArtist'),
    dAlbum: document.getElementById('dAlbum'),
    btnPlay: document.getElementById('btnPlay'),
    btnCopy: document.getElementById('btnCopy'),
    btnClose: document.getElementById('btnClose'),
    btnImport: document.getElementById('btnImport'),
    sheetWrap: document.getElementById('sheetWrap'),
    sheetBackdrop: document.getElementById('sheetBackdrop'),
    importText: document.getElementById('importText'),
    sheetMsg: document.getElementById('sheetMsg'),
    btnCancel: document.getElementById('btnCancel'),
    btnDoImport: document.getElementById('btnDoImport'),
    toast: document.getElementById('toast')
  };

  var S = {
    playlist: null,
    library: { playlists: [], activeId: '' },
    cards: [],
    scroll: 0,
    target: 0,
    pop: 0,
    popTarget: 0,
    phase: 'idle',        // idle | settling | popping | open | closing
    selected: -1,
    dragging: false,
    pointerId: null,
    startY: 0,
    startScroll: 0,
    lastY: 0,
    lastT: 0,
    vel: 0,
    moved: false,
    tapIndex: -1,
    lastCounter: '',
    raf: 0,
    lastFrame: 0,
    toastTimer: 0
  };

  /* ---------------- utils ---------------- */

  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function fmtDuration(sec) {
    if (!sec || sec < 0) return '';
    var m = Math.floor(sec / 60);
    var s = Math.round(sec % 60);
    if (s === 60) { m += 1; s = 0; }
    return m + ':' + pad2(s);
  }

  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(S.toastTimer);
    S.toastTimer = setTimeout(function () {
      els.toast.classList.remove('show');
    }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (err) {
        document.body.removeChild(ta);
        reject(err);
      }
    });
  }

  /* ---------------- playlist ---------------- */

  function ensureCover(i) {
    var track = S.playlist.tracks[i];
    if (!track || track.cover) return;
    try {
      track.cover = window.Covers.make(track, i);
    } catch (err) {
      track.cover = '';
      return;
    }
    var img = S.cards[i] && S.cards[i].querySelector('img');
    if (img) img.src = track.cover;
  }

  function buildCards() {
    els.world.innerHTML = '';
    S.cards = [];

    S.playlist.tracks.forEach(function (track, i) {
      var el = document.createElement('div');
      el.className = 'card';
      el.setAttribute('data-index', String(i));
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '-1');
      el.setAttribute('aria-label', track.name + ' ' + track.artist);

      var face = document.createElement('div');
      face.className = 'card-face';

      var img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      if (track.cover) img.src = track.cover;

      var sheen = document.createElement('div');
      sheen.className = 'card-sheen';

      face.appendChild(img);
      face.appendChild(sheen);

      // 真实专辑封面加歌名 + 歌手；程序生成的封面本身已带标题，不重复
      if (/^https?:/i.test(track.cover || '')) {
        var cap = document.createElement('div');
        cap.className = 'card-caption';
        var capTitle = document.createElement('span');
        capTitle.className = 't';
        capTitle.textContent = track.name;
        var capArtist = document.createElement('span');
        capArtist.className = 'a';
        capArtist.textContent = track.artist || '';
        cap.appendChild(capTitle);
        if (track.artist) cap.appendChild(capArtist);
        face.appendChild(cap);
      }

      el.appendChild(face);
      els.world.appendChild(el);
      S.cards.push(el);
    });
  }

  function applyPlaylist(playlist, opts) {
    opts = opts || {};
    S.playlist = playlist;
    S.scroll = 0;
    S.target = 0;
    S.pop = 0;
    S.popTarget = 0;
    S.phase = 'idle';
    S.selected = -1;
    S.vel = 0;

    if (opts.save) {
      addToLibrary(playlist);
      // 导入成功后清空输入框，下一次导入从空白开始
      els.importText.value = '';
    }

    buildCards();
    updateHeader();
    render();
    if (opts.toast) toast(opts.toast);
  }

  function updateHeader() {
    var n = S.playlist.tracks.length;
    els.plNameText.textContent = S.playlist.name || '未命名歌单';
    els.plMeta.textContent = (S.playlist.subtitle || '导入歌单') + ' · ' + n + ' 首';
    updateCounter(true);
  }

  function updateCounter(force) {
    var n = S.playlist ? S.playlist.tracks.length : 0;
    if (!n) return;
    var idx = clamp(Math.round(S.scroll), 0, n - 1);
    var key = idx + '/' + n;
    if (!force && key === S.lastCounter) return;
    S.lastCounter = key;
    els.counter.innerHTML = '<b>' + pad2(idx + 1) + '</b><i>/</i><span>' + pad2(n) + '</span>';
  }

  /* ---------------- library ---------------- */

  var STORAGE_KEY = 'vs.library.v1';
  var LIB_MAX = 20;

  function serializeTrack(t) {
    var cover = t.cover;
    var isHttp = typeof cover === 'string' && /^https?:/i.test(cover);
    return {
      name: t.name || '',
      artist: t.artist || '',
      album: t.album || '',
      year: t.year || '',
      duration: t.duration || 0,
      neteaseId: t.neteaseId || null,
      cover: isHttp ? cover : '',
      pal: t.pal || null,
      motif: t.motif || null,
      accent: t.accent || null
    };
  }

  function serializePlaylist(pl) {
    return {
      id: pl.id || ('pl-' + Date.now().toString(36)),
      name: pl.name || '未命名歌单',
      subtitle: pl.subtitle || '本地歌单',
      savedAt: Date.now(),
      tracks: pl.tracks.map(serializeTrack)
    };
  }

  function loadLibrary() {
    var empty = { playlists: [], activeId: '' };
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return empty;
      var data = JSON.parse(raw);
      var list = Array.isArray(data.playlists)
        ? data.playlists.filter(function (p) {
            return p && p.id && Array.isArray(p.tracks) && p.tracks.length;
          })
        : [];
      return { playlists: list.slice(0, LIB_MAX), activeId: data.activeId || '' };
    } catch (err) {
      return empty;
    }
  }

  function saveLibrary() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(S.library));
      return true;
    } catch (err) {
      toast('保存失败：浏览器存储空间不足');
      return false;
    }
  }

  function addToLibrary(pl) {
    var stored = serializePlaylist(pl);
    var list = S.library.playlists;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === stored.id) { list.splice(i, 1); break; }
    }
    list.unshift(stored);
    if (list.length > LIB_MAX) list.length = LIB_MAX;
    S.library.activeId = stored.id;
    saveLibrary();
  }

  function removeFromLibrary(id) {
    var list = S.library.playlists;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { list.splice(i, 1); break; }
    }
    if (S.library.activeId === id) S.library.activeId = list.length ? list[0].id : '';
    saveLibrary();
  }

  function playlistThumb(pl) {
    var track = pl.tracks && pl.tracks[0];
    if (track && track.cover && /^https?:/i.test(track.cover)) return track.cover;
    return '';
  }

  function renderPlList() {
    els.plList.innerHTML = '';

    var rows = [];
    rows.push({
      id: '__demo__',
      demo: true,
      name: '演示歌单',
      subtitle: '内置',
      tracks: window.DEMO_PLAYLIST.tracks
    });
    for (var i = 0; i < S.library.playlists.length; i++) {
      rows.push(S.library.playlists[i]);
    }

    if (S.library.playlists.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'pl-empty';
      empty.textContent = '还没有导入过歌单。点下方「＋ 导入新歌单」开始。';
      els.plList.appendChild(empty);
    }

    rows.forEach(function (p) {
      var isActive = !p.demo && S.library.activeId === p.id;

      var row = document.createElement('div');
      row.className = 'pl-row' + (isActive ? ' active' : '');
      row.setAttribute('role', 'button');
      row.setAttribute('tabindex', '0');

      var thumbSrc = playlistThumb(p);
      if (thumbSrc) {
        var img = document.createElement('img');
        img.className = 'pl-thumb';
        img.alt = '';
        img.draggable = false;
        img.src = thumbSrc;
        row.appendChild(img);
      } else {
        var ph = document.createElement('div');
        ph.className = 'pl-thumb-ph';
        ph.textContent = (p.name || '?').charAt(0);
        row.appendChild(ph);
      }

      var info = document.createElement('div');
      info.className = 'pl-info';
      var n = document.createElement('div');
      n.className = 'n';
      n.textContent = p.name;
      if (isActive) {
        var cur = document.createElement('span');
        cur.className = 'cur';
        cur.textContent = '✓ 当前';
        n.appendChild(cur);
      }
      var m = document.createElement('div');
      m.className = 'm';
      m.textContent = (p.tracks ? p.tracks.length : 0) + ' 首 · ' + (p.subtitle || '本地歌单');
      info.appendChild(n);
      info.appendChild(m);
      row.appendChild(info);

      var del = null;
      if (!p.demo) {
        del = document.createElement('button');
        del.className = 'pl-del';
        del.type = 'button';
        del.setAttribute('aria-label', '删除 ' + p.name);
        del.textContent = '✕';
        row.appendChild(del);
      }

      row.addEventListener('click', function () {
        if (p.demo) {
          applyPlaylist(window.DEMO_PLAYLIST, { toast: '已切换到演示歌单' });
          S.library.activeId = '';
          saveLibrary();
        } else if (S.library.activeId !== p.id) {
          applyPlaylist(p, { toast: '已切换到「' + p.name + '」' });
          S.library.activeId = p.id;
          saveLibrary();
        }
        closePlSheet();
      });

      if (del) {
        del.addEventListener('click', function (e) {
          e.stopPropagation();
          if (!window.confirm('删除「' + p.name + '」？')) return;
          var wasActive = S.library.activeId === p.id;
          removeFromLibrary(p.id);
          if (wasActive) {
            var next = S.library.playlists[0];
            if (next) applyPlaylist(next, {});
            else applyPlaylist(window.DEMO_PLAYLIST, {});
          }
          renderPlList();
          toast('已删除');
        });
      }

      els.plList.appendChild(row);
    });
  }

  function openPlSheet() {
    renderPlList();
    els.plWrap.classList.add('open');
    els.plWrap.setAttribute('aria-hidden', 'false');
  }

  function closePlSheet() {
    els.plWrap.classList.remove('open');
    els.plWrap.setAttribute('aria-hidden', 'true');
  }

  /* ---------------- render ---------------- */

  function render() {
    if (!S.playlist) return;
    var n = S.cards.length;
    var popE = easeOutCubic(S.pop);

    for (var i = 0; i < n; i++) {
      var d = i - S.scroll;
      var ad = Math.abs(d);
      var el = S.cards[i];

      if (ad > MAX_D) {
        if (el.style.visibility !== 'hidden') {
          el.style.visibility = 'hidden';
          el.style.opacity = '0';
        }
        continue;
      }

      if (!S.playlist.tracks[i].cover) ensureCover(i);

      var y = d * SPACING + Y_OFFSET;
      var z = d * DEPTH;
      var rot = clamp(BASE_TILT - d * TILT_STEP, -86, 86);
      var scale = 1;
      var op = Math.max(0, 1 - ad * 0.11);

      if (i === S.selected) {
        y = y * (1 - popE);
        z = z + (150 - z) * popE;
        rot *= 1 - popE;
        scale = 1 + 0.02 * popE;
        op = 1;
        if (!el.classList.contains('is-selected')) el.classList.add('is-selected');
      } else {
        if (el.classList.contains('is-selected')) el.classList.remove('is-selected');
        op *= 1 - popE * 0.9;
        z -= popE * 190;
      }

      if (op < 0.012) {
        el.style.visibility = 'hidden';
        continue;
      }

      el.style.visibility = 'visible';
      el.style.opacity = op.toFixed(3);
      el.style.transform =
        'translate(-50%,-50%) translate3d(0,' + y.toFixed(2) + 'px,' + z.toFixed(2) +
        'px) rotateX(' + rot.toFixed(2) + 'deg) scale(' + scale.toFixed(3) + ')';
      el.style.zIndex = String(1000 - Math.round(ad * 10));
    }

    updateCounter(false);
  }

  /* ---------------- animation loop ---------------- */

  function kick() {
    if (S.raf) return;
    S.lastFrame = performance.now();
    S.raf = requestAnimationFrame(loop);
  }

  function loop(now) {
    var dt = (now - S.lastFrame) / 1000;
    S.lastFrame = now;
    if (!isFinite(dt) || dt <= 0) dt = 0.016;
    if (dt > 0.05) dt = 0.05;

    var busy = false;

    if (!S.dragging) {
      var diff = S.target - S.scroll;
      if (Math.abs(diff) > 0.0005) {
        S.scroll += diff * (1 - Math.exp(-11 * dt));
        busy = true;
      } else if (S.scroll !== S.target) {
        S.scroll = S.target;
        busy = true;
      }
    } else {
      busy = true;
    }

    if (S.phase === 'settling' && Math.abs(S.scroll - S.target) < 0.004) {
      S.scroll = S.target;
      S.phase = 'popping';
      S.popTarget = 1;
      busy = true;
    }

    if (S.pop !== S.popTarget) {
      var p = S.pop + (S.popTarget - S.pop) * (1 - Math.exp(-9 * dt));
      if (Math.abs(p - S.popTarget) < 0.002) p = S.popTarget;
      S.pop = p;
      busy = true;
    }

    if (S.phase === 'popping' && S.pop >= 0.999) {
      S.pop = 1;
      S.phase = 'open';
      openDetail();
      busy = false;
    } else if (S.phase === 'closing' && S.pop <= 0.002) {
      S.pop = 0;
      S.popTarget = 0;
      S.phase = 'idle';
      S.selected = -1;
      busy = false;
    }

    render();

    if (busy) {
      S.raf = requestAnimationFrame(loop);
    } else {
      S.raf = 0;
    }
  }

  /* ---------------- gestures ---------------- */

  function onPointerDown(e) {
    if (S.phase !== 'idle') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    S.dragging = true;
    S.pointerId = e.pointerId;
    S.startY = e.clientY;
    S.startScroll = S.scroll;
    S.lastY = e.clientY;
    S.lastT = performance.now();
    S.vel = 0;
    S.moved = false;
    S.tapIndex = -1;

    var card = e.target.closest ? e.target.closest('.card') : null;
    if (card) S.tapIndex = parseInt(card.getAttribute('data-index'), 10);

    try { els.stage.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    kick();
  }

  function onPointerMove(e) {
    if (!S.dragging || e.pointerId !== S.pointerId) return;

    var dy = e.clientY - S.startY;
    if (Math.abs(dy) > 6) S.moved = true;

    var max = S.cards.length - 1;
    var next = S.startScroll - dy / SPACING;

    if (next < -0.3) next = -0.3 + (next + 0.3) * 0.25;
    if (next > max + 0.3) next = max + 0.3 + (next - max - 0.3) * 0.25;
    S.scroll = next;

    var now = performance.now();
    var dt = Math.max(8, now - S.lastT) / 1000;
    var v = (e.clientY - S.lastY) / dt / SPACING;
    S.vel = S.vel * 0.68 + v * 0.32;
    S.lastY = e.clientY;
    S.lastT = now;

    kick();
  }

  function endDrag(e, cancelled) {
    if (!S.dragging) return;
    S.dragging = false;
    try { els.stage.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }

    if (!cancelled && !S.moved && S.tapIndex >= 0) {
      select(S.tapIndex);
      return;
    }

    var max = S.cards.length - 1;
    var projected = S.scroll - S.vel * 0.16;
    S.target = clamp(Math.round(projected), 0, max);
    kick();
  }

  function onPointerUp(e) { endDrag(e, false); }
  function onPointerCancel(e) { endDrag(e, true); }

  function onWheel(e) {
    if (S.phase !== 'idle') return;
    e.preventDefault();
    if (Math.abs(e.deltaY) < 3) return;
    var max = S.cards.length - 1;
    S.target = clamp(S.target + (e.deltaY > 0 ? 1 : -1), 0, max);
    kick();
  }

  function onKey(e) {
    if (S.phase !== 'idle') return;
    var max = S.cards.length - 1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      S.target = clamp(S.target + 1, 0, max);
      kick();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      S.target = clamp(S.target - 1, 0, max);
      kick();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      select(Math.round(S.target));
    }
  }

  /* ---------------- selection ---------------- */

  function select(i) {
    if (S.phase !== 'idle') return;
    if (i < 0 || i >= S.playlist.tracks.length) return;
    S.selected = i;
    S.target = i;
    S.phase = 'settling';
    kick();
  }

  function openDetail() {
    var track = S.playlist.tracks[S.selected];
    if (!track) return;

    ensureCover(S.selected);

    els.dCover.src = track.cover || '';
    els.dKicker.textContent = 'TRACK ' + pad2(S.selected + 1);
    els.dTitle.textContent = track.name;
    els.dArtist.textContent = track.artist;
    els.dAlbum.textContent = [track.album, track.year, fmtDuration(track.duration)]
      .filter(function (v) { return !!v; })
      .join(' · ');
    var q = encodeURIComponent(track.name + ' ' + track.artist);
    var webUrl = track.neteaseId
      ? (CONFIG.neteaseWebSong || 'https://y.music.163.com/m/song?id={id}').replace('{id}', track.neteaseId)
      : (CONFIG.neteaseWebSearch || 'https://y.music.163.com/m/search?keyword={q}').replace('{q}', q);

    if (track.neteaseId) {
      els.btnPlay.href = (CONFIG.neteaseScheme || 'orpheus://song/{id}/?autoplay=1').replace('{id}', track.neteaseId);
      els.btnPlay.target = '_self';
      els.btnPlay.textContent = '在网易云音乐打开';
    } else {
      els.btnPlay.href = webUrl;
      els.btnPlay.target = '_blank';
      els.btnPlay.textContent = '在网易云搜索这首歌';
    }

    var webLink = document.getElementById('dWeb');
    if (webLink) webLink.href = webUrl;

    els.detail.classList.add('open');
    els.detail.setAttribute('aria-hidden', 'false');
  }

  function closeDetail() {
    if (S.phase !== 'open') return;
    S.phase = 'closing';
    S.popTarget = 0;
    els.detail.classList.remove('open');
    els.detail.setAttribute('aria-hidden', 'true');
    kick();
  }

  function openTrack() {
    var track = S.playlist.tracks[S.selected];
    if (!track) return;

    var isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    var q = encodeURIComponent(track.name + ' ' + track.artist);
    var webSong = (CONFIG.neteaseWebSong || 'https://y.music.163.com/m/song?id={id}').replace('{id}', track.neteaseId || '');
    var webSearch = (CONFIG.neteaseWebSearch || 'https://y.music.163.com/m/search?keyword={q}').replace('{q}', q);

    if (track.neteaseId && isMobile) {
      var scheme = (CONFIG.neteaseScheme || 'orpheus://song/{id}/?autoplay=1').replace('{id}', track.neteaseId);
      var timer = setTimeout(function () {
        if (!document.hidden) window.location.href = webSong;
      }, 2600);

      var onHide = function () {
        if (document.hidden) clearTimeout(timer);
        document.removeEventListener('visibilitychange', onHide);
      };
      document.addEventListener('visibilitychange', onHide);

      window.location.href = scheme;
    } else {
      window.open(track.neteaseId ? webSong : webSearch, '_blank', 'noopener');
    }
  }

  function copyTrack() {
    var track = S.playlist.tracks[S.selected];
    if (!track) return;
    var text = track.name + ' ' + track.artist;
    copyText(text).then(function () {
      toast('已复制，去网易云粘贴搜索');
    }).catch(function () {
      toast('复制失败，请长按选择');
    });
  }

  /* ---------------- import ---------------- */

  function openSheet() {
    els.sheetMsg.textContent = '';
    els.sheetMsg.className = 'sheet-msg';
    els.sheetWrap.classList.add('open');
    els.sheetWrap.setAttribute('aria-hidden', 'false');
  }

  function closeSheet() {
    els.sheetWrap.classList.remove('open');
    els.sheetWrap.setAttribute('aria-hidden', 'true');
  }

  function setMsg(text, ok) {
    els.sheetMsg.textContent = text;
    els.sheetMsg.className = 'sheet-msg' + (ok ? ' ok' : '');
  }

  function parseTextTracks(raw) {
    var lines = raw.split(/\r?\n/);
    var tracks = [];
    lines.forEach(function (line) {
      line = line.trim();
      if (!line) return;
      if (/^https?:/i.test(line)) return;
      line = line.replace(/^\d+[\.\)、]\s*/, '');
      var m = line.match(/^(.{1,80}?)\s*[-–—]\s*(.{1,80})$/);
      if (m) {
        tracks.push({ name: m[1].trim(), artist: m[2].trim() });
      } else if (line.length <= 60) {
        tracks.push({ name: line, artist: '' });
      }
    });
    return tracks;
  }

  function normalizeTracks(list) {
    return list.map(function (t) {
      return {
        name: t.name || t.title || 'Untitled',
        artist: Array.isArray(t.artist) ? t.artist.join(', ') : (t.artist || t.artists || ''),
        album: t.album || t.al || '',
        year: t.year || '',
        duration: t.duration || (t.dt ? Math.round(t.dt / 1000) : 0),
        neteaseId: t.id || t.neteaseId || null,
        cover: t.cover || t.picUrl || '',
        pal: t.pal || null,
        motif: t.motif || null
      };
    });
  }

  function requestLibrary(endpoint, param, value, tag, subtitle) {
    var base = String(CONFIG.apiBase || '').replace(/\/+$/, '');
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;

    return fetch(base + endpoint + '?' + param + '=' + encodeURIComponent(value), {
      signal: ctrl ? ctrl.signal : undefined,
      credentials: 'omit'
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      var list = Array.isArray(data) ? data : (data.tracks || []);
      if (!list.length) throw new Error('EMPTY');
      return {
        id: tag + '-' + value,
        name: data.name || subtitle,
        subtitle: subtitle,
        tracks: normalizeTracks(list)
      };
    });
  }

  function importAlbum(value, viaCode) {
    return requestLibrary('/api/album', viaCode ? 'code' : 'id', value, 'al', '网易云专辑');
  }

  function doImport() {
    var raw = els.importText.value.trim();
    if (!raw) {
      setMsg('先粘贴歌单/专辑链接，或输入「歌名 - 歌手」列表。');
      return;
    }

    // 1. JSON
    if (raw.charAt(0) === '{' || raw.charAt(0) === '[') {
      try {
        var data = JSON.parse(raw);
        var list = Array.isArray(data) ? data : (data.tracks || []);
        if (!list.length) throw new Error('EMPTY');
        if (list.length > 150) list = list.slice(0, 150);
        applyPlaylist({
          id: 'json-' + Date.now().toString(36),
          name: data.name || '导入歌单',
          subtitle: 'JSON 导入',
          tracks: normalizeTracks(list)
        }, { toast: '已导入 ' + list.length + ' 首', save: true });
        closeSheet();
        return;
      } catch (err) {
        setMsg('JSON 解析失败：' + err.message);
        return;
      }
    }

    // 2. 网易云链接（专辑 / 歌单 / 短链）
    var albumMatch = raw.match(/album[\/?](?:[^0-9]*?)(\d{5,})/i);
    var idMatch = raw.match(/playlist[\/?](?:[^0-9]*?)(\d{5,})/i);
    var shortMatch = raw.match(/163cn\.tv\/([A-Za-z0-9]+)/);

    if (albumMatch || idMatch || shortMatch) {
      els.btnDoImport.disabled = true;
      els.btnDoImport.textContent = '导入中…';
      setMsg(albumMatch ? '正在读取专辑…' : '正在读取歌单…', true);

      var req;
      if (albumMatch) {
        req = importAlbum(albumMatch[1], false);
      } else if (idMatch) {
        req = requestLibrary('/api/playlist', 'id', idMatch[1], 'nl', '网易云音乐');
      } else {
        req = requestLibrary('/api/playlist', 'code', shortMatch[1], 'nl', '网易云音乐');
      }

      req.then(function (pl) {
        if (pl.tracks.length > 150) pl.tracks = pl.tracks.slice(0, 150);
        applyPlaylist(pl, { toast: '已导入 ' + pl.tracks.length + ' 首', save: true });
        closeSheet();
      }).catch(function (err) {
        // 短链可能指向专辑：换专辑接口再试一次
        if (shortMatch && !albumMatch && !idMatch) {
          setMsg('正在尝试专辑…', true);
          return importAlbum(shortMatch[1], true).then(function (pl) {
            if (pl.tracks.length > 150) pl.tracks = pl.tracks.slice(0, 150);
            applyPlaylist(pl, { toast: '已导入专辑「' + pl.name + '」', save: true });
            closeSheet();
          }).catch(function (err2) {
            setMsg('读取失败：' + (err2.message || '网络错误') + '。可以先用文本格式导入。', false);
          });
        }

        if (err.message === 'HTTP 404') {
          setMsg('没找到这个链接。确认是公开的歌单/专辑，或接口被限流，稍后再试。', false);
        } else {
          setMsg('读取失败：' + (err.message || '网络错误') + '。可以先用文本格式导入。', false);
        }
      }).then(function () {
        els.btnDoImport.disabled = false;
        els.btnDoImport.textContent = '导入';
      });
      return;
    }

    // 3. 文本歌单
    var tracks = parseTextTracks(raw);
    if (!tracks.length) {
      setMsg('没识别到歌曲。试试每行一首「歌名 - 歌手」。');
      return;
    }
    if (tracks.length > 150) tracks = tracks.slice(0, 150);
    applyPlaylist({
      id: 'text-' + Date.now().toString(36),
      name: '我的导入歌单',
      subtitle: '文本导入',
      tracks: normalizeTracks(tracks)
    }, { toast: '已导入 ' + tracks.length + ' 首', save: true });
    closeSheet();
  }

  /* ---------------- bind ---------------- */

  function bind() {
    els.stage.addEventListener('pointerdown', onPointerDown);
    els.stage.addEventListener('pointermove', onPointerMove);
    els.stage.addEventListener('pointerup', onPointerUp);
    els.stage.addEventListener('pointercancel', onPointerCancel);
    els.stage.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', function () { if (S.playlist) render(); });

    els.btnClose.addEventListener('click', closeDetail);
    els.detailBackdrop.addEventListener('click', closeDetail);
    els.btnCopy.addEventListener('click', copyTrack);

    els.btnImport.addEventListener('click', openSheet);
    els.btnCancel.addEventListener('click', closeSheet);
    els.sheetBackdrop.addEventListener('click', closeSheet);
    els.btnDoImport.addEventListener('click', doImport);

    els.plName.addEventListener('click', openPlSheet);
    els.plName.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPlSheet(); }
    });
    els.plClose.addEventListener('click', closePlSheet);
    els.plBackdrop.addEventListener('click', closePlSheet);
    els.plImport.addEventListener('click', function () {
      closePlSheet();
      openSheet();
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) kick();
    });
  }

  /* ---------------- boot ---------------- */

  function showWeChatTip() {
    if (!/MicroMessenger/i.test(navigator.userAgent)) return;
    var tip = document.createElement('div');
    tip.className = 'wx-tip';
    tip.textContent = '微信内无法唤起网易云 App，请点右上角「···」选择「在浏览器打开」';
    document.body.appendChild(tip);
    setTimeout(function () { tip.classList.add('show'); }, 60);
    setTimeout(function () { tip.classList.remove('show'); }, 8000);
  }

  function boot() {
    bind();
    showWeChatTip();

    S.library = loadLibrary();
    var demo = window.DEMO_PLAYLIST;
    if (!demo || !demo.tracks || !demo.tracks.length) return;

    var active = null;
    if (S.library.activeId) {
      for (var i = 0; i < S.library.playlists.length; i++) {
        if (S.library.playlists[i].id === S.library.activeId) {
          active = S.library.playlists[i];
          break;
        }
      }
    }

    if (active) applyPlaylist(active, {});
    else applyPlaylist(demo);
  }

  boot();
})();

/* CDARCHIVE app: 자료 목록, 입력, 발주표, 명세서, 표제란, 주소(#1-04) */
(async function () {
  const $ = id => document.getElementById(id);
  const css = getComputedStyle(document.documentElement);
  const colors = { ink: css.getPropertyValue('--ink').trim(), paper: css.getPropertyValue('--paper').trim() };

  let data = { title: '有人物', nodes: [] };
  try { data = await (await fetch('data/nodes.json', { cache: 'no-cache' })).json(); } catch (e) {}
  const nodes = data.nodes || [];
  const byId = new Map(nodes.map((n, i) => [n.id, i]));

  const E = CDEngine($('cv'), colors);
  const NA = Math.min(nodes.length, E.anchors.length);
  const NN = nodes.length;            // 판에 걸리지 않은 작품(영상 등)은 NA 뒤에 온다

  /* ---------- 상태 ---------- */
  const FILM_STAGE = 4, LAST_STAGE = FILM_STAGE + 1;
  const film = $('film'), filmSound = $('filmSound'), filmNav = $('filmNav');
  let closeFilm = null, youtubeApi = null;
  let stage = 0, p = 0, pT = 0;
  let spin = innerWidth / innerHeight < 0.8 ? Math.PI - 0.45 : -Math.PI / 2 + 0.55, spinV = 0, spinT = null;
  let pv = 0, sv = 0, autoS = 0, idleS = 0;               // 속도, 자동 회전 속도
  // 이지인·이지아웃 트윈 (에르미트 곡선). 도중에 목표가 바뀌면 지금 속도에서 이어 간다
  function tween(x, v, to, D, now) { return { x0: x, v0: v, x1: to, D: Math.max(0.001, D), t0: now }; }
  function tweenAt(t, now) {
    const s = Math.min(1, (now - t.t0) / 1000 / t.D), s2 = s * s, s3 = s2 * s, m = t.v0 * t.D;
    const x = (2 * s3 - 3 * s2 + 1) * t.x0 + (s3 - 2 * s2 + s) * m + (-2 * s3 + 3 * s2) * t.x1;
    const v = ((6 * s2 - 6 * s) * t.x0 + (3 * s2 - 4 * s + 1) * m + (-6 * s2 + 6 * s) * t.x1) / t.D;
    return { x, v, done: s >= 1 };
  }
  let pTw = null, sTw = null;
  let sel = -1, hov = -1, focus = 0, focusT = 0;
  let lastAct = performance.now();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isPhone = () => innerWidth <= 600;

  /* ---------- 도면 해상도 ---------- */
  let built = '';
  function rebuild() {
    const d = E.density(), key = [d.rows, d.cols].join('|');
    if (key === built) return;
    built = key;
    E.build(d);
  }
  E.resize();
  rebuild();

  /* ---------- 노드 표시: 팔 끝의 작은 원. 번호는 올리거나 골랐을 때만 ---------- */
  const NS = 'http://www.w3.org/2000/svg', ov = $('ov'), marks = [];
  const mk = (tag, cls, parent) => { const e = document.createElementNS(NS, tag); if (cls) e.setAttribute('class', cls); (parent || ov).append(e); return e; };

  /* ---------- 축과 십자선 (평면도): 틀선 가장자리 눈금 + 작은 글자. 선은 작품을 올렸을 때만 ---------- */
  const gAx = mk('g', 'ax'), gX = mk('g', 'xh');
  const axEls = [...E.axes.letters.map(a => ({ a, kind: 'L' })), ...E.axes.numbers.map(a => ({ a, kind: 'N' }))].map(o => {
    const g = mk('g', '', gAx); o.g = g; o.ln = mk('line', 'axl', g);
    o.t = mk('text', 'axt', g); o.t.textContent = o.a.name; o.t.setAttribute('dominant-baseline', 'central'); return o; });
  const xV = mk('line', 'xl', gX), xH = mk('line', 'xl', gX), kV = mk('line', 'xk', gX), kH = mk('line', 'xk', gX);
  const tagT = mk('text', 'xt', gX), tagL = mk('text', 'xt', gX);
  tagT.setAttribute('dominant-baseline', 'central'); tagL.setAttribute('dominant-baseline', 'central');
  let mouse = null;
  addEventListener('pointermove', e => { mouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null; }, { passive: true });
  document.addEventListener('pointerleave', () => { mouse = null; });
  addEventListener('blur', () => { mouse = null; });
  const P0 = {}, P1 = {}, FR = 10, TK = 8;
  // 축 하나: 틀선과 만나는 자리에 짧은 눈금과 이름. 세로로 보이면 위, 가로로 보이면 왼쪽
  function axisLine(o, plan) {
    const W = innerWidth, H = innerHeight;
    if (o.kind === 'L') { E.toScreen(-8, 0, o.a.z, P0); E.toScreen(8, 0, o.a.z, P1); } else { E.toScreen(o.a.x, 0, -8, P0); E.toScreen(o.a.x, 0, 8, P1); }
    const dx = P1.x - P0.x, dy = P1.y - P0.y, vert = Math.abs(dy) > Math.abs(dx);
    o.vert = vert;
    let x, y;
    if (vert) { y = FR; x = P0.x + dx * (y - P0.y) / dy;
      o.ln.setAttribute('x1', x.toFixed(1)); o.ln.setAttribute('x2', x.toFixed(1)); o.ln.setAttribute('y1', FR); o.ln.setAttribute('y2', FR + TK);
      o.t.setAttribute('text-anchor', 'start'); o.t.setAttribute('x', (x + 6).toFixed(1)); o.t.setAttribute('y', FR + TK + 6); }
    else { x = FR; y = P0.y + dy * (x - P0.x) / dx;
      o.ln.setAttribute('y1', y.toFixed(1)); o.ln.setAttribute('y2', y.toFixed(1)); o.ln.setAttribute('x1', FR); o.ln.setAttribute('x2', FR + TK);
      o.t.setAttribute('text-anchor', 'start'); o.t.setAttribute('x', FR + TK + 5); o.t.setAttribute('y', y.toFixed(1)); }
    const inside = vert ? x > FR + 20 && x < W - FR - 20 : y > FR + 20 && y < H - FR - 20;
    o.g.style.opacity = inside ? plan : 0; o.sx = x; o.sy = y; o.inside = inside;
  }
  const fmt = v => (v >= 0 ? '+' : '−') + Math.abs(v).toLocaleString('en-US');

  /* ---------- 범례: A·B·C 눈금 아래에 그 모듈 작품 목록 (가로 화면 평면도) ---------- */
  const lg = $('lg'), lgCols = E.axes.letters.map(() => { const c = document.createElement('div'); c.className = 'lc'; lg.append(c); return c; });
  const LG_ROW = 18, LG_TOP = FR + TK + 22;
  let lgRows = 0;
  function fillLegend() {
    lgCols.forEach(c => c.textContent = '');
    const seen = new Set();
    nodes.forEach((n, i) => {
      const lc = E.locate(i); if (!lc) return;
      const k = E.axes.letters.indexOf(lc.L);
      const key = (n.artist || '') + '|' + (n.title || '');                     // 여러 판에 걸친 작품은 한 줄
      if (seen.has(k + key)) return; seen.add(k + key);
      const b = document.createElement('button'); b.className = 'lr';
      const id = n.id, short = /^\d-/.test(id) ? id.slice(2) : id.split('-')[0];
      b.innerHTML = '<span class="n"></span><span class="a"></span>';
      b.firstChild.textContent = short; b.lastChild.textContent = n.artist || n.title || '—';
      b.onpointerenter = () => { hov = i; }; b.onpointerleave = () => { if (hov === i) hov = -1; };
      b.onclick = e => { e.stopPropagation(); select(i); };
      lgCols[k].append(b);
    });
    lgRows = Math.max(...lgCols.map(c => c.childElementCount));
  }
  const legendOn = () => innerWidth >= innerHeight && innerWidth >= 900 && innerHeight >= 560;
  function planBox() {
    const W = innerWidth, H = innerHeight;
    if (legendOn()) return { x0: FR + 72, x1: W - FR - 72, y0: LG_TOP + lgRows * LG_ROW + 40, y1: H - FR - 44 };
    return { x0: FR + 40, x1: W - FR - 40, y0: FR + 48, y1: H - FR - 48 };
  }
  function layoutLegend(plan) {
    const on = plan > 0.01 && legendOn() && axEls[0].vert;
    lg.style.display = on ? '' : 'none'; if (!on) return;
    lg.style.opacity = plan; lg.style.pointerEvents = plan > 0.6 && sel < 0 ? 'auto' : 'none';
    const xs = axEls.filter(o => o.kind === 'L').map(o => o.sx);
    lgCols.forEach((c, k) => {
      const next = xs[k + 1] !== undefined ? xs[k + 1] : innerWidth - FR, w = Math.max(120, Math.min(260, next - xs[k] - 24));
      c.style.transform = `translate(${(xs[k] + 6).toFixed(1)}px,${LG_TOP}px)`; c.style.width = w + 'px';
    });
    lgCols.forEach(c => { for (const b of c.children) b.classList.toggle('on', false); });
  }
  // 고른/올린 작품, 또는 마우스 자리를 지나는 가로·세로 선과 축 기준 거리(mm)
  const PT = {};
  function layoutAxes(plan) {
    gAx.style.display = gX.style.display = plan > 0.01 ? '' : 'none';
    if (plan <= 0.01) return;
    for (const o of axEls) axisLine(o, plan);
    const W = innerWidth, H = innerHeight;
    let src = null;
    const ni = hov >= 0 ? hov : sel >= 0 ? sel : -1;
    if (ni >= 0 && ni < NA) { const q = E.project(ni, PT), an = E.anchors[ni]; src = { x: q.x, y: q.y, lx: an.tip.x, lz: an.tip.z }; }
    else if (mouse && plan > 0.5 && !drag && sel < 0 && !$('ls').classList.contains('on')) { const f = E.floorAt(mouse.x, mouse.y); if (f) src = { x: mouse.x, y: mouse.y, lx: f.x, lz: f.z, free: true }; }
    const inF = src && src.x > FR && src.x < W - FR && src.y > FR && src.y < H - FR;
    gX.style.opacity = inF ? plan : 0;
    if (!inF) return;
    // 작품이면 가는 십자선, 마우스면 틀선 눈금만
    const full = !src.free;
    xV.style.display = xH.style.display = full ? '' : 'none';
    if (full) {
      xV.setAttribute('x1', src.x); xV.setAttribute('x2', src.x); xV.setAttribute('y1', FR); xV.setAttribute('y2', H - FR);
      xH.setAttribute('y1', src.y); xH.setAttribute('y2', src.y); xH.setAttribute('x1', FR); xH.setAttribute('x2', W - FR);
    }
    kV.setAttribute('x1', src.x); kV.setAttribute('x2', src.x); kV.setAttribute('y1', H - FR); kV.setAttribute('y2', H - FR - TK);
    kH.setAttribute('y1', src.y); kH.setAttribute('y2', src.y); kH.setAttribute('x1', FR); kH.setAttribute('x2', FR + TK);
    const r = E.nearest(src.lx, src.lz), lt = r.L.name + ' ' + fmt(r.dz), nt = r.N.name + ' ' + fmt(r.dx);
    const letterVert = axEls[0].vert;                         // A·B·C가 세로로 보이면 세로 눈금이 z를 읽는다
    const tT = letterVert ? lt : nt, tL = letterVert ? nt : lt;
    if (tagT.textContent !== tT) tagT.textContent = tT; if (tagL.textContent !== tL) tagL.textContent = tL;
    tagT.setAttribute('x', src.x + 6); tagT.setAttribute('y', H - FR - TK - 2); tagT.setAttribute('text-anchor', 'start');
    tagL.setAttribute('x', FR + TK + 5); tagL.setAttribute('y', src.y - 10);
  }

  for (let i = 0; i < NA; i++) {
    const g = document.createElementNS(NS, 'g');
    const hit = document.createElementNS(NS, 'circle'); hit.setAttribute('class', 'hit'); hit.setAttribute('r', 18);
    const c = document.createElementNS(NS, 'circle'); c.setAttribute('class', 'mk'); c.setAttribute('r', 3.5);
    const tx = document.createElementNS(NS, 'text'); tx.setAttribute('dominant-baseline', 'central');
    g.append(hit, c, tx); ov.append(g);
    g.addEventListener('pointerenter', () => { hov = i; });
    g.addEventListener('pointerleave', () => { if (hov === i) hov = -1; });
    g.addEventListener('click', e => { e.stopPropagation(); if (stage === 3) select(i); else if (stage === 2) { go(3); } });
    marks.push({ g, hit, c, tx, pt: {} });
  }
  function layoutMarks(vis, plan) {
    for (let i = 0; i < NA; i++) {
      const m = marks[i], q = E.project(i, m.pt);
      let dx = q.x - q.hx; const right = dx >= 0;
      m.hit.setAttribute('cx', q.x); m.hit.setAttribute('cy', q.y);
      m.c.setAttribute('cx', q.x); m.c.setAttribute('cy', q.y);
      m.tx.setAttribute('x', q.x + (right ? 10 : -10)); m.tx.setAttribute('y', q.y);
      m.tx.setAttribute('text-anchor', right ? 'start' : 'end');
      const on = i === hov || i === sel;
      // 평소엔 두 자리 번호만 작고 옅게 (모듈은 A·B·C 축이 말해준다). 올리거나 고르면 품번과 작가
      const nm = nodes[i].artist || nodes[i].title, id = nodes[i].id, short = /^\d-/.test(id) ? id.slice(2) : id.split('-')[0];
      const txt = on ? (nm ? id + '  ' + nm : id) : short;
      if (m.tx.textContent !== txt) m.tx.textContent = txt;
      m.tx.classList.toggle('on', on);
      m.tx.style.opacity = on || plan > 0.5 ? 1 : 0;
      m.c.classList.toggle('on', on);
      const tone = 1 - 0.65 * q.fog;
      m.g.style.opacity = vis * (sel >= 0 && !on ? 0.25 : tone);
      m.g.style.pointerEvents = vis > 0.6 ? 'auto' : 'none';
      m.g.style.cursor = plan > 0.5 ? 'pointer' : 'default';
    }
  }

  /* ---------- 발주표 ---------- */
  function playArtworkVideo(video) {
    video.play().catch(error => {
      if (error.name !== 'NotAllowedError' || video.muted || !video.isConnected || sel < 0 || stage !== 3) return;
      video.muted = true;
      video.play().catch(() => {});
    });
  }
  const dash = v => (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) ? '—' : v;
  function xbox() {
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 40 30'); s.setAttribute('preserveAspectRatio', 'none');
    s.innerHTML = '<rect x=".5" y=".5" width="39" height="29"/><line x1="0" y1="0" x2="40" y2="30"/><line x1="40" y1="0" x2="0" y2="30"/>';
    return s;
  }
  function fillPO(i) {
    const n = nodes[i];
    $('poId').textContent = n.id;
    const lc = E.locate(i);
    const rows = [['품번', n.id, 1], ['위치', lc ? lc.code : '', 1], ['작가', n.artist], ['작품명', n.title], ['규격', n.size, 1], ['재료', n.material], ['쪽', n.page ? (typeof n.page === 'number' ? 'p.' + n.page : n.page) : '', 1]];
    const tb = $('poT'); tb.textContent = '';
    for (const [k, v, mono] of rows) {
      const tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td');
      th.textContent = k; td.textContent = dash(v); if (mono) td.className = 'num'; tr.append(th, td); tb.append(tr);
    }
    const m = $('poM'); m.textContent = '';
    const media = n.media || [];
    if (!media.length) { const x = document.createElement('div'); x.className = 'x'; for (let k = 0; k < 4; k++) x.append(xbox()); m.append(x); }
    else {
      const main = document.createElement('figure'); main.className = 'main'; m.append(main);
      const show = k => {
        const it = media[k]; main.textContent = '';
        if (it.type === 'video') {
          const v = document.createElement('video');
          v.src = it.src; if (it.poster) v.poster = it.poster;
          v.controls = true; v.loop = true; v.playsInline = true; v.preload = 'metadata';
          v.setAttribute('aria-label', it.cap || '');
          main.append(v); playArtworkVideo(v);
        } else {
          const img = document.createElement('img'); img.src = it.src; img.alt = it.cap || ''; main.append(img);
        }
        th.querySelectorAll('button').forEach((bt, j) => bt.classList.toggle('on', j === k));
      };
      const th = document.createElement('div'); th.className = 'th';
      if (media.length > 1) {
        media.forEach((it, k) => { const bt = document.createElement('button'); bt.setAttribute('aria-label', (k + 1) + '번째');
          const im = document.createElement('img'); im.src = it.poster || it.src; im.alt = ''; bt.append(im);
          bt.onclick = () => show(k); th.append(bt); });
        m.append(th);
      }
      show(0);
    }
    $('po').scrollTop = 0;
  }

  /* ---------- 선택 / 해제 ---------- */
  function setHash(id) { try { if (id) location.hash = id; else history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  // 작품 시트를 24px 모눈에 맞춰 놓는다 (모눈은 틀선 10px에서 시작)
  const CELL = 24;
  function placeSheet() {
    const W = innerWidth, H = innerHeight, phone = isPhone(), po = $('po');
    const maxC = Math.floor((W - 2 * FR) / CELL) - 2, maxR = Math.floor((H - 2 * FR) / CELL) - 2;
    const cols = phone ? maxC : Math.min(45, maxC), rows = phone ? maxR : Math.min(32, maxR);
    const left = FR + CELL * Math.max(1, Math.round((Math.floor((W - 2 * FR) / CELL) - cols) / 2));
    const top = FR + CELL * Math.max(1, Math.round((Math.floor((H - 2 * FR) / CELL) - rows) / 2));
    Object.assign(po.style, { left: left + 'px', top: top + 'px', width: cols * CELL + 'px', height: rows * CELL + 'px' });
    po.style.gridTemplateRows = phone ? `48px ${CELL * Math.round(rows * 0.55)}px auto 48px` : '';
  }
  addEventListener('resize', placeSheet); placeSheet(); fillLegend();
  function select(i, fromHash) {
    if (i < 0 || i >= NN) return;
    sel = i; spinV = 0;
    if (stage !== 3) go(3);
    fillPO(i); $('po').classList.add('on'); document.body.classList.add('open');
    if (!fromHash && location.hash.slice(1) !== nodes[i].id) setHash(nodes[i].id);
    lastAct = performance.now();
  }
  function deselect(keepHash) {
    if (sel < 0) return;
    sel = -1;
    for (const v of $('poM').querySelectorAll('video')) v.pause();
    $('po').classList.remove('on'); document.body.classList.remove('open');
    if (!keepHash) setHash('');
  }
  $('poX').onclick = () => deselect();
  $('poBg').onclick = () => deselect();
  $('prev').onclick = () => select((sel - 1 + NN) % NN);
  $('next').onclick = () => select((sel + 1) % NN);

  function onHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (byId.has(id)) { if (byId.get(id) !== sel) select(byId.get(id), true); }
    else if (!id) deselect(true);
  }
  addEventListener('hashchange', onHash);

  /* ---------- 명세서 ---------- */
  let sortK = 'id';
  function fillList() {
    const t = $('lsT'); t.textContent = '';
    const idx = nodes.map((_, i) => i).filter(i => i < NA || !nodes[i].poster);
    let prevMod = null;
    for (const i of idx) {
      const n = nodes[i], tr = document.createElement('tr'), mod = n.id.split('-')[0];
      if (prevMod !== null && mod !== prevMod) tr.className = 'grp';
      prevMod = mod;
      const lc = E.locate(i);
      const cells = [[n.id, 'num'], [lc ? lc.code : '', 'num opt'], [n.artist, ''], [n.title, ''], [n.size, 'num opt'], [n.page ? (typeof n.page === 'number' ? 'p.' + n.page : n.page) : '', 'num r']];
      for (const [v, c] of cells) { const td = document.createElement('td'); td.textContent = dash(v); if (c) td.className = c; tr.append(td); }
      tr.onclick = () => { showList(false); select(i); };
      t.append(tr);
    }
  }
  function showList(on) {
    $('ls').classList.toggle('on', on);
    if (on) fillList();
  }
  if ($('tb')) $('tb').onclick = () => showList(!$('ls').classList.contains('on'));
  $('lsX').onclick = () => showList(false);

  /* ---------- 단계 이동 ---------- */
  // 평면도 방향: 가로 화면은 구조물을 가로로, 세로 화면은 세로로 (가장 가까운 각도로)
  function planSpin(cur) {
    const base = innerWidth >= innerHeight ? -Math.PI / 2 : Math.PI;      // 1기가 왼쪽(세로 화면은 위)
    let s = base; while (s - cur > Math.PI) s -= 2 * Math.PI; while (cur - s > Math.PI) s += 2 * Math.PI; return s;
  }
  // 투시도 기본 각도 (1기가 왼쪽 앞)
  function viewSpin(cur) {
    const base = innerWidth / innerHeight < 0.8 ? Math.PI - 0.45 : -Math.PI / 2 + 0.55;
    let s = base; while (s - cur > Math.PI) s -= 2 * Math.PI; while (cur - s > Math.PI) s += 2 * Math.PI; return s;
  }
  function go(n) {
    stage = Math.max(0, Math.min(LAST_STAGE, n)); pT = stage; lastAct = performance.now();
    film.inert = stage !== FILM_STAGE;
    if (stage <= 2) deselect();
    if (stage >= 3) spinT = planSpin(spin); else if (stage === 2) spinT = viewSpin(spin);
  }
  $('filmBack').onclick = () => go(FILM_STAGE - 1);
  $('filmNext').onclick = () => go(FILM_STAGE + 1);

  function openFilm() {
    const iframe = $('archiveFilm').content.firstElementChild.cloneNode(true);
    const src = new URL(iframe.dataset.src);
    src.searchParams.set('origin', location.origin);
    iframe.src = src.href;
    film.prepend(iframe);
    let player, mutedFallback = false;

    function enablePlayerControls() {
      filmSound.hidden = true;
      filmNav.hidden = false;
      film.classList.add('interactive');
      iframe.tabIndex = 0;
    }

    if (!youtubeApi) {
      youtubeApi = new Promise(resolve => {
        window.onYouTubeIframeAPIReady = () => resolve(window.YT);
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.onerror = () => resolve(null);
        document.head.append(script);
      });
    }
    youtubeApi.then(api => {
      if (!iframe.isConnected) return;
      if (!api) {
        src.searchParams.set('autoplay', '1');
        iframe.src = src.href;
        enablePlayerControls();
        return;
      }
      player = new api.Player(iframe, {
        events: {
          onReady: ({ target }) => {
            if (!iframe.isConnected) return;
            target.unMute();
            target.playVideo();
          },
          onAutoplayBlocked: ({ target }) => {
            if (!iframe.isConnected || film.classList.contains('interactive')) return;
            if (mutedFallback) {
              enablePlayerControls();
              return;
            }
            mutedFallback = true;
            filmSound.hidden = false;
            target.mute();
            target.playVideo();
          }
        }
      });
    });
    filmSound.onclick = () => {
      // 일부 브라우저에서는 YouTube 플레이어를 직접 눌러야 소리가 켜진다.
      enablePlayerControls();
      iframe.focus();
      player.unMute();
      player.playVideo();
    };
    closeFilm = () => {
      player?.destroy();
      iframe.remove();
      film.classList.remove('interactive');
      filmSound.hidden = filmNav.hidden = true;
      filmSound.onclick = null;
      closeFilm = null;
    };
  }

  const cv = $('cv'), credits = $('credits');
  let drag = null;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), axis: null };
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, tx = e.clientX - drag.x0, ty = e.clientY - drag.y0;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.axis && Math.hypot(tx, ty) > 8) drag.axis = Math.abs(tx) > Math.abs(ty) ? 'x' : 'y';
    if (drag.axis === 'x' && (stage === 1 || stage === 2)) { spinT = null; spinV = dx * 0.008; spin += spinV; }
    if (drag.axis === 'y') {
      // 길게 쓸어도 평면도와 크레딧 사이에서 영상을 건너뛰지 않는다.
      const step = Math.max(-1, Math.min(1, -ty / (innerHeight * 0.5)));
      pT = Math.max(0, Math.min(LAST_STAGE, stage + step));
    }
    lastAct = performance.now();
  });
  function end(e) {
    if (!drag) return;
    const moved = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0), dt = performance.now() - drag.t;
    if (moved < 7 && dt < 350) {
      if (stage <= 2) go(stage + 1); else if (stage === 3) { if (sel >= 0) deselect(); } else go(stage - 1);
    } else if (drag.axis === 'y') { const off = pT - stage; go(off > 0.18 ? stage + 1 : off < -0.18 ? stage - 1 : stage); }
    drag = null;
  }
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);

  // 한 번 쓸기(휠이 0.25초 멈출 때까지)에 한 단계만. 트랙패드 관성으로 두 단계씩 넘어가지 않게
  let wAcc = 0, wLast = 0, wArmed = true, wStep = 0;
  addEventListener('wheel', e => {
    if (e.target.closest && e.target.closest('.po,.ls')) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wLast > 250) { wArmed = true; wAcc = 0; }               // 새 쓸기
    wLast = now;
    if (!wArmed || now - wStep < 700) return;
    wAcc += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    if (Math.abs(wAcc) > 60) { go(stage + Math.sign(wAcc)); wAcc = 0; wArmed = false; wStep = now; }
  }, { passive: false });

  addEventListener('keydown', e => {
    if (e.target.closest?.('#film button')) return;
    if (e.key === 'Escape') { if ($('ls').classList.contains('on')) showList(false); else deselect(); return; }
    if ($('ls').classList.contains('on')) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') { go(stage + 1); e.preventDefault(); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { go(stage - 1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { if (sel >= 0) select((sel + 1) % NN); else spinV = 0.04; }
    if (e.key === 'ArrowLeft') { if (sel >= 0) select((sel - 1 + NN) % NN); else spinV = -0.04; }
    lastAct = performance.now();
  });

  let rt = 0;
  addEventListener('resize', () => { E.resize(); clearTimeout(rt); rt = setTimeout(rebuild, 300); });

  /* ---------- 표제란 ---------- */
  let tbKey = '';
  function updateTB() {
    if (!$('tb')) return;                                       // 표제란은 뺐다
    const v = p < 0.5 ? '정면도' : p < 1.5 ? '기조문' : p < 2.5 ? '투시도' : p < 3.5 ? '평면도' : p < 4.5 ? '영상' : '크레딧';
    const n = sel >= 0 ? nodes[sel] : null;
    const key = v + (n ? n.id : '');
    if (key === tbKey) return; tbKey = key;
    $('tbV').textContent = v; $('tbN').textContent = n ? (n.artist || n.title || '—') : data.title || '有人物'; $('tbI').textContent = n ? n.id : '—';
  }

  /* ---------- 루프 ---------- */
  let prev = performance.now(), lastP = -1;
  function frame(now) {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    // 단계 이동: 손가락을 따라갈 때는 바로, 놓거나 스크롤하면 이지인·이지아웃
    if (drag) { const q = p; p += (pT - p) * (1 - Math.pow(0.0003, dt)); pv = dt > 0 ? (p - q) / dt : 0; pTw = null; }
    else if (p !== pT || pTw) {
      if (!pTw || pTw.x1 !== pT) pTw = tween(p, pv, pT, (reduce ? 0.5 : 1.15) * Math.min(1.4, Math.max(0.75, Math.abs(pT - p))), now);
      const r = tweenAt(pTw, now); p = r.x; pv = r.v; if (r.done) { p = pT; pv = 0; pTw = null; }
    }
    focus += (focusT - focus) * (1 - Math.pow(0.03, dt));
    if (!drag) {
      if (spinT !== null) {                                                         // 돌아 맞추기도 같은 곡선
        if (!sTw || sTw.x1 !== spinT) sTw = tween(spin, sv, spinT, reduce ? 0.5 : Math.min(1.6, Math.max(0.9, 0.9 + Math.abs(spinT - spin) * 0.35)), now);
        const r = tweenAt(sTw, now); spin = r.x; sv = r.v; if (r.done) { spin = spinT; spinT = null; sv = 0; sTw = null; }
      } else { sv = 0; sTw = null; }
      spin += spinV; spinV *= Math.pow(0.05, dt);
      // 저절로 도는 속도는 서서히 붙고 서서히 멈춘다
      const autoT = pT === 1 && spinT === null ? (reduce ? 0.01 : 0.045) : 0;
      autoS += (autoT - autoS) * (1 - Math.pow(0.15, dt)); spin += autoS * dt;
      const idleT = !reduce && sel < 0 && now - lastAct > 3000 && Math.abs(p - 2) < 0.02 && pT === 2 ? 0.05 : 0;
      idleS += (idleT - idleS) * (1 - Math.pow(0.2, dt)); spin += idleS * dt;
    }
    // 평면도에서 영상으로 넘어간 뒤, 영상이 사라지면 크레딧이 나타난다.
    const filmIn = Math.max(0, Math.min(1, p - (FILM_STAGE - 1)));
    const filmOut = Math.max(0, Math.min(1, 2 * (p - FILM_STAGE)));
    const filmOpacity = filmIn * (1 - filmOut);
    if (p !== lastP) {
      cv.style.opacity = 1 - filmIn;
      film.hidden = filmOpacity === 0;
      film.style.opacity = filmOpacity;
      const creditOpacity = Math.max(0, Math.min(1, 2 * (p - FILM_STAGE) - 1));
      credits.hidden = creditOpacity === 0;
      credits.style.opacity = creditOpacity;
      lastP = p;
    }
    if (filmIn < 1) E.frame({ p: Math.min(p, FILM_STAGE - 1), spin, sel, hov, focus, planBox: planBox(),
      shiftX: 0, shiftY: 0,
      offY: Math.max(0, 1 - Math.abs(p - 1)) * (stmt ? stmt.offY() : 0),
      offX: Math.max(0, 1 - Math.abs(p - 1)) * (stmt ? stmt.offX() : 0) });   // 기조문: 구조물을 본문 가운데로

    const vis = Math.max(0, 1 - Math.max(0, Math.abs(p - 2.5) - 0.5) * 5);   // 투시도~평면도
    const plan = Math.max(0, 1 - Math.abs(p - 3) * 3);
    ov.style.display = vis > 0.01 ? '' : 'none';
    document.body.style.setProperty('--go', (1 - 0.9 * vis).toFixed(3));

    if (stage === FILM_STAGE && !closeFilm) openFilm();
    else if (stage !== FILM_STAGE && filmOpacity === 0) closeFilm?.();
    const afterPlan = p > 3.5;
    if (afterPlan !== document.body.classList.contains('after-plan')) {
      document.body.classList.toggle('after-plan', afterPlan);
      $('po').inert = afterPlan;
      for (const v of $('poM').querySelectorAll('video')) {
        if (afterPlan) v.pause();
        else if (sel >= 0) playArtworkVideo(v);
      }
    }
    if (vis > 0.01) layoutMarks(vis, plan);
    layoutAxes(plan); layoutLegend(plan);
    const cc = plan > 0.5 && sel < 0 ? 'crosshair' : ''; if (cv.style.cursor !== cc) cv.style.cursor = cc;
    if (window.CDStatement && stmt) stmt.update(p);
    updateTB();
    requestAnimationFrame(frame);
  }
  const stmt = window.CDStatement ? CDStatement(E, $('st')) : null;
  onHash();
  requestAnimationFrame(frame);
})();

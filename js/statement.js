/* 기조문: 위에서 천천히 도는 구조물을 피해 글이 매 프레임 다시 흐른다 (pretext로 줄을 나누고, 어절마다 새 자리로 미끄러져 간다)
   조판 규칙
   1. 행간 155%
   2. 한국어 어절 단위 줄바꿈 (keep-all)
   3. 문단 끝줄이 한 어절만 남지 않게 (앞줄을 좁혀 한 어절을 내림)
   4. 문단 첫 줄만 단 끝에 남지 않게 (고아 줄은 다음 단으로)
   5. 문단 끝줄만 다음 단 머리로 넘어가지 않게 (과부 줄은 앞줄과 함께 넘김)                       */
(function () {
  const TEXT = [
    { h: 1, join: 1, t: '〈유인물(有人物\u00a0/\u00a0Printout) :' },                 // 제목은 쌍점 뒤에서 끊는다
    { h: 1, t: 'AI\u00a0시대, 세상에 건네는, ‘나’\u2060라는 원본〉' },
    { t: '완성이 쉬워진 시대, 몇 줄의 명령어로 매끄러운 이미지가 쏟아지고, 아이디어와 시각화의 거리는 사라진다. “무엇이 이 작업을 ‘나만의 것’으로 만드는가? 나는 무엇을 남기며, 무엇으로 존재하는가?”' },
    { t: '〈유인물(有人物)〉은 이 질문을 피하거나 기술을 거부하지 않는다. 창작의 중심을 ‘기술적 완성도’에서 ‘선택과 태도의 궤적’으로 되돌린다. 손에서 손으로 건네지는 인쇄물이자 ‘사람이 깃든 흔적’으로서, 인간의 노동과 사유를 탐구한다.' },
    { t: '기술은 답을 내려주지 않는다. 무엇을 만들고, AI의 제안 중 무엇을 버리고 남길 것인가. 그 기준은 창작자의 감각과 주관에서 비롯된다. “나는 이런 생각을 품고, 이런 의심을 거쳐, 마침내 이런 것을 만들어내는 사람이다.”' },
    { t: '참여자들의 작업은 정답이 아닌, 세상에 건네는 질문이자 원본의 증명이다. 기계가 채우지 못한 여백에서 한 사람의 시간과 감각을 마주하도록 한다.' }
  ];
  const FAMILY = '"윤명조 120","윤명조120","YoonMyungjo120","YoonMyungjo 120","YDVYMjOStd12","윤명조 110","YDVYMjOStd11","윤명조","YoonMyungjo","Nanum Myeongjo",serif';
  const LH = 1.55;

  function Statement(E, root) {
    root.style.fontFamily = FAMILY;
    let fs = 16, prepared = null, tbRect = null, ready = false, snap = true, lastT = 0;
    const mcx = document.createElement('canvas').getContext('2d');

    // 두 단 화면: 본문 두 단의 높이가 구조물 지름(D)과 비슷해지는 가장 큰 글자 크기
    const KEEP = 0.62;                                                  // 구조물이 단 폭을 깎고 남는 평균 비율
    function colLines(fsz, cw) {
      let h = 0;
      for (const p of TEXT) { if (p.h) continue;
        const pre = Pretext.prepareWithSegments(p.t, `400 ${fsz}px ${FAMILY}`, { wordBreak: 'keep-all' });
        let cur, n = 0, ln; while ((ln = Pretext.layoutNextLine(pre, cw, cur))) { n++; cur = ln.end; }
        h += n * fsz * LH + fsz * LH * 0.6; }
      return h;
    }
    // 가로 화면: 글은 왼쪽 한 단, 구조물은 오른쪽 절반. 한 단이 화면 높이의 78% 안에 드는 가장 큰 글자
    const sideMode = () => innerWidth / innerHeight >= 1.2;
    const colW = f => Math.min(innerWidth * 0.44, f * 34);
    const colX = () => Math.max(58, Math.round(innerWidth * 0.09));
    const CX = () => innerWidth * 0.68;                                   // 구조물 중심(px)
    function sizeFor() {
      const W = innerWidth, H = innerHeight;
      if (!sideMode()) return Math.round(Math.max(12, Math.min(14, W / 30)));
      const hi = Math.round(Math.min(24, H / 30)), lo = 13;
      for (let f = hi; f > lo; f--) if (colLines(f, colW(f) * 0.82) + f * LH * (1.55 * 2 + 1.1) <= H * 0.78) return f;
      return lo;
    }
    function prepare() {
      fs = sizeFor();
      root.textContent = '';
      prepared = TEXT.map((p, idx) => {
        const size = p.h ? Math.round(fs * 1.55) : fs, w = p.h ? 600 : 400;
        const font = `${w} ${size}px ${FAMILY}`;
        mcx.font = font;
        const t = p.t.replace(/([’”〉)」』])(?=[^\s\u2060])/g, '$1\u2060');   // 닫는 따옴표·괄호 뒤에서는 줄을 바꾸지 않는다 (어절이 쪼개지지 않게)
        const words = t.split(' ').filter(Boolean), ww = words.map(x => mcx.measureText(x).width), sp = mcx.measureText(' ').width;
        // 어절마다 글자 상자 하나. 줄이 바뀌면 상자가 새 자리로 미끄러져 간다
        const els = words.map(x => { const d = document.createElement('div'); d.className = 'l'; d.textContent = x;
          d.style.fontSize = size + 'px'; d.style.lineHeight = (size * LH) + 'px'; d.style.fontWeight = w; d.style.display = 'none'; root.append(d); return d; });
        const st = words.map(() => ({ x: 0, y: 0, tx: 0, ty: 0, on: false, sx: '', shown: false }));
        return { idx, font, size, h: !!p.h, join: !!p.join, words, ww, sp, maxW: Math.max(...ww) + 1, els, st,
          pre: Pretext.prepareWithSegments(t, font, { wordBreak: 'keep-all' }) };
      });
      snap = true;
      const tb = document.getElementById('tb'); tbRect = tb ? tb.getBoundingClientRect() : null;
      ready = true;
    }
    const fontsOk = document.fonts ? Promise.all([document.fonts.load(`16px "Nanum Myeongjo"`), document.fonts.load(`600 16px "Nanum Myeongjo"`)]).catch(() => {}) : Promise.resolve();
    fontsOk.then(() => { prepare(); if (document.fonts) document.fonts.ready.then(prepare); });
    let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(prepare, 120); });

    /* 단(column) 정의 */
    function columns() {
      const W = innerWidth, H = innerHeight, side = sideMode();
      const top = Math.round(topY || H * (side ? 0.11 : 0.08)), bottom = Math.round(H * 0.92);
      if (!side) return { head: { x0: 28, x1: W - 28 }, cols: [{ x0: 28, x1: W - 28, top, bottom, side: 0 }] };
      const x0 = colX(), x1 = x0 + colW(fs);                              // 왼쪽 끝은 반듯하게, 오른쪽 끝만 구조물에 깎인다
      return { head: { x0, x1: x0 + Math.min(W * 0.6, fs * 44) }, cols: [{ x0, x1, top, bottom, side: 0 }] };
    }

    /* 한 줄 띠(y0~y1)에서 구조물이 차지한 x 구간들 */
    let SXY = null;
    function blocked(y0, y1) {
      const pad = Math.max(12, fs * 0.9), xs = [];
      for (let i = 0; i < SXY.length; i += 2) { const y = SXY[i + 1]; if (y > y0 - pad && y < y1 + pad) xs.push(SXY[i]); }
      if (tbRect && y1 > tbRect.top - 8) xs.push(tbRect.left - 8, tbRect.right);
      if (!xs.length) return [];
      xs.sort((a, b) => a - b);
      const out = []; let a = xs[0], b = xs[0];
      for (let k = 1; k < xs.length; k++) { if (xs[k] - b > fs * 3) { out.push([a - pad, b + pad]); a = xs[k]; } b = xs[k]; }
      out.push([a - pad, b + pad]);
      return out;
    }
    // 단 안에서 쓸 수 있는 가장 넓은 빈칸
    function freeSpan(col, y, h, minW) {
      let spans = [[col.x0, col.x1]];
      for (const [a, b] of blocked(y, y + h)) {
        const nx = []; for (const [s, e] of spans) { if (b <= s || a >= e) nx.push([s, e]); else { if (a > s) nx.push([s, a]); if (b < e) nx.push([b, e]); } }
        spans = nx;
      }
      // 읽는 순서가 흔들리지 않게: 왼쪽 단은 왼쪽 끝에 붙은 칸, 오른쪽 단은 오른쪽 끝에 붙은 칸만
      let best = col.side === 0 ? spans.find(sp => sp[0] <= col.x0 + 0.5) : spans.find(sp => sp[1] >= col.x1 - 0.5);
      if (!best) best = col.side === 0 ? [col.x0, col.x0] : [col.x1, col.x1];
      // 떨림 방지: 구조물 가장자리가 조금 움직인 정도면 지난 폭을 그대로 쓴다
      const key = col.side + '|' + Math.round(y), old = spanMemo.get(key), tol = fs * 1.4;
      if (old && Math.abs(old[0] - best[0]) < tol && Math.abs(old[1] - best[1]) < tol) best = old; else spanMemo.set(key, best);
      return best[1] - best[0] >= Math.max(fs * 6, minW || 0) ? best : null;   // 가장 긴 어절보다 좁은 줄은 만들지 않는다 (어절이 쪼개지지 않게)
    }

    /* 문단 하나를 상태(st: 단 번호, y)에서부터 배치. 규칙 위반이면 옵션을 바꿔 다시 */
    function placePara(P, st, cols, opt) {
      const lh = P.size * LH, lines = []; let cur = undefined, s = { c: st.c, y: st.y }, k = 0;
      while (true) {
        if (s.c >= cols.length) return { lines, s, overflow: true };
        const col = cols[s.c];
        if (opt.breakAt === k && lines.length && lines[lines.length - 1].c === s.c) { s = { c: s.c + 1, y: cols[s.c + 1] ? cols[s.c + 1].top : 0 }; continue; }
        if (s.y + lh > col.bottom) { s = { c: s.c + 1, y: cols[s.c + 1] ? cols[s.c + 1].top : 0 }; continue; }
        const sp = freeSpan(col, s.y, lh, P.maxW);
        if (!sp) { s.y += lh * 0.5; continue; }
        let w = sp[1] - sp[0]; if (opt.narrow && opt.narrow[k]) w = Math.min(w, opt.narrow[k]);
        const ln = Pretext.layoutNextLine(P.pre, w, cur);
        if (!ln) break;
        lines.push({ text: ln.text, x: sp[0], y: s.y, c: s.c, w: ln.width, avail: w, h: P.h, size: P.size, pi: P.idx });
        cur = ln.end; s.y += lh; k++;
      }
      return { lines, s };
    }
    function layoutPara(P, st, cols) {
      let opt = {}, res;
      for (let tries = 0; tries < 6; tries++) {
        res = placePara(P, st, cols, opt);
        const L = res.lines;
        if (res.overflow || L.length < 2) break;
        // 고아 줄: 첫 줄만 앞 단에 남음 → 문단을 다음 단에서 시작
        if (L[0].c !== L[1].c && st.c + 1 < cols.length) { st = { c: st.c + 1, y: cols[st.c + 1].top }; continue; }
        // 과부 줄: 끝줄만 다음 단 머리로 → 앞줄과 함께 넘김
        const n = L.length;
        if (L[n - 1].c !== L[n - 2].c && n >= 3 && L[n - 2].c === L[n - 3].c) { opt = Object.assign({}, opt, { breakAt: n - 2 }); continue; }
        // 끝줄에 한 어절만: 앞줄을 좁혀서 한 어절을 내림
        if (!/\s/.test(L[n - 1].text.trim())) { const nar = Object.assign({}, opt.narrow); nar[n - 2] = Math.max(P.size * 6, P.maxW, L[n - 2].w - 1); opt = Object.assign({}, opt, { narrow: nar }); continue; }
        break;
      }
      return res;
    }

    let fz = null, wantY = 0, wantX = 0, topY = 0, wasVis = false; const spanMemo = new Map();
    const D = () => { const a = innerWidth / innerHeight;                  // 구조물 지름(px), engine의 s와 맞춤
      return a >= 1.2 ? innerHeight * Math.min(0.78, 0.52 * a) : a >= 0.8 ? innerHeight * 0.62 : innerWidth * 0.95; };
    addEventListener('resize', () => { fz = null; spanMemo.clear(); });
    function update(p) {
      const vis = Math.max(0, 1 - Math.abs(p - 1) * 2.6);
      root.style.opacity = vis.toFixed(3);
      root.style.display = vis > 0.01 ? '' : 'none';
      if (vis <= 0.01 || !ready) { wasVis = false; return; }
      if (!wasVis) { fz = null; spanMemo.clear(); snap = true; } wasVis = true;
      SXY = E.screenSamples();
      const head = prepared.filter(P => P.h), body = prepared.filter(P => !P.h);
      // 제목 + 본문을 top에서부터 배치 (bodyH: 본문 단 높이)
      const lay = (top, bodyH) => {
        topY = top; const L0 = columns(), out = [];
        const hcol = [{ x0: L0.head.x0, x1: L0.head.x1, top, bottom: innerHeight, side: 0 }];
        let st = { c: 0, y: top };
        for (const P of head) { const r = layoutPara(P, st, hcol); out.push(...r.lines); st = { c: 0, y: r.s.y }; }
        const bodyTop = st.y + fs * LH * 1.1, maxB = L0.cols[0].bottom;
        const run = bottom => {
          const cs = L0.cols.map(c => Object.assign({}, c, { top: bodyTop, bottom }));
          let s2 = { c: 0, y: bodyTop }, lines = [], over = false;
          for (const P of body) { const r = layoutPara(P, s2, cs); lines.push(...r.lines); if (r.overflow) { over = true; break; } s2 = { c: r.s.c, y: r.s.y + fs * LH * 0.6 }; }
          return { lines, over };
        };
        return { out, bodyTop, maxB, run };
      };
      // 장면에 들어올 때 한 번만: 두 단 높이와 세로 위치를 정해서 고정
      if (fz && !fz.settled && Math.abs(p - 1) < 0.02) { fz = null; spanMemo.clear(); }   // 카메라가 멈춘 뒤 한 번 더 정한다
      if (!fz) {
        const t0 = innerHeight * 0.12, A = lay(t0);
        let bodyH = A.maxB - A.bodyTop;
        if (columns().cols.length > 1 && !A.run(A.maxB).over) {
          let lo = A.bodyTop + fs * LH * 3, hi = A.maxB;
          for (let it = 0; it < 8; it++) { const mid = (lo + hi) / 2; if (A.run(mid).over) lo = mid; else hi = mid; }
          bodyH = hi - A.bodyTop + fs * LH * 2.5;                     // 돌면서 줄이 늘어날 여유
        }
        if (sideMode()) { const L = A.run(A.maxB).lines; if (L.length) bodyH = L[L.length - 1].y + fs * LH * 2 - A.bodyTop; }   // 한 줄 여유
        const headH = A.bodyTop - t0, blockH = sideMode() ? headH + bodyH : headH + Math.max(bodyH, D());
        fz = { top: Math.max(innerHeight * 0.06, Math.min(innerHeight * 0.3, (innerHeight - blockH) / 2)), bodyH, blockH, settled: Math.abs(p - 1) < 0.02 };
      }
      const Lz = lay(fz.top), out = Lz.out;
      let res = Lz.run(Math.min(Lz.maxB, Lz.bodyTop + fz.bodyH)); if (res.over) res = Lz.run(Lz.maxB);
      out.push(...res.lines);
      if (sideMode()) { wantY = fz.top + fz.blockH / 2 - innerHeight / 2; wantX = CX() - innerWidth / 2; }   // 구조물: 글 덩어리 높이 가운데, 오른쪽 절반
      else { wantY = Lz.bodyTop + Math.max(fz.bodyH, D()) / 2 - innerHeight / 2; wantX = 0; }
      // 줄마다 어절의 목표 자리를 정한다
      for (const P of prepared) for (const q of P.st) q.on = false;
      const cur = prepared.map(() => 0), rest = prepared.map(() => '');
      for (const L of out) {
        const P = prepared[L.pi]; let x = L.x;
        for (const tok of L.text.split(' ')) {
          if (!tok) continue;
          if (rest[L.pi]) { if (rest[L.pi].startsWith(tok)) { rest[L.pi] = rest[L.pi].slice(tok.length); continue; } rest[L.pi] = ''; }
          let wi = cur[L.pi];
          if (P.words[wi] !== tok) {
            if (P.words[wi] && P.words[wi].startsWith(tok)) rest[L.pi] = P.words[wi].slice(tok.length);   // 혹시 쪼개진 어절: 통째로 앞줄에 둔다
            else { const j = P.words.indexOf(tok, wi); if (j >= 0) wi = j; else continue; }
          }
          const q = P.st[wi]; q.tx = x; q.ty = L.y; q.on = true;
          x += P.ww[wi] + P.sp; cur[L.pi] = wi + 1;
        }
      }
      // 같은 줄 안에서는 미끄러지고(0.16초), 줄이 바뀌면 새 자리에서 윗줄로부터 살짝 내려오며 나타난다
      const now = performance.now(), dt = lastT ? Math.min(0.3, (now - lastT) / 1000) : 0; lastT = now;   // 느린 기기에서도 제시간에 도착
      const k = snap ? 1 : 1 - Math.exp(-dt / 0.16), ka = 1 - Math.exp(-dt / 0.12);
      for (const P of prepared) for (let i = 0; i < P.st.length; i++) {
        const q = P.st[i], d = P.els[i];
        if (!q.on) { if (q.shown) { d.style.display = 'none'; q.shown = false; } q.fresh = true; continue; }
        if (q.fresh !== false || snap) { q.x = q.tx; q.y = q.ty; q.ly = q.ty; q.a = 1; q.fresh = false; }
        else {
          if (Math.abs(q.ty - q.ly) > 1) {                                   // 줄이 바뀜
            const lh = P.size * LH, dir = Math.sign(q.ty - q.ly);
            q.x = q.tx; q.y = q.ty - dir * Math.min(Math.abs(q.ty - q.ly), lh * 0.6); q.a = 0; q.ly = q.ty;
          }
          q.x += (q.tx - q.x) * k; q.y += (q.ty - q.y) * k; q.a += (1 - q.a) * ka;
          if (Math.abs(q.tx - q.x) < 0.05) q.x = q.tx; if (Math.abs(q.ty - q.y) < 0.05) q.y = q.ty; if (q.a > 0.995) q.a = 1;
        }
        const sx = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px)`;
        if (sx !== q.sx) { d.style.transform = sx; q.sx = sx; }
        const sa = q.a.toFixed(2); if (sa !== q.sa) { d.style.opacity = sa; q.sa = sa; }
        if (!q.shown) { d.style.display = ''; q.shown = true; }
      }
      snap = false;
    }
    return { update, offY: () => wantY, offX: () => wantX };
  }
  window.CDStatement = Statement;
})();

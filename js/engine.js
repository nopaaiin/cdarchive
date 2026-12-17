/* CDARCHIVE line engine
   세 상태를 모두 "선 토막의 집합"으로 만들고 선이 선으로 옮겨가며 바뀐다.
   A 정면도: 벽 로고를 가로 해칭선으로
   B 구조: 각재 = 실제 두께를 가진 선 (원근, 가까울수록 굵고 진하게)
   C 평면도: QR 검은 칸을 가로 해칭선으로
   선은 화면에서 두께를 갖는 사각형으로 그린다 (WebGL 기본 선은 1px 고정이라).       */
(function () {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const TW = 6.4, LH = LOGO.h / LOGO.w * TW, TY = 0.35 + LH / 2, QR_SIZE = 5.0, FOV = 30;
  const LOGO_BITS = (() => { const bin = atob(LOGO.b), o = new Uint8Array(LOGO.w * LOGO.h);
    for (let i = 0; i < o.length; i++) o[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1; return o; })();

  /* 부재 두께 (m): 위계 */
  /* 부재 위계: 진하기 (두께는 실제 부재 두께에서) */
  const TN = { arm: 1, spoke: 0.85, leg: 0.7, base: 0.5, cross: 0.45, bar: 0.7, link: 0.55, ply: 0.45 };
  const WSCALE = 0.5;
  const PLAN_LEN = 8.6, PLAN_BRE = 3.9, PLAN_ZC = 0.5;   // 평면도에 담을 범위(m): 구조물 + 영상 벽, 번호 글자 여유 포함                                   // 도면용 선 두께 = 실제 두께 × 0.5

  /* ---------- B: 구조물 (blend의 V4 설계에서 뽑은 형상, js/structure.js) ---------- */
  function structure() {
    const segs = [], anchors = [];
    const posters = V4.posters.map(([id, x, y, z, w, h]) => ({ id, c: V(x, y, z), mod: +id[1] }));
    const hubs = [1, 2, 3].map(m => { const ps = posters.filter(q => q.mod === m), c = V(0, 0, 0);
      ps.forEach(q => c.add(q.c)); return c.multiplyScalar(1 / Math.max(1, ps.length)).setY(0.62); });
    // 작품 쪽 부재(작품 가지, 세로대, 가로대, 연결판)는 가장 가까운 작품의 노드가 된다
    const nodeOf = (mid, mod, kind) => {
      if (!(kind === 'arm' || kind === 'bar' || kind === 'ply')) return -1;
      let best = -1, bd = 0.95;
      posters.forEach((q, i) => { if (q.mod !== mod) return; const d = q.c.distanceTo(mid); if (d < bd) { bd = d; best = i; } });
      return best;
    };
    for (const [ax, ay, az, bx, by, bz, kind, t, mod] of V4.segs) {
      const a = V(ax, ay, az), b = V(bx, by, bz), mid = a.clone().lerp(b, 0.5);
      segs.push([ax, ay, az, bx, by, bz, nodeOf(mid, mod, kind), Math.max(0.006, t * WSCALE), TN[kind], kind]);
    }
    for (const [mod, pts] of V4.plates) {
      const c = V(0, 0, 0); pts.forEach(q => c.add(V(...q))); c.multiplyScalar(1 / pts.length);
      const nd = nodeOf(c, mod, 'ply');
      for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length];
        segs.push([a[0], a[1], a[2], b[0], b[1], b[2], nd, 0.007, TN.ply, 'ply']); }
    }
    posters.forEach((q, i) => anchors.push({ idx: i, mod: q.mod - 1, tip: q.c.clone(), top: q.c.clone(), hub: hubs[q.mod - 1].clone() }));
    return { segs, anchors, hubs };
  }

  /* ---------- A: 로고 해칭 (두께 = 화면 px) ---------- */
  function logoSegs(rows, w) {
    const segs = [], W = LOGO.w, H = LOGO.h, s = TW / W;
    for (let r = 0; r < rows; r++) {
      const yi = Math.min(H - 1, Math.floor((r + 0.5) / rows * H));
      const y = TY + LH / 2 - (r + 0.5) / rows * LH;
      let c = 0;
      while (c < W) {
        if (LOGO_BITS[yi * W + c]) { const c0 = c; while (c < W && LOGO_BITS[yi * W + c]) c++;
          if (c - c0 > 1) segs.push([c0 * s - TW / 2, y, 0, c * s - TW / 2, y, 0, -1, w, 1]); }
        else c++;
      }
    }
    return segs;
  }

  /* ---------- C: QR 해칭 ---------- */
  function qrMake(text) { qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']; const q = qrcode(0, 'M'); q.addData(text, 'Byte'); q.make(); return q; }
  function qrSegs(text, L, w) {
    const q = qrMake(text), n = q.getModuleCount(), ms = QR_SIZE / n, segs = [];
    for (let r = 0; r < n; r++) for (let l = 0; l < L; l++) {
      const z = (r - n / 2 + (l + 0.5) / L) * ms;
      let c = 0;
      while (c < n) {
        if (q.isDark(r, c)) { const c0 = c; while (c < n && q.isDark(r, c)) c++;
          segs.push([(c0 - n / 2) * ms, 0.01, z, (c - n / 2) * ms, 0.01, z, -1, w, 1]); }
        else c++;
      }
    }
    return segs;
  }

  function order(segs, a1, a2) {
    const L = segs.length, S = Math.max(1, Math.round(Math.sqrt(L) / 2.5));
    const mid = (s, a) => (s[a] + s[a + 3]) / 2;
    const idx = Array.from({ length: L }, (_, j) => j).sort((p, q) => mid(segs[p], a1) - mid(segs[q], a1));
    const out = [];
    for (let k = 0; k < S; k++) { const sl = idx.slice(Math.floor(k * L / S), Math.floor((k + 1) * L / S));
      sl.sort((p, q) => mid(segs[p], a2) - mid(segs[q], a2)); out.push(...sl); }
    return out;
  }

  /* ---------- 엔진 ---------- */
  function Engine(canvas, colors) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 300);
    const group = new THREE.Group(); scene.add(group);
    const S = structure();

    const uni = { uA: { value: 0 }, uB: { value: 0 }, uSel: { value: -1 }, uHov: { value: -1 },
      uRes: { value: new THREE.Vector2(1, 1) }, uFocal: { value: 1 }, uDpr: { value: 1 }, uDist: { value: 20 },
      uHaloPx: { value: 1.8 }, uHaloOff: { value: 0.3 }, uLineVis: { value: 1 },
      uInk: { value: new THREE.Color(colors.ink) }, uPaper: { value: new THREE.Color(colors.paper) } };

    const VS = `
        attribute vec3 aA0, aA1, aB1, aC0, aC1;      // position = aB0
        attribute vec3 aW;                            // 두께 A(px), B(m), C(px)
        attribute vec2 aCorner;                       // x: 0/1 끝, y: -1/1 옆
        attribute float aRnd, aNode, aTone;
        uniform float uA, uB, uSel, uHov, uFocal, uDpr, uDist, uHaloPx, uHaloOff;
        uniform vec2 uRes;
        varying float vI, vE, vW, vWd;
        float st(float p){ float t = clamp((p - aRnd*0.35)/0.65, 0.0, 1.0); return t*t*(3.0-2.0*t); }
        void main(){
          float ta = st(uA), tb = st(uB);
          vec3 b0 = (modelMatrix*vec4(position,1.0)).xyz, b1 = (modelMatrix*vec4(aB1,1.0)).xyz;
          vec3 p0 = mix(mix(aA0, b0, ta), aC0, tb), p1 = mix(mix(aA1, b1, ta), aC1, tb);
          vec4 v0 = viewMatrix*vec4(p0,1.0), v1 = viewMatrix*vec4(p1,1.0);
          #ifdef HALO
            v0.z -= uHaloOff; v1.z -= uHaloOff;          // 여백은 살짝 뒤에: 붙어 있는 부재는 안 끊고, 뒤에 있는 선만 끊는다
          #endif
          vec4 c0 = projectionMatrix*v0, c1 = projectionMatrix*v1;
          vec2 s0 = c0.xy/c0.w*uRes*0.5, s1 = c1.xy/c1.w*uRes*0.5;
          vec2 d = s1 - s0; float len = length(d); d = len > 1e-4 ? d/len : vec2(1.0,0.0);
          vec2 n = vec2(-d.y, d.x);
          vec4 c = aCorner.x < 0.5 ? c0 : c1;
          float wB = aW.y * uFocal / c.w;
          float w = mix(mix(aW.x*uDpr, wB, ta), aW.z*uDpr, tb);
          float wd = max(w, 1.0) + 1.0;
          #ifdef HALO
            bool lead = uSel < 0.0 || abs(aNode-uSel) < 0.5;   // 노드를 골랐을 때는 고른 팔만 다른 선을 끊는다
            wd = lead ? wd + 2.0*uHaloPx*uDpr*ta*(1.0-tb) : 0.0;
          #endif
          vec2 off = n*aCorner.y*wd*0.5 + d*(aCorner.x*2.0-1.0)*min(w,3.0)*0.5;
          c.xy += off/(uRes*0.5)*c.w;
          gl_Position = c;
          vE = aCorner.y; vW = w; vWd = wd;

          bool isSel = uSel >= 0.0 && abs(aNode-uSel) < 0.5;
          bool isHov = uHov >= 0.0 && abs(aNode-uHov) < 0.5;
          float on = (uSel < 0.0 && uHov < 0.0) ? aTone : (isSel || isHov) ? 1.0 : (uSel < 0.0 ? aTone*0.55 : aTone*0.22);
          float fog = clamp((c.w - uDist + 4.0)/9.0, 0.0, 1.0);
          vI = mix(1.0, on*mix(1.0, 0.3, fog), ta*(1.0-tb));
        }`;
    const FS = `
        uniform vec3 uInk, uPaper; uniform float uLineVis; varying float vI, vE, vW, vWd;
        void main(){
          #ifdef HALO
            if (uLineVis < 0.6) discard;
            gl_FragColor = vec4(uPaper, 1.0);
          #else
            float dpx = abs(vE)*vWd*0.5;
            float a = clamp(max(vW,1.0)*0.5 + 0.5 - dpx, 0.0, 1.0) * min(vW, 1.0) * uLineVis;
            if(a < 0.02) discard;
            gl_FragColor = vec4(mix(uPaper, uInk, vI), a);
          #endif
        }`;
    const matHalo = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VS, fragmentShader: FS, defines: { HALO: 1 }, side: THREE.DoubleSide, depthTest: true, depthWrite: true });
    const matInk = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, transparent: true, depthTest: true, depthWrite: true });
    let meshes = [];

    /* ---------- 글자 입자: 有人物과 투시도 (흰 바탕에 먹색 숫자·한자, 은은한 번짐과 반짝임) ---------- */
    const GLY = ['0','1','2','3','4','5','6','7','8','9','有','人','物','木','.',':','+','#','-','=','*','%','@','/'];
    const GI = ch => GLY.indexOf(ch);
    const GC = 6, GR = 4, GCELL = 96;
    const atlasCv = document.createElement('canvas'); atlasCv.width = GC * GCELL; atlasCv.height = GR * GCELL;
    function drawAtlas() {
      const x = atlasCv.getContext('2d'); x.clearRect(0, 0, atlasCv.width, atlasCv.height); x.fillStyle = '#fff';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      GLY.forEach((ch, n) => { const cjk = /[^\x00-\x7f]/.test(ch);
        x.font = (cjk ? '600 ' : '500 ') + Math.round(GCELL * (cjk ? 0.84 : 0.86)) + 'px ' + (cjk ? '"Noto Serif TC","Noto Serif CJK TC","Songti TC","Songti SC",STSong,SimSun,serif' : '"IBM Plex Mono",ui-monospace,monospace');
        x.fillText(ch, (n % GC + 0.5) * GCELL, (Math.floor(n / GC) + 0.53) * GCELL); });
    }
    drawAtlas();
    const atlas = new THREE.CanvasTexture(atlasCv); atlas.generateMipmaps = false; atlas.minFilter = THREE.LinearFilter;
    if (document.fonts) document.fonts.ready.then(() => { drawAtlas(); atlas.needsUpdate = true; });

    const pUni = { uP: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 }, uFocal: uni.uFocal, uDpr: uni.uDpr, uDist: uni.uDist,
      uDotT: { value: 0.05 }, uShareT: { value: 0.1 }, uHov: uni.uHov, uAtlas: { value: atlas }, uInk: uni.uInk };
    const PVS = `
        attribute vec3 aTx; attribute float aRnd, aGA, aGT, aNode, aTone;   // position = 구조물 위 점(로컬), aTx = 로고 칸(월드)
        uniform float uP, uFade, uTime, uFocal, uDpr, uDist, uDotT, uShareT, uHov;
        varying float vA, vG, vI;
        void main(){
          float t = clamp((uP - aRnd*0.38)/0.62, 0.0, 1.0); t = t*t*(3.0-2.0*t);
          vec3 wS = (modelMatrix*vec4(position,1.0)).xyz;
          vec3 w = mix(aTx, wS, t);
          w.y += sin(t*3.14159)*(0.3 + aRnd*0.9);
          float below = 0.0;
          #ifdef MIRROR
            below = w.y; w.y = -w.y;
          #endif
          vec4 mv = viewMatrix*vec4(w,1.0);
          gl_Position = projectionMatrix*mv;
          float dep = clamp((-mv.z - uDist + 3.5)/8.0, 0.0, 1.0);
          float br = mix(1.0, mix(1.0, 0.3, dep)*aTone, t);
          if (uHov >= 0.0 && t > 0.9) br *= abs(aNode-uHov) < 0.5 ? 1.6 : 0.5;
          float sp = pow(max(0.0, sin(uTime*(0.9+aRnd*0.8) + aRnd*311.0)), 70.0);       // 몇 글자씩 반짝
          float sz = mix(uDotT, 0.045, t) * (1.0 + sp*0.8*t);
          float px = sz*uFocal/(-mv.z);                 // 이미 기기 픽셀 단위
          float slot = fract(sin(dot(aTx.xy, vec2(12.9898,78.233)))*43758.5453);
          bool moving = t > 0.03 && t < 0.97;
          float g = moving ? floor(mod(aRnd*97.0 + uTime*14.0, 10.0)) : (t >= 0.97 ? aGA : aGT);
          if (!moving && g < 10.0) g = floor(mod(g + floor(uTime*0.6 + (t >= 0.97 ? aRnd : slot)*6.0), 10.0));   // 숫자는 천천히 바뀜
          vG = g;
          vI = clamp(br + sp*1.2, 0.0, 1.4);
          float share = mix(min(1.0, uShareT*2.0), 1.0, t);           // 로고 칸에 여러 점이 겹치는 만큼 나눠서
          #if MODE==1
            gl_PointSize = aRnd > 0.45 ? 0.0 : max(2.0, px*3.2);
            vA = 0.012 * t * (1.0 + sp*4.0) * uFade;          // 로고는 번짐 없이 또렷하게
          #elif MODE==2
            gl_PointSize = max(2.0, px);
            vA = 0.12*exp(below*-1.4)*t*share * uFade;
          #else
            gl_PointSize = max(3.0*uDpr, px);
            vA = mix(share, 0.42, t) * uFade;
          #endif
        }`;
    const PFS = `
        uniform sampler2D uAtlas; uniform vec3 uInk;
        varying float vA, vG, vI;
        void main(){
          vec2 pc = vec2(gl_PointCoord.x, 1.0-gl_PointCoord.y);
          #if MODE==1
            float a = smoothstep(0.5, 0.0, length(pc-0.5)); a = a*a*vA*vI;
          #else
            float col = mod(vG, ${GC}.0), row = floor(vG/${GC}.0);
            vec2 uv = vec2((col+pc.x)/${GC}.0, 1.0-(row+1.0-pc.y)/${GR}.0);
            float a = texture2D(uAtlas, uv).a * vA * vI;
          #endif
          if (a < 0.006) discard;
          gl_FragColor = vec4(uInk, clamp(a, 0.0, 1.0));
        }`;
    const pMats = [2, 1, 0].map(m => new THREE.ShaderMaterial({ uniforms: pUni, defines: { MODE: m }, vertexShader: PVS, fragmentShader: PFS,
      transparent: true, depthTest: false, depthWrite: false }));
    let pLayers = [];

    const GSET = { arm: '0123456789木', spoke: '0123456789', leg: '0123456789', base: '0123456789', cross: '0123456789', bar: '0123456789+', ply: '人有+', link: '0123456789' };
    function buildParticles(cols) {
      const R = rng(9), N = 16000;
      // 1) 구조물 위 점: 각재 길이 × 굵기만큼
      const kinds = S.segs.map(q => q[9] || 'arm');
      const wts = S.segs.map((q, i) => Math.hypot(q[3] - q[0], q[4] - q[1], q[5] - q[2]) * (0.4 + TN[kinds[i]]));
      const tot = wts.reduce((a, b) => a + b, 0), cnt = wts.map(w => Math.floor(w / tot * N)); let rem = N - cnt.reduce((a, b) => a + b, 0);
      for (let k = 0; rem > 0; k = (k + 1) % cnt.length, rem--) cnt[k]++;
      const sp = new Float32Array(N * 3), gA = new Float32Array(N), nd = new Float32Array(N), tn = new Float32Array(N);
      let i = 0;
      S.segs.forEach((q, k) => { const set = GSET[kinds[k]], jit = q[7] * 0.6;
        for (let c = 0; c < cnt[k]; c++) { const f = R();
          sp[i * 3] = q[0] + (q[3] - q[0]) * f + (R() - 0.5) * jit; sp[i * 3 + 1] = q[1] + (q[4] - q[1]) * f + (R() - 0.5) * jit; sp[i * 3 + 2] = q[2] + (q[5] - q[2]) * f + (R() - 0.5) * jit;
          const ch = set[(R() * set.length) | 0]; gA[i] = GI(ch); nd[i] = q[6]; tn[i] = 0.35 + 0.65 * q[8]; i++; } });
      // 2) 로고 칸: 덮인 정도에 따라 . : 숫자 한자
      const W = LOGO.w, H = LOGO.h, cell = W / cols, rows = Math.floor(H / cell), cw = TW / cols, SPLIT = [0, 236, 366, W];
      const tp = [], tg = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        let sum = 0, n = 0;
        for (let yy = Math.floor(r * cell); yy < Math.max(Math.floor(r * cell) + 1, Math.floor((r + 1) * cell)); yy++)
          for (let xx = Math.floor(c * cell); xx < Math.max(Math.floor(c * cell) + 1, Math.floor((c + 1) * cell)); xx++) { sum += LOGO_BITS[yy * W + xx]; n++; }
        const a = sum / n; if (a < 0.06) continue;
        const xc = (c + 0.5) * cell, ci = xc < SPLIT[1] ? 0 : xc < SPLIT[2] ? 1 : 2;
        const ramp = '.:-=+*#';
        tg.push(a < 0.9 ? GI(ramp[Math.min(ramp.length - 1, Math.floor(a / 0.9 * ramp.length))]) : (R() < 0.1 ? GI(['有', '人', '物'][ci]) : (R() * 10 | 0)));
        tp.push((c + 0.5) * cw - TW / 2, TY + (rows / 2 - r - 0.5) * cw, 0);
      }
      const T = tg.length;
      pUni.uDotT.value = cw * 1.15; pUni.uShareT.value = T / N;
      // 3) 짝짓기: 로고 x,y 순서 ↔ 구조물 z(화면 가로), y 순서
      const ord = (arr, L, a1, a2) => { const S2 = Math.max(1, Math.round(Math.sqrt(L) / 3)), idx = Array.from({ length: L }, (_, j) => j).sort((p, q) => arr[p * 3 + a1] - arr[q * 3 + a1]);
        const out = []; for (let k = 0; k < S2; k++) { const sl = idx.slice(Math.floor(k * L / S2), Math.floor((k + 1) * L / S2)); sl.sort((p, q) => arr[p * 3 + a2] - arr[q * 3 + a2]); out.push(...sl); } return out; };
      const oS = ord(sp, N, 2, 1), oT = ord(tp, T, 0, 1);
      const aTx = new Float32Array(N * 3), gT = new Float32Array(N), rnd = new Float32Array(N);
      for (let j2 = 0; j2 < N; j2++) { const si = oS[j2], ti = oT[Math.min(T - 1, Math.floor(j2 * T / N))];
        aTx[si * 3] = tp[ti * 3]; aTx[si * 3 + 1] = tp[ti * 3 + 1]; aTx[si * 3 + 2] = tp[ti * 3 + 2]; gT[si] = tg[ti]; rnd[si] = R(); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(sp, 3)); g.setAttribute('aTx', new THREE.BufferAttribute(aTx, 3));
      g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1)); g.setAttribute('aGA', new THREE.BufferAttribute(gA, 1));
      g.setAttribute('aGT', new THREE.BufferAttribute(gT, 1)); g.setAttribute('aNode', new THREE.BufferAttribute(nd, 1));
      g.setAttribute('aTone', new THREE.BufferAttribute(tn, 1));
      pLayers.forEach(l => group.remove(l)); if (pLayers[0]) pLayers[0].geometry.dispose();
      pLayers = pMats.map((m, k) => { const pt = new THREE.Points(g, m); pt.frustumCulled = false; pt.renderOrder = 20 + k; group.add(pt); return pt; });
    }

    function build(o) {
      buildParticles(o.cols || 100);
      const A = logoSegs(o.rows, o.wA || 0.75), C = qrSegs(o.qr, o.L, o.wC || 1.1), B = S.segs;
      const N = Math.max(A.length, B.length, C.length);
      const oA = order(A, 0, 1), oB = order(B, 0, 2), oC = order(C, 0, 2);
      const R = rng(3), V4 = N * 4;
      const f3 = () => new Float32Array(V4 * 3), f1 = () => new Float32Array(V4);
      const aB0 = f3(), aB1 = f3(), aA0 = f3(), aA1 = f3(), aC0 = f3(), aC1 = f3(), aW = f3();
      const corner = new Float32Array(V4 * 2), rnd = f1(), nd = f1(), tone = f1(), ix = new Uint32Array(N * 6);
      const CORN = [[0, -1], [0, 1], [1, 1], [1, -1]];
      for (let j = 0; j < N; j++) {
        const a = A[oA[Math.floor(j * A.length / N)]], b = B[oB[Math.floor(j * B.length / N)]], c = C[oC[Math.floor(j * C.length / N)]];
        const r = R();
        for (let k = 0; k < 4; k++) {
          const v = j * 4 + k, o3 = v * 3;
          for (let q = 0; q < 3; q++) { aB0[o3 + q] = b[q]; aB1[o3 + q] = b[q + 3]; aA0[o3 + q] = a[q]; aA1[o3 + q] = a[q + 3]; aC0[o3 + q] = c[q]; aC1[o3 + q] = c[q + 3]; }
          aW[o3] = a[7]; aW[o3 + 1] = b[7]; aW[o3 + 2] = c[7];
          corner[v * 2] = CORN[k][0]; corner[v * 2 + 1] = CORN[k][1];
          rnd[v] = r; nd[v] = b[6]; tone[v] = b[8];
        }
        ix.set([j * 4, j * 4 + 1, j * 4 + 2, j * 4, j * 4 + 2, j * 4 + 3], j * 6);
      }
      const g = new THREE.BufferGeometry();
      const at = (n, arr, sz) => g.setAttribute(n, new THREE.BufferAttribute(arr, sz));
      at('position', aB0, 3); at('aB1', aB1, 3); at('aA0', aA0, 3); at('aA1', aA1, 3); at('aC0', aC0, 3); at('aC1', aC1, 3);
      at('aW', aW, 3); at('aCorner', corner, 2); at('aRnd', rnd, 1); at('aNode', nd, 1); at('aTone', tone, 1);
      g.setIndex(new THREE.BufferAttribute(ix, 1));
      meshes.forEach(m => group.remove(m)); if (meshes[0]) meshes[0].geometry.dispose();
      meshes = [new THREE.Mesh(g, matHalo), new THREE.Mesh(g, matInk)];
      meshes.forEach((m, k) => { m.frustumCulled = false; m.renderOrder = 10 + k; group.add(m); });
    }

    /* ---------- 바닥: 원근 모눈, 그림자(평면 투영), 투영선 ---------- */
    const floorMat = new THREE.LineBasicMaterial({ color: colors.ink, transparent: true, opacity: 0, depthWrite: false });
    const floorMajMat = new THREE.LineBasicMaterial({ color: colors.ink, transparent: true, opacity: 0, depthWrite: false });
    const shadowMat = new THREE.LineBasicMaterial({ color: colors.ink, transparent: true, opacity: 0, depthWrite: false });
    const projMat = new THREE.LineDashedMaterial({ color: colors.ink, transparent: true, opacity: 0, dashSize: 0.05, gapSize: 0.05, depthWrite: false });
    {
      const f = [], fM = [], E = 5, st = 0.5;                            // 0.5m 모눈, 2.5m마다 진한 선
      for (let i = -E / st; i <= E / st; i++) { const v = i * st, t = i % 5 === 0 ? fM : f;
        t.push(v, 0, -E, v, 0, E); t.push(-E, 0, v, E, 0, v); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(f, 3));
      const ln = new THREE.LineSegments(g, floorMat); ln.renderOrder = 1; scene.add(ln);
      const gM = new THREE.BufferGeometry(); gM.setAttribute('position', new THREE.Float32BufferAttribute(fM, 3));
      const lnM = new THREE.LineSegments(gM, floorMajMat); lnM.renderOrder = 1; scene.add(lnM);

      const sh = [];
      for (const q of S.segs) if (q[7] >= 0.016) sh.push(q[0], 0.002, q[2], q[3], 0.002, q[5]);
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(sh, 3));
      const l2 = new THREE.LineSegments(g2, shadowMat); l2.renderOrder = 2; group.add(l2);

      const pr = [];
      for (const an of S.anchors) pr.push(an.top.x, an.top.y, an.top.z, an.top.x, 0, an.top.z);
      const g3 = new THREE.BufferGeometry(); g3.setAttribute('position', new THREE.Float32BufferAttribute(pr, 3));
      const l3 = new THREE.LineSegments(g3, projMat); l3.computeLineDistances(); l3.renderOrder = 3; group.add(l3);
    }

    /* ---------- 영상 작품(V-01): 1기 끝 프로젝터 → 바깥 벽 화면. 투시도·평면도에서만 보인다 ---------- */
    const PJ = { x: -0.17, z: 3.55, y: 1.0, wall: 4.25, sw: 1.2, sh: 0.9, sy: 0.55 };
    const pjIdx = S.anchors.length;
    const pjSolid = new THREE.LineBasicMaterial({ color: colors.ink, transparent: true, opacity: 0, depthWrite: false });
    const pjDash = new THREE.LineDashedMaterial({ color: colors.ink, transparent: true, opacity: 0, dashSize: 0.06, gapSize: 0.05, depthWrite: false });
    const pjFill = new THREE.MeshBasicMaterial({ color: colors.ink, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    {
      const { x, z, y, wall, sw, sh, sy } = PJ, x0 = x - sw / 2, x1 = x + sw / 2, y1 = sy + sh;
      const bw = 0.3, bd = 0.24, bh = 0.12, bx0 = x - bw / 2, bx1 = x + bw / 2, bz0 = z - bd / 2, bz1 = z + bd / 2, by0 = y - bh / 2, by1 = y + bh / 2;
      const s = [];
      const box = (a, b, c, d, e, f) => { const P = [[a, c, e], [b, c, e], [b, c, f], [a, c, f], [a, d, e], [b, d, e], [b, d, f], [a, d, f]];
        [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(([i, j]) => s.push(...P[i], ...P[j])); };
      box(bx0, bx1, by0, by1, bz0, bz1);                                   // 프로젝터
      s.push(x, by0, z, x, 0, z);                                          // 받침
      s.push(x0, sy, wall, x1, sy, wall, x1, sy, wall, x1, y1, wall, x1, y1, wall, x0, y1, wall, x0, y1, wall, x0, sy, wall);   // 화면
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s, 3));
      const l = new THREE.LineSegments(g, pjSolid); l.renderOrder = 4; group.add(l);
      const lz = bz1, d = [];                                              // 렌즈 → 화면 네 모서리
      for (const [cx, cy] of [[x0, sy], [x1, sy], [x1, y1], [x0, y1]]) d.push(x, y, lz, cx, cy, wall);
      const gd = new THREE.BufferGeometry(); gd.setAttribute('position', new THREE.Float32BufferAttribute(d, 3));
      const ld = new THREE.LineSegments(gd, pjDash); ld.computeLineDistances(); ld.renderOrder = 4; group.add(ld);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(sw + 1, 0.05), pjFill);   // 벽 단면 (평면도에서 굵은 띠)
      f.rotation.x = -Math.PI / 2; f.position.set(x, 0.004, wall + 0.025); f.renderOrder = 4; group.add(f);
      S.anchors.push({ idx: pjIdx, mod: 0, tip: V(x, sy + sh / 2, wall), top: V(x, y1, wall), hub: V(x, y, z) });
    }

    const cl = x => Math.min(1, Math.max(0, x));      // 단계 사이 카메라는 직선으로: 완급은 app.js의 스프링 하나가 맡는다
    const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    const lerp = (a, b, t) => a + (b - a) * t;
    const tmp = V(0, 0, 0);

    function heights() {     // 각 보기에서 화면 세로에 들어갈 높이(m)
      const asp = innerWidth / innerHeight;
      return { a: Math.max(TW * 1.3 / asp, LH * 2.4), b: asp < 0.8 ? Math.max(4.6 / asp, 5.4) : Math.max(8.4 / asp, 4.2), c: Math.max((QR_SIZE + 1.6) / asp, QR_SIZE + 1.6),
        f: Math.max(4.6, 3.4 / asp), eB: 24,
        s: asp >= 1.2 ? 7.4 / Math.min(0.78, 0.52 * asp) : asp >= 0.8 ? 7.4 / 0.62 : 7.4 / (0.95 * asp),   // statement.js의 D와 맞춤   // 기조문: 구조물 지름 = 화면 높이의 62% (statement.js의 D와 맞춤)
        p: asp >= 1 ? Math.max(10.4 / asp, 4.8) : Math.max(4.8 / asp, 10.2) };   // 1기 끝 영상 벽까지 들어가게   // 평면도: 가로 화면은 구조물을 가로로, 세로 화면은 세로로
    }

    function frame(s) {
      const p = s.p, H = heights();
      // 평면도: 구조물+영상 장치 전체(가운데 z≈0.5m)를 app이 준 상자(px)에 맞춰 크기와 자리를 정한다
      let hp = H.p, pb = s.planBox || null;
      if (pb) { const land = innerWidth >= innerHeight, bw = pb.x1 - pb.x0, bh = pb.y1 - pb.y0;
        const sc = land ? Math.min(bw / PLAN_LEN, bh / PLAN_BRE) : Math.min(bw / PLAN_BRE, bh / PLAN_LEN); hp = innerHeight / Math.max(1, sc); }
      uni.uA.value = Math.min(1, Math.max(0, p)); uni.uB.value = Math.min(1, Math.max(0, p - 3));
      uni.uSel.value = s.sel; uni.uHov.value = s.hov;
      group.rotation.y = s.spin; group.updateMatrixWorld();
      const v1 = Math.max(0, 1 - Math.max(0, Math.abs(p - 2.5) - 0.5) * 2.2);
      floorMat.opacity = 0.08 * v1; floorMajMat.opacity = 0.08 * v1;   // 바닥 모눈도 한 겹 shadowMat.opacity = 0.16 * ss(2.3, 2.9, p) * v1; projMat.opacity = 0.35 * v1;
      const pjOn = s.sel === pjIdx || s.hov === pjIdx, pjK = pjOn ? 1 : s.sel >= 0 ? 0.25 : 0.6;
      pjSolid.opacity = 0.9 * pjK * v1; pjDash.opacity = 0.6 * pjK * v1; pjFill.opacity = 0.75 * pjK * v1;

      const qrT = cl(p - 3);
      const qrHeight = s.qrBox?.size > 0 ? innerHeight * QR_SIZE / s.qrBox.size : H.c;
      let e, ty, h;
      if (p <= 1) { const t = cl(p); e = lerp(0, 90, t); ty = lerp(TY, 0.3, t); h = lerp(H.a, H.s, t); }
      else if (p <= 2) { const t = cl(p - 1); e = lerp(90, H.eB, t); ty = lerp(0.3, 0.8, t); h = lerp(H.s, H.b, t); }
      else if (p <= 3) { const t = cl(p - 2); e = lerp(H.eB, 90, t); ty = lerp(0.8, 0.3, t); h = lerp(H.b, hp, t); }
      else { e = 90; ty = lerp(0.3, 0, qrT); h = lerp(hp, qrHeight, qrT); }
      const wp = p <= 2 ? 0 : p <= 3 ? cl(p - 2) : 1 - qrT;
      const target = V(0, ty, 0);
      const f = 0 * s.focus;
      if (f > 0 && s.sel >= 0) {
        const an = S.anchors[s.sel];
        tmp.copy(an.tip).lerp(an.hub, 0.5).applyMatrix4(group.matrixWorld);
        target.lerp(tmp, f); h = lerp(h, H.f, f);
      }
      // 패널이 열리면 남은 공간에 맞게 축소
      if (s.shiftX) h *= innerWidth / Math.max(240, innerWidth - 2 * s.shiftX);
      if (s.shiftY) h *= innerHeight / Math.max(240, innerHeight - 2 * s.shiftY);
      const er = Math.min(89.9, e) * Math.PI / 180;
      const up = V(0, Math.cos(er), -Math.sin(er));
      const px2w = h / innerHeight;
      target.x -= (s.shiftX || 0) * px2w;
      target.addScaledVector(up, -((s.shiftY || 0) - (s.offY || 0)) * px2w);
      target.x -= (s.offX || 0) * px2w;                       // 기조문: 구조물을 오른쪽 절반으로
      if (pb && wp > 0) {                       // 화면 오른쪽 = +x, 화면 위 = up
        tmp.set(0, 0, PLAN_ZC).applyMatrix4(group.matrixWorld);
        const dxp = (pb.x0 + pb.x1) / 2 - innerWidth / 2, dyp = (pb.y0 + pb.y1) / 2 - innerHeight / 2;
        const tx = tmp.x - dxp * px2w, tz = tmp.z, plan = V(tx, target.y, tz).addScaledVector(up, dyp * px2w);
        target.lerp(plan, wp);
      }
      if (s.qrBox && qrT > 0) {
        target.x -= (s.qrBox.x - innerWidth / 2) * px2w * qrT;
        target.addScaledVector(up, (s.qrBox.y - innerHeight / 2) * px2w * qrT);
      }
      const dist = h / 2 / Math.tan(FOV * Math.PI / 360);
      cam.position.set(target.x, target.y + dist * Math.sin(er), target.z + dist * Math.cos(er));
      cam.up.copy(up); cam.lookAt(target);
      cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      uni.uDist.value = dist;
      pUni.uP.value = Math.min(1, Math.max(0, p)); pUni.uTime.value = performance.now() / 1000;
      // 글자 입자: 로고(0)와 투시도(2). 기조문(1)과 평면도(3)는 가는 먹선
      const sideM = innerWidth / innerHeight >= 1.2;           // 세로 화면은 기조문도 글자 입자
      const fade = sideM ? Math.max(1 - ss(0.55, 0.9, p), ss(1.15, 1.6, p) * (1 - ss(2.15, 2.75, p))) : 1 - ss(2.15, 2.75, p);
      pUni.uFade.value = fade; pLayers.forEach(l => l.visible = fade > 0.001);
      uni.uLineVis.value = sideM ? Math.max(ss(0.6, 0.95, p) * (1 - ss(1.05, 1.45, p)), ss(2.25, 2.8, p)) : ss(2.25, 2.8, p);
      renderer.render(scene, cam);
    }

    function project(i, out) {
      const an = S.anchors[i];
      tmp.copy(an.tip).applyMatrix4(group.matrixWorld);
      const d = tmp.distanceTo(cam.position);
      tmp.project(cam);
      out.x = (tmp.x * 0.5 + 0.5) * innerWidth; out.y = (-tmp.y * 0.5 + 0.5) * innerHeight;
      out.fog = Math.min(1, Math.max(0, (d - uni.uDist.value + 4) / 9));
      tmp.copy(an.hub).applyMatrix4(group.matrixWorld).project(cam);
      out.hx = (tmp.x * 0.5 + 0.5) * innerWidth; out.hy = (-tmp.y * 0.5 + 0.5) * innerHeight;
      return out;
    }

    function spinFor(i, cur) {     // 고른 팔이 옆으로 길게 보이고 살짝 앞을 향하게
      const an = S.anchors[i], d = an.tip.clone().sub(an.hub);
      const th = Math.atan2(d.z, d.x);
      let best = null;
      for (const want of [0.45, Math.PI - 0.45]) {
        let s = th - want; while (s - cur > Math.PI) s -= 2 * Math.PI; while (cur - s > Math.PI) s += 2 * Math.PI;
        if (best === null || Math.abs(s - cur) < Math.abs(best - cur)) best = s;
      }
      return best;
    }

    function density(qrText, qrSize) {
      const H = heights(), dpr = renderer.getPixelRatio();
      const logoPx = LH / H.a * innerHeight * dpr;
      const rows = Math.round(Math.max(36, Math.min(160, logoPx / 3.4)));
      const modulePx = (qrSize || QR_SIZE / H.c * innerHeight) / qrMake(qrText).getModuleCount();
      const L = Math.round(Math.max(2, Math.min(12, modulePx * dpr / 2.6)));
      const wC = Number((modulePx / L * 0.87).toFixed(2));
      const logoW = TW / H.a * innerHeight;                     // 로고 폭(css px)
      const cols = Math.round(Math.max(40, Math.min(130, logoW / 8.5)));
      return { rows, L, wA: 0.75, wC, cols };
    }

    function resize() {
      renderer.setSize(innerWidth, innerHeight, false);
      const dpr = renderer.getPixelRatio();
      uni.uRes.value.set(innerWidth * dpr, innerHeight * dpr); uni.uDpr.value = dpr;
      uni.uFocal.value = innerHeight * dpr / 2 / Math.tan(FOV * Math.PI / 360);
    }
    function setColors(c) { uni.uInk.value.set(c.ink); uni.uPaper.value.set(c.paper); [floorMat, floorMajMat, shadowMat, projMat, pjSolid, pjDash, pjFill].forEach(m => m.color.set(c.ink)); }

    // 글 흐름용: 구조물 위 표본점의 화면 좌표
    const SMP = [];
    for (const q of S.segs) { if (q[9] === 'ply') continue; const L = Math.hypot(q[3] - q[0], q[4] - q[1], q[5] - q[2]), n = Math.max(2, Math.ceil(L / 0.16));
      for (let k = 0; k <= n; k++) { const f = k / n; SMP.push(V(q[0] + (q[3] - q[0]) * f, q[1] + (q[4] - q[1]) * f, q[2] + (q[5] - q[2]) * f)); } }
    const SXY = new Float32Array(SMP.length * 2);
    /* ---------- 도면 축선: A·B·C = 모듈 중심(z 일정), 1·2·3 = 가로 기준선(x 일정) ---------- */
    const AXES = {
      letters: S.hubs.map((h, i) => ({ name: 'ABC'[i], z: h.z })),
      numbers: [-1.2, 0, 1.2].map((x, i) => ({ name: String(i + 1), x })) };   // 가로 화면 평면도에서 위가 1
    function toScreen(x, y, z, out) {
      tmp.set(x, y, z).applyMatrix4(group.matrixWorld).project(cam);
      out.x = (tmp.x * 0.5 + 0.5) * innerWidth; out.y = (-tmp.y * 0.5 + 0.5) * innerHeight; out.z = tmp.z; return out;
    }
    const ray = new THREE.Raycaster(), floorPl = new THREE.Plane(V(0, 1, 0), 0), hit = V(0, 0, 0), inv = new THREE.Matrix4();
    function floorAt(sx, sy) {               // 화면 점 → 구조물 기준 바닥 좌표(m)
      ray.setFromCamera(new THREE.Vector2(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1), cam);
      if (!ray.ray.intersectPlane(floorPl, hit)) return null;
      inv.copy(group.matrixWorld).invert(); const q = hit.clone().applyMatrix4(inv); return { x: q.x, z: q.z };
    }
    function nearest(x, z) {
      let L = AXES.letters[0], N = AXES.numbers[0];
      for (const a of AXES.letters) if (Math.abs(z - a.z) < Math.abs(z - L.z)) L = a;
      for (const a of AXES.numbers) if (Math.abs(x - a.x) < Math.abs(x - N.x)) N = a;
      return { L, N, dz: Math.round((z - L.z) * 1000), dx: Math.round((x - N.x) * 1000) };
    }
    function locate(i) { const an = S.anchors[i]; if (!an) return null; const r = nearest(an.tip.x, an.tip.z); r.code = r.L.name + '-' + r.N.name; return r; }

    function screenSamples() {
      for (let i = 0; i < SMP.length; i++) { tmp.copy(SMP[i]).applyMatrix4(group.matrixWorld).project(cam);
        SXY[i * 2] = (tmp.x * 0.5 + 0.5) * innerWidth; SXY[i * 2 + 1] = (-tmp.y * 0.5 + 0.5) * innerHeight; }
      return SXY;
    }

    return { build, frame, project, spinFor, density, resize, setColors, screenSamples, anchors: S.anchors, axes: AXES, toScreen, floorAt, nearest, locate };
  }

  window.CDEngine = Engine;
})();

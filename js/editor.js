/*!
 * Mehta · Editor de planta
 * --------------------------------------------------------------
 * Desenho do terreno e das edificações existentes, em metros:
 *  - formas: retângulo, quadrado, triângulo, círculo e caneta (desenho livre);
 *  - "Inserir" soma área à camada; "Recortar" remove só a região sobreposta;
 *  - cotas reais de cada lado, metragens atualizadas a cada alteração;
 *  - exporta a planta como imagem + geometria para o planejador.
 */
(function () {
  'use strict';

  const G = window.Geo;
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const fmt = (n, d = 2) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : NaN; };
  const r2 = v => Math.round(v * 100) / 100;
  const GRID = 0.5; // passo de encaixe (m)

  const TYPE_LABEL = { rect: 'Retângulo', square: 'Quadrado', tri: 'Triângulo', circle: 'Círculo', path: 'Desenho livre' };
  const LAYER_LABEL = { terrain: 'Terreno', building: 'Edificação existente' };
  const HINTS = {
    select: 'Clique numa forma para selecionar · arraste para mover · use as alças para redimensionar ou girar · Delete apaga.',
    pan: 'Arraste para mover a vista · use a roda do mouse para aproximar ou afastar.',
    rect: 'Clique e arraste para desenhar um retângulo · segure Shift para um quadrado.',
    square: 'Clique e arraste para desenhar um quadrado.',
    tri: 'Clique e arraste para desenhar um triângulo · arrastar para cima inverte a ponta.',
    circle: 'Clique no centro e arraste para definir o raio do círculo.',
    pen: 'Caneta: mantenha o botão pressionado e contorne a área · a forma é fechada ao soltar.'
  };

  const S = {
    shapes: [], seq: 1, sel: null, tool: 'rect', layer: 'terrain', mode: 'add', tri: 'iso', snap: true,
    view: { x: -10, y: -10, s: 10 }, hist: [], fut: [], geo: G.analyze([]), front: 'bottom', verts: [], shown: false
  };
  let svg, stage, cb = {}, drag = null, spaceDown = false, raf = 0, slow = false, hover = null;
  const L = {};

  /* ------------------------------------------------------------------ utilidades */

  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  const ptsAttr = poly => poly.map(p => p[0].toFixed(3) + ',' + p[1].toFixed(3)).join(' ');
  const selShape = () => S.shapes.find(s => s.id === S.sel) || null;
  const snapshot = () => JSON.stringify(S.shapes);
  const toast = (m, t) => cb.toast && cb.toast(m, t);

  function world(e) {
    const r = svg.getBoundingClientRect();
    return { x: S.view.x + (e.clientX - r.left) / S.view.s, y: S.view.y + (e.clientY - r.top) / S.view.s };
  }

  /* ------------------------------------------------------------------ histórico */

  function pushHistory(before) {
    S.hist.push(before == null ? snapshot() : before);
    if (S.hist.length > 120) S.hist.shift();
    S.fut = [];
  }
  function undo() {
    if (!S.hist.length) return;
    S.fut.push(snapshot());
    S.shapes = JSON.parse(S.hist.pop());
    if (!selShape()) S.sel = null;
    commit();
  }
  function redo() {
    if (!S.fut.length) return;
    S.hist.push(snapshot());
    S.shapes = JSON.parse(S.fut.pop());
    if (!selShape()) S.sel = null;
    commit();
  }

  /* ------------------------------------------------------------------ análise e notificação */

  function analyzeNow() {
    const t0 = performance.now();
    S.geo = G.analyze(S.shapes);
    slow = performance.now() - t0 > 45;
    // vértices para encaixe: cantos das formas e do resultado (ignora curvas)
    const v = [];
    S.shapes.forEach(s => { if (s.type !== 'circle' && s.type !== 'path') G.shapePoly(s).forEach(p => v.push(p)); });
    S.geo.terrain.concat(S.geo.building).forEach(l => { if (l.length <= 40) l.forEach(p => v.push(p)); });
    S.verts = v;
  }

  function commit() {
    analyzeNow();
    render();
    updatePanel();
    if (cb.onChange) cb.onChange(S.geo);
  }

  // alteração contínua (arrastar / redimensionar): recalcula no próximo quadro
  function live() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!slow) analyzeNow();
      render();
      updatePanel(true);
    });
  }

  /* ------------------------------------------------------------------ vista */

  function fit() {
    const g = S.geo, r = svg.getBoundingClientRect();
    let b = g.box;
    if (!b && S.shapes.length) b = G.bboxOf(S.shapes.flatMap(G.shapePoly));
    if (!b) b = [0, 0, 40, 30];
    const w = Math.max(4, b[2] - b[0]), h = Math.max(4, b[3] - b[1]);
    const cw = Math.max(200, r.width), ch = Math.max(200, r.height);
    const s = Math.min((cw - 150) / w, (ch - 140) / h);
    S.view.s = clamp(s, 0.4, 400);
    S.view.x = (b[0] + b[2]) / 2 - cw / 2 / S.view.s + 22 / S.view.s;
    S.view.y = (b[1] + b[3]) / 2 - ch / 2 / S.view.s + 10 / S.view.s;
    render();
  }

  function zoomAt(f, cx, cy) {
    const r = svg.getBoundingClientRect();
    if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const wx = S.view.x + (cx - r.left) / S.view.s, wy = S.view.y + (cy - r.top) / S.view.s;
    S.view.s = clamp(S.view.s * f, 0.4, 400);
    S.view.x = wx - (cx - r.left) / S.view.s;
    S.view.y = wy - (cy - r.top) / S.view.s;
    render();
  }

  /* ------------------------------------------------------------------ desenho (SVG) */

  function render() {
    if (!svg || !S.shown) return;
    const r = svg.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    const s = S.view.s, vw = r.width / s, vh = r.height / s;
    svg.setAttribute('viewBox', `${S.view.x} ${S.view.y} ${vw} ${vh}`);
    const hp = L.hatch;
    hp.setAttribute('width', 7 / s); hp.setAttribute('height', 7 / s);
    hp.firstChild.setAttribute('width', 7 / s); hp.firstChild.setAttribute('height', 7 / s);
    hp.lastChild.setAttribute('d', `M0 0V${7 / s}`); hp.lastChild.setAttribute('stroke-width', 1.5 / s);

    drawGrid(vw, vh);
    drawGeo();
    drawRaw();
    drawDims();
    drawAccess();
    drawSel();
    drawLive();
    $('#edEmpty').hidden = !!S.shapes.length || !!drag;
    $('#edScale').textContent = 'Grade: ' + gridStep().minor.toLocaleString('pt-BR') + ' m';
  }

  function gridStep() {
    const steps = [0.5, 1, 2, 5, 10, 20, 50, 100, 200];
    const minor = steps.find(t => t * S.view.s >= 14) || 200;
    const major = steps.find(t => t >= minor * 5 - 1e-9) || minor * 5;
    return { minor, major };
  }

  function drawGrid(vw, vh) {
    const { minor, major } = gridStep();
    const x0 = Math.floor(S.view.x / minor) * minor, y0 = Math.floor(S.view.y / minor) * minor;
    let dm = '', dM = '';
    for (let x = x0; x <= S.view.x + vw; x += minor) {
      const isM = Math.abs(x / major - Math.round(x / major)) < 1e-6;
      const seg = `M${x} ${S.view.y}V${S.view.y + vh}`;
      if (isM) dM += seg; else dm += seg;
    }
    for (let y = y0; y <= S.view.y + vh; y += minor) {
      const isM = Math.abs(y / major - Math.round(y / major)) < 1e-6;
      const seg = `M${S.view.x} ${y}H${S.view.x + vw}`;
      if (isM) dM += seg; else dm += seg;
    }
    L.gridMinor.setAttribute('d', dm);
    L.gridMajor.setAttribute('d', dM);
    L.axis.setAttribute('d', `M0 ${S.view.y}V${S.view.y + vh}M${S.view.x} 0H${S.view.x + vw}`);
  }

  function drawGeo() {
    const g = S.geo;
    L.terrain.setAttribute('d', G.pathD(g.terrain));
    L.build.setAttribute('d', G.pathD(g.building));
  }

  function drawRaw() {
    const g = L.raw, s = S.view.s;
    g.innerHTML = '';
    const showAll = S.tool === 'select';
    S.shapes.forEach(sh => {
      if (sh.mode !== 'sub' && !showAll) return;
      el('polygon', {
        points: ptsAttr(G.shapePoly(sh)),
        class: `ed-raw ${sh.mode} ${sh.layer}${sh.id === S.sel ? ' on' : ''}`,
        'stroke-dasharray': `${5 / s} ${4 / s}`
      }, g);
    });
  }

  function dimText(parent, e, cls) {
    const s = S.view.s, off = 12 / s;
    let ang = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]) * 180 / Math.PI;
    if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
    const x = e.mx + e.nx * off, y = e.my + e.ny * off;
    const t = el('text', {
      x, y, class: 'ed-dim ' + cls, 'font-size': 11.5 / s, 'stroke-width': 3.2 / s,
      transform: `rotate(${ang.toFixed(2)} ${x} ${y})`
    }, parent);
    t.textContent = fmt(e.len) + ' m';
  }

  function areaLabel(parent, loops, lines, cls) {
    const lp = G.labelPoint(loops);
    const s = S.view.s;
    if (!lp || lp.r * s < 24) return;
    const fs = 11 / s, lh = 14 / s;
    const t = el('text', { x: lp.x, y: lp.y - (lines.length - 1) * lh / 2, class: 'ed-area ' + cls, 'font-size': fs, 'stroke-width': 3.2 / s }, parent);
    lines.forEach((ln, i) => {
      const sp = el('tspan', { x: lp.x, dy: i ? lh : 0, class: i ? 'v' : 'k' }, t);
      sp.textContent = ln;
    });
  }

  function drawDims() {
    const g = L.dims, s = S.view.s, geo = S.geo;
    g.innerHTML = '';
    const minLen = 58 / s;
    G.edgeDims(geo.terrain, minLen).forEach(e => dimText(g, e, 't'));
    G.edgeDims(geo.building, 70 / s).forEach(e => dimText(g, e, 'b'));
    const nT = geo.tParts.length;
    geo.tParts.forEach((pt, i) => {
      const lines = [nT > 1 ? `Terreno ${i + 1}` : 'Terreno', fmt(pt.area) + ' m²'];
      if (nT === 1 && geo.builtM2 > 0.01) lines.push('disponível ' + fmt(geo.availM2) + ' m²');
      areaLabel(g, [pt.outer].concat(pt.holes), lines, 't');
    });
    geo.bParts.forEach(pt => areaLabel(g, [pt.outer].concat(pt.holes), ['Edificação', fmt(pt.area) + ' m²'], 'b'));
  }

  function drawAccess() {
    const g = L.acc, b = S.geo.tBox, s = S.view.s;
    g.innerHTML = '';
    if (!b) return;
    const pos = {
      bottom: [(b[0] + b[2]) / 2, b[3], -90], top: [(b[0] + b[2]) / 2, b[1], 90],
      left: [b[0], (b[1] + b[3]) / 2, 0], right: [b[2], (b[1] + b[3]) / 2, 180]
    }[S.front];
    const off = 26 / s, rad = pos[2] * Math.PI / 180;
    const x = pos[0] - Math.cos(rad) * off, y = pos[1] - Math.sin(rad) * off;
    const gg = el('g', { transform: `translate(${x} ${y}) rotate(${pos[2]}) scale(${1 / s})`, class: 'ed-acc' }, g);
    el('circle', { r: 12 }, gg);
    el('path', { d: 'M-4 -6L7 0L-4 6Z' }, gg);
    const lx = pos[0] - Math.cos(rad) * (off + 22 / s), ly = pos[1] - Math.sin(rad) * (off + 22 / s);
    const t = el('text', { x: lx, y: ly + 3.5 / s, class: 'ed-acc-t', 'font-size': 9.5 / s, 'stroke-width': 3 / s }, g);
    t.textContent = 'ACESSO';
  }

  function drawSel() {
    const g = L.sel, sh = selShape(), s = S.view.s;
    g.innerHTML = '';
    if (!sh || S.tool !== 'select') return;
    const W = (x, y) => G.toWorld(sh, x, y);
    const box = [W(0, 0), W(sh.w, 0), W(sh.w, sh.h), W(0, sh.h)];
    el('polygon', { points: ptsAttr(box), class: 'ed-selbox', 'stroke-dasharray': `${6 / s} ${4 / s}` }, g);
    const lock = sh.type === 'square' || sh.type === 'circle';
    const hs = {
      nw: [0, 0], ne: [sh.w, 0], se: [sh.w, sh.h], sw: [0, sh.h],
      n: [sh.w / 2, 0], e: [sh.w, sh.h / 2], s: [sh.w / 2, sh.h], w: [0, sh.h / 2]
    };
    const top = W(sh.w / 2, 0), rot = W(sh.w / 2, -26 / s);
    el('line', { x1: top[0], y1: top[1], x2: rot[0], y2: rot[1], class: 'ed-rotline' }, g);
    el('circle', { cx: rot[0], cy: rot[1], r: 6 / s, class: 'ed-h rot', 'data-h': 'rot', 'stroke-width': 1.6 / s }, g);
    const z = 9 / s;
    Object.entries(hs).forEach(([k, p]) => {
      if (lock && k.length === 1) return;
      const w = W(p[0], p[1]);
      el('rect', {
        x: w[0] - z / 2, y: w[1] - z / 2, width: z, height: z, rx: 1.5 / s, class: 'ed-h ' + k, 'data-h': k, 'stroke-width': 1.6 / s,
        transform: `rotate(${sh.rot || 0} ${w[0]} ${w[1]})`
      }, g);
    });
  }

  function drawLive() {
    const g = L.live, s = S.view.s;
    g.innerHTML = '';
    if (hover && !drag && S.tool !== 'select' && S.tool !== 'pan' && S.tool !== 'pen') {
      el('circle', { cx: hover.x, cy: hover.y, r: (hover.snapped ? 5 : 3) / s, class: 'ed-snap' + (hover.snapped ? ' v' : '') }, g);
    }
    if (!drag) return;
    let label = null, at = null;
    if (drag.kind === 'draw') {
      if (S.tool === 'pen') {
        el('polyline', { points: drag.pts.map(p => p[0] + ',' + p[1]).join(' '), class: 'ed-live ' + S.mode }, g);
        return;
      }
      const t = tempShape(drag);
      if (!t) return;
      el('polygon', { points: ptsAttr(G.shapePoly(t)), class: 'ed-live ' + S.mode }, g);
      label = t.type === 'circle' ? `Ø ${fmt(t.w)} m · ${fmt(G.shapeArea(t))} m²` : `${fmt(t.w)} × ${fmt(t.h)} m · ${fmt(G.shapeArea(t))} m²`;
      at = drag.p1;
      el('circle', { cx: drag.p1.x, cy: drag.p1.y, r: (drag.p1.snapped ? 5 : 3) / s, class: 'ed-snap' + (drag.p1.snapped ? ' v' : '') }, g);
    } else if (drag.kind === 'resize' || drag.kind === 'rot' || drag.kind === 'move') {
      const sh = selShape();
      if (!sh) return;
      label = drag.kind === 'rot' ? `${fmt(sh.rot || 0, 0)}°` : drag.kind === 'move' ? `x ${fmt(sh.x)} · y ${fmt(sh.y)} m` : (sh.type === 'circle' ? `Ø ${fmt(sh.w)} m` : `${fmt(sh.w)} × ${fmt(sh.h)} m`);
      at = drag.pNow;
    }
    if (label && at) {
      const t = el('text', { x: at.x + 14 / s, y: at.y - 14 / s, class: 'ed-livet', 'font-size': 12 / s, 'stroke-width': 3.5 / s }, g);
      t.textContent = label;
    }
  }

  /* ------------------------------------------------------------------ ferramentas */

  function snapPt(p) {
    const tol = 9 / S.view.s;
    let best = null, bd = tol;
    for (const v of S.verts) {
      const d = Math.hypot(v[0] - p.x, v[1] - p.y);
      if (d < bd) { bd = d; best = v; }
    }
    if (best) return { x: best[0], y: best[1], snapped: true };
    if (S.snap) return { x: Math.round(p.x / GRID) * GRID, y: Math.round(p.y / GRID) * GRID };
    return { x: p.x, y: p.y };
  }

  function tempShape(d) {
    const p0 = d.p0, p1 = d.p1;
    let dx = p1.x - p0.x, dy = p1.y - p0.y;
    let sh;
    const square = S.tool === 'square' || (S.tool === 'rect' && d.shift);
    if (S.tool === 'rect' || S.tool === 'square') {
      if (square) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = (Math.sign(dx) || 1) * m; dy = (Math.sign(dy) || 1) * m; }
      sh = { type: square ? 'square' : 'rect', x: Math.min(p0.x, p0.x + dx), y: Math.min(p0.y, p0.y + dy), w: Math.abs(dx), h: Math.abs(dy) };
    } else if (S.tool === 'tri') {
      sh = { type: 'tri', tri: S.tri, x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y), w: Math.abs(dx), h: Math.abs(dy), flipY: dy < 0, flipX: S.tri === 'right' && dx < 0 };
    } else if (S.tool === 'circle') {
      let r = Math.hypot(dx, dy);
      if (S.snap && !p1.snapped) r = Math.max(GRID, Math.round(r / GRID) * GRID);
      sh = { type: 'circle', x: p0.x - r, y: p0.y - r, w: 2 * r, h: 2 * r };
    }
    if (!sh || sh.w < 0.3 || sh.h < 0.3) return null;
    return Object.assign({ layer: S.layer, mode: S.mode, rot: 0 }, sh);
  }

  function penShape(pts) {
    const simp = G.simplify(pts, 2.2 / S.view.s);
    if (simp.length < 3) return null;
    const b = G.bboxOf(simp), w = b[2] - b[0], h = b[3] - b[1];
    if (w < 0.5 || h < 0.5 || Math.abs(G.signedArea(simp)) < 0.5) return null;
    return {
      type: 'path', layer: S.layer, mode: S.mode, rot: 0, x: b[0], y: b[1], w, h,
      pts: simp.map(p => [r2((p[0] - b[0]) / w * 1e4) / 1e4, r2((p[1] - b[1]) / h * 1e4) / 1e4])
    };
  }

  function addShape(sh, keepTool) {
    pushHistory();
    sh.id = S.seq++;
    S.shapes.push(sh);
    S.sel = sh.id;
    if (!keepTool) setTool('select');
    commit();
  }

  function hitShape(p) {
    const order = S.shapes.filter(s => s.layer === S.layer).concat(S.shapes.filter(s => s.layer !== S.layer));
    for (let i = order.length - 1; i >= 0; i--) {
      const s = order[i];
      if (s.layer !== S.layer) continue;
      if (G.pip(G.shapePoly(s), p.x, p.y)) return s;
    }
    for (let i = S.shapes.length - 1; i >= 0; i--) {
      const s = S.shapes[i];
      if (G.pip(G.shapePoly(s), p.x, p.y)) return s;
    }
    return null;
  }

  function resizeTo(sh, d, p) {
    const s0 = d.s0, h = d.h;
    const lp = G.toLocal(s0, p.x, p.y);
    let x0 = 0, y0 = 0, x1 = s0.w, y1 = s0.h;
    const rot0 = !(s0.rot % 360);
    const sx = v => (S.snap && rot0 ? Math.round((s0.x + v) / GRID) * GRID - s0.x : v);
    const sy = v => (S.snap && rot0 ? Math.round((s0.y + v) / GRID) * GRID - s0.y : v);
    if (h.includes('w')) x0 = sx(lp[0]);
    if (h.includes('e')) x1 = sx(lp[0]);
    if (h.includes('n')) y0 = sy(lp[1]);
    if (h.includes('s')) y1 = sy(lp[1]);
    if (sh.type === 'square' || sh.type === 'circle') {
      const side = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      if (h.includes('w')) x0 = x1 - side; else x1 = x0 + side;
      if (h.includes('n')) y0 = y1 - side; else y1 = y0 + side;
    }
    const nx0 = Math.min(x0, x1), nx1 = Math.max(x0, x1), ny0 = Math.min(y0, y1), ny1 = Math.max(y0, y1);
    const w = Math.max(0.3, nx1 - nx0), hh = Math.max(0.3, ny1 - ny0);
    const c = G.toWorld(s0, (nx0 + nx1) / 2, (ny0 + ny1) / 2);
    sh.w = w; sh.h = hh; sh.x = c[0] - w / 2; sh.y = c[1] - hh / 2;
  }

  function setDims(sh, w, h) {
    const cx = sh.x + sh.w / 2, cy = sh.y + sh.h / 2;
    sh.w = Math.max(0.3, w); sh.h = Math.max(0.3, h);
    sh.x = cx - sh.w / 2; sh.y = cy - sh.h / 2;
  }

  function setTool(t) {
    S.tool = t;
    $$('#edTools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    stage.dataset.tool = t;
    if (cb.onHint) cb.onHint(HINTS[t]);
    render();
  }
  function setLayer(v) {
    S.layer = v;
    $$('#edLayerSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    stage.dataset.layer = v;
    render();
  }
  function setMode(v) {
    S.mode = v;
    $$('#edModeSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    stage.dataset.mode = v;
    if (S.tool === 'select' || S.tool === 'pan') setTool('rect');
    if (v === 'sub') toast('Recortar: desenhe uma forma sobre a área a remover. Só a parte sobreposta é retirada.');
  }

  function select(id) {
    S.sel = id;
    render();
    updatePanel();
  }

  function deleteSel() {
    const sh = selShape();
    if (!sh) return;
    pushHistory();
    S.shapes = S.shapes.filter(s => s !== sh);
    S.sel = null;
    commit();
  }

  /* ------------------------------------------------------------------ eventos do canvas */

  function onDown(e) {
    if (e.button === 2) return;
    const p = world(e);
    svg.setPointerCapture(e.pointerId);
    e.preventDefault();
    const startPan = () => { drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: S.view.x, vy: S.view.y }; stage.classList.add('panning'); };
    if (e.button === 1 || spaceDown || S.tool === 'pan') return startPan();
    if (S.tool === 'select') {
      const hEl = e.target.closest && e.target.closest('[data-h]');
      const sh = selShape();
      if (hEl && sh) { drag = { kind: hEl.dataset.h === 'rot' ? 'rot' : 'resize', h: hEl.dataset.h, s0: Object.assign({}, sh), before: snapshot(), pNow: p }; return; }
      const hit = hitShape(p);
      if (hit) {
        if (hit.layer !== S.layer) setLayer(hit.layer);
        select(hit.id);
        drag = { kind: 'move', p0: p, s0: Object.assign({}, hit), before: snapshot(), moved: false, pNow: p };
        return;
      }
      select(null);
      return startPan();
    }
    const q = S.tool === 'pen' ? p : snapPt(p);
    drag = { kind: 'draw', p0: q, p1: q, pts: [[p.x, p.y]], shift: e.shiftKey };
    render();
  }

  function onMove(e) {
    const p = world(e);
    if (!drag) {
      if (S.tool !== 'select' && S.tool !== 'pan') { hover = snapPt(p); drawLive(); }
      return;
    }
    const s = S.view.s;
    if (drag.kind === 'pan') {
      S.view.x = drag.vx - (e.clientX - drag.sx) / s;
      S.view.y = drag.vy - (e.clientY - drag.sy) / s;
      render();
      return;
    }
    drag.pNow = p;
    const sh = selShape();
    if (drag.kind === 'move' && sh) {
      let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
      if (S.snap) { dx = Math.round(dx / GRID) * GRID; dy = Math.round(dy / GRID) * GRID; }
      if (!drag.moved && Math.hypot(p.x - drag.p0.x, p.y - drag.p0.y) * s < 3) return;
      sh.x = drag.s0.x + dx; sh.y = drag.s0.y + dy;
      drag.moved = true;
      live();
    } else if (drag.kind === 'resize' && sh) {
      resizeTo(sh, drag, p);
      drag.moved = true;
      live();
    } else if (drag.kind === 'rot' && sh) {
      const cx = sh.x + sh.w / 2, cy = sh.y + sh.h / 2;
      let a = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90;
      if (!e.altKey) a = Math.round(a / 15) * 15;
      if (a > 180) a -= 360;
      sh.rot = a;
      drag.moved = true;
      live();
    } else if (drag.kind === 'draw') {
      drag.shift = e.shiftKey;
      if (S.tool === 'pen') {
        const last = drag.pts[drag.pts.length - 1];
        if (Math.hypot(p.x - last[0], p.y - last[1]) * s > 2) drag.pts.push([p.x, p.y]);
      } else drag.p1 = snapPt(p);
      drawLive();
    }
  }

  function onUp() {
    if (!drag) return;
    const d = drag;
    drag = null;
    stage.classList.remove('panning');
    if (d.kind === 'draw') {
      const sh = S.tool === 'pen' ? penShape(d.pts) : tempShape(d);
      if (sh) addShape(sh, true);
      else { render(); if (S.tool !== 'pen' || d.pts.length > 3) toast('Forma muito pequena: arraste um pouco mais.', 'err'); }
      return;
    }
    if ((d.kind === 'move' || d.kind === 'resize' || d.kind === 'rot') && d.moved) {
      pushHistory(d.before);
      commit();
      return;
    }
    render();
  }

  function onKey(e) {
    if (!S.shown) return;
    const tg = e.target;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
    const rect = stage.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
    if (mod) return;
    if (k === ' ' && !spaceDown) { spaceDown = true; stage.classList.add('space'); e.preventDefault(); return; }
    if ((k === 'delete' || k === 'backspace') && S.sel) { e.preventDefault(); deleteSel(); return; }
    if (k === 'escape') { if (drag) { drag = null; render(); } else select(null); return; }
    const tools = { v: 'select', h: 'pan', r: 'rect', q: 'square', t: 'tri', c: 'circle', p: 'pen' };
    if (tools[k]) { setTool(tools[k]); return; }
    if (k === '+' || k === '=') { zoomAt(1.25); return; }
    if (k === '-') { zoomAt(0.8); return; }
    const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (arrows[k] && S.sel) {
      e.preventDefault();
      const sh = selShape(), st = e.shiftKey ? 0.1 : GRID;
      pushHistory();
      sh.x += arrows[k][0] * st; sh.y += arrows[k][1] * st;
      commit();
    }
  }

  function duplicate() {
    const sh = selShape();
    if (!sh) return;
    const c = JSON.parse(JSON.stringify(sh));
    c.x += 1; c.y += 1;
    addShape(c, true);
    setTool('select');
  }

  /* ------------------------------------------------------------------ painel */

  function setVal(id, v, d = 2) {
    const i = document.getElementById(id);
    if (!i || document.activeElement === i) return;
    i.value = isFinite(v) ? r2(v).toFixed(d).replace(/\.?0+$/, '') : '';
  }

  function updatePanel(liveOnly) {
    const g = S.geo;
    // casas decimais adaptadas ao tamanho do número; o valor exato fica no title
    const metric = (id, v) => {
      const e = $(id);
      e.innerHTML = `${fmt(v, v >= 10000 ? 0 : v >= 1000 ? 1 : 2)}<small> m²</small>`;
      e.title = fmt(v) + ' m²';
    };
    metric('#mTerrain', g.terrainM2);
    metric('#mBuilt', g.builtM2);
    metric('#mAvail', g.availM2);
    const sub = [];
    if (g.tBox) sub.push(`Dimensões máximas ${fmt(g.tBox[2] - g.tBox[0])} × ${fmt(g.tBox[3] - g.tBox[1])} m`, `perímetro ${fmt(g.perimeter)} m`);
    if (g.bParts.length) sub.push(`${g.bParts.length} edificaç${g.bParts.length > 1 ? 'ões' : 'ão'}`);
    if (g.buildingM2 - g.builtM2 > 0.05) sub.push(`${fmt(g.buildingM2 - g.builtM2)} m² de edificação fora do terreno (não contam)`);
    $('#mSub').textContent = sub.length ? sub.join(' · ') : 'Desenhe o terreno para ver as metragens.';
    $('#undoBtn').disabled = !S.hist.length;
    $('#redoBtn').disabled = !S.fut.length;
    updateDecl();

    const sh = selShape(), box = $('#shapeProps');
    box.hidden = !sh;
    if (!sh) return;
    $('#spBadge').innerHTML = `<i class="lsw ${sh.layer === 'building' ? 'b' : 't'}"></i>${TYPE_LABEL[sh.type]} · ${LAYER_LABEL[sh.layer]}${sh.mode === 'sub' ? ' · <b class="cut">recorte</b>' : ''}`;
    const one = sh.type === 'square' || sh.type === 'circle';
    $('#spWLbl').textContent = sh.type === 'circle' ? 'Diâmetro' : sh.type === 'square' ? 'Lado' : sh.type === 'tri' ? 'Base' : 'Largura';
    $('#spHLbl').textContent = sh.type === 'tri' ? 'Altura' : 'Profundidade';
    $('#spHWrap').hidden = one;
    setVal('spW', sh.w); setVal('spH', sh.h);
    setVal('spA', G.shapeArea(sh)); setVal('spR', sh.rot || 0, 1);
    setVal('spX', sh.x); setVal('spY', sh.y);
    $('#spTriRow').hidden = sh.type !== 'tri';
    $$('#spTri button').forEach(b => b.classList.toggle('on', b.dataset.v === (sh.tri || 'iso')));
    $$('#spLayer button').forEach(b => b.classList.toggle('on', b.dataset.v === sh.layer));
    $$('#spMode button').forEach(b => b.classList.toggle('on', b.dataset.v === sh.mode));
    if (liveOnly) return;
  }

  function updateDecl() {
    const v = num($('#declArea').value), g = S.geo, h = $('#declHint'), b = $('#fitArea');
    if (!(v > 0) || !g.terrainM2) {
      h.textContent = 'Informe a metragem da matrícula ou escritura para conferir o desenho.';
      h.className = 'hint';
      b.disabled = true;
      return;
    }
    const diff = (g.terrainM2 - v) / v;
    if (Math.abs(diff) < 0.005) {
      h.textContent = 'O desenho confere com a área informada.';
      h.className = 'hint ok';
      b.disabled = true;
    } else {
      h.textContent = `O desenho tem ${fmt(g.terrainM2)} m² (${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff) * 100, 1)}% da área informada). Use “Ajustar desenho” para redimensionar proporcionalmente.`;
      h.className = 'hint warn';
      b.disabled = false;
    }
  }

  function bindPanel() {
    const editProp = (id, fn) => {
      const i = document.getElementById(id);
      i.addEventListener('change', () => {
        const sh = selShape(), v = num(i.value);
        if (!sh || !isFinite(v)) return updatePanel();
        const before = snapshot();
        fn(sh, v);
        pushHistory(before);
        commit();
      });
      i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); });
    };
    editProp('spW', (sh, v) => { v = Math.max(0.3, v); setDims(sh, v, sh.type === 'square' || sh.type === 'circle' ? v : sh.h); });
    editProp('spH', (sh, v) => setDims(sh, sh.w, Math.max(0.3, v)));
    editProp('spA', (sh, v) => { if (v > 0) { const f = Math.sqrt(v / G.shapeArea(sh)); setDims(sh, sh.w * f, sh.h * f); } });
    editProp('spR', (sh, v) => { sh.rot = ((v + 180) % 360 + 360) % 360 - 180; });
    editProp('spX', (sh, v) => { sh.x = v; });
    editProp('spY', (sh, v) => { sh.y = v; });

    const segEdit = (id, fn) => $(id).addEventListener('click', e => {
      const b = e.target.closest('button'), sh = selShape();
      if (!b || !sh) return;
      pushHistory();
      fn(sh, b.dataset.v);
      commit();
    });
    segEdit('#spTri', (sh, v) => { sh.tri = v; S.tri = v; });
    segEdit('#spLayer', (sh, v) => { sh.layer = v; setLayer(v); });
    segEdit('#spMode', (sh, v) => { sh.mode = v; });
    $('#spFlipX').addEventListener('click', () => { const sh = selShape(); if (!sh) return; pushHistory(); sh.flipX = !sh.flipX; commit(); });
    $('#spFlipY').addEventListener('click', () => { const sh = selShape(); if (!sh) return; pushHistory(); sh.flipY = !sh.flipY; commit(); });
    $('#spDup').addEventListener('click', duplicate);
    $('#spDel').addEventListener('click', deleteSel);

    // começar pelas medidas
    $('#qtBtn').addEventListener('click', () => {
      const w = num($('#qtW').value), d = num($('#qtD').value);
      if (!(w >= 1 && d >= 1)) return toast('Informe frente e fundo do terreno em metros.', 'err');
      const hadTerrain = S.shapes.some(s => s.layer === 'terrain');
      pushHistory();
      S.shapes = S.shapes.filter(s => s.layer !== 'terrain');
      const sh = { id: S.seq++, type: 'rect', layer: 'terrain', mode: 'add', rot: 0, x: 0, y: 0, w, h: d };
      S.shapes.unshift(sh);
      S.sel = sh.id;
      setLayer('terrain');
      setTool('select');
      commit();
      fit();
      if (hadTerrain) toast('Terreno substituído. Use Desfazer (Ctrl+Z) para voltar ao desenho anterior.');
    });
    $('#qbBtn').addEventListener('click', () => {
      const w = num($('#qbW').value), d = num($('#qbD').value);
      if (!(w >= 0.5 && d >= 0.5)) return toast('Informe as medidas da edificação em metros.', 'err');
      const tb = S.geo.tBox;
      const x = tb ? tb[0] + Math.min(2, Math.max(0, (tb[2] - tb[0] - w) / 2)) : 0;
      const y = tb ? tb[1] + Math.min(2, Math.max(0, (tb[3] - tb[1] - d) / 2)) : 0;
      setLayer('building');
      addShape({ type: 'rect', layer: 'building', mode: 'add', rot: 0, x, y, w, h: d });
      toast('Edificação adicionada. Arraste para posicionar ou ajuste a posição no painel.');
    });

    $('#declArea').addEventListener('input', updateDecl);
    $('#fitArea').addEventListener('click', () => {
      const v = num($('#declArea').value), g = S.geo;
      if (!(v > 0) || !g.terrainM2) return;
      const f = Math.sqrt(v / g.terrainM2), ox = g.tBox[0], oy = g.tBox[1];
      pushHistory();
      S.shapes.forEach(sh => {
        const cx = ox + (sh.x + sh.w / 2 - ox) * f, cy = oy + (sh.y + sh.h / 2 - oy) * f;
        sh.w *= f; sh.h *= f; sh.x = cx - sh.w / 2; sh.y = cy - sh.h / 2;
      });
      commit();
      fit();
      toast('Desenho ajustado à metragem informada.', 'ok');
    });

    // barra do canvas
    $('#edTools').addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
    $('#edLayerSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setLayer(b.dataset.v); });
    $('#edModeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.v); });
    $('#edZoomIn').addEventListener('click', () => zoomAt(1.3));
    $('#edZoomOut').addEventListener('click', () => zoomAt(1 / 1.3));
    $('#edFit').addEventListener('click', fit);
    $('#undoBtn').addEventListener('click', undo);
    $('#redoBtn').addEventListener('click', redo);
    $('#snapBtn').addEventListener('click', () => {
      S.snap = !S.snap;
      $('#snapBtn').classList.toggle('on', S.snap);
      toast(S.snap ? 'Encaixe na grade de 0,5 m ativado.' : 'Encaixe na grade desativado (os vértices continuam magnéticos).');
    });
    $('#clearBtn').addEventListener('click', () => {
      if (!S.shapes.length) return;
      pushHistory();
      S.shapes = []; S.sel = null;
      commit();
      toast('Desenho apagado. Use Desfazer (Ctrl+Z) para recuperar.');
    });
  }

  /* ------------------------------------------------------------------ imagem para as próximas etapas */

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  /**
   * Desenha a planta numa imagem (para análise, proposta e PNG).
   * Retorna { canvas, frame: { ox, oy, wM, hM, ppm } } — frame em metros.
   */
  function exportPlan() {
    const geo = S.geo, b = geo.box;
    if (!b || !geo.terrainM2) return null;
    const w0 = b[2] - b[0], h0 = b[3] - b[1], big = Math.max(w0, h0);
    const pad = Math.max(4, big * 0.1);
    const ox = b[0] - pad, oy = b[1] - pad, wM = w0 + 2 * pad, hM = h0 + 2 * pad + Math.max(4, big * 0.07);
    const ppm = clamp(1800 / Math.max(wM, hM), 3, 90);
    const W = Math.round(wM * ppm), H = Math.round(hM * ppm);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const u = Math.max(W, H) / 1000;
    const X = x => (x - ox) * ppm, Y = y => (y - oy) * ppm;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);

    // grade de referência
    const step = [1, 2, 5, 10, 20, 50].find(t => t * ppm >= 22) || 50;
    g.strokeStyle = '#F1F0F7'; g.lineWidth = Math.max(1, u * .8);
    g.beginPath();
    for (let x = Math.ceil(ox / step) * step; x <= ox + wM; x += step) { g.moveTo(X(x), 0); g.lineTo(X(x), H); }
    for (let y = Math.ceil(oy / step) * step; y <= oy + hM; y += step) { g.moveTo(0, Y(y)); g.lineTo(W, Y(y)); }
    g.stroke();

    const pathOf = loops => {
      const p = new Path2D();
      loops.forEach(l => { p.moveTo(X(l[0][0]), Y(l[0][1])); for (let i = 1; i < l.length; i++) p.lineTo(X(l[i][0]), Y(l[i][1])); p.closePath(); });
      return p;
    };
    const pT = pathOf(geo.terrain), pB = pathOf(geo.building);
    g.fillStyle = '#FFF5EC'; g.fill(pT, 'evenodd');
    // edificações: hachura
    if (geo.building.length) {
      g.save();
      g.clip(pB, 'evenodd');
      g.fillStyle = '#E8ECEF'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#9DA9B1'; g.lineWidth = Math.max(1, u * 1.1);
      g.beginPath();
      for (let t = -H; t < W + H; t += 9 * u) { g.moveTo(t, 0); g.lineTo(t - H, H); }
      g.stroke();
      g.restore();
      g.strokeStyle = '#516672'; g.lineWidth = 2.4 * u; g.lineJoin = 'round';
      g.stroke(pB);
    }
    g.strokeStyle = '#2B2F33'; g.lineWidth = 3.2 * u; g.lineJoin = 'round';
    g.stroke(pT);

    const label = (txt, x, y, ang, color, size) => {
      g.save();
      g.translate(x, y); g.rotate(ang);
      g.font = `800 ${size}px Mulish, Arial, sans-serif`;
      const tw = g.measureText(txt).width + size * .9, th = size * 1.55;
      roundRect(g, -tw / 2, -th / 2, tw, th, th / 2);
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fill();
      g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(txt, 0, size * .04);
      g.restore();
    };
    const dims = (loops, minPx, color, size) => G.edgeDims(loops, minPx / ppm).forEach(e => {
      let ang = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]);
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang <= -Math.PI / 2) ang += Math.PI;
      const off = size * 1.15;
      label(fmt(e.len) + ' m', X(e.mx) + e.nx * off, Y(e.my) + e.ny * off, ang, color, size);
    });
    dims(geo.terrain, 70 * u, '#3D4E58', 13 * u);
    dims(geo.building, 90 * u, '#516672', 11 * u);

    geo.bParts.forEach(pt => {
      const lp = G.labelPoint([pt.outer].concat(pt.holes));
      if (!lp || lp.r * ppm < 34 * u) return;
      const fs = 11.5 * u;
      g.font = `800 ${fs}px Mulish, Arial, sans-serif`;
      const t1 = 'EDIFICAÇÃO EXISTENTE', t2 = fmt(pt.area) + ' m²';
      const tw = Math.max(g.measureText(t1).width, g.measureText(t2).width) + fs * 1.4, th = fs * 3.3;
      const x = X(lp.x), y = Y(lp.y);
      roundRect(g, x - tw / 2, y - th / 2, tw, th, fs * .5);
      g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#516672'; g.lineWidth = 1.2 * u; g.stroke();
      g.fillStyle = '#3D4E58'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t1, x, y - fs * .62);
      g.font = `700 ${fs}px Mulish, Arial, sans-serif`;
      g.fillText(t2, x, y + fs * .72);
    });

    // carimbo no canto inferior direito (o canto esquerdo fica livre para a escala gráfica)
    const fs = 15 * u, by = H - fs * 2.6, bx = W - fs * 1.4;
    g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#2B2F33'; g.font = `900 ${fs * 1.1}px Mulish, Arial, sans-serif`;
    g.fillText('PLANTA DO TERRENO', bx, by);
    g.fillStyle = '#6B7076'; g.font = `600 ${fs * .85}px Mulish, Arial, sans-serif`;
    const info = [`Terreno ${fmt(geo.terrainM2)} m²`];
    if (geo.builtM2 > 0.01) info.push(`edificada ${fmt(geo.builtM2)} m²`, `disponível ${fmt(geo.availM2)} m²`);
    info.push('medidas em metros');
    g.fillText(info.join(' · '), bx, by + fs * 1.35);
    return { canvas: c, frame: { ox, oy, wM, hM, ppm } };
  }

  /* ------------------------------------------------------------------ API */

  function init(o) {
    cb = o;
    stage = o.stage;
    svg = el('svg', { id: 'editor', hidden: '', role: 'application', 'aria-label': 'Editor da planta do terreno' });
    stage.insertBefore(svg, stage.firstChild);
    const defs = el('defs', null, svg);
    L.hatch = el('pattern', { id: 'edHatch', patternUnits: 'userSpaceOnUse', width: 1, height: 1, patternTransform: 'rotate(45)' }, defs);
    el('rect', { width: 1, height: 1, fill: 'rgba(81,102,114,.2)' }, L.hatch);
    el('path', { d: 'M0 0V1', stroke: '#516672', 'stroke-width': .1, opacity: .55 }, L.hatch);
    L.gridMinor = el('path', { class: 'ed-grid' }, svg);
    L.gridMajor = el('path', { class: 'ed-grid M' }, svg);
    L.axis = el('path', { class: 'ed-axis' }, svg);
    L.terrain = el('path', { class: 'ed-t', 'fill-rule': 'evenodd' }, svg);
    L.build = el('path', { class: 'ed-b', 'fill-rule': 'evenodd' }, svg);
    L.raw = el('g', null, svg);
    L.dims = el('g', null, svg);
    L.acc = el('g', null, svg);
    L.sel = el('g', null, svg);
    L.live = el('g', null, svg);

    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', onUp);
    svg.addEventListener('pointerleave', () => { if (!drag && hover) { hover = null; drawLive(); } });
    svg.addEventListener('dblclick', e => {
      if (S.tool !== 'select') return;
      const hit = hitShape(world(e));
      if (hit) { select(hit.id); const i = $('#spW'); if (i) i.focus(); }
    });
    svg.addEventListener('wheel', e => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY);
    }, { passive: false });
    svg.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', e => { if (e.key === ' ') { spaceDown = false; stage.classList.remove('space'); } });
    if ('ResizeObserver' in window) new ResizeObserver(() => render()).observe(stage);

    bindPanel();
    setTool('rect');
    setLayer('terrain');
    updatePanel();
  }

  function show(on) {
    const was = S.shown;
    S.shown = !!on;
    svg.toggleAttribute('hidden', !on);
    $('#edUI').hidden = !on;
    if (on) {
      if (!was) requestAnimationFrame(() => { if (S.shapes.length) render(); else fit(); });
      if (cb.onHint) cb.onHint(HINTS[S.tool]);
    }
  }

  function load(shapes) {
    pushHistory();
    S.shapes = shapes.map(s => Object.assign({ rot: 0, mode: 'add', layer: 'terrain' }, s, { id: S.seq++ }));
    S.sel = null;
    setTool('select');
    commit();
    fit();
  }

  window.PlanEditor = {
    init, show, fit, load, exportPlan,
    geo: () => S.geo,
    shapes: () => S.shapes,
    setFront: v => { S.front = v; render(); }
  };
})();

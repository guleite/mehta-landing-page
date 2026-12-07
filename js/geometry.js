/*!
 * Mehta · Geometria da planta desenhada
 * --------------------------------------------------------------
 * Coordenadas em metros (x para a direita, y para baixo, como no SVG).
 *  - cada forma (retângulo, quadrado, triângulo, círculo, desenho livre) vira um polígono;
 *  - as formas formam uma pilha ordenada por camada: "inserir" soma área, "recortar" subtrai
 *    somente a região sobreposta, sem apagar o restante do desenho;
 *  - region() calcula o contorno exato do resultado (arranjo planar: cruza todas as arestas,
 *    divide-as nas interseções e mantém apenas as que separam "dentro" de "fora").
 */
(function (root) {
  'use strict';

  const CIRCLE_SEG = 96;
  const EPT = 1e-9;      // tolerância paramétrica
  const KEY = 1e5;       // arredondamento das chaves de vértice (10 µm)

  /* ------------------------------------------------------------------ formas */

  function localPts(s) {
    const w = s.w, h = s.h;
    let p;
    if (s.type === 'tri') {
      p = s.tri === 'right' ? [[0, 0], [0, h], [w, h]] : [[0, h], [w / 2, 0], [w, h]];
    } else if (s.type === 'circle') {
      p = [];
      for (let i = 0; i < CIRCLE_SEG; i++) {
        const a = i / CIRCLE_SEG * Math.PI * 2;
        p.push([w / 2 + w / 2 * Math.cos(a), h / 2 + h / 2 * Math.sin(a)]);
      }
    } else if (s.type === 'path') {
      p = s.pts.map(q => [q[0] * w, q[1] * h]);
    } else {
      p = [[0, 0], [w, 0], [w, h], [0, h]];
    }
    if (s.flipX) p = p.map(q => [w - q[0], q[1]]);
    if (s.flipY) p = p.map(q => [q[0], h - q[1]]);
    return p;
  }

  // local (0..w, 0..h) -> mundo, com rotação em torno do centro (igual a rotate() do SVG)
  function toWorld(s, x, y) {
    const a = (s.rot || 0) * Math.PI / 180, c = Math.cos(a), si = Math.sin(a);
    const dx = x - s.w / 2, dy = y - s.h / 2;
    return [s.x + s.w / 2 + dx * c - dy * si, s.y + s.h / 2 + dx * si + dy * c];
  }
  function toLocal(s, x, y) {
    const a = -(s.rot || 0) * Math.PI / 180, c = Math.cos(a), si = Math.sin(a);
    const dx = x - (s.x + s.w / 2), dy = y - (s.y + s.h / 2);
    return [s.w / 2 + dx * c - dy * si, s.h / 2 + dx * si + dy * c];
  }

  function shapePoly(s) { return localPts(s).map(q => toWorld(s, q[0], q[1])); }

  // área da forma isolada (m²)
  function shapeArea(s) {
    if (s.type === 'circle') return Math.PI * s.w * s.h / 4;
    return Math.abs(signedArea(localPts(s)));
  }

  function bboxOf(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) {
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    }
    return [x0, y0, x1, y1];
  }

  function prep(s) {
    const poly = shapePoly(s);
    return { s, poly, bb: bboxOf(poly), add: s.mode !== 'sub' };
  }

  function pip(poly, x, y) {
    let ins = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  }

  // pilha de uma camada: cada forma posterior sobrescreve a anterior onde se sobrepõe
  function evalStack(list, x, y) {
    let v = false;
    for (const p of list) {
      if (x < p.bb[0] || x > p.bb[2] || y < p.bb[1] || y > p.bb[3]) continue;
      if (pip(p.poly, x, y)) v = p.add;
    }
    return v;
  }

  /* ------------------------------------------------------------------ operação booleana */

  const key = p => Math.round(p[0] * KEY) + ',' + Math.round(p[1] * KEY);

  function intersect(P, Q) {
    const rx = P.b[0] - P.a[0], ry = P.b[1] - P.a[1];
    const sx = Q.b[0] - Q.a[0], sy = Q.b[1] - Q.a[1];
    const qx = Q.a[0] - P.a[0], qy = Q.a[1] - P.a[1];
    const den = rx * sy - ry * sx;
    const lr = P.len, ls = Q.len;
    if (Math.abs(den) <= 1e-9 * lr * ls) {
      // paralelas: só interessa se forem colineares (sobreposição de arestas)
      if (Math.abs(qx * ry - qy * rx) / lr > 1e-6) return;
      const rr = lr * lr, ss = ls * ls;
      const t0 = (qx * rx + qy * ry) / rr, t1 = ((Q.b[0] - P.a[0]) * rx + (Q.b[1] - P.a[1]) * ry) / rr;
      if (t0 > EPT && t0 < 1 - EPT) P.cuts.push({ t: t0, p: Q.a });
      if (t1 > EPT && t1 < 1 - EPT) P.cuts.push({ t: t1, p: Q.b });
      const u0 = (-qx * sx - qy * sy) / ss, u1 = ((P.b[0] - Q.a[0]) * sx + (P.b[1] - Q.a[1]) * sy) / ss;
      if (u0 > EPT && u0 < 1 - EPT) Q.cuts.push({ t: u0, p: P.a });
      if (u1 > EPT && u1 < 1 - EPT) Q.cuts.push({ t: u1, p: P.b });
      return;
    }
    const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
    if (t < -EPT || t > 1 + EPT || u < -EPT || u > 1 + EPT) return;
    // um único ponto compartilhado pelas duas arestas (evita frestas numéricas)
    let p;
    if (t <= EPT) p = P.a; else if (t >= 1 - EPT) p = P.b;
    else if (u <= EPT) p = Q.a; else if (u >= 1 - EPT) p = Q.b;
    else p = [P.a[0] + t * rx, P.a[1] + t * ry];
    if (t > EPT && t < 1 - EPT) P.cuts.push({ t, p });
    if (u > EPT && u < 1 - EPT) Q.cuts.push({ t: u, p });
  }

  /**
   * Contorno exato da região onde pred(x, y) é verdadeiro.
   * preps: formas preparadas cujas arestas podem formar o contorno.
   * Retorna laços (listas de pontos) com orientação coerente: externos e furos com sinais opostos.
   */
  function region(preps, pred) {
    const segs = [];
    for (const pr of preps) {
      const p = pr.poly;
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1e-9) continue;
        segs.push({
          a, b, len, cuts: [],
          x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1])
        });
      }
    }
    const n = segs.length, E = 1e-7;
    for (let i = 0; i < n; i++) {
      const P = segs[i];
      for (let j = i + 1; j < n; j++) {
        const Q = segs[j];
        if (Q.x0 > P.x1 + E || Q.x1 < P.x0 - E || Q.y0 > P.y1 + E || Q.y1 < P.y0 - E) continue;
        intersect(P, Q);
      }
    }

    // divide as arestas e elimina duplicadas (arestas sobrepostas de formas diferentes)
    const seen = new Set(), pieces = [];
    for (const s of segs) {
      s.cuts.sort((m, q) => m.t - q.t);
      const pts = [s.a];
      for (const c of s.cuts) pts.push(c.p);
      pts.push(s.b);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], ka = key(a), kb = key(b);
        if (ka === kb) continue;
        const k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
        if (seen.has(k)) continue;
        seen.add(k);
        pieces.push([a, b]);
      }
    }

    // mantém as arestas de fronteira, orientadas com a região à esquerda
    const edges = [];
    for (const [a, b] of pieces) {
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      const nx = -dy / len, ny = dx / len, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const e = Math.min(1e-4, len * 1e-3);
      const L = pred(mx + nx * e, my + ny * e), R = pred(mx - nx * e, my - ny * e);
      if (L === R) continue;
      edges.push(L ? { a, b } : { a: b, b: a });
    }

    // encadeia as arestas em laços fechados
    const from = new Map();
    for (const e of edges) {
      const k = key(e.a);
      if (!from.has(k)) from.set(k, []);
      from.get(k).push(e);
    }
    const loops = [];
    for (const e0 of edges) {
      if (e0.used) continue;
      const loop = [];
      let e = e0, guard = 0;
      while (e && !e.used && guard++ < 200000) {
        e.used = true;
        loop.push(e.a);
        const nx = from.get(key(e.b));
        e = nx ? nx.find(q => !q.used) : null;
      }
      const l = cleanLoop(loop);
      if (l.length >= 3 && Math.abs(signedArea(l)) > 1e-6) loops.push(l);
    }
    return loops;
  }

  // remove vértices colineares (sobras das divisões de arestas)
  function cleanLoop(loop) {
    let p = loop.slice(), changed = true;
    while (changed && p.length > 3) {
      changed = false;
      for (let i = 0; i < p.length && p.length > 3; i++) {
        const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
        const abx = b[0] - a[0], aby = b[1] - a[1], bcx = c[0] - b[0], bcy = c[1] - b[1];
        const lac = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
        const dist = Math.abs(abx * bcy - aby * bcx) / lac;
        if (dist < 1e-6 && abx * bcx + aby * bcy > 0) { p.splice(i, 1); i--; changed = true; }
      }
    }
    return p;
  }

  function signedArea(p) {
    let a = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
    return a / 2;
  }

  function loopsArea(loops) {
    let a = 0;
    for (const l of loops) a += signedArea(l);
    return Math.abs(a);
  }

  function perimeter(loops) {
    let s = 0;
    for (const l of loops) for (let i = 0; i < l.length; i++) {
      const a = l[i], b = l[(i + 1) % l.length];
      s += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return s;
  }

  // separa os laços em partes (externo + furos internos), cada uma com sua área
  function parts(loops) {
    if (!loops.length) return [];
    let ref = loops[0];
    for (const l of loops) if (Math.abs(signedArea(l)) > Math.abs(signedArea(ref))) ref = l;
    const sgn = Math.sign(signedArea(ref));
    const outers = [], holes = [];
    loops.forEach(l => (Math.sign(signedArea(l)) === sgn ? outers : holes).push(l));
    const ps = outers.map(o => ({ outer: o, holes: [], bb: bboxOf(o) }));
    for (const h of holes) {
      const q = h[0];
      let best = null;
      for (const pt of ps) if (pip(pt.outer, q[0] + 1e-7, q[1] + 1e-7) || pip(pt.outer, q[0], q[1])) {
        if (!best || Math.abs(signedArea(pt.outer)) < Math.abs(signedArea(best.outer))) best = pt;
      }
      (best || ps[0]).holes.push(h);
    }
    ps.forEach(pt => { pt.area = Math.abs(signedArea(pt.outer)) - pt.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0); });
    return ps.sort((a, b) => b.area - a.area);
  }

  // ponto interno bem afastado das bordas, para posicionar rótulos
  function labelPoint(loops) {
    const all = loops.flat();
    if (!all.length) return null;
    const bb = bboxOf(all);
    const inside = (x, y) => { let c = false; for (const l of loops) if (pip(l, x, y)) c = !c; return c; };
    const dist = (x, y) => {
      let d = Infinity;
      for (const l of loops) for (let i = 0; i < l.length; i++) {
        const a = l[i], b = l[(i + 1) % l.length];
        d = Math.min(d, segDist(x, y, a, b));
      }
      return d;
    };
    let best = null, bd = -1;
    const scan = (x0, y0, x1, y1, N) => {
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
        const x = x0 + (x1 - x0) * i / N, y = y0 + (y1 - y0) * j / N;
        if (!inside(x, y)) continue;
        const d = dist(x, y);
        if (d > bd) { bd = d; best = [x, y]; }
      }
    };
    scan(bb[0], bb[1], bb[2], bb[3], 18);
    if (best) {
      const sx = (bb[2] - bb[0]) / 18, sy = (bb[3] - bb[1]) / 18;
      scan(best[0] - sx, best[1] - sy, best[0] + sx, best[1] + sy, 8);
    }
    return best ? { x: best[0], y: best[1], r: bd } : null;
  }

  function segDist(x, y, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    let t = l2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
  }

  // simplificação de traço livre (Douglas-Peucker)
  function simplify(pts, tol) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [i0, i1] = stack.pop();
      let md = 0, mi = -1;
      for (let i = i0 + 1; i < i1; i++) {
        const d = segDist(pts[i][0], pts[i][1], pts[i0], pts[i1]);
        if (d > md) { md = d; mi = i; }
      }
      if (md > tol && mi > 0) { keep[mi] = 1; stack.push([i0, mi], [mi, i1]); }
    }
    return pts.filter((_, i) => keep[i]);
  }

  /* ------------------------------------------------------------------ análise completa */

  /**
   * Calcula terreno, edificações e área disponível a partir da lista de formas.
   * Edificações fora do terreno aparecem no desenho, mas só contam a parte sobre o terreno.
   */
  function analyze(shapes) {
    const T = shapes.filter(s => s.layer !== 'building').map(prep);
    const B = shapes.filter(s => s.layer === 'building').map(prep);
    const inT = (x, y) => evalStack(T, x, y), inB = (x, y) => evalStack(B, x, y);
    const terrain = region(T, inT);
    const building = region(B, inB);
    const both = T.concat(B);
    const builtIn = B.length && terrain.length ? region(both, (x, y) => inT(x, y) && inB(x, y)) : [];
    const avail = B.length ? region(both, (x, y) => inT(x, y) && !inB(x, y)) : terrain;
    const tA = loopsArea(terrain);
    const all = terrain.flat().concat(building.flat());
    return {
      terrain, building, builtIn, avail,
      terrainM2: tA,
      buildingM2: loopsArea(building),
      builtM2: loopsArea(builtIn),
      availM2: loopsArea(avail),
      perimeter: perimeter(terrain),
      tParts: parts(terrain),
      bParts: parts(building),
      tBox: terrain.length ? bboxOf(terrain.flat()) : null,
      box: all.length ? bboxOf(all) : null
    };
  }

  // arestas para cotas: comprimento real de cada lado (laços já sem vértices colineares)
  function edgeDims(loops, minLen) {
    const out = [];
    for (const l of loops) {
      const sgn = Math.sign(signedArea(l));
      for (let i = 0; i < l.length; i++) {
        const a = l[i], b = l[(i + 1) % l.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < minLen) continue;
        // normal apontando para fora da região
        const nx = (b[1] - a[1]) / len * sgn, ny = -(b[0] - a[0]) / len * sgn;
        out.push({ a, b, len, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, nx, ny });
      }
    }
    return out;
  }

  function pathD(loops, f) {
    f = f || (v => +v.toFixed(3));
    return loops.map(l => 'M' + l.map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z').join('');
  }

  // rasteriza laços numa grade (1 = célula dentro); x = (mx - ox) / cm
  function rasterize(loops, gw, gh, ox, oy, cm) {
    const cv = document.createElement('canvas');
    cv.width = gw; cv.height = gh;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const out = new Uint8Array(gw * gh);
    if (!loops.length) return out;
    g.setTransform(1 / cm, 0, 0, 1 / cm, -ox / cm, -oy / cm);
    g.beginPath();
    for (const l of loops) { g.moveTo(l[0][0], l[0][1]); for (let i = 1; i < l.length; i++) g.lineTo(l[i][0], l[i][1]); g.closePath(); }
    g.fillStyle = '#000';
    g.fill('evenodd');
    const d = g.getImageData(0, 0, gw, gh).data;
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] >= 128 ? 1 : 0;
    return out;
  }

  root.Geo = {
    localPts, shapePoly, shapeArea, toWorld, toLocal, bboxOf, prep, pip, evalStack,
    region, signedArea, loopsArea, perimeter, parts, labelPoint, simplify, analyze, edgeDims, pathD, rasterize, segDist
  };
})(window);

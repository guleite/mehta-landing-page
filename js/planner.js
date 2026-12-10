/*!
 * Mehta · Motor de análise de planta e distribuição de containers
 * --------------------------------------------------------------
 * Roda 100% no navegador:
 *  1. lê a imagem da planta e separa "tinta" (linhas, textos, hachuras) do fundo,
 *     ou recebe a planta desenhada pelo usuário (terreno e edificações em metros);
 *  2. identifica regiões livres fechadas (terrenos / lotes) e obstáculos;
 *  3. dimensiona a estrutura (sanitários, vestiários, refeitório…) pela quantidade de
 *     pessoas e pela finalidade, escolhendo o tamanho de cada módulo;
 *  4. distribui os containers conforme a finalidade (perimetral, fileiras, blocos…).
 */
(function (root) {
  'use strict';

  const CAT = root.MehtaCatalog;
  const MODELS = CAT.MODELS;
  const M = code => MODELS[code];

  const C = {
    orange: '#FF7300', slate: '#516672', indigo: '#7D7AB8', amber: '#E9A23B', blue: '#4F8CC9',
    green: '#2E9C6A', brown: '#B8571B', graphite: '#4A4A4A', teal: '#2F9E9A', rose: '#C8577A'
  };

  /* ------------------------------------------------------------------ premissas de dimensionamento */

  const RULES = {
    officeM2: 6,        // escritório: 6 m² por pessoa
    bedM2: 3.5,         // alojamento com camas: 3,5 m² por pessoa
    bunkM2: 4.5,        // alojamento com beliches: 4,5 m² por beliche (2 pessoas)
    wcPer: 20,          // vasos sanitários: 1 para cada 20 pessoas
    showerPer: 10,      // chuveiros: 1 para cada 10 pessoas
    urinalPer: 10,      // mictórios: 1 para cada 10 pessoas
    sinkPer: 10,        // lavatórios: 1 para cada 10 pessoas
    messM2: 1.0,        // refeitório: 1,0 m² por pessoa
    gamesM2: 2.0        // área de jogos: 2,0 m² por pessoa
  };

  const ceil = Math.ceil;
  const plural = (n, s, p) => n + ' ' + (n === 1 ? s : (p || s + 's'));
  const nf = (v, d) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 1 : d });
  const m2 = v => nf(v) + ' m²';

  // vestiário: área mínima por pessoa = 1,5 − (nº de pessoas ÷ 1000) m², até 750 pessoas
  function vestArea(w) {
    const n = Math.min(w, 750);
    const per = 1.5 - n / 1000;
    const a = w * per;
    const crit = `${plural(w, 'pessoa')} × (1,5 − ${n}/1000) = ${nf(per, 3)} m² por pessoa${w > 750 ? ' (fórmula limitada a 750)' : ''} → ${m2(a)}`;
    return { a, crit };
  }

  /* ------------------------------------------------------------------ unidades de implantação */

  // 1 módulo, um conjunto acoplado (módulos lado a lado formando uma sala) ou 1 mini galpão
  function unit(codes) {
    const m0 = M(codes[0]);
    const Wb = codes.reduce((a, c) => a + M(c).W, 0);
    const eave = m0.eave || 0;
    return {
      codes, L: m0.L, Wb, W: Wb + eave, eave, line: m0.line,
      stackable: m0.line !== 'MGM', A: codes.reduce((a, c) => a + M(c).A, 0)
    };
  }
  const unitKey = u => u.codes.join('+');
  const fitsU = (ctx, codes) => { const u = unit(codes); return ctx.fits(u.L, u.W); };

  // linha usada para cada tipo de necessidade (escolha do usuário ou automática)
  function lineFor(cat, area, ctx) {
    const L = ctx.line || 'auto';
    if (cat === 'san') return L === 'MT' ? 'MT' : 'CE';
    if (cat === 'fixed') return L === 'MT' ? 'MT' : 'CE';
    if (cat === 'store') {
      if (L === 'MGM' || (L === 'auto' && area >= 60)) return 'MGM';
      if (L === 'CE') ctx.flags.storeMT = true;
      return 'MT';
    }
    if (L !== 'auto') return L;
    return cat === 'hall' && area >= 45 ? 'MGM' : 'CE';
  }
  const pick = (ctx, ce, mt) => (ctx.line === 'MT' ? mt : ce);

  const ROOM = {
    CE: { 6: { single: 'CE602', end: 'CE601', mid: 'CE600' }, 3: { single: 'CE302', end: 'CE301', mid: 'CE300' } },
    MT: { 6: { single: 'MT602' }, 3: { single: 'MT302' } }
  };
  function coupledCodes(fam, g) {
    if (g <= 1 || !fam.end) return [fam.single];
    return g === 2 ? [fam.end, fam.end] : [fam.end].concat(Array(g - 2).fill(fam.mid), [fam.end]);
  }
  function groupSizes(n, max) {
    const out = [];
    while (n > 0) {
      if (max >= 3 && n === 4) { out.push(2, 2); break; }
      const g = Math.min(max, n);
      out.push(g); n -= g;
    }
    return out;
  }

  // mini galpões: o menor modelo que atende a área; acima do maior, divide em galpões iguais
  function galpaoUnits(area, ctx) {
    const fit = CAT.MGM_LIST.filter(m => ctx.fits(m.L, m.W + m.eave));
    if (!fit.length) return null;
    const maxA = fit.reduce((a, m) => Math.max(a, m.A), 0);
    const k = Math.max(1, ceil(area / maxA - 1e-9));
    const per = area / k;
    const best = fit.filter(m => m.A >= per * 0.97).sort((a, b) => a.A - b.A || a.L - b.L)[0]
      || fit.slice().sort((a, b) => b.A - a.A)[0];
    if (best.A < per * 0.97) ctx.flags.downsized = true;
    return Array.from({ length: k }, () => unit([best.code]));
  }

  // salas e salões em módulos (CE acoplados ou MT) ou em mini galpão
  function roomUnits(area, line, ctx, maxGroup) {
    if (line === 'MGM') {
      const g = galpaoUnits(area, ctx);
      if (g) return g;
      line = 'CE';
    }
    const R = ROOM[line];
    const has6 = fitsU(ctx, [R[6].single]), has3 = fitsU(ctx, [R[3].single]);
    if (!has6 && !has3) return [];
    const out = [];
    const build = (fam, n) => {
      let max = fam.end ? maxGroup : 1;
      while (max > 1 && !fitsU(ctx, coupledCodes(fam, max))) max--;
      groupSizes(n, max).forEach(g => out.push(unit(coupledCodes(fam, g))));
    };
    const a6 = M(R[6].single).A, a3 = M(R[3].single).A;
    if (has6) {
      let n6 = Math.floor(area / a6 + 1e-9), n3 = 0;
      const rem = area - n6 * a6;
      if (rem > a6 * 0.10) {
        if (!n6 && has3 && rem <= a3 * 1.04) n3 = 1; else n6++;
      }
      if (n6) build(R[6], n6);
      if (n3) out.push(unit([R[3].single]));
    } else {
      ctx.flags.downsized = true;
      build(R[3], Math.max(1, ceil(area / a3 - 0.04)));
    }
    return out;
  }

  // almoxarifado e depósito: containers marítimos (MT 1200 / 600 / 300) ou mini galpão
  function storeUnits(area, line, ctx, kind) {
    if (line === 'MGM') {
      const g = galpaoUnits(area, ctx);
      if (g) return g;
    }
    const big = 'MT1200', six = kind === 'almox' ? 'MT601.1' : 'MT600', three = kind === 'almox' ? 'MT301' : 'MT300';
    const f12 = fitsU(ctx, [big]), f6 = fitsU(ctx, [six]), f3 = fitsU(ctx, [three]);
    const A12 = M(big).A, A6 = M(six).A, A3 = M(three).A;
    const tol = Math.max(A6 * 0.06, area * 0.12);
    const out = [];
    let rem = area;
    if (f12) while (rem >= A12 - tol) { out.push(unit([big])); rem -= A12; }
    else if (area >= A12) ctx.flags.downsized = true;
    if (f6) while (rem > A3 + tol) { out.push(unit([six])); rem -= A6; }
    if (rem > tol || !out.length) {
      if (f3) out.push(unit([three]));
      else if (f6) out.push(unit([six]));
    }
    if (!f6 && f3) ctx.flags.downsized = true;
    return out;
  }

  // módulo fixo, com versão menor quando o de 6 m não cabe
  const DOWN = {
    CE602: 'CE302', CE603: 'CE303', 'CE603.1': 'CE303.1', MT602: 'MT302', MT603: 'MT301.1'
  };
  function fixedUnits(code, n, ctx) {
    let c = code;
    if (!fitsU(ctx, [c])) {
      c = DOWN[code];
      if (!c || !fitsU(ctx, [c])) return [];
      ctx.flags.downsized = true;
    }
    return Array.from({ length: n || 1 }, () => unit([c]));
  }

  /* ---------- sanitários: vasos, mictórios, lavatórios e chuveiros por modelo ---------- */

  const FX = ['v', 'm', 'l', 'c'];
  const FX_NAME = { v: ['vaso sanitário', 'vasos sanitários'], m: ['mictório', 'mictórios'], l: ['lavatório', 'lavatórios'], c: ['chuveiro', 'chuveiros'] };
  const fxText = (fx, keys) => (keys || FX).filter(k => fx[k]).map(k => `${fx[k]} ${FX_NAME[k][fx[k] === 1 ? 0 : 1]}`).join(', ');
  const sumFx = codes => codes.reduce((s, c) => { FX.forEach(k => { s[k] += M(c).fx[k] || 0; }); return s; }, { v: 0, m: 0, l: 0, c: 0 });
  const covers = (s, r) => FX.every(k => (s[k] || 0) >= (r[k] || 0));
  const sanCost = code => M(code).L * M(code).W + 3.5; // área + custo por módulo (favorece menos módulos)

  const SAN_SET = {
    CE: ['CE604', 'CE605', 'CE606', 'CE304', 'CE305', 'CE306'],
    MT: ['MT604.2', 'MT605.2', 'MT606', 'MT304', 'MT305', 'MT306']
  };
  const MINI = ['CE183.1', 'CE184', 'CE185', 'CE186'];

  // combinação de menor custo (até maxN módulos) que atende a exigência
  function bestCombo(req, cands, maxN) {
    let best = null;
    const sum = { v: 0, m: 0, l: 0, c: 0 }, picked = [];
    (function rec(start, cost) {
      if (best && cost >= best.cost) return;
      if (covers(sum, req)) { best = { codes: picked.slice(), cost }; return; }
      if (picked.length >= maxN) return;
      for (let i = start; i < cands.length; i++) {
        const fx = M(cands[i]).fx;
        if (!FX.some(k => (fx[k] || 0) > 0 && sum[k] < (req[k] || 0))) continue;
        FX.forEach(k => { sum[k] += fx[k] || 0; });
        picked.push(cands[i]);
        rec(i, cost + sanCost(cands[i]));
        FX.forEach(k => { sum[k] -= fx[k] || 0; });
        picked.pop();
      }
    })(0, 0);
    return best;
  }
  function greedyCombo(req, cands) {
    const codes = [], sum = { v: 0, m: 0, l: 0, c: 0 };
    for (let guard = 0; guard < 400 && !covers(sum, req); guard++) {
      let bi = null, bs = 0;
      for (const c of cands) {
        const fx = M(c).fx;
        const gain = FX.reduce((a, k) => a + Math.min(fx[k] || 0, Math.max(0, (req[k] || 0) - sum[k])), 0) / sanCost(c);
        if (gain > bs) { bs = gain; bi = c; }
      }
      if (!bi) break;
      codes.push(bi);
      FX.forEach(k => { sum[k] += M(bi).fx[k] || 0; });
    }
    return { codes };
  }

  function sanUnits(req, w, line, ctx) {
    // sem exigência de chuveiros, usa só modelos sem chuveiro (ex.: CE 606 em vez de CE 604)
    const okFx = c => (req.c || 0) > 0 || !(M(c).fx.c > 0);
    const base = SAN_SET[line].filter(okFx);
    const set = base.filter(c => fitsU(ctx, [c]));
    if (set.length < base.length) ctx.flags.downsized = true;
    let cands = set.slice();
    if (w <= 12 || !cands.length) cands = cands.concat(MINI.filter(c => okFx(c) && fitsU(ctx, [c])));
    if (!cands.length) return [];
    const codes = [];
    const rest = Object.assign({}, req);
    // bloco que atende 20 pessoas, repetido; o restante é otimizado em separado
    if (w >= 40) {
      const blk = bestCombo({ v: 1, m: 2, l: 2, c: req.c ? 2 : 0 }, set.length ? set : cands, 3);
      if (blk) {
        const k = Math.floor(w / 20) - 1, bfx = sumFx(blk.codes);
        for (let i = 0; i < k; i++) codes.push(...blk.codes);
        FX.forEach(x => { rest[x] = Math.max(0, (rest[x] || 0) - k * bfx[x]); });
      }
    }
    const tail = bestCombo(rest, cands, 4) || greedyCombo(rest, cands);
    codes.push(...tail.codes);
    // módulos maiores primeiro
    codes.sort((a, b) => M(b).L * M(b).W - M(a).L * M(a).W);
    return codes.map(c => unit([c]));
  }

  /* ---------- necessidades ---------- */

  const need = (use, color, crit, units, extra) => Object.assign({ use, color, crit, units: units || [] }, extra || {});

  function sanNeed(w, showers, ctx, use) {
    const req = {
      v: ceil(w / RULES.wcPer), m: ceil(w / RULES.urinalPer), l: ceil(w / RULES.sinkPer),
      c: showers ? ceil(w / RULES.showerPer) : 0
    };
    const units = sanUnits(req, w, lineFor('san', 0, ctx), ctx);
    const got = sumFx(units.map(u => u.codes[0]));
    const rule = [`${req.v} ${FX_NAME.v[req.v === 1 ? 0 : 1]} (1 a cada 20)`, `${req.m} ${FX_NAME.m[req.m === 1 ? 0 : 1]} (1 a cada 10)`, `${req.l} ${FX_NAME.l[req.l === 1 ? 0 : 1]} (1 a cada 10)`];
    if (showers) rule.push(`${req.c} ${FX_NAME.c[req.c === 1 ? 0 : 1]} (1 a cada 10)`);
    const crit = `Exigido para ${plural(w, 'pessoa')}: ${rule.join(', ')}. Atendido: ${fxText(got, showers ? FX : ['v', 'm', 'l'])}.`;
    return need(use || (showers ? 'Sanitários e chuveiros' : 'Sanitários'), C.indigo, crit, units, { fx: { req, got }, san: true });
  }

  function gamesNeed(w, ctx) {
    const a = w * RULES.gamesM2;
    return need('Área de jogos / vivência', C.teal, `${plural(w, 'pessoa')} × 2,0 m² = ${m2(a)}`, roomUnits(a, lineFor('hall', a, ctx), ctx, 3));
  }

  function officeNeed(use, people, color, ctx, label) {
    const a = people * RULES.officeM2;
    return need(use, color, `${plural(people, label || 'pessoa')} × 6 m² = ${m2(a)}`, roomUnits(a, lineFor('room', a, ctx), ctx, 3));
  }

  const PURPOSES = {
    canteiro: {
      label: 'Canteiro de obra', icon: 'i-helmet', strategy: 'perimeter', gap: 1.0, setback: 1.0, stack: true,
      layoutName: 'perimetral', freeLabel: 'Pátio de manobra e materiais', mixMode: 'block',
      hint: 'Considere o pico de pessoas na obra (equipe própria e terceirizada).',
      opts: ['officeN', 'storeM2', 'games'], storeLabel: 'Almoxarifado', storeDefault: 15,
      program(w, ctx) {
        const n = [];
        if (w >= 30) n.push(need('Portaria / guarita', C.graphite, 'controle de acesso de pessoas e materiais, com banheiro (a partir de 30 pessoas)', fixedUnits(pick(ctx, 'CE303.1', 'MT301.1'), 1, ctx)));
        const adm = ctx.officeN || Math.max(2, ceil(w / 15));
        n.push(officeNeed('Escritório de obra', adm, C.slate, ctx));
        const st = ctx.storeM2 == null ? this.storeDefault : ctx.storeM2;
        if (st > 0) n.push(need('Almoxarifado', C.brown, `${m2(st)} informados conforme a demanda da obra (não há área mínima)`, storeUnits(st, lineFor('store', st, ctx), ctx, 'almox')));
        if (w >= 50) n.push(need('Ambulatório', C.green, 'primeiros socorros, com lavatório e banheiro (recomendado a partir de 50 pessoas)', fixedUnits(pick(ctx, 'CE603', 'MT603'), 1, ctx)));
        // sanitários antes dos salões: são obrigatórios e não podem ir para o 2º nível
        n.push(sanNeed(w, true, ctx));
        const v = vestArea(w);
        n.push(need('Vestiário', C.blue, v.crit, roomUnits(v.a, lineFor('hall', v.a, ctx), ctx, 3)));
        const aRef = w * RULES.messM2;
        n.push(need('Refeitório', C.amber, `${plural(w, 'pessoa')} × 1,0 m² = ${m2(aRef)}`, roomUnits(aRef, lineFor('hall', aRef, ctx), ctx, 3)));
        if (ctx.games) n.push(gamesNeed(w, ctx));
        return n;
      },
      why: [
        'Containers junto às divisas, liberando o miolo do terreno para manobra de caminhões, estoque de materiais e frente de obra.',
        'Portaria e escritório de obra posicionados próximos ao acesso, para controle de entrada e recebimento de materiais.',
        'Vestiários, sanitários e refeitório agrupados em sequência, concentrando as ligações hidrossanitárias.'
      ]
    },
    escritorio: {
      label: 'Escritório', icon: 'i-briefcase', strategy: 'rows', k: 1, gapAlong: 1.2, corridor: 2.5, start: 'front', setback: 1.0, stack: true,
      layoutName: 'em blocos acoplados', freeLabel: 'Área livre / estacionamento', mixMode: 'spread',
      hint: 'Pessoas que trabalham no escritório ao mesmo tempo.',
      program(w, ctx) {
        const n = [officeNeed('Escritório', w, C.orange, ctx, 'posto')];
        if (w >= 6) {
          const a = w >= 25 ? 27 : 13;
          n.push(need('Sala de reunião', C.slate, w >= 25 ? 'reuniões de até 12 pessoas' : 'reuniões de até 6 pessoas', roomUnits(a, lineFor('room', a, ctx), ctx, 2)));
        }
        n.push(need('Copa', C.amber, 'apoio para café e refeições rápidas', fixedUnits(w > 20 ? pick(ctx, 'CE602', 'MT602') : pick(ctx, 'CE302', 'MT302'), Math.max(1, ceil(w / 40)), ctx)));
        n.push(sanNeed(w, false, ctx));
        return n;
      },
      why: [
        'Módulos acoplados lado a lado formando salas amplas, com corredores de circulação de 2,5 m entre os blocos.',
        'Conjunto implantado próximo ao acesso, reduzindo o percurso de colaboradores e clientes.',
        'Copa, sanitários e sala de reunião distribuídos entre os escritórios para atender todo o conjunto.'
      ]
    },
    alojamento: {
      label: 'Alojamento', icon: 'i-bed', strategy: 'rows', k: 1, gapAlong: 1.5, corridor: 3.0, start: 'back', setback: 1.5, stack: true,
      layoutName: 'em fileiras ventiladas', freeLabel: 'Área de convivência', mixMode: 'spread',
      hint: 'Pessoas que vão dormir no alojamento.',
      opts: ['bed', 'games'],
      program(w, ctx) {
        const bunk = ctx.bed === 'beliche';
        const nb = ceil(w / 2);
        const a = bunk ? nb * RULES.bunkM2 : w * RULES.bedM2;
        const crit = bunk
          ? `${plural(nb, 'beliche')} para ${plural(w, 'pessoa')} × 4,5 m² por beliche = ${m2(a)}`
          : `${plural(w, 'cama')} × 3,5 m² por pessoa = ${m2(a)}`;
        const n = [need('Dormitório', C.orange, crit, roomUnits(a, lineFor('hall', a, ctx), ctx, 2))];
        n.push(sanNeed(w, true, ctx));
        if (w >= 8) n.push(need('Lavanderia', C.teal, 'lavagem e secagem de roupas', fixedUnits(w > 40 ? pick(ctx, 'CE602', 'MT602') : pick(ctx, 'CE302', 'MT302'), 1, ctx)));
        if (ctx.games) n.push(gamesNeed(w, ctx));
        return n;
      },
      why: [
        'Fileiras com afastamento de 3 m entre módulos, garantindo ventilação cruzada e iluminação natural.',
        'Dormitórios implantados nos fundos do terreno, longe do acesso e do ruído da rua.',
        'Módulos sanitários e de banho intercalados aos dormitórios para reduzir deslocamentos.'
      ]
    },
    deposito: {
      label: 'Depósito / Almoxarifado', icon: 'i-box', strategy: 'rows', k: 1, gapAlong: 0.6, corridor: 8.0, start: 'back', setback: 1.0, stack: false,
      layoutName: 'linear com pátio de carga', freeLabel: 'Área de manobra e carga', mixMode: 'block',
      hint: 'O depósito é dimensionado pela área de armazenagem dos materiais, em m².',
      opts: ['storeM2'], storeLabel: 'Área de armazenagem', storeDefault: 60,
      program(w, ctx) {
        const st = ctx.storeM2 == null ? this.storeDefault : ctx.storeM2;
        const n = [];
        if (st > 0) n.push(need('Depósito', C.orange, `${m2(st)} de armazenagem para os materiais, conforme a demanda (não há área mínima)`, storeUnits(st, lineFor('store', st, ctx), ctx, 'deposito')));
        if (ctx.storeOnly) {
          // só depósito: dimensionado pelos materiais (m²), com controle e banheiro de apoio para a equipe
          n.push(need('Escritório / controle', C.slate, 'controle de entrada e saída do estoque', fixedUnits(pick(ctx, 'CE302', 'MT302'), 1, ctx)));
          const s = sanNeed(1, false, ctx, 'Banheiro de apoio');
          s.crit = `banheiro de apoio para a equipe do depósito: ${fxText(s.fx.got, ['v', 'm', 'l'])}`;
          n.push(s);
        } else {
          n.push(need('Escritório / controle', C.slate, 'controle de entrada e saída do estoque', fixedUnits(w > 3 ? pick(ctx, 'CE602', 'MT602') : pick(ctx, 'CE302', 'MT302'), 1, ctx)));
          n.push(sanNeed(w, false, ctx));
        }
        return n;
      },
      why: [
        'Containers alinhados a partir do fundo do terreno, com portas voltadas para uma faixa de manobra de 8 m.',
        'Layout linear facilita carga, descarga e o controle do estoque.',
        'Módulo de controle no fim da linha, mais próximo do acesso.'
      ]
    },
    refeitorio: {
      label: 'Refeitório', icon: 'i-utensils', strategy: 'rows', k: 1, gapAlong: 1.5, corridor: 3.0, start: 'front', setback: 1.0, stack: false,
      layoutName: 'em salões acoplados', freeLabel: 'Área externa', mixMode: 'block',
      hint: 'Pessoas atendidas pelo refeitório ao mesmo tempo.',
      opts: ['games'],
      program(w, ctx) {
        const a = w * RULES.messM2;
        const n = [need('Salão', C.orange, `${plural(w, 'pessoa')} × 1,0 m² = ${m2(a)}`, roomUnits(a, lineFor('hall', a, ctx), ctx, 3))];
        const ka = Math.max(13, a * 0.25);
        n.push(need('Cozinha', C.amber, `preparo e distribuição das refeições (≈ 25% do salão, ${m2(ka)})`, roomUnits(ka, lineFor('room', ka, ctx), ctx, 2)));
        n.push(sanNeed(w, false, ctx));
        if (ctx.games) n.push(gamesNeed(w, ctx));
        return n;
      },
      why: [
        'Módulos acoplados formando salões amplos e contínuos.',
        'Cozinha anexa ao salão, com instalações hidráulicas agrupadas.',
        'Corredores de 3 m para fluxo de entrada e saída nos horários de pico.'
      ]
    },
    vestiario: {
      label: 'Vestiário / Banheiro', icon: 'i-shower', strategy: 'rows', k: 2, gapAlong: 1.2, corridor: 2.0, start: 'front', setback: 1.0, stack: false,
      layoutName: 'em pares acoplados', freeLabel: 'Área livre', mixMode: 'spread',
      hint: 'Pessoas que usarão vestiários e banheiros no maior turno.',
      program(w, ctx) {
        const v = vestArea(w);
        return [
          need('Vestiário', C.blue, v.crit, roomUnits(v.a, lineFor('hall', v.a, ctx), ctx, 3)),
          sanNeed(w, true, ctx)
        ];
      },
      why: [
        'Módulos sanitários acoplados em pares, concentrando as redes de água e esgoto.',
        'Instalações hidrossanitárias chegam prontas de fábrica: basta conectar.',
        'Circulação de 2 m entre os blocos para acesso e manutenção.'
      ]
    },
    comercial: {
      label: 'Comercial / Quiosque', icon: 'i-store', strategy: 'perimeter', gap: 2.0, setback: 1.0, stack: false,
      layoutName: 'em U com praça central', freeLabel: 'Praça central', mixMode: 'block',
      hint: 'Funcionários das lojas e quiosques.',
      program(w, ctx) {
        const lojas = Math.max(1, ceil(w / 3));
        const n = [need('Loja / quiosque', C.orange, '1 loja de 6 m a cada 3 funcionários', fixedUnits(pick(ctx, 'CE602', 'MT602'), lojas, ctx))];
        if (w >= 9) n.push(need('Depósito de apoio', C.brown, 'estoque das lojas', storeUnits(13.5, 'MT', ctx, 'almox')));
        n.push(sanNeed(w, false, ctx));
        return n;
      },
      why: [
        'Módulos nas bordas do terreno com frentes voltadas para uma praça central de convivência.',
        'Passagens de 2 m entre os módulos para circulação do público.',
        'Banheiros agrupados ao final do conjunto, sem interromper as vitrines.'
      ]
    },
    eventos: {
      label: 'Eventos / Estandes', icon: 'i-flag', strategy: 'perimeter', gap: 2.5, setback: 1.0, stack: false,
      layoutName: 'perimetral com área central', freeLabel: 'Área do evento', mixMode: 'block',
      hint: 'Equipe de trabalho do evento (expositores, apoio e organização).',
      program(w, ctx) {
        const st = Math.max(2, ceil(w / 2));
        return [
          need('Apoio / bilheteria', C.slate, 'credenciamento, bilheteria e apoio à organização', fixedUnits(pick(ctx, 'CE602', 'MT602'), 1, ctx)),
          need('Estande', C.orange, '1 estande de 3 m a cada 2 integrantes da equipe', fixedUnits(pick(ctx, 'CE302', 'MT302'), st, ctx)),
          sanNeed(w, false, ctx)
        ];
      },
      why: [
        'Estandes distribuídos no perímetro, liberando a área central para público e palco.',
        'Passagens de 2,5 m entre módulos para fluxo de pessoas e rotas de fuga.',
        'Módulo de apoio e bilheteria posicionado junto ao acesso.'
      ]
    },
    sala: {
      label: 'Sala de aula', icon: 'i-book', strategy: 'rows', k: 1, gapAlong: 2.0, corridor: 4.0, start: 'back', setback: 1.5, stack: true,
      layoutName: 'em fileiras com pátio', freeLabel: 'Pátio', mixMode: 'spread',
      hint: 'Inclua alunos e professores presentes ao mesmo tempo.',
      program(w, ctx) {
        const a = w * 1.4;
        return [
          need('Sala de aula', C.orange, `${plural(w, 'pessoa')} × 1,4 m² = ${m2(a)}`, roomUnits(a, lineFor('hall', a, ctx), ctx, 3)),
          need('Coordenação', C.slate, 'coordenação e sala dos professores', fixedUnits(pick(ctx, 'CE602', 'MT602'), 1, ctx)),
          sanNeed(w, false, ctx)
        ];
      },
      why: [
        'Salas em fileiras afastadas 4 m entre si, formando pátios sombreados e bem ventilados.',
        'Implantação a partir dos fundos, afastando as salas do ruído da rua.',
        'Coordenação e sanitários distribuídos para atender todas as salas.'
      ]
    },
    saude: {
      label: 'Saúde', icon: 'i-cross', strategy: 'rows', k: 1, gapAlong: 1.5, corridor: 3.0, start: 'front', setback: 1.0, stack: false,
      layoutName: 'em blocos acoplados', freeLabel: 'Área de espera externa', mixMode: 'spread',
      hint: 'Profissionais de saúde e equipe de apoio.',
      program(w, ctx) {
        const ra = Math.max(13, w * 1.5);
        const n = [
          need('Consultório', C.orange, '1 consultório com lavatório e banheiro a cada 2 profissionais', fixedUnits(pick(ctx, 'CE603.1', 'MT603'), Math.max(1, ceil(w / 2)), ctx)),
          need('Recepção / espera', C.slate, `recepção e espera de pacientes (${m2(ra)})`, roomUnits(ra, lineFor('room', ra, ctx), ctx, 2))
        ];
        if (w >= 6) n.push(need('DML / expurgo', C.teal, 'material de limpeza e expurgo', fixedUnits(pick(ctx, 'CE302', 'MT302'), 1, ctx)));
        n.push(sanNeed(w, false, ctx));
        return n;
      },
      why: [
        'Consultórios com banheiro próprio, otimizando instalações e fluxos internos.',
        'Conjunto próximo ao acesso, facilitando a chegada de pacientes.',
        'Corredores de 3 m compatíveis com macas e cadeiras de rodas.'
      ]
    },
    outro: {
      label: 'Outro', icon: 'i-dots', strategy: 'rows', k: 1, gapAlong: 1.5, corridor: 2.5, start: 'front', setback: 1.0, stack: true,
      layoutName: 'em fileiras', freeLabel: 'Área livre', mixMode: 'block',
      hint: 'Pessoas que usarão a estrutura ao mesmo tempo.',
      opts: ['games'],
      program(w, ctx) {
        const a = w * 5;
        const n = [need('Módulo de uso geral', C.orange, `${plural(w, 'pessoa')} × 5 m² = ${m2(a)}`, roomUnits(a, lineFor('room', a, ctx), ctx, 3)), sanNeed(w, false, ctx)];
        if (ctx.games) n.push(gamesNeed(w, ctx));
        return n;
      },
      why: [
        'Módulos organizados em fileiras regulares, otimizando o aproveitamento do terreno.',
        'Corredores de 2,5 m garantem circulação e acesso para manutenção.',
        'Disposição modular permite ampliar o conjunto no futuro.'
      ]
    }
  };

  /**
   * Programa de necessidades: lista de necessidades com as unidades (modelos do catálogo) de cada uma.
   * opts = { availM2, fits(L, W), line, bed, games, storeM2, officeN }
   */
  /* ---------- várias finalidades no mesmo projeto ---------- */

  const ORDER = ['canteiro', 'escritorio', 'alojamento', 'deposito', 'refeitorio', 'vestiario', 'comercial', 'eventos', 'sala', 'saude', 'outro'];
  // estruturas comuns a várias finalidades: entram uma vez só, com a maior exigência
  const NEED_KEY = {
    'Escritório de obra': 'office', 'Escritório': 'office',
    'Refeitório': 'mess', 'Salão': 'mess',
    'Sanitários e chuveiros': 'san', 'Sanitários': 'san',
    'Almoxarifado': 'store', 'Depósito': 'store'
  };
  const footOf = nd => nd.units.reduce((a, u) => a + u.L * u.Wb, 0);

  const isStoreOnly = keys => keys.length === 1 && keys[0] === 'deposito';

  function purposeKeys(input) {
    const list = (Array.isArray(input) ? input : [input]).filter(k => PURPOSES[k]);
    const keys = ORDER.filter(k => list.includes(k));
    return keys.length ? keys : ['outro'];
  }

  // parâmetros de implantação da finalidade principal (a primeira da lista) + rótulos do conjunto
  function resolvePurpose(input, otherText) {
    const keys = purposeKeys(input);
    const prim = PURPOSES[keys[0]];
    const labels = keys.map(k => (k === 'outro' && otherText ? otherText : PURPOSES[k].label));
    const why = keys.length > 1
      ? prim.why.concat([`Programa combinado de ${keys.length} finalidades (${labels.join(', ')}): sanitários, vestiário, refeitório, escritório e almoxarifado comuns entram uma vez só, com a maior exigência.`])
      : prim.why;
    return Object.assign({}, prim, {
      keys, labels, why,
      label: labels.join(' + '),
      shortLabel: labels.length > 2 ? `${labels[0]} + ${labels.length - 1} finalidades` : labels.join(' + '),
      stack: keys.some(k => PURPOSES[k].stack)
    });
  }

  function program(purpose, workers, opts) {
    const keys = purposeKeys(purpose);
    const w = Math.max(1, Math.round(workers || 1));
    const ctx = Object.assign({ availM2: 0, line: 'auto', bed: 'cama', games: false, storeM2: null, officeN: null }, opts || {});
    ctx.fits = ctx.fits || (() => true);
    ctx.flags = { downsized: false, storeMT: false };
    ctx.storeOnly = isStoreOnly(keys); // só depósito: quantidade em m² de materiais, não em pessoas
    const needs = [], byKey = new Map();
    keys.forEach(k => {
      const PP = PURPOSES[k];
      PP.program.call(PP, w, ctx).filter(nd => nd.units.length).forEach(nd => {
        const key = NEED_KEY[nd.use] || nd.use;
        const prev = byKey.get(key);
        if (!prev) { byKey.set(key, nd); needs.push(nd); return; }
        if (footOf(nd) > footOf(prev)) { needs[needs.indexOf(prev)] = nd; byKey.set(key, nd); }
      });
    });
    needs.forEach(nd => {
      nd.count = nd.units.reduce((a, u) => a + u.codes.length, 0);
      nd.byModel = {};
      nd.units.forEach(u => u.codes.forEach(c => { nd.byModel[c] = (nd.byModel[c] || 0) + 1; }));
      nd.footM2 = nd.units.reduce((a, u) => a + u.L * u.Wb, 0);
      nd.coupled = nd.units.filter(u => u.codes.length > 1).length;
    });
    needs.flags = ctx.flags;
    return needs;
  }

  const modelsText = byModel => Object.keys(byModel).map(c => `${byModel[c]} × ${M(c).name}`).join(' + ');

  // Frente do terreno -> transformação para um quadro onde a frente fica "embaixo"
  const FRONT = {
    bottom: {},
    top: { flipY: true },
    left: { flipX: true, transpose: true },
    right: { transpose: true }
  };

  /* ------------------------------------------------------------------ utilidades de grade */

  function applyFrame(m, w, h, fr) {
    let a = m, W = w, H = h;
    if (fr.flipX) {
      const b = new a.constructor(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b[y * W + x] = a[y * W + (W - 1 - x)];
      a = b;
    }
    if (fr.flipY) {
      const b = new a.constructor(W * H);
      for (let y = 0; y < H; y++) b.set(a.subarray((H - 1 - y) * W, (H - y) * W), y * W);
      a = b;
    }
    if (fr.transpose) {
      const b = new a.constructor(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b[x * H + y] = a[y * W + x];
      a = b; const t = W; W = H; H = t;
    }
    return { m: a, w: W, h: H };
  }

  function invRect(q, fr, w0, h0) {
    let x = q.x, y = q.y, w = q.w, h = q.h;
    if (fr.transpose) { let t = x; x = y; y = t; t = w; w = h; h = t; }
    if (fr.flipY) y = h0 - y - h;
    if (fr.flipX) x = w0 - x - w;
    return { x, y, w, h };
  }

  function invPoint(p, fr, w0, h0) {
    let x = p.x, y = p.y;
    if (fr.transpose) { const t = x; x = y; y = t; }
    if (fr.flipY) y = h0 - y;
    if (fr.flipX) x = w0 - x;
    return { x, y };
  }

  function integral(m, w, h) {
    const W = w + 1, ii = new Int32Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += m[y * w + x];
        ii[(y + 1) * W + (x + 1)] = ii[y * W + (x + 1)] + row;
      }
    }
    return ii;
  }

  function sumRect(ii, w, x, y, cw, ch) {
    const W = w + 1;
    return ii[(y + ch) * W + (x + cw)] - ii[y * W + (x + cw)] - ii[(y + ch) * W + x] + ii[y * W + x];
  }

  // retângulo em coordenadas contínuas (células) totalmente livre?
  function rectFree(ii, w, h, x, y, rw, rh) {
    const x0 = Math.floor(x + 1e-6), y0 = Math.floor(y + 1e-6);
    const x1 = Math.ceil(x + rw - 1e-6), y1 = Math.ceil(y + rh - 1e-6);
    if (x0 < 0 || y0 < 0 || x1 > w || y1 > h) return false;
    const cw = x1 - x0, ch = y1 - y0;
    return sumRect(ii, w, x0, y0, cw, ch) === cw * ch;
  }

  // transformada de distância (chanfro 1 / √2) até a célula bloqueada mais próxima
  function distT(m, w, h) {
    const d = new Float32Array(w * h), BIG = 1e6, D = Math.SQRT2;
    for (let i = 0; i < w * h; i++) d[i] = m[i] ? BIG : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!d[i]) continue;
      const l = x > 0 ? d[i - 1] : 0, u = y > 0 ? d[i - w] : 0;
      const ul = x > 0 && y > 0 ? d[i - w - 1] : 0, ur = x < w - 1 && y > 0 ? d[i - w + 1] : 0;
      d[i] = Math.min(d[i], l + 1, u + 1, ul + D, ur + D);
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x; if (!d[i]) continue;
      const r = x < w - 1 ? d[i + 1] : 0, dn = y < h - 1 ? d[i + w] : 0;
      const dr = x < w - 1 && y < h - 1 ? d[i + w + 1] : 0, dl = x > 0 && y < h - 1 ? d[i + w - 1] : 0;
      d[i] = Math.min(d[i], r + 1, dn + 1, dr + D, dl + D);
    }
    return d;
  }

  function dilate(src, w, h, R) {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!src[y * w + x]) continue;
      for (let dy = -R; dy <= R; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          out[yy * w + xx] = 1;
        }
      }
    }
    return out;
  }

  function bboxOf(cells, gw) {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (const i of cells) {
      const x = i % gw, y = (i / gw) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1 };
  }

  function largestRemainder(n, weights) {
    const tot = weights.reduce((a, b) => a + b, 0) || 1;
    const raw = weights.map(w => n * w / tot);
    const out = raw.map(Math.floor);
    let left = n - out.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;
  }

  /* ------------------------------------------------------------------ 1. análise da imagem */

  function analyze(src) {
    const MAXD = 800, CELL = 4;
    const sc = Math.min(1, MAXD / Math.max(src.width, src.height));
    const aw = Math.max(1, Math.round(src.width * sc)), ah = Math.max(1, Math.round(src.height * sc));
    const cv = document.createElement('canvas'); cv.width = aw; cv.height = ah;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, aw, ah);
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(src, 0, 0, aw, ah);
    const px = cx.getImageData(0, 0, aw, ah).data;

    // luminância + fundo (moda na metade clara do histograma)
    const lum = new Uint8Array(aw * ah), hist = new Uint32Array(256);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      const l = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0;
      lum[j] = l; hist[l]++;
    }
    let bg = 255, best = -1;
    for (let l = 120; l < 256; l++) if (hist[l] > best) { best = hist[l]; bg = l; }
    const thr = Math.max(60, bg - 38);

    // grade de células: "tinta" = linhas, textos, hachuras, símbolos
    const gw = Math.ceil(aw / CELL), gh = Math.ceil(ah / CELL), N = gw * gh;
    const cnt = new Uint16Array(N);
    for (let y = 0; y < ah; y++) {
      const row = ((y / CELL) | 0) * gw;
      for (let x = 0; x < aw; x++) if (lum[y * aw + x] < thr) cnt[row + ((x / CELL) | 0)]++;
    }
    const ink = new Uint8Array(N);
    let inkCells = 0, ix0 = gw, iy0 = gh, ix1 = -1, iy1 = -1;
    for (let i = 0; i < N; i++) if (cnt[i] >= 2) {
      ink[i] = 1; inkCells++;
      const x = i % gw, y = (i / gw) | 0;
      if (x < ix0) ix0 = x; if (x > ix1) ix1 = x; if (y < iy0) iy0 = y; if (y > iy1) iy1 = y;
    }

    // fechamento: dilata a tinta para vedar pequenas aberturas (portas, falhas de traço)
    const R = 3;
    const bar = dilate(ink, gw, gh, R);
    const lab = new Int32Array(N); // 0 livre · -1 barreira · -2 exterior · >0 região
    for (let i = 0; i < N; i++) if (bar[i]) lab[i] = -1;
    const q = new Int32Array(N);
    let qh = 0, qt = 0;
    const seed = i => { if (lab[i] === 0) { lab[i] = -2; q[qt++] = i; } };
    for (let x = 0; x < gw; x++) { seed(x); seed((gh - 1) * gw + x); }
    for (let y = 0; y < gh; y++) { seed(y * gw); seed(y * gw + gw - 1); }
    while (qh < qt) {
      const i = q[qh++], x = i % gw, y = (i / gw) | 0;
      if (x > 0) seed(i - 1); if (x < gw - 1) seed(i + 1); if (y > 0) seed(i - gw); if (y < gh - 1) seed(i + gw);
    }

    // regiões internas fechadas
    let comps = [], id = 0;
    for (let s = 0; s < N; s++) {
      if (lab[s] !== 0) continue;
      id++; qh = qt = 0; lab[s] = id; q[qt++] = s;
      const cells = [];
      while (qh < qt) {
        const i = q[qh++]; cells.push(i);
        const x = i % gw, y = (i / gw) | 0;
        const nb = [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1];
        for (const n of nb) if (n >= 0 && lab[n] === 0) { lab[n] = id; q[qt++] = n; }
      }
      comps.push({ id, cells });
    }
    // desfaz o fechamento: devolve às regiões as células de barreira que não são tinta
    for (const c of comps) {
      let frontier = c.cells.slice();
      for (let r = 0; r < R; r++) {
        const nf = [];
        for (const i of frontier) {
          const x = i % gw, y = (i / gw) | 0;
          const nb = [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1];
          for (const n of nb) if (n >= 0 && lab[n] === -1 && !ink[n]) { lab[n] = c.id; nf.push(n); c.cells.push(n); }
        }
        frontier = nf;
      }
      c.area = c.cells.length;
      c.bbox = bboxOf(c.cells, gw);
    }
    const minArea = N * 0.012;
    comps = comps.filter(c => c.area >= minArea).sort((a, b) => b.area - a.area);
    if (comps.length) { const big = comps[0].area; comps = comps.filter(c => c.area >= big * 0.15); }

    const an = { aw, ah, sc, CELL, gw, gh, ink, srcW: src.width, srcH: src.height, k: CELL / sc, comps, fallback: false };

    if (!comps.length) {
      an.fallback = true;
      if (inkCells > 30 && ix1 - ix0 > gw * 0.2 && iy1 - iy0 > gh * 0.2) {
        an.comps = [rectComp(an, ix0 + 1, iy0 + 1, ix1 - 1, iy1 - 1)];
      } else {
        const mx = Math.round(gw * 0.06), my = Math.round(gh * 0.06);
        an.comps = [rectComp(an, mx, my, gw - 1 - mx, gh - 1 - my)];
      }
    }
    return an;
  }

  function rectComp(an, x0, y0, x1, y1) {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(an.gw - 1, x1); y1 = Math.min(an.gh - 1, y1);
    const cells = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * an.gw + x; if (!an.ink[i]) cells.push(i); }
    return { cells, area: cells.length, bbox: { x0, y0, x1, y1 }, rect: true };
  }

  // caminhos de preenchimento e contorno de uma região (retângulos manuais ficam limpos)
  function regionPaths(an, c) {
    if (c.rect) {
      const b = bboxPx(an, c.bbox);
      const d = `M${b.x.toFixed(1)} ${b.y.toFixed(1)}h${b.w.toFixed(1)}v${b.h.toFixed(1)}h${(-b.w).toFixed(1)}z`;
      return { fill: d, outline: d };
    }
    return { fill: compPath(an, c.cells), outline: compOutline(an, c.cells) };
  }

  // retângulos desenhados pelo usuário (px da imagem) -> regiões
  function manualComps(an, rects) {
    return rects.map(r => {
      const f = an.sc / an.CELL;
      return rectComp(an, Math.ceil(r.x * f), Math.ceil(r.y * f), Math.floor((r.x + r.w) * f) - 1, Math.floor((r.y + r.h) * f) - 1);
    }).filter(c => c.area > 0).sort((a, b) => b.area - a.area);
  }

  // contorno de uma região como path SVG (em px da imagem original)
  function compPath(an, cells) {
    const k = an.k, gw = an.gw;
    const set = new Uint8Array(an.gw * an.gh);
    let y0 = 1e9, y1 = -1, x0 = 1e9, x1 = -1;
    for (const i of cells) { set[i] = 1; const x = i % gw, y = (i / gw) | 0; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x; }
    let d = '';
    for (let y = y0; y <= y1; y++) {
      let x = x0;
      while (x <= x1) {
        if (!set[y * gw + x]) { x++; continue; }
        const s = x; while (x <= x1 && set[y * gw + x]) x++;
        d += `M${(s * k).toFixed(1)} ${(y * k).toFixed(1)}h${((x - s) * k).toFixed(1)}v${k.toFixed(1)}h${(-(x - s) * k).toFixed(1)}z`;
      }
    }
    return d;
  }

  // somente o contorno (bordas entre células dentro/fora), para traço
  function compOutline(an, cells) {
    const k = an.k, gw = an.gw, gh = an.gh;
    const set = new Uint8Array(gw * gh);
    let y0 = 1e9, y1 = -1, x0 = 1e9, x1 = -1;
    for (const i of cells) { set[i] = 1; const x = i % gw, y = (i / gw) | 0; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x; }
    const at = (x, y) => (x >= 0 && y >= 0 && x < gw && y < gh) ? set[y * gw + x] : 0;
    const f = v => (v * k).toFixed(1);
    let d = '';
    for (let y = y0; y <= y1 + 1; y++) {
      let x = x0;
      while (x <= x1) {
        if (at(x, y - 1) === at(x, y)) { x++; continue; }
        const s = x; while (x <= x1 && at(x, y - 1) !== at(x, y)) x++;
        d += `M${f(s)} ${f(y)}H${f(x)}`;
      }
    }
    for (let x = x0; x <= x1 + 1; x++) {
      let y = y0;
      while (y <= y1) {
        if (at(x - 1, y) === at(x, y)) { y++; continue; }
        const s = y; while (y <= y1 && at(x - 1, y) !== at(x, y)) y++;
        d += `M${f(x)} ${f(s)}V${f(y)}`;
      }
    }
    return d;
  }

  function bboxPx(an, b) {
    const k = an.k;
    return { x: b.x0 * k, y: b.y0 * k, w: (b.x1 - b.x0 + 1) * k, h: (b.y1 - b.y0 + 1) * k };
  }

  // área em células contando até o eixo das linhas de divisa (meia célula de "tinta" vizinha)
  function areaOf(an, cells) {
    const gw = an.gw, gh = an.gh, set = new Uint8Array(gw * gh), rim = new Uint8Array(gw * gh);
    for (const i of cells) set[i] = 1;
    let r = 0;
    for (const i of cells) {
      const x = i % gw, y = (i / gw) | 0;
      const nb = [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1];
      for (const n of nb) if (n >= 0 && an.ink[n] && !set[n] && !rim[n]) { rim[n] = 1; r++; }
    }
    return cells.length + r * 0.5;
  }

  function unionBox(pool) {
    const u = { x0: 1e9, y0: 1e9, x1: -1, y1: -1 };
    for (const c of pool) {
      u.x0 = Math.min(u.x0, c.bbox.x0); u.y0 = Math.min(u.y0, c.bbox.y0);
      u.x1 = Math.max(u.x1, c.bbox.x1); u.y1 = Math.max(u.y1, c.bbox.y1);
    }
    return u;
  }

  // metros por célula a partir da largura total informada
  function metersPerCell(pool, widthM) {
    const u = unionBox(pool);
    return widthM / Math.max(1, u.x1 - u.x0 + 2); // +1 célula ≈ meia espessura das divisas de cada lado
  }

  // metros por célula a partir da área total informada (calibração alternativa à largura)
  function mpcFromArea(an, pool, areaM2) {
    const cells = pool.reduce((a, c) => a + areaOf(an, c.cells), 0);
    return Math.sqrt(areaM2 / Math.max(1, cells));
  }

  /* ------------------------------------------------------------------ planta desenhada -> grade */

  /**
   * Converte a geometria desenhada (metros) numa grade equivalente à da análise de imagem.
   * o = { ox, oy, wM, hM } (quadro em metros) e ppm (px da imagem por metro).
   * Edificações viram obstáculos ("tinta"); cada parte separada do terreno é um terreno.
   */
  function fromVector(geo, o) {
    const cm = Math.max(0.2, Math.max(o.wM, o.hM) / 240);
    const gw = Math.ceil(o.wM / cm), gh = Math.ceil(o.hM / cm), N = gw * gh;
    const T = root.Geo.rasterize(geo.terrain, gw, gh, o.ox, o.oy, cm);
    const B = root.Geo.rasterize(geo.building, gw, gh, o.ox, o.oy, cm);
    const lab = new Uint8Array(N), q = new Int32Array(N);
    let comps = [], tCells = 0, aCells = 0;
    for (let s = 0; s < N; s++) {
      if (!T[s] || lab[s]) continue;
      let qh = 0, qt = 0;
      lab[s] = 1; q[qt++] = s;
      const cells = [];
      while (qh < qt) {
        const i = q[qh++]; cells.push(i);
        const x = i % gw, y = (i / gw) | 0;
        const nb = [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1];
        for (const n of nb) if (n >= 0 && T[n] && !lab[n]) { lab[n] = 1; q[qt++] = n; }
      }
      const free = cells.reduce((a, i) => a + (B[i] ? 0 : 1), 0);
      if (cells.length < 6 || free < 4) continue;
      tCells += cells.length; aCells += free;
      comps.push({ cells, area: cells.length, bbox: bboxOf(cells, gw) });
    }
    comps = comps.sort((a, b) => b.area - a.area).slice(0, 6);
    const k = cm * o.ppm;
    return {
      gw, gh, CELL: k, sc: 1, k, ink: B, comps, fallback: false,
      vector: { cm, terrainM2: geo.terrainM2, availM2: geo.availM2, builtM2: geo.builtM2, tCells, aCells }
    };
  }

  /* ------------------------------------------------------------------ 2. seleção dos terrenos */

  function splitComp(c, gw) {
    const vertical = (c.bbox.x1 - c.bbox.x0) >= (c.bbox.y1 - c.bbox.y0);
    const coord = i => vertical ? i % gw : (i / gw) | 0;
    const vals = c.cells.map(coord).sort((a, b) => a - b);
    const cut = vals[vals.length >> 1];
    const A = [], B = [];
    for (const i of c.cells) (coord(i) < cut ? A : B).push(i);
    const mk = cells => ({ cells, area: cells.length, bbox: bboxOf(cells, gw), cut: { axis: vertical ? 'x' : 'y', at: cut } });
    return [mk(A), mk(B)].filter(p => p.area > 0);
  }

  function selectLots(pool, n, an) {
    let lots = pool.slice(0, n).map(c => ({ cells: c.cells, area: c.area, bbox: Object.assign({}, c.bbox), rect: c.rect }));
    let guard = 0;
    while (lots.length < n && guard++ < 24) {
      lots.sort((a, b) => b.area - a.area);
      const parts = splitComp(lots.shift(), an.gw);
      if (parts.length < 2) { lots.push(...parts); break; }
      lots.push(...parts);
    }
    const tol = an.gh * 0.15;
    lots.sort((a, b) => {
      const ay = (a.bbox.y0 + a.bbox.y1) / 2, by = (b.bbox.y0 + b.bbox.y1) / 2;
      if (Math.abs(ay - by) > tol) return ay - by;
      return (a.bbox.x0 + a.bbox.x1) / 2 - (b.bbox.x0 + b.bbox.x1) / 2;
    });
    return lots;
  }

  /* ------------------------------------------------------------------ 3. distribuição */

  function prepareLot(lot, an, mpc, P, front) {
    const { x0, y0, x1, y1 } = lot.bbox;
    const W = x1 - x0 + 1, H = y1 - y0 + 1;
    const allowed = new Uint8Array(W * H);
    let areaCells = 0;
    for (const i of lot.cells) {
      if (an.ink[i]) continue;
      const gx = i % an.gw, gy = (i / an.gw) | 0;
      allowed[(gy - y0) * W + (gx - x0)] = 1; areaCells++;
    }
    const F = FRONT[front] || FRONT.bottom;
    const A = applyFrame(allowed, W, H, F);
    const dt = distT(A.m, A.w, A.h);
    const s = P.setback / mpc;
    const usable = new Uint8Array(A.w * A.h);
    for (let i = 0; i < usable.length; i++) usable[i] = dt[i] > s ? 1 : 0;

    // faixa de acesso livre (4 m) no centro da frente do terreno
    let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) if (A.m[y * A.w + x]) {
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const cxA = (minX + maxX + 1) / 2;
    const half = 2.0 / mpc, depth = Math.min(9 / mpc, 0.32 * (maxY - minY + 1));
    for (let y = Math.max(0, Math.floor(maxY + 1 - depth)); y <= maxY; y++)
      for (let x = Math.max(0, Math.floor(cxA - half)); x < Math.min(A.w, Math.ceil(cxA + half)); x++) usable[y * A.w + x] = 0;

    return { lot, x0, y0, W, H, F, A: { w: A.w, h: A.h }, allowedLocal: allowed, dt, usable, accessA: { x: cxA, y: maxY + 1 }, areaCells };
  }

  function gapOK(c, placed, g) {
    for (const p of placed) {
      const dx = Math.max(p.x - (c.x + c.w), c.x - (p.x + p.w));
      const dy = Math.max(p.y - (c.y + c.h), c.y - (p.y + p.h));
      if (dx < g - 1e-6 && dy < g - 1e-6) return false;
    }
    return true;
  }

  // um retângulo L × W (em células) cabe na área utilizável deste terreno?
  function fitsIn(pl, L, Wd) {
    const w = pl.A.w, h = pl.A.h;
    if (!pl.ii) pl.ii = integral(pl.usable, w, h);
    for (const [rw, rh] of [[L, Wd], [Wd, L]]) {
      const cw = Math.ceil(rw), ch = Math.ceil(rh);
      for (let y = 0; y + ch <= h; y++) for (let x = 0; x + cw <= w; x++)
        if (sumRect(pl.ii, w, x, y, cw, ch) === cw * ch) return true;
    }
    return false;
  }

  // containers encostados nas divisas, em cadeia a partir do acesso (tamanhos variados)
  function perimeterPlace(U, dt, w, h, seq, g, acc) {
    const ii = integral(U, w, h);
    const q = Math.max(1, Math.min(...seq.map(m => m.Wc)) * 0.3);
    const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 22000)));
    const cand = {};
    for (const m of seq) {
      if (cand[m.key]) continue;
      const list = [];
      for (const [rw, rh] of [[m.Lc, m.Wc], [m.Wc, m.Lc]]) {
        const cw = Math.ceil(rw), ch = Math.ceil(rh);
        for (let y = 0; y + ch <= h; y += step) for (let x = 0; x + cw <= w; x += step) {
          if (sumRect(ii, w, x, y, cw, ch) !== cw * ch) continue;
          const cx = x + rw / 2, cy = y + rh / 2;
          list.push({ x, y, w: rw, h: rh, cx, cy, base: Math.round(dt[(cy | 0) * w + (cx | 0)] / q) });
        }
      }
      cand[m.key] = { list, used: new Uint8Array(list.length) };
    }
    const placed = [], rest = [];
    let ref = acc;
    for (const m of seq) {
      const C = cand[m.key];
      let bi = -1, bs = Infinity;
      for (let i = 0; i < C.list.length; i++) {
        if (C.used[i]) continue;
        const c = C.list[i];
        const sc = c.base * 1e6 + Math.hypot(c.cx - ref.x, c.cy - ref.y);
        if (sc >= bs) continue;
        if (!gapOK(c, placed, g)) { C.used[i] = 1; continue; }
        bs = sc; bi = i;
      }
      if (bi < 0) { rest.push(m); continue; }
      C.used[bi] = 1;
      const c = C.list[bi];
      placed.push({ x: c.x, y: c.y, w: c.w, h: c.h, mod: m });
      ref = { x: c.cx, y: c.cy };
    }
    return { placed, rest };
  }

  // fileiras (bandas) de containers, com acoplamento k e corredores (tamanhos variados)
  function rowsPlace(U, w, h, seq, k, gA, cor) {
    const ii = integral(U, w, h);
    const valid = (x, y, rw, rh) => rectFree(ii, w, h, x, y, rw, rh);
    const out = [], q = seq.slice();
    const minW = Math.min(...seq.map(m => m.Wc));
    let y = 0;
    while (y + minW <= h + 1e-6 && q.length) {
      const band = [];
      let x = 0, bandH = 0;
      while (x < w && q.length) {
        let pick = -1;
        for (let j = 0; j < Math.min(q.length, 8); j++) if (valid(x, y, q[j].Lc, q[j].Wc)) { pick = j; break; }
        if (pick < 0) { x += 1; continue; }
        const m = q.splice(pick, 1)[0];
        band.push({ x, y, w: m.Lc, h: m.Wc, mod: m });
        let hh = m.Wc;
        for (let j = 1; j < k; j++) {
          const yy = y + j * m.Wc;
          let ix = -1;
          for (let t = 0; t < Math.min(q.length, 6); t++) if (q[t].key === m.key && q[t].use === m.use) { ix = t; break; }
          if (ix < 0 || !valid(x, yy, m.Lc, m.Wc)) break;
          band.push({ x, y: yy, w: m.Lc, h: m.Wc, mod: q.splice(ix, 1)[0] });
          hh += m.Wc;
        }
        bandH = Math.max(bandH, hh);
        x += m.Lc + gA;
      }
      if (band.length) {
        // centraliza a fileira no espaço livre à direita
        let s = 0;
        while (s < w && band.every(r => valid(r.x + s + 1, r.y, r.w, r.h))) s++;
        const sh = Math.floor(s / 2);
        if (sh) band.forEach(r => { r.x += sh; });
        out.push(...band);
        y += bandH + cor;
      } else y += 1;
    }
    return { placed: out, rest: q };
  }

  function placeSeq(pl, P, seq, mpc) {
    if (!seq.length) return { placed: [], rest: [] };
    seq.forEach(m => { m.Lc = m.L / mpc; m.Wc = m.W / mpc; });
    let res;
    if (P.strategy === 'perimeter') {
      res = perimeterPlace(pl.usable, pl.dt, pl.A.w, pl.A.h, seq, P.gap / mpc, pl.accessA);
    } else {
      let best = null;
      for (const vert of [false, true]) {
        const fr = { flipY: P.start === 'front', transpose: vert };
        const M = applyFrame(pl.usable, pl.A.w, pl.A.h, fr);
        const r = rowsPlace(M.m, M.w, M.h, seq, P.k, P.gapAlong / mpc, P.corridor / mpc);
        r.placed = r.placed.map(q => Object.assign(invRect(q, fr, pl.A.w, pl.A.h), { mod: q.mod }));
        const pref = vert ? pl.A.h > pl.A.w : pl.A.w >= pl.A.h;
        if (!best || r.placed.length > best.placed.length || (r.placed.length === best.placed.length && pref && !best.pref)) best = Object.assign(r, { pref });
      }
      res = best;
    }
    res.placed = res.placed.map(q => Object.assign(invRect(q, pl.F, pl.W, pl.H), { mod: q.mod }));
    return res;
  }

  // maior "clareira" restante no terreno (para rotular a área livre)
  function freeSpot(pl, rectsLocal, mpc) {
    const W = pl.W, H = pl.H;
    const local = pl.allowedLocal.slice();
    const e = 1.0 / mpc;
    for (const r of rectsLocal) {
      for (let y = Math.max(0, Math.floor(r.y - e)); y < Math.min(H, Math.ceil(r.y + r.h + e)); y++)
        for (let x = Math.max(0, Math.floor(r.x - e)); x < Math.min(W, Math.ceil(r.x + r.w + e)); x++) local[y * W + x] = 0;
    }
    const d = distT(local, W, H);
    let bi = -1, bv = 0;
    for (let i = 0; i < d.length; i++) if (d[i] > bv) { bv = d[i]; bi = i; }
    if (bi < 0 || bv * mpc < 2.2) return null;
    return { x: (bi % W) + 0.5, y: ((bi / W) | 0) + 0.5, r: bv };
  }

  // ordem de implantação: em blocos (por uso) ou intercalando os apoios entre os módulos principais
  function orderSeq(mods, mixMode) {
    if (mixMode !== 'spread' || mods.length < 3) return mods;
    const count = {};
    mods.forEach(m => { count[m.use] = (count[m.use] || 0) + 1; });
    const mainUse = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    const main = mods.filter(m => m.use === mainUse), others = mods.filter(m => m.use !== mainUse);
    const res = [];
    let oi = 0;
    for (let i = 0; i < main.length; i++) {
      res.push(main[i]);
      while (oi < others.length && (oi + 1) * main.length / (others.length + 1) <= i + 1) res.push(others[oi++]);
    }
    return res.concat(others.slice(oi));
  }

  function plan(an, o) {
    const P = resolvePurpose(o.purposes || o.purpose, o.purposeText);
    const manual = !!(o.manual && o.manual.length);
    const pool = manual ? manualComps(an, o.manual) : an.comps;
    if (!pool.length) throw new Error('Nenhuma área disponível');
    const V = an.vector;
    // escala: desenho (exata), área total informada ou largura informada (cota)
    const mpc = V ? V.cm : (o.areaM2 ? mpcFromArea(an, pool, o.areaM2) : metersPerCell(an.comps, o.widthM));
    const lots = selectLots(pool, Math.min(6, pool.length), an);
    const prep = lots.map(l => prepareLot(l, an, mpc, P, o.front));
    prep.forEach(pl => {
      if (V) {
        pl.terrainM2 = V.terrainM2 * pl.lot.cells.length / Math.max(1, V.tCells);
        pl.availM2 = V.availM2 * pl.areaCells / Math.max(1, V.aCells);
      } else {
        pl.terrainM2 = pl.availM2 = areaOf(an, pl.lot.cells) * mpc * mpc;
      }
    });
    const availM2 = prep.reduce((a, p) => a + p.availM2, 0);
    const terrainM2 = prep.reduce((a, p) => a + p.terrainM2, 0);
    const workers = Math.max(1, Math.round(o.workers || 1));

    // programa de necessidades com os modelos do catálogo que cabem em algum terreno
    const fitMemo = new Map();
    const fits = (L, W) => {
      const key = L.toFixed(2) + 'x' + W.toFixed(2);
      if (!fitMemo.has(key)) fitMemo.set(key, prep.some(pl => fitsIn(pl, L / mpc, W / mpc)));
      return fitMemo.get(key);
    };
    const needs = program(P.keys, workers, {
      availM2, fits, line: o.line, bed: o.bed, games: o.games, storeM2: o.storeM2, officeN: o.officeN
    });

    // cada necessidade é dividida entre os terrenos proporcionalmente à área disponível
    const shares = prep.map(() => []);
    needs.forEach((nd, ni) => {
      const mods = nd.units.map(u => Object.assign({}, u, { key: unitKey(u), use: nd.use, color: nd.color, need: ni }));
      const al = largestRemainder(mods.length, prep.map(p => p.availM2));
      let c = 0;
      al.forEach((n, li) => { shares[li].push(...mods.slice(c, c + n)); c += n; });
    });

    const k = an.k, ppm = k / mpc;
    const items = [], outLots = [];
    let carry = [];
    const placedByLot = prep.map(() => []);
    prep.forEach((pl, li) => {
      const seq = orderSeq(shares[li], P.mixMode).concat(carry);
      const r = placeSeq(pl, P, seq, mpc);
      placedByLot[li] = r.placed;
      carry = r.rest;
    });
    // o que sobrou: tenta os outros terrenos, que podem ter espaço livre
    if (carry.length && prep.length > 1) {
      prep.forEach((pl, li) => {
        if (!carry.length) return;
        const extra = placeSeq(pl, P, placedByLot[li].map(p => p.mod).concat(carry), mpc);
        if (extra.placed.length > placedByLot[li].length) { placedByLot[li] = extra.placed; carry = extra.rest; }
      });
    }

    prep.forEach((pl, li) => {
      const rects = placedByLot[li];
      const bb = bboxPx(an, pl.lot.bbox);
      rects.forEach(r => items.push({
        x: (r.x + pl.x0) * k, y: (r.y + pl.y0) * k, w: r.w * k, h: r.h * k, lot: li,
        use: r.mod.use, color: r.mod.color, key: r.mod.key, codes: r.mod.codes, line: r.mod.line,
        L: r.mod.L, Wb: r.mod.Wb, eaveFrac: r.mod.eave / r.mod.W, stackable: r.mod.stackable
      }));
      const acc = invPoint(pl.accessA, pl.F, pl.W, pl.H);
      const fs = freeSpot(pl, rects, mpc);
      let cut = null;
      if (pl.lot.cut) {
        const c = pl.lot.cut;
        cut = c.axis === 'x'
          ? { x1: c.at * k, y1: bb.y, x2: c.at * k, y2: bb.y + bb.h }
          : { x1: bb.x, y1: c.at * k, x2: bb.x + bb.w, y2: c.at * k };
      }
      const rp = V ? null : regionPaths(an, pl.lot);
      outLots.push({
        path: rp ? rp.fill : null,
        outline: rp ? rp.outline : null,
        bbox: bb,
        center: { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 },
        areaM2: pl.availM2,
        terrainM2: pl.terrainM2,
        access: { x: (acc.x + pl.x0) * k, y: (acc.y + pl.y0) * k, dir: o.front || 'bottom' },
        free: fs ? { x: (fs.x + pl.x0) * k, y: (fs.y + pl.y0) * k } : null,
        cut,
        count: rects.length
      });
    });

    // empilhamento (2º nível) quando a área não comporta todos os módulos
    let stackedCount = 0;
    const unplacedMods = [];
    for (const m of carry) {
      let host = null;
      if (P.stack && m.stackable) {
        host = items.find(it => !it.stacked && it.key === m.key && it.use === m.use) || items.find(it => !it.stacked && it.key === m.key);
      }
      if (host) { host.stacked = true; host.upper = { use: m.use, color: m.color, key: m.key, codes: m.codes }; stackedCount += m.codes.length; }
      else unplacedMods.push(m);
    }

    // legenda por uso (contagem em módulos) e modelos usados
    const legendMap = new Map();
    const byModel = {};
    const addLeg = (use, color, codes, lot) => {
      const e = legendMap.get(use) || { name: use, color, count: 0, lots: new Set(), byModel: {} };
      codes.forEach(c => {
        e.count++; e.byModel[c] = (e.byModel[c] || 0) + 1;
        const bm = byModel[c] || (byModel[c] = { code: c, count: 0, uses: [] });
        bm.count++;
        if (!bm.uses.includes(use)) bm.uses.push(use);
      });
      e.lots.add(lot);
      legendMap.set(use, e);
    };
    items.forEach(it => {
      addLeg(it.use, it.color, it.codes, it.lot);
      if (it.upper) addLeg(it.upper.use, it.upper.color, it.upper.codes, it.lot);
    });
    const legend = needs.map(nd => legendMap.get(nd.use)).filter(Boolean)
      .filter((e, i, a) => a.indexOf(e) === i);

    const occupiedM2 = items.reduce((a, it) => a + it.L * it.Wb, 0);
    const units = items.reduce((a, it) => a + it.codes.length, 0) + stackedCount;
    const requested = needs.reduce((a, nd) => a + nd.count, 0);
    const footM2 = needs.reduce((a, nd) => a + nd.footM2, 0);
    const unplacedCount = unplacedMods.reduce((a, m) => a + m.codes.length, 0);
    const linesUsed = [...new Set(Object.keys(byModel).map(c => MODELS[c].line))];

    // validador para ajustes manuais (arrastar / girar)
    const allowG = new Uint8Array(an.gw * an.gh);
    lots.forEach(l => l.cells.forEach(i => { if (!an.ink[i]) allowG[i] = 1; }));
    const iiG = integral(allowG, an.gw, an.gh);
    const check = (r, idx, list) => {
      const x = r.x / k, y = r.y / k, w = r.w / k, h = r.h / k;
      if (!rectFree(iiG, an.gw, an.gh, x, y, w, h)) return false;
      for (let j = 0; j < list.length; j++) {
        if (j === idx) continue;
        const p = list[j];
        if (r.x < p.x + p.w - 0.5 && p.x < r.x + r.w - 0.5 && r.y < p.y + p.h - 0.5 && p.y < r.y + r.h - 0.5) return false;
      }
      return true;
    };

    return {
      lots: outLots, items, legend, needs, workers,
      byModel, linesUsed, lineChoice: o.line || 'auto',
      linesLabel: linesUsed.map(l => CAT.LINES[l].tag).join(', ') || '—',
      downsized: needs.flags.downsized, storeMT: needs.flags.storeMT, noFit: !needs.length,
      purposeKeys: P.keys, purposeLabel: P.label, purposeShort: P.shortLabel, purposeLabels: P.labels, why: P.why,
      storeOnly: isStoreOnly(P.keys), storeM2: o.storeM2 == null ? PURPOSES.deposito.storeDefault : o.storeM2,
      layoutName: P.layoutName, freeLabel: P.freeLabel,
      requested, units, stackedCount, unplaced: unplacedCount,
      unplacedUses: unplacedMods.reduce((a, m) => a.concat(m.codes.map(() => m.use)), []),
      areaM2: availM2, terrainM2, builtM2: V ? V.builtM2 : null, footM2,
      occupiedM2, freeM2: Math.max(0, availM2 - occupiedM2), occupancy: availM2 ? occupiedM2 / availM2 : 0,
      pxPerM: ppm, mpc, detected: pool.length, manual, fallback: an.fallback && !manual, vector: !!V,
      setback: P.setback, corridor: P.corridor, check
    };
  }

  root.Planner = {
    analyze, plan, program, fromVector, manualComps, compPath, compOutline, regionPaths, areaOf, bboxPx, unionBox,
    metersPerCell, mpcFromArea, modelsText, fxText, resolvePurpose, PURPOSES, PURPOSE_ORDER: ORDER, RULES, MODELS
  };
})(window);

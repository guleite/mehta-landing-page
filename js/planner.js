/*!
 * Mehta · Motor de análise de planta e distribuição de containers
 * --------------------------------------------------------------
 * Roda 100% no navegador:
 *  1. lê a imagem da planta e separa "tinta" (linhas, textos, hachuras) do fundo,
 *     ou recebe a planta desenhada pelo usuário (terreno e edificações em metros);
 *  2. identifica regiões livres fechadas (terrenos / lotes) e obstáculos;
 *  3. dimensiona a estrutura (sanitários, vestiários, refeitório…) pela quantidade de
 *     trabalhadores e pela finalidade, escolhendo o tamanho de cada módulo;
 *  4. distribui os containers conforme a finalidade (perimetral, fileiras, blocos…).
 */
(function (root) {
  'use strict';

  const MOD_W = 2.44; // largura padrão dos módulos (m)
  // L = comprimento externo; A = área interna útil aproximada
  const SIZES = {
    '3':  { L: 2.99,  A: 6.5,  label: '3 m',  feet: '10 pés' },
    '6':  { L: 6.06,  A: 13.5, label: '6 m',  feet: '20 pés' },
    '12': { L: 12.19, A: 28,   label: '12 m', feet: '40 pés' }
  };
  const SIZE_ORDER = ['12', '6', '3'];

  const C = {
    orange: '#FF7300', slate: '#516672', indigo: '#7D7AB8', amber: '#E9A23B', blue: '#4F8CC9',
    green: '#2E9C6A', brown: '#B8571B', graphite: '#4A4A4A', teal: '#2F9E9A', rose: '#C8577A'
  };

  /* ------------------------------------------------------------------ dimensionamento */

  const ceil = Math.ceil;
  const plural = (n, s, p) => n + ' ' + (n === 1 ? s : (p || s + 's'));
  const turnsFor = w => (w <= 60 ? 1 : w <= 150 ? 2 : 3);

  // necessidade descrita por área (m²), por unidades (camas, chuveiros…) ou por módulos fixos
  const areaNeed = (use, color, m2, crit, sizes) => ({ use, color, kind: 'area', m2, crit, sizes: sizes || ['12', '6', '3'] });
  const unitNeed = (use, color, n, per, crit) => ({ use, color, kind: 'units', n, per, crit });
  const fixedNeed = (use, color, size, n, crit) => ({ use, color, kind: 'fixed', size, n, crit });

  const SAN = { '6': 4, '3': 1 }; // conjuntos de bacia + lavatório por módulo
  const SHW = { '6': 4, '3': 2 }; // chuveiros por módulo

  function sanit(w, per, min, use) {
    const n = Math.max(min || 1, ceil(w / per));
    return unitNeed(use || 'Sanitário', C.indigo, n, SAN, `${plural(n, 'conjunto')} de bacia e lavatório: 1 a cada ${per} pessoas${min > 1 ? `, mínimo de ${min} (masculino e feminino)` : ''}`);
  }
  function shower(w, use) {
    const n = ceil(w / 10);
    return unitNeed(use || 'Vestiário com chuveiros', C.blue, n, SHW, `${plural(n, 'chuveiro')} (1 a cada 10 trabalhadores) e armários individuais`);
  }

  const PURPOSES = {
    canteiro: {
      label: 'Canteiro de obra', icon: 'i-helmet', strategy: 'perimeter', gap: 1.0, setback: 1.0, stack: true,
      layoutName: 'perimetral', freeLabel: 'Pátio de manobra e materiais', mixMode: 'block',
      hint: 'Considere o pico de trabalhadores na obra (próprios e terceirizados).',
      program(w) {
        const adm = Math.max(2, ceil(w / 15)), tr = turnsFor(w), seats = ceil(w / tr);
        const n = [];
        if (w >= 30) n.push(fixedNeed('Portaria / guarita', C.graphite, '3', 1, 'controle de acesso de pessoas e materiais (a partir de 30 trabalhadores)'));
        n.push(areaNeed('Escritório de obra', C.slate, adm * 5, `${plural(adm, 'posto')} de engenharia e administração × 5 m²`, ['6', '12', '3']));
        n.push(fixedNeed('Almoxarifado', C.brown, '6', Math.max(1, ceil(w / 50)), '1 módulo de 6 m a cada 50 trabalhadores'));
        if (w >= 50) n.push(fixedNeed('Ambulatório', C.green, '6', 1, 'primeiros socorros (recomendado a partir de 50 trabalhadores)'));
        n.push(areaNeed('Refeitório', C.amber, seats * 1.2, `${plural(seats, 'lugar', 'lugares')}${tr > 1 ? ` por turno (${tr} turnos)` : ''} × 1,2 m²`, ['12', '6']));
        n.push(shower(w));
        n.push(sanit(w, 20, 1));
        return n;
      },
      why: [
        'Containers junto às divisas, liberando o miolo do terreno para manobra de caminhões, estoque de materiais e frente de obra.',
        'Portaria e escritório de obra posicionados próximos ao acesso, para controle de entrada e recebimento de materiais.',
        'Vestiários, sanitários e refeitório agrupados em sequência, concentrando as ligações hidrossanitárias.'
      ]
    },
    escritorio: {
      label: 'Escritório', icon: 'i-briefcase', strategy: 'rows', k: 2, gapAlong: 1.2, corridor: 2.5, start: 'front', setback: 1.0, stack: true,
      layoutName: 'em blocos acoplados', freeLabel: 'Área livre / estacionamento', mixMode: 'spread',
      hint: 'Pessoas que trabalham no escritório ao mesmo tempo.',
      program(w) {
        const n = [areaNeed('Escritório', C.orange, w * 6, `${plural(w, 'posto')} de trabalho × 6 m²`, ['12', '6', '3'])];
        if (w >= 6) n.push(fixedNeed('Sala de reunião', C.slate, w >= 25 ? '12' : '6', 1, w >= 25 ? 'reuniões de até 12 pessoas' : 'reuniões de até 6 pessoas'));
        n.push(fixedNeed('Copa', C.amber, w > 20 ? '6' : '3', Math.max(1, ceil(w / 40)), 'apoio para café e refeições rápidas'));
        n.push(sanit(w, 20, w > 10 ? 2 : 1));
        return n;
      },
      why: [
        'Módulos acoplados lado a lado formando salas maiores, com corredores de circulação de 2,5 m entre os blocos.',
        'Conjunto implantado próximo ao acesso, reduzindo o percurso de colaboradores e clientes.',
        'Copa, sanitários e sala de reunião distribuídos entre os escritórios para atender todo o conjunto.'
      ]
    },
    alojamento: {
      label: 'Alojamento', icon: 'i-bed', strategy: 'rows', k: 1, gapAlong: 1.5, corridor: 3.0, start: 'back', setback: 1.5, stack: true,
      layoutName: 'em fileiras ventiladas', freeLabel: 'Área de convivência', mixMode: 'spread',
      hint: 'Trabalhadores que vão dormir no alojamento.',
      program(w) {
        const n = [unitNeed('Dormitório', C.orange, w, { '12': 8, '6': 4 }, `${plural(w, 'cama')} em beliches (até 8 por módulo de 12 m, ≈ 3,5 m² por pessoa)`)];
        n.push(sanit(w, 20, 1));
        n.push(shower(w, 'Banheiro com chuveiros'));
        if (w >= 8) n.push(fixedNeed('Lavanderia', C.teal, w > 40 ? '6' : '3', 1, 'lavagem e secagem de roupas'));
        if (w >= 20) n.push(areaNeed('Convivência', C.amber, w * 1.0, `sala de convivência e TV, 1 m² por pessoa`, ['12', '6']));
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
      hint: 'Funcionários que trabalham no depósito (o volume de armazenagem é calculado pela área disponível).',
      program(w, ctx) {
        const storeM2 = Math.max(28, ctx.availM2 * 0.22);
        const eq = Math.max(2, Math.min(80, Math.round(storeM2 / 14.8))); // em módulos de 6 m
        const n = [unitNeed('Depósito', C.orange, eq, { '12': 2, '6': 1 }, `≈ ${Math.round(storeM2)} m² de armazenagem (22% da área disponível), preservando o pátio de manobra`)];
        n.push(fixedNeed('Escritório / controle', C.slate, w > 3 ? '6' : '3', 1, 'controle de entrada e saída do estoque'));
        n.push(sanit(w, 20, 1));
        return n;
      },
      why: [
        'Containers alinhados a partir do fundo do terreno, com portas voltadas para uma faixa de manobra de 8 m.',
        'Layout linear facilita carga, descarga e o controle do estoque.',
        'Módulo de controle no fim da linha, mais próximo do acesso.'
      ]
    },
    refeitorio: {
      label: 'Refeitório', icon: 'i-utensils', strategy: 'rows', k: 3, gapAlong: 1.5, corridor: 3.0, start: 'front', setback: 1.0, stack: false,
      layoutName: 'em salões acoplados', freeLabel: 'Área externa', mixMode: 'block',
      hint: 'Trabalhadores atendidos pelo refeitório (os turnos são calculados automaticamente).',
      program(w) {
        const tr = turnsFor(w), seats = ceil(w / tr);
        const n = [areaNeed('Salão', C.orange, seats * 1.2, `${plural(seats, 'lugar', 'lugares')} por turno${tr > 1 ? ` (${tr} turnos para ${w} pessoas)` : ''} × 1,2 m²`, ['12', '6'])];
        n.push(fixedNeed('Cozinha', C.amber, seats <= 60 ? '6' : '12', seats > 150 ? 2 : 1, 'preparo e distribuição das refeições'));
        n.push(sanit(seats, 40, 2, 'WC'));
        return n;
      },
      why: [
        'Módulos acoplados em blocos de três, formando salões amplos e contínuos.',
        'Cozinha anexa ao salão, com instalações hidráulicas agrupadas.',
        'Corredores de 3 m para fluxo de entrada e saída nos horários de pico.'
      ]
    },
    vestiario: {
      label: 'Vestiário / Banheiro', icon: 'i-shower', strategy: 'rows', k: 2, gapAlong: 1.2, corridor: 2.0, start: 'front', setback: 1.0, stack: false,
      layoutName: 'em pares acoplados', freeLabel: 'Área livre', mixMode: 'spread',
      hint: 'Trabalhadores que usarão vestiários e banheiros no maior turno.',
      program(w) {
        return [shower(w, 'Vestiário'), sanit(w, 20, w > 10 ? 2 : 1, 'Banheiro')];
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
      program(w) {
        const lojas = Math.max(1, ceil(w / 3));
        const n = [fixedNeed('Loja / quiosque', C.orange, '6', lojas, '1 loja de 6 m a cada 3 funcionários')];
        if (w >= 9) n.push(fixedNeed('Depósito de apoio', C.brown, '6', 1, 'estoque das lojas'));
        n.push(sanit(w, 10, 2, 'WC'));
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
      program(w) {
        const st = Math.max(2, ceil(w / 2));
        return [
          fixedNeed('Apoio / bilheteria', C.slate, '6', 1, 'credenciamento, bilheteria e apoio à organização'),
          fixedNeed('Estande', C.orange, '3', st, '1 estande a cada 2 integrantes da equipe'),
          sanit(w, 10, 2, 'WC')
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
      program(w) {
        return [
          unitNeed('Sala de aula', C.orange, w, { '12': 20, '6': 10 }, `${plural(w, 'pessoa')}, até 20 por sala de 12 m (≈ 1,4 m² por aluno)`),
          fixedNeed('Coordenação', C.slate, w >= 60 ? '12' : '6', 1, 'coordenação e sala dos professores'),
          sanit(w, 25, 2, 'WC')
        ];
      },
      why: [
        'Salas em fileiras afastadas 4 m entre si, formando pátios sombreados e bem ventilados.',
        'Implantação a partir dos fundos, afastando as salas do ruído da rua.',
        'Coordenação e sanitários distribuídos para atender todas as salas.'
      ]
    },
    saude: {
      label: 'Saúde', icon: 'i-cross', strategy: 'rows', k: 2, gapAlong: 1.5, corridor: 3.0, start: 'front', setback: 1.0, stack: false,
      layoutName: 'em blocos acoplados', freeLabel: 'Área de espera externa', mixMode: 'spread',
      hint: 'Profissionais de saúde e equipe de apoio.',
      program(w) {
        const n = [
          fixedNeed('Consultório', C.orange, '6', Math.max(1, ceil(w / 2)), '1 consultório a cada 2 profissionais'),
          fixedNeed('Recepção / espera', C.slate, w > 6 ? '12' : '6', 1, 'recepção e espera de pacientes')
        ];
        if (w >= 6) n.push(fixedNeed('DML / expurgo', C.teal, '3', 1, 'material de limpeza e expurgo'));
        n.push(sanit(w, 10, 2, 'WC'));
        return n;
      },
      why: [
        'Consultórios acoplados em pares, otimizando instalações e fluxos internos.',
        'Conjunto próximo ao acesso, facilitando a chegada de pacientes.',
        'Corredores de 3 m compatíveis com macas e cadeiras de rodas.'
      ]
    },
    outro: {
      label: 'Outro', icon: 'i-dots', strategy: 'rows', k: 1, gapAlong: 1.5, corridor: 2.5, start: 'front', setback: 1.0, stack: true,
      layoutName: 'em fileiras', freeLabel: 'Área livre', mixMode: 'block',
      hint: 'Pessoas que usarão a estrutura ao mesmo tempo.',
      program(w) {
        return [areaNeed('Módulo de uso geral', C.orange, w * 5, `${plural(w, 'pessoa')} × 5 m²`, ['6', '12', '3']), sanit(w, 20, 1)];
      },
      why: [
        'Módulos organizados em fileiras regulares, otimizando o aproveitamento do terreno.',
        'Corredores de 2,5 m garantem circulação e acesso para manutenção.',
        'Disposição modular permite ampliar o conjunto no futuro.'
      ]
    }
  };

  // tamanho permitido mais próximo (para baixo) quando o desejado não cabe no terreno
  function downSize(sk, fit) {
    const i = SIZE_ORDER.indexOf(sk);
    for (let j = i; j < SIZE_ORDER.length; j++) if (fit.has(SIZE_ORDER[j])) return SIZE_ORDER[j];
    for (let j = i - 1; j >= 0; j--) if (fit.has(SIZE_ORDER[j])) return SIZE_ORDER[j];
    return null;
  }

  // converte uma necessidade em módulos (lista de chaves de tamanho)
  function needToSizes(nd, fit) {
    const out = [];
    if (nd.kind === 'fixed') {
      const s = downSize(nd.size, fit);
      if (!s) return out;
      const mult = Math.max(1, Math.round(SIZES[nd.size].L / SIZES[s].L));
      for (let i = 0; i < nd.n * mult; i++) out.push(s);
      return out;
    }
    if (nd.kind === 'area') {
      let opts = nd.sizes.filter(s => fit.has(s));
      if (!opts.length) { const s = downSize(nd.sizes[0], fit); if (s) opts = [s]; else return out; }
      opts.sort((a, b) => SIZES[b].A - SIZES[a].A);
      let rem = nd.m2;
      for (const s of opts) while (rem >= SIZES[s].A * 0.85) { out.push(s); rem -= SIZES[s].A; }
      if (rem > 0.5 || !out.length) {
        const asc = opts.slice().reverse();
        out.push(asc.find(s => SIZES[s].A >= rem) || opts[0]);
      }
      return out;
    }
    // unidades (camas, chuveiros, conjuntos sanitários…)
    let opts = Object.keys(nd.per).filter(s => fit.has(s));
    if (!opts.length) {
      const s = downSize(Object.keys(nd.per).sort((a, b) => SIZES[b].L - SIZES[a].L)[0], fit);
      if (!s) return out;
      const ref = Object.keys(nd.per)[0], cap = Math.max(1, Math.floor(nd.per[ref] * SIZES[s].L / SIZES[ref].L));
      for (let i = 0; i < ceil(nd.n / cap); i++) out.push(s);
      return out;
    }
    opts.sort((a, b) => nd.per[b] - nd.per[a]);
    let rem = nd.n;
    const big = opts[0];
    while (rem >= nd.per[big] * 0.75) { out.push(big); rem -= nd.per[big]; }
    if (rem > 0) {
      const asc = opts.slice().reverse();
      out.push(asc.find(s => nd.per[s] >= rem) || big);
    }
    return out;
  }

  /**
   * Programa de necessidades: lista de necessidades com os módulos de cada uma.
   * fit = tamanhos de módulo que cabem no terreno.
   */
  function program(purpose, workers, ctx) {
    const P = PURPOSES[purpose] || PURPOSES.outro;
    const w = Math.max(1, Math.round(workers || 1));
    const fit = (ctx && ctx.fit) || new Set(SIZE_ORDER);
    const needs = P.program(w, Object.assign({ availM2: 0 }, ctx || {}));
    needs.forEach(nd => {
      nd.sizes = needToSizes(nd, fit);
      nd.count = nd.sizes.length;
      nd.bySize = {};
      nd.sizes.forEach(s => { nd.bySize[s] = (nd.bySize[s] || 0) + 1; });
      nd.footM2 = nd.sizes.reduce((a, s) => a + SIZES[s].L * MOD_W, 0);
    });
    return needs.filter(nd => nd.count > 0);
  }

  const sizesText = bySize => SIZE_ORDER.filter(s => bySize[s]).map(s => `${bySize[s]} × ${SIZES[s].label}`).join(' + ');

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

  // algum módulo deste tamanho cabe no terreno?
  function fitsIn(pl, sk, mpc) {
    const w = pl.A.w, h = pl.A.h;
    if (!pl.ii) pl.ii = integral(pl.usable, w, h);
    const L = SIZES[sk].L / mpc, Wd = MOD_W / mpc;
    for (const [rw, rh] of [[L, Wd], [Wd, L]]) {
      const cw = Math.ceil(rw), ch = Math.ceil(rh);
      for (let y = 0; y + ch <= h; y++) for (let x = 0; x + cw <= w; x++)
        if (sumRect(pl.ii, w, x, y, cw, ch) === cw * ch) return true;
    }
    return false;
  }

  // containers encostados nas divisas, em cadeia a partir do acesso (tamanhos variados)
  function perimeterPlace(U, dt, w, h, seq, Wc, g, acc) {
    const ii = integral(U, w, h);
    const q = Math.max(1, Wc * 0.3);
    const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 22000)));
    const cand = {};
    for (const m of seq) {
      if (cand[m.key]) continue;
      const list = [];
      for (const [rw, rh] of [[m.Lc, Wc], [Wc, m.Lc]]) {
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
  function rowsPlace(U, w, h, seq, Wc, k, gA, cor) {
    const ii = integral(U, w, h);
    const valid = (x, y, rw, rh) => rectFree(ii, w, h, x, y, rw, rh);
    const out = [], q = seq.slice();
    let y = 0;
    while (y + Wc <= h + 1e-6 && q.length) {
      const band = [];
      let x = 0;
      while (x < w && q.length) {
        let pick = -1;
        for (let j = 0; j < Math.min(q.length, 8); j++) if (valid(x, y, q[j].Lc, Wc)) { pick = j; break; }
        if (pick < 0) { x += 1; continue; }
        const m = q.splice(pick, 1)[0];
        band.push({ x, y, w: m.Lc, h: Wc, mod: m });
        for (let j = 1; j < k; j++) {
          const yy = y + j * Wc;
          let ix = -1;
          for (let t = 0; t < Math.min(q.length, 6); t++) if (q[t].key === m.key && q[t].use === m.use) { ix = t; break; }
          if (ix < 0 || !valid(x, yy, m.Lc, Wc)) break;
          band.push({ x, y: yy, w: m.Lc, h: Wc, mod: q.splice(ix, 1)[0] });
        }
        x += m.Lc + gA;
      }
      if (band.length) {
        // centraliza a fileira no espaço livre à direita
        let s = 0;
        while (s < w && band.every(r => valid(r.x + s + 1, r.y, r.w, r.h))) s++;
        const sh = Math.floor(s / 2);
        if (sh) band.forEach(r => { r.x += sh; });
        out.push(...band);
        y += k * Wc + cor;
      } else y += 1;
    }
    return { placed: out, rest: q };
  }

  function placeSeq(pl, P, seq, mpc) {
    if (!seq.length) return { placed: [], rest: [] };
    const Wd = MOD_W / mpc;
    seq.forEach(m => { m.Lc = SIZES[m.key].L / mpc; });
    let res;
    if (P.strategy === 'perimeter') {
      res = perimeterPlace(pl.usable, pl.dt, pl.A.w, pl.A.h, seq, Wd, P.gap / mpc, pl.accessA);
    } else {
      let best = null;
      for (const vert of [false, true]) {
        const fr = { flipY: P.start === 'front', transpose: vert };
        const M = applyFrame(pl.usable, pl.A.w, pl.A.h, fr);
        const r = rowsPlace(M.m, M.w, M.h, seq, Wd, P.k, P.gapAlong / mpc, P.corridor / mpc);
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
    const P = PURPOSES[o.purpose] || PURPOSES.outro;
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

    // tamanhos de módulo que cabem em algum terreno e programa de necessidades
    const fit = new Set(SIZE_ORDER.filter(sk => prep.some(pl => fitsIn(pl, sk, mpc))));
    const needs = fit.size ? program(o.purpose, workers, { availM2, fit }) : [];

    // cada necessidade é dividida entre os terrenos proporcionalmente à área disponível
    const shares = prep.map(() => []);
    needs.forEach((nd, ni) => {
      const mods = nd.sizes.map(key => ({ key, use: nd.use, color: nd.color, need: ni }));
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
        use: r.mod.use, color: r.mod.color, key: r.mod.key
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
      if (P.stack) {
        host = items.find(it => !it.stacked && it.key === m.key && it.use === m.use) || items.find(it => !it.stacked && it.key === m.key);
      }
      if (host) { host.stacked = true; host.upper = { use: m.use, color: m.color, key: m.key }; stackedCount++; }
      else unplacedMods.push(m);
    }

    // legenda por uso
    const legendMap = new Map();
    const addLeg = (use, color, key, lot) => {
      const e = legendMap.get(use) || { name: use, color, count: 0, lots: new Set(), bySize: {} };
      e.count++; e.lots.add(lot); e.bySize[key] = (e.bySize[key] || 0) + 1;
      legendMap.set(use, e);
    };
    items.forEach(it => {
      addLeg(it.use, it.color, it.key, it.lot);
      if (it.upper) addLeg(it.upper.use, it.upper.color, it.upper.key, it.lot);
    });
    const legend = needs.map(nd => legendMap.get(nd.use)).filter(Boolean)
      .filter((e, i, a) => a.indexOf(e) === i);

    const occupiedM2 = items.reduce((a, it) => a + SIZES[it.key].L * MOD_W, 0);
    const units = items.length + stackedCount;
    const requested = needs.reduce((a, nd) => a + nd.count, 0);
    const footM2 = needs.reduce((a, nd) => a + nd.footM2, 0);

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

    const sizesUsed = SIZE_ORDER.filter(s => items.some(it => it.key === s || (it.upper && it.upper.key === s)));
    return {
      lots: outLots, items, legend, needs, workers,
      sizesUsed, sizeLabel: sizesUsed.map(s => SIZES[s].label).join(' / ') || '—',
      fit: SIZE_ORDER.filter(s => fit.has(s)), noTwelve: !fit.has('12') && fit.size > 0, noFit: !fit.size,
      purposeKey: o.purpose, purposeLabel: P.label, layoutName: P.layoutName, freeLabel: P.freeLabel,
      requested, units, stackedCount, unplaced: unplacedMods.length,
      unplacedUses: unplacedMods.map(m => m.use),
      areaM2: availM2, terrainM2, builtM2: V ? V.builtM2 : null, footM2,
      occupiedM2, freeM2: Math.max(0, availM2 - occupiedM2), occupancy: availM2 ? occupiedM2 / availM2 : 0,
      pxPerM: ppm, mpc, detected: pool.length, manual, fallback: an.fallback && !manual, vector: !!V,
      setback: P.setback, corridor: P.corridor, check
    };
  }

  root.Planner = {
    analyze, plan, program, fromVector, manualComps, compPath, compOutline, regionPaths, areaOf, bboxPx, unionBox,
    metersPerCell, mpcFromArea, sizesText, PURPOSES, SIZES, SIZE_ORDER, MOD_W
  };
})(window);

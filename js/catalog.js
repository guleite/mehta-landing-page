/*!
 * Mehta · Catálogo de modelos-padrão
 * ---------------------------------
 * Medidas: catálogos "Modelos-Padrão MT" e "Modelos-Padrão CE" (21/08/2025) e
 * "Modelos-Padrão MGM séries 200 e 300" (17/09/2025).
 * Usos, louças e chuveiros: fichas dos modelos em mehta.com.br/solucoes-modulares-mehta.
 *
 * L = comprimento externo (m) · W = largura externa (m) · H = altura externa (m)
 * hi = pé-direito interno (MGM: altura interna até a base da tesoura)
 * A = área interna útil aproximada (m²)
 * fx = louças e chuveiros: v vasos · m mictórios · l lavatórios · c chuveiros/duchas
 */
(function (root) {
  'use strict';

  const LINES = {
    MT: {
      name: 'Containers Marítimos', tag: 'Linha MT', kind: 'Container marítimo',
      about: 'Containers marítimos recondicionados de 10, 20 e 40 pés, para mobilizações rápidas.'
    },
    CE: {
      name: 'Módulos Habitáveis', tag: 'Linha CE', kind: 'Módulo habitável',
      about: 'Estrutura metálica e termopainéis, para escritórios, vestiários, banheiros e apoios.'
    },
    MSM: {
      name: 'Mini Sanitários Modulares', tag: 'Linha CE 180', kind: 'Mini sanitário modular',
      about: 'Cabines sanitárias compactas de 1,80 × 1,80 m, ideais para pequenos apoios.'
    },
    MGM: {
      name: 'Mini Galpões Modulares', tag: 'Linha MGM', kind: 'Mini galpão modular',
      about: 'Estrutura em aço galvanizado, paredes em termopainéis e cobertura em telha sanduíche.'
    }
  };

  // séries: dimensões gerais dos catálogos
  const SERIES = {
    MT300: { line: 'MT', L: 3.00, W: 2.44, H: 2.59, hi: 2.39, feet: '10 pés' },
    MT600: { line: 'MT', L: 6.06, W: 2.44, H: 2.59, hi: 2.39, feet: '20 pés' },
    MT1200: { line: 'MT', L: 12.12, W: 2.44, H: 2.59, hi: 2.39, feet: '40 pés' },
    CE180: { line: 'MSM', L: 1.80, W: 1.80, H: 2.84, hi: 2.50 },
    CE300: { line: 'CE', L: 3.00, W: 2.44, H: 2.92, hi: 2.55 },
    CE600: { line: 'CE', L: 6.12, W: 2.44, H: 2.92, hi: 2.55 }
  };

  const MODELS = {};
  const img = code => 'assets/modulos/' + code.toLowerCase().replace(/\./g, '-') + '.webp';
  const name = code => code.replace(/^([A-Z]+)(\d)/, '$1 $2');

  // área interna aproximada: desconto das paredes (MT 0,15 m; CE 0,12 m)
  function addBox(code, series, use, desc, fx, feats, role) {
    const s = SERIES[series];
    const t = s.line === 'MT' ? 0.15 : 0.12;
    MODELS[code] = {
      code, name: name(code), series, line: s.line, L: s.L, W: s.W, H: s.H, hi: s.hi, feet: s.feet || null,
      A: +((s.L - t) * (s.W - t)).toFixed(1), use, desc, fx: fx || {}, feats, role: role || null, img: img(code)
    };
  }

  const f = (...keys) => keys;

  /* ---------------- Linha MT · Containers marítimos ---------------- */
  addBox('MT300', 'MT300', 'Depósito', 'Container marítimo de 10 pés recondicionado para uso como depósito: solução simples para armazenamento.', null, f());
  addBox('MT301', 'MT300', 'Almoxarifado', 'Container marítimo de 10 pés recondicionado, ideal para almoxarifado. Conta com instalações elétricas.', null, f('ele'));
  addBox('MT301.1', 'MT300', 'Escritório com banheiro', 'Container de 10 pés para escritório com banheiro: 1 lavatório, 1 vaso sanitário, 1 ducha fria e exaustão. Paredes em EPS e PVC, forro em EPS.', { v: 1, l: 1, c: 1 }, f('iso', 'ele', 'hid', 'exa'));
  addBox('MT302', 'MT300', 'Escritório', 'Container de 10 pés para escritório, com isolamento termoacústico em EPS e revestimento interno em PVC.', null, f('iso', 'ele'));
  addBox('MT304', 'MT300', 'Banheiro com sanitários e duchas', 'Banheiro de 10 pés com 1 lavatório, 1 vaso sanitário, 1 mictório e 2 duchas frias.', { l: 1, v: 1, m: 1, c: 2 }, f('ele', 'hid'));
  addBox('MT305', 'MT300', 'Banho', 'Banho de 10 pés com 3 duchas frias.', { c: 3 }, f('ele', 'hid'));
  addBox('MT306', 'MT300', 'Banheiro', 'Banheiro de 10 pés com 1 lavatório, 3 vasos sanitários e 1 mictório.', { l: 1, v: 3, m: 1 }, f('ele', 'hid'));
  addBox('MT600', 'MT600', 'Depósito', 'Container marítimo de 20 pés recondicionado para uso como depósito.', null, f());
  addBox('MT601.1', 'MT600', 'Almoxarifado', 'Container marítimo de 20 pés recondicionado, ideal para almoxarifado. Conta com instalações elétricas.', null, f('ele'));
  addBox('MT602', 'MT600', 'Escritório', 'Container de 20 pés para escritório. Paredes revestidas com EPS e PVC e forro em EPS.', null, f('iso', 'ele'));
  addBox('MT603', 'MT600', 'Escritório com banheiro', 'Escritório de 20 pés com banheiro: 1 lavatório, 1 vaso sanitário, 1 ducha fria e exaustão.', { v: 1, l: 1, c: 1 }, f('iso', 'ele', 'hid', 'exa'));
  addBox('MT604.2', 'MT600', 'Banheiro com sanitários e duchas', 'Banheiro de 20 pés com 2 lavatórios, 2 vasos sanitários, 2 mictórios e 4 duchas frias.', { l: 2, v: 2, m: 2, c: 4 }, f('ele', 'hid'));
  addBox('MT605.2', 'MT600', 'Banho', 'Banho de 20 pés com 6 duchas frias.', { c: 6 }, f('ele', 'hid'));
  addBox('MT606', 'MT600', 'Banheiro', 'Banheiro de 20 pés com 2 lavatórios, 6 vasos sanitários e 2 mictórios.', { l: 2, v: 6, m: 2 }, f('ele', 'hid'));
  addBox('MT1200', 'MT1200', 'Depósito', 'Container marítimo de 40 pés recondicionado para uso como depósito.', null, f());

  /* ---------------- Mini sanitários · CE 180 ---------------- */
  addBox('CE183.1', 'CE180', 'Banheiro', 'Mini sanitário com 1 vaso sanitário e 1 lavatório.', { v: 1, l: 1 }, f('iso', 'ele', 'hid'));
  addBox('CE184', 'CE180', 'Banheiro com chuveiro', 'Mini sanitário com box de chuveiro elétrico, vaso sanitário e lavatório.', { c: 1, v: 1, l: 1 }, f('iso', 'ele', 'hid'));
  addBox('CE185', 'CE180', 'Banho', 'Mini sanitário com 2 boxes de chuveiro elétrico.', { c: 2 }, f('iso', 'ele', 'hid'));
  addBox('CE186', 'CE180', 'Lavabos', 'Dois lavabos, cada um com lavatório e vaso sanitário.', { v: 2, l: 2 }, f('iso', 'ele', 'hid'));

  /* ---------------- Linha CE · Módulos habitáveis ---------------- */
  const CE_F = f('iso', 'ele', 'ac');
  addBox('CE300', 'CE300', 'Escritório', 'Módulo central de 3 m: acopla-se a outros dois módulos para formar uma sala contínua.', null, CE_F, 'mid');
  addBox('CE301', 'CE300', 'Escritório', 'Módulo de extremidade de 3 m: acopla-se a outro módulo para formar uma sala maior.', null, CE_F, 'end');
  addBox('CE302', 'CE300', 'Escritório', 'Módulo independente de 3 m para escritório e apoios.', null, CE_F, 'single');
  addBox('CE303', 'CE300', 'Escritório com banheiro', 'Escritório de 3 m com banheiro: 1 lavatório, 1 vaso sanitário e 1 chuveiro elétrico.', { l: 1, v: 1, c: 1 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE303.1', 'CE300', 'Escritório com banheiro', 'Escritório de 3 m com banheiro: 1 lavatório e 1 vaso sanitário.', { l: 1, v: 1 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE304', 'CE300', 'Banheiro com chuveiro', 'Banheiro de 3 m com 1 lavatório, 1 vaso sanitário, 1 mictório e 2 chuveiros elétricos.', { l: 1, v: 1, m: 1, c: 2 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE305', 'CE300', 'Banho', 'Banho de 3 m com 3 chuveiros elétricos.', { c: 3 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE306', 'CE300', 'Banheiro', 'Banheiro de 3 m com 2 lavatórios, 3 vasos sanitários e 1 mictório.', { l: 2, v: 3, m: 1 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE600', 'CE600', 'Escritório', 'Módulo central de 6 m: acopla-se a mais dois módulos para formar salões contínuos. Instalações elétricas e hidráulicas.', null, f('iso', 'ele', 'ac', 'hid'), 'mid');
  addBox('CE601', 'CE600', 'Escritório', 'Módulo de extremidade de 6 m: acopla-se a mais um módulo para formar salas amplas. Instalações elétricas e hidráulicas.', null, f('iso', 'ele', 'ac', 'hid'), 'end');
  addBox('CE602', 'CE600', 'Escritório', 'Módulo independente de 6 m para escritório e apoios. Instalações elétricas e hidráulicas.', null, f('iso', 'ele', 'ac', 'hid'), 'single');
  addBox('CE603', 'CE600', 'Escritório com banheiro', 'Escritório de 6 m com banheiro: 1 lavatório, 1 vaso sanitário e 1 chuveiro elétrico.', { l: 1, v: 1, c: 1 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE603.1', 'CE600', 'Escritório com banheiro', 'Escritório de 6 m com banheiro: 1 lavatório e 1 vaso sanitário.', { l: 1, v: 1 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE604', 'CE600', 'Banheiro com sanitários e chuveiros', 'Banheiro de 6 m com 2 lavatórios, 2 vasos sanitários, 2 mictórios e 4 chuveiros elétricos.', { l: 2, v: 2, m: 2, c: 4 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE605', 'CE600', 'Banho', 'Banho de 6 m com 6 chuveiros elétricos.', { c: 6 }, f('iso', 'ele', 'ac', 'hid'));
  addBox('CE606', 'CE600', 'Banheiro', 'Banheiro de 6 m com 2 lavatórios, 6 vasos sanitários e 2 mictórios.', { l: 2, v: 6, m: 2 }, f('iso', 'ele', 'ac', 'hid'));

  /* ---------------- Linha MGM · Mini galpões (séries 200 e 300) ---------------- */
  const MGM = {
    2: { W: 3.80, Wi: 3.64, H: 3.41 },
    3: { W: 5.62, Wi: 5.46, H: 3.50 }
  };
  const MGM_LIST = [];
  for (const s of [2, 3]) {
    for (let n = 2; n <= 12; n++) {
      const code = `MGM${s}${String(n).padStart(2, '0')}.1`;
      const L = +(3.80 + (n - 2) * 1.82).toFixed(2);
      const S = MGM[s];
      MODELS[code] = {
        code, name: name(code), series: `MGM${s}00`, line: 'MGM', L, W: S.W, H: S.H, hi: 2.79, eave: 1.20,
        A: +(S.Wi * (L - 0.16)).toFixed(1), use: 'Galpão modular',
        desc: `Mini galpão de ${s} × ${n} vãos, ${L.toFixed(2).replace('.', ',')} × ${S.W.toFixed(2).replace('.', ',')} m, com beiral de 1,20 m e instalações elétricas. Ideal para alojamentos, refeitórios, áreas de vivência, escritórios e almoxarifados. Fundação não inclusa.`,
        fx: {}, feats: f('iso', 'ele'), vaos: `${s} × ${n}`, img: img(code)
      };
      MGM_LIST.push(MODELS[code]);
    }
  }
  MGM_LIST.sort((a, b) => a.A - b.A || a.L - b.L);

  const FEATS = {
    iso: 'Isolamento térmico',
    ele: 'Instalação elétrica',
    hid: 'Instalação hidrossanitária',
    ac: 'Tomada para ar-condicionado',
    exa: 'Sistema de exaustão'
  };

  root.MehtaCatalog = { LINES, SERIES, MODELS, MGM_LIST, FEATS };
})(window);

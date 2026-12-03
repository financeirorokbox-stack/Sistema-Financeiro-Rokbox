const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// Balancete de MÊS REABERTO (fora de mesesFechados, mesmo tendo foto crFechado/cpFechado/balanceteFechado antiga):
//  (1) faz o gross-up dos estornos AO VIVO (linha ESTORNOS aparece) — senão o Balancete não bate com o CP;
//  (2) NÃO sobrepõe a foto antiga do Balancete (recalcula ao vivo).
// Mês OFICIALMENTE fechado (em mesesFechados) NÃO muda: out continua pela foto balanceteFechado; jun–set seguem ao vivo
// com o gross-up pulado (como já era). Prova antes×depois: a ÚNICA diferença entre os dois cenários é nov entrar ou não
// em mesesFechados (= o reabrir); out e set saem IDÊNTICOS.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _exportBalancete === 'function' && typeof _ehEstornoNetado === 'function', { timeout: 60000 });
}

// soma por mês → "tipo|grupo" (pra comparar meses inteiros e isolar a linha ESTORNOS)
const AGG = `(rows) => { const m = {}; rows.forEach(r => { const k = r.mes + '|' + r.tipo + '|' + r.grupo; m[k] = +(( (m[k]||0) + (+r.valor||0) )).toFixed(2); }); return m; }`;

test('mês reaberto faz gross-up e ignora foto antiga; out (foto) e set ficam idênticos antes×depois', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate((AGGsrc) => {
    const agg = eval(AGGsrc);
    const _o = { eb: extratoBancario, dl: debitoLinks, cp: contasPagar, co: compras, rl: receitaLinks, ra: receitasAvulsas, si: saldosIniciais, bf: balanceteFechado, mf: mesesFechados };
    // dados sintéticos
    extratoBancario = [
      { id: 'EX_OUT', data: '2026-10-15', valor: 1000, banco: 'ITAU' }, // crédito de out AO VIVO (não deve aparecer: out vem da foto)
      { id: 'EX_NOV', data: '2026-11-15', valor: 2000, banco: 'ITAU' }  // crédito de nov
    ];
    debitoLinks = {}; compras = []; receitaLinks = {}; receitasAvulsas = []; saldosIniciais = {};
    // foto antiga do Balancete de outubro (feita à mão) — linha-marcador bem diferente do ao vivo
    balanceteFechado = { '2026-10': [ { mes: '2026-10', emp: 'RK', tipo: 'R', grupo: 'FOTO-OUT', sub: 'foto oficial', col: '(sem coleção)', valor: 99999 } ] };
    // estornos pagos: nov (reaberto), set (fechado s/ foto), out (fechado c/ foto)
    contasPagar = [
      { fornecedor: 'PayPal', descricao: 'ESTORNO', categoria: 'ESTORNO', _origemEstorno: true, pago: true, dataPag: '2026-11-20', valor: 13830.83, empresa: 'Rokbox' },
      { fornecedor: 'PayPal', descricao: 'ESTORNO', categoria: 'ESTORNO', _origemEstorno: true, pago: true, dataPag: '2026-09-20', valor: 500.00,   empresa: 'Rokbox' },
      { fornecedor: 'PayPal', descricao: 'ESTORNO', categoria: 'ESTORNO', _origemEstorno: true, pago: true, dataPag: '2026-10-20', valor: 300.00,   empresa: 'Rokbox' }
    ];
    // DEPOIS (atual): nov REABERTO (fora de mesesFechados)
    mesesFechados = ['2026-09', '2026-10'];
    const depois = agg(_exportBalancete().rows);
    // ANTES (comportamento antigo p/ nov): nov tratado como FECHADO
    mesesFechados = ['2026-09', '2026-10', '2026-11'];
    const antes = agg(_exportBalancete().rows);
    const r = { depois, antes };
    extratoBancario = _o.eb; debitoLinks = _o.dl; contasPagar = _o.cp; compras = _o.co; receitaLinks = _o.rl; receitasAvulsas = _o.ra; saldosIniciais = _o.si; balanceteFechado = _o.bf; mesesFechados = _o.mf;
    return r;
  }, AGG);

  // (1) nov REABERTO grosseia o estorno → linha ESTORNOS = 13.830,83 (não existia no "antes")
  expect(r.depois['2026-11|D|ESTORNOS'], 'nov reaberto: despesa ESTORNOS entra ao vivo').toBeCloseTo(13830.83, 2);
  expect(r.antes['2026-11|D|ESTORNOS'] || 0, 'nov como fechado: sem ESTORNOS (comportamento antigo)').toBe(0);
  // o gross-up devolve o MESMO valor na receita do gateway (par netado, saldo não muda)
  const recNovDepois = Object.keys(r.depois).filter(k => k.startsWith('2026-11|R|')).reduce((s, k) => s + r.depois[k], 0);
  const recNovAntes  = Object.keys(r.antes ).filter(k => k.startsWith('2026-11|R|')).reduce((s, k) => s + r.antes[k], 0);
  expect(+(recNovDepois - recNovAntes).toFixed(2), 'receita de nov sobe exatamente o estorno (par netado)').toBeCloseTo(13830.83, 2);

  // (2) out vem da FOTO (overlay), nunca do ao vivo: aparece a linha-marcador 99999 e NÃO o crédito ao vivo de 1000
  expect(r.depois['2026-10|R|FOTO-OUT'], 'out = foto balanceteFechado').toBeCloseTo(99999, 2);
  const temCreditoVivoOut = Object.keys(r.depois).some(k => k.startsWith('2026-10|') && k !== '2026-10|R|FOTO-OUT');
  expect(temCreditoVivoOut, 'out NÃO traz linha ao vivo (só a foto)').toBe(false);

  // (3) PROVA antes×depois: out e set (jun–set) saem IDÊNTICOS — a única coisa que muda é nov
  const soMes = (o, mes) => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(mes + '|')));
  expect(soMes(r.depois, '2026-10'), 'outubro idêntico antes×depois').toEqual(soMes(r.antes, '2026-10'));
  expect(soMes(r.depois, '2026-09'), 'setembro idêntico antes×depois').toEqual(soMes(r.antes, '2026-09'));
  // set fechado sem foto: gross-up pulado nos DOIS (como já era) → nunca tem ESTORNOS
  expect(r.depois['2026-09|D|ESTORNOS'], 'set fechado: sem ESTORNOS (inalterado)').toBeUndefined();
});

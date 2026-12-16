const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// PLACAR (placar.html) — período de vários meses (acumulado).
// Dados sintéticos injetados direto (não dependem do snapshot): 3 meses, 3 vendedores.
// jun: A 1000 / B 2000(dev 100)=1900 / C 300   -> 3200
// jul: A 500  / B 1500                          -> 2000
// ago: A 800  / B 1200   (ago SEM meta)         -> 2000
// Total A 2300 · B 4600 · C 300 = 7200
// Metas: jun/jul A=1000 B=2000 (ago sem meta) -> somaMetas A2000+B4000 = 6000; 2 de 3 meses c/ meta
// Realizado meta (base: valor-frete-devol-outras): A,B nos meses c/ meta = (900+1700)+(450+1400)=4450
// Sem meta (C) nos meses c/ meta = 280

const ROWS = [
  { pedido: '1', data: '2026-06-10', vendedor: 'A', operacao: 'venda', situacao: 'atendido', valor: 1000, devolucao_abatida: 0, frete: 0, outras_despesas: 0, meta_base: 900, loja: 'Varejo', empresa: 'Rokbox', segmento: 'PL' },
  { pedido: '2', data: '2026-06-12', vendedor: 'B', operacao: 'venda', situacao: 'atendido', valor: 2000, devolucao_abatida: 100, frete: 0, outras_despesas: 0, meta_base: 1700, loja: 'Varejo', empresa: 'Rokbox', segmento: 'PL' },
  { pedido: '3', data: '2026-06-15', vendedor: 'C', operacao: 'venda', situacao: 'atendido', valor: 300, devolucao_abatida: 0, frete: 0, outras_despesas: 0, meta_base: 280, loja: 'Varejo', empresa: 'Rokbox', segmento: 'PL' },
  { pedido: '4', data: '2026-07-05', vendedor: 'A', operacao: 'venda', situacao: 'atendido', valor: 500, devolucao_abatida: 0, frete: 0, outras_despesas: 0, meta_base: 450, loja: 'Varejo', empresa: 'Rokbox', segmento: 'PL' },
  { pedido: '5', data: '2026-07-08', vendedor: 'B', operacao: 'venda', situacao: 'atendido', valor: 1500, devolucao_abatida: 0, frete: 0, outras_despesas: 0, meta_base: 1400, loja: 'Varejo', empresa: 'Rokbox', segmento: 'PL' },
  { pedido: '6', data: '2026-08-03', vendedor: 'A', operacao: 'venda', situacao: 'atendido', valor: 800, devolucao_abatida: 0, frete: 0, outras_despesas: 0, meta_base: 700, loja: 'Varejo', empresa: 'Rokbox', segmento: 'PL' },
  { pedido: '7', data: '2026-08-09', vendedor: 'B', operacao: 'venda', situacao: 'atendido', valor: 1200, devolucao_abatida: 0, frete: 0, outras_despesas: 0, meta_base: 1100, loja: 'Varejo', empresa: 'Rokbox', segmento: 'PL' },
];
const METAS = { '2026-06§A': { meta: 1000 }, '2026-06§B': { meta: 2000 }, '2026-07§A': { meta: 1000 }, '2026-07§B': { meta: 2000 } };

async function abrir(page) {
  await installMock(page);
  await page.goto('/placar.html');
  await page.waitForFunction(() => {
    try { return typeof vbiBuildFacts === 'function' && typeof _uvVendMesData === 'function' && typeof _vbiMesesDoPeriodo === 'function'; }
    catch (e) { return false; }
  }, { timeout: 60000 });
}

async function calc(page, de, ate, mesUnico) {
  return page.evaluate(({ ROWS, METAS, de, ate, mesUnico }) => {
    _vbiFV = ROWS; _vbiProdCol = {}; _vbiMetas = METAS; _pedidosRaw = []; _vbiColData = {};
    vbiBuildFacts();
    _vbiF.emp = new Set(); _vbiF.seg = ''; _vbiF.loja = ''; _vbiF.vend = ''; _vbiF.col = ''; _vbiF.dia = '';
    _vbiF.fonte = 'sistema'; _vbiF.op = new Set(['venda', 'troca']);
    if (mesUnico) { _vbiF.de = ''; _vbiF.ate = ''; _vbiF.mes = mesUnico; }
    else { _vbiF.de = de; _vbiF.ate = ate; _vbiF.mes = null; }
    const facts = _vbiFacts.filter(_vbiPass);
    const meses = _vbiMesesDoPeriodo(), comMeta = _vbiMesesComMeta(), metasMes = _vbiMetasDoMes();
    const somaMetas = Object.values(metasMes).reduce((s, v) => s + v, 0);
    const vendsMeta = new Set(Object.keys(metasMes).filter(v => metasMes[v] > 0));
    const vm = _uvVendMesData(facts);
    const r2 = x => Math.round(x * 100) / 100;
    return {
      meses, comMeta, metasMes, somaMetas,
      rows: vm.linhas.map(o => ({ nome: o.nome, tot: r2(o.tot), somaCols: r2(meses.reduce((s, mk) => s + (o.m[mk] || 0), 0)) })),
      totG: r2(vm.totG), totMes: Object.fromEntries(meses.map(mk => [mk, r2(vm.totMes[mk])])),
      realComMeta: r2(_vbiRealizadoMeses(comMeta, vendsMeta)),
      realSemMeta: r2(_vbiRealizadoMeses(comMeta, null) - _vbiRealizadoMeses(comMeta, vendsMeta)),
    };
  }, { ROWS, METAS, de, ate, mesUnico });
}

test('(a) período jun–ago: acumulado = soma dos meses; quadro mês a mês fecha com o total', async ({ page }) => {
  await abrir(page);
  const r = await calc(page, '2026-06-01', '2026-08-31', null);
  expect(r.meses).toEqual(['2026-06', '2026-07', '2026-08']);
  // total por mês = soma dos meses um a um (mesma base net = valor − devolução)
  expect(r.totMes['2026-06']).toBe(3200);
  expect(r.totMes['2026-07']).toBe(2000);
  expect(r.totMes['2026-08']).toBe(2000);
  // acumulado = soma dos 3 meses
  expect(r.totMes['2026-06'] + r.totMes['2026-07'] + r.totMes['2026-08']).toBe(r.totG);
  expect(r.totG).toBe(7200);
  // cada linha do quadro mês a mês fecha: soma das colunas = total da linha
  r.rows.forEach(o => expect(o.somaCols, o.nome + ' colunas = total').toBe(o.tot));
  // soma das linhas = total geral
  expect(r.rows.reduce((s, o) => s + o.tot, 0)).toBe(r.totG);
  const porVend = Object.fromEntries(r.rows.map(o => [o.nome, o.tot]));
  expect(porVend).toEqual({ A: 2300, B: 4600, C: 300 });
});

test('(b) meta acumulada = soma das metas; % só nos meses/vendedores com meta', async ({ page }) => {
  await abrir(page);
  const r = await calc(page, '2026-06-01', '2026-08-31', null);
  expect(r.metasMes).toEqual({ A: 2000, B: 4000 });     // soma das metas mensais por vendedor
  expect(r.somaMetas).toBe(6000);
  expect(r.comMeta).toEqual(['2026-06', '2026-07']);     // 2 de 3 meses têm meta
  expect(r.meses.length).toBe(3);
  expect(r.realComMeta).toBe(4450);                      // realizado (base meta) dos vendedores com meta, nos meses com meta
  expect(r.realSemMeta).toBe(280);                       // C não tem meta
  expect(Math.round(r.realComMeta / r.somaMetas * 100)).toBe(74);
});

test('(c) render: período mostra "Mês a mês por vendedor" + "meta de 2 de 3 meses" e esconde ▲/▼; mês único mostra "Vendedor × dia"', async ({ page }) => {
  await abrir(page);
  const html = await page.evaluate(({ ROWS, METAS }) => {
    _vbiFV = ROWS; _vbiProdCol = {}; _vbiMetas = METAS; _pedidosRaw = []; _vbiColData = {};
    vbiBuildFacts();
    if (!document.getElementById('uv-root')) { const d = document.createElement('div'); d.id = 'uv-root'; document.body.appendChild(d); }
    _vbiF.emp = new Set(); _vbiF.seg = ''; _vbiF.loja = ''; _vbiF.vend = ''; _vbiF.col = ''; _vbiF.dia = '';
    _vbiF.fonte = 'sistema'; _vbiF.op = new Set(['venda', 'troca']);
    // período
    _vbiF.de = '2026-06-01'; _vbiF.ate = '2026-08-31'; _vbiF.mes = null; renderUV();
    const per = document.getElementById('uv-root').innerHTML;
    // mês único
    _vbiF.de = ''; _vbiF.ate = ''; _vbiF.mes = '2026-06'; renderUV();
    const uni = document.getElementById('uv-root').innerHTML;
    return { per, uni };
  }, { ROWS, METAS });
  expect(html.per).toContain('Mês a mês por vendedor');
  expect(html.per).toContain('meta de 2 de 3 meses');
  expect(html.per).toContain('fonte: Sistema');
  expect(html.per.includes('vbi-var'), 'sem seta ▲/▼ no período').toBe(false);
  expect(html.uni).toContain('Vendedor × dia');
  expect(html.uni.includes('Mês a mês por vendedor'), 'quadro mês a mês só no período').toBe(false);
});

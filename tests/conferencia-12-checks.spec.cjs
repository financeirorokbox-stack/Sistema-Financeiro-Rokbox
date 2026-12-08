const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Parte B (04/12): conferência automática _conferencia12 (12 pontos), roda no _syncPowerBI, grava em flatConferencias.checks.
// Foco do teste: o CHECK 3 (dupla contagem) pela regra da Elaine — linhas de foto × pagamentos reais
// (recebimentosConsolidado + avulsos + crédito do extrato). Mais linhas que pagamentos = duplicata; a linha "a mais"
// é a de liquidação mais ANTIGA (vale o mês do crédito no banco). Pedido com várias parcelas de MESMO valor pagas em
// datas diferentes NÃO é duplicata. Linha sem nenhuma fonte de pagamento = "a conferir" (nunca duplicata).
test('_conferencia12 check 3: duplicatas certas entram; parcelas-irmãs ficam fora; sem-fonte vai p/ "a conferir"', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _conferencia12 === 'function', { timeout: 45000 });

  const o = await page.evaluate(() => {
    crFechado = {
      '2026-07': [
        { pedido: '38912', valor_bruto: 1905.18, recebido_liquido: 1905.18, data_liquidacao: '2026-07-06' }, // parcela-irmã 1/2
        { pedido: '39067', valor_bruto: 1270.52, recebido_liquido: 1270.52, data_liquidacao: '2026-07-06' },
        { pedido: '402',   valor_bruto: 2790.00, recebido_liquido: 2790.00, data_liquidacao: '2026-07-21' }, // 2 PIX diferentes
        { pedido: 'AVTEST', valor_bruto: 500, recebido_liquido: 500, data_liquidacao: '2026-07-15' },        // avulso, sem fonte → a conferir
      ],
      '2026-08': [
        { pedido: '38912', valor_bruto: 1905.18, recebido_liquido: 1905.18, data_liquidacao: '2026-08-04' }, // parcela-irmã 2/2
        { pedido: '39067', valor_bruto: 1270.52, recebido_liquido: 1270.52, data_liquidacao: '2026-08-04' },
      ],
      '2026-09': [
        { pedido: '38912', valor_bruto: 1905.19, recebido_liquido: 1905.19, data_liquidacao: '2026-09-04' }, // DUP (set a mais)
        { pedido: '40041', valor_bruto: 2247.51, recebido_liquido: 2247.51, data_liquidacao: '2026-09-09' }, // DUP (set a mais)
        { pedido: '40669', valor_bruto: 643.59,  recebido_liquido: 643.59,  data_liquidacao: '2026-09-30' }, // DUP (set a mais)
        { pedido: '402',   valor_bruto: 2790.00, recebido_liquido: 2790.00, data_liquidacao: '2026-09-02' }, // 2º PIX real → NÃO dup
      ],
      '2026-10': [
        { pedido: '38912', valor_bruto: 1905.19, recebido_liquido: 1905.19, data_liquidacao: '2026-10-06' }, // par da dup de set
        { pedido: '40041', valor_bruto: 2247.51, recebido_liquido: 2247.51, data_liquidacao: '2026-10-06' },
        { pedido: '40669', valor_bruto: 643.59,  recebido_liquido: 643.59,  data_liquidacao: '2026-10-01' }, // crédito banco (vale out)
        { pedido: '40072', valor_bruto: 1803.49, recebido_liquido: 1803.49, data_liquidacao: '2026-10-06' }, // DUP (out a mais)
        { pedido: '40765', valor_bruto: 923.66,  recebido_liquido: 923.66,  data_liquidacao: '2026-10-30' }, // DUP (out a mais)
      ],
      '2026-11': [
        { pedido: '40669', valor_bruto: 643.59,  recebido_liquido: 643.59,  data_liquidacao: '2026-11-03' }, // P2 real (pagamento 2 de 2)
        { pedido: '40072', valor_bruto: 1803.49, recebido_liquido: 1803.49, data_liquidacao: '2026-11-05' }, // crédito banco (vale nov)
        { pedido: '40765', valor_bruto: 923.66,  recebido_liquido: 923.66,  data_liquidacao: '2026-11-03' }, // crédito banco (vale nov)
      ],
    };
    mesesFechados = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
    recebimentosConsolidado = [
      { nped: '38912', bruto: 1905.18 }, { nped: '38912', bruto: 1905.18 }, // 2 pagamentos reais → 2 linhas OK
      { nped: '38912', bruto: 1905.19 },                                     // 1 pagamento → 2 linhas = 1 dup
      { nped: '39067', bruto: 1270.52 }, { nped: '39067', bruto: 1270.52 }, // 2 → OK
      { nped: '402',   bruto: 2790.00 }, { nped: '402',   bruto: 2790.00 }, // 2 → OK
      { nped: '40041', bruto: 2247.51 },                                     // 1 → dup
      { nped: '40669', bruto: 643.59 }, { nped: '40669', bruto: 643.59 },   // 2 pagamentos (P1+P2), 3 linhas = 1 dup
      { nped: '40072', bruto: 1803.49 },                                     // 1 → dup
      { nped: '40765', bruto: 923.66 },                                      // 1 → dup
      // AVTEST: sem recebimento → a conferir
    ];
    boletosAvulsos = []; extratoLinks = {}; extratoBancario = []; contasPagar = [];

    const r = _conferencia12([], []);
    const c3 = r.checks.find(c => c.n === 3);
    const dupRefs = c3.achados.filter(a => /a mais/.test(a.obs)).map(a => a.ref);
    const confRefs = c3.achados.filter(a => /conferir/.test(a.obs)).map(a => a.ref);
    return {
      nChecks: r.checks.length,
      c3cor: c3.cor,
      dupRefs, confRefs,
      pend: r.pendFechado.map(p => p.mes + ':' + p.pedido).sort(),
    };
  });

  expect(o.nChecks, '12 pontos de conferência').toBe(12);
  expect(o.c3cor, 'check 3 fica amarelo (revisar), nunca vermelho').toBe('amarelo');
  // As 5 duplicatas confirmadas do fixture (linha a mais):
  expect([...o.dupRefs].sort()).toEqual(['#38912', '#40041', '#40072', '#40669', '#40765']);
  // Os 3 falsos (parcelas-irmãs / 2 PIX) NÃO entram como duplicata:
  expect(o.dupRefs, '#39067 (parcela-irmã) fora').not.toContain('#39067');
  expect(o.dupRefs, '#402 (2 PIX) fora').not.toContain('#402');
  // Sem fonte de pagamento → "a conferir", nunca duplicata:
  expect(o.confRefs, 'AVTEST vai p/ a conferir').toContain('#AVTEST');
  expect(o.dupRefs, 'AVTEST não é duplicata').not.toContain('#AVTEST');
  // pendFechado: a linha "a mais" vai pro mês mais ANTIGO (vale o mês do crédito no banco):
  expect(o.pend).toEqual(['2026-09:38912', '2026-09:40041', '2026-09:40669', '2026-10:40072', '2026-10:40765']);
  expect(errors, 'console limpo: ' + errors.join(' | ')).toEqual([]);
});

// Regressão (08/12): checks 1 e 2 liam o extrato por mês com _m(t.data). Como o extrato é carregado com data = Date
// (carregarTudo), String(Date).slice(0,7) virava "Thu Jun" e o mês NUNCA batia → extrato somava 0,00 (alarme falso).
// Este teste alimenta o extrato com DATE (igual à vida real) e exige que a reconciliação leia os valores (bate = verde).
test('_conferencia12 checks 1/2: leem o extrato quando a data vem como Date (não some como 0,00)', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _conferencia12 === 'function', { timeout: 45000 });

  const o = await page.evaluate(() => {
    mesesFechados = ['2026-06'];
    crFechado = { '2026-06': [{ pedido: '1', valor_bruto: 100, recebido_liquido: 100, data_liquidacao: '2026-06-10' }] };
    cpFechado = { '2026-06': [{ valor: 50, data_liquidacao: '2026-06-11' }] };
    // extrato com data COMO DATE (é assim que carregarTudo deixa). Antes do fix, o mês não batia e dava 0,00.
    extratoBancario = [
      { id: 'x1', data: new Date('2026-06-10T12:00:00'), valor: 100 },   // crédito de cliente (ligado ao pedido)
      { id: 'x2', data: new Date('2026-06-11T12:00:00'), valor: -50 },   // débito
    ];
    extratoLinks = { x1: { pedido: '1' } }; repasseLinks = {}; receitaLinks = {};
    boletosAvulsos = []; recebimentosConsolidado = []; contasPagar = [];

    const r = _conferencia12([], []);
    const c1 = r.checks.find(c => c.n === 1), c2 = r.checks.find(c => c.n === 2);
    return { c1cor: c1.cor, c2cor: c2.cor, c1obs: JSON.stringify(c1.achados), c2obs: JSON.stringify(c2.achados) };
  });

  // Com o extrato lido certo, foto CR 100 = crédito 100 e foto CP 50 = débito 50 → verde (sem diferença).
  expect(o.c1cor, 'check 1 lê o extrato (não fica preso em 0,00)').toBe('verde');
  expect(o.c2cor, 'check 2 lê o extrato (não fica preso em 0,00)').toBe('verde');
  // Garantia explícita de que não voltou o falso "R$ 0,00":
  expect(o.c1obs, 'check 1 não reporta extrato 0,00').not.toMatch(/extrato R\$ 0,00/);
  expect(o.c2obs, 'check 2 não reporta extrato 0,00').not.toMatch(/extrato R\$ 0,00/);
  expect(errors, 'console limpo: ' + errors.join(' | ')).toEqual([]);
});

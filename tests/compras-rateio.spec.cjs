const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// Rateio do pedido de compra vem dos ITENS (empresa + categoria + coleção/PL), proporcional ao valor; cada parcela
// leva o mesmo rateio proporcional, centavos na última linha; categoria principal = a de maior valor; 1 grupo → [].
// Retroativo: contas de compra sem rateio em mês ABERTO ganham o rateio; não mexe nas que já têm; respeita mês fechado.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _gruposRateioCompra === 'function' && typeof _rateioParcelaCompra === 'function'
    && typeof _catPrincipalCompra === 'function' && typeof _backfillRateioCompras === 'function'
    && typeof totalCompra === 'function' && typeof grupoDespesa === 'function', { timeout: 60000 });
}

test('Compras #111: rateio TECIDO/Setembro26 + TECIDO PL/PL Coravi, proporcional, centavos na última, categoria principal = maior valor', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const _o = { col: colecoesPL };
    colecoesPL = [{ codigo: 'CRV', nome: 'PL Coravi' }];
    const itens = [
      { empresa: 'Rk', categoria: 'TECIDO', colecao: 'Coleção Setembro26', custoTotal: 4117.40, frete: 0 },
      { empresa: 'Rk', categoria: 'TECIDO PL', colecao: 'PL Coravi', codColPL: 'CRV', custoTotal: 1875, frete: 0 }
    ];
    const { grupos, total } = _gruposRateioCompra(itens);
    const catPrin = _catPrincipalCompra(grupos, 'PEDIDOS');
    // 5 parcelas de 5992,40 → 1198,48 cada (aprox); testa a 1ª e a soma dos rateios por grupo
    const parcelas = [1198.48, 1198.48, 1198.48, 1198.48, 1198.48];
    const rateios = parcelas.map(v => _rateioParcelaCompra(grupos, total, v));
    // conta de categoria/coleção ÚNICA → rateio vazio
    const umGrupo = _gruposRateioCompra([{ empresa: 'Rokbox', categoria: 'TECIDO', colecao: 'Coleção Setembro26', custoTotal: 1000, frete: 0 }]);
    const ratUnico = _rateioParcelaCompra(umGrupo.grupos, umGrupo.total, 500);
    colecoesPL = _o.col;
    return { grupos, total, catPrin, rateios, ratUnico };
  });
  expect(r.total).toBeCloseTo(5992.40, 2);
  expect(r.grupos.length).toBe(2);
  expect(r.catPrin, 'categoria principal = a de maior valor (TECIDO 4117 > TECIDO PL 1875)').toBe('TECIDO');
  const r1 = r.rateios[0];
  expect(r1.length).toBe(2);
  expect(r1.map(x => x.categoria)).toEqual(['TECIDO', 'TECIDO PL']);
  expect(r1.map(x => x.grupo)).toEqual(['CMV', 'CMV PL']);          // grupoDespesa
  expect(r1.map(x => x.empresa)).toEqual(['Rk', 'Rk']);
  expect(r1.map(x => x.colecao)).toEqual(['Coleção Setembro26', 'PL Coravi']); // codColPL resolvido
  // cada parcela soma exatamente o valor da parcela (centavos na última linha)
  r.rateios.forEach(rt => expect(+rt.reduce((s, x) => s + x.valor, 0).toFixed(2)).toBeCloseTo(1198.48, 2));
  // proporção da 1ª parcela: TECIDO ~68,71%, TECIDO PL ~31,29%
  expect(r1[0].valor).toBeCloseTo(+(1198.48 * 4117.40 / 5992.40).toFixed(2), 2);
  expect(r1[1].valor).toBeCloseTo(+(1198.48 - r1[0].valor).toFixed(2), 2);
  // categoria/coleção única → sem rateio
  expect(r.ratUnico).toEqual([]);
});

test('Backfill retroativo: conta sem rateio em mês ABERTO entra; com rateio NÃO; mês FECHADO NÃO', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const _o = { cp: contasPagar, co: compras, col: colecoesPL, mf: mesesFechados };
    colecoesPL = [{ codigo: 'CRV', nome: 'PL Coravi' }];
    mesesFechados = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
    compras = [
      { _pedidoId: 'ped111', _pedidoNum: '111', empresa: 'Rk', categoria: 'TECIDO', colecao: 'Coleção Setembro26', custoTotal: 4117.40, frete: 0, status: 'recebido' },
      { _pedidoId: 'ped111', _pedidoNum: '111', empresa: 'Rk', categoria: 'TECIDO PL', colecao: 'PL Coravi', codColPL: 'CRV', custoTotal: 1875, frete: 0, status: 'recebido' }
    ];
    contasPagar = [
      { fornecedor: 'EXCIM', valor: 1198.48, vencimento: '2026-11-20', rateio: [], _compraPedidoId: 'ped111', situacao: 'Em Aberto' }, // aberto, sem rateio → ENTRA
      { fornecedor: 'EXCIM', valor: 1198.48, vencimento: '2026-12-20', rateio: [], _compraPedidoId: 'ped111', situacao: 'Em Aberto' }, // dez aberto → ENTRA
      { fornecedor: 'EXCIM', valor: 1198.48, vencimento: '2026-11-20', rateio: [{ empresa: 'Rk', grupo: 'CMV', categoria: 'TECIDO', colecao: 'x', valor: 1198.48 }], _compraPedidoId: 'ped111' }, // JÁ tem rateio → NÃO
      { fornecedor: 'EXCIM', valor: 1198.48, vencimento: '2026-10-20', rateio: [], _compraPedidoId: 'ped111' }, // out FECHADO → NÃO
      { fornecedor: 'Luz', valor: 500, vencimento: '2026-11-20', rateio: [] } // sem _compraPedidoId → NÃO
    ];
    const prev = _backfillRateioCompras(false); // só prévia, não aplica
    const antesAplicar = contasPagar.map(c => (c.rateio || []).length);
    _backfillRateioCompras(true); // aplica
    const depois = contasPagar.map(c => (c.rateio || []).length);
    const out = { nPrev: prev.length, vencs: prev.map(p => p.venc).sort(), antesAplicar, depois };
    contasPagar = _o.cp; compras = _o.co; colecoesPL = _o.col; mesesFechados = _o.mf;
    return out;
  });
  expect(r.nPrev, 'só as 2 abertas sem rateio (nov + dez)').toBe(2);
  expect(r.vencs).toEqual(['2026-11', '2026-12']);
  expect(r.antesAplicar, 'prévia não grava').toEqual([0, 0, 1, 0, 0]);
  expect(r.depois, 'aplica só nas 2 abertas sem rateio; mantém a que já tinha; não toca fechada nem a sem pedido').toEqual([2, 2, 1, 0, 0]);
});

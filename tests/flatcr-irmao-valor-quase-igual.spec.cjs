const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRESSÃO (03/12): #40741 (Areia Sport House) tinha duas parcelas de valor QUASE igual — 1.468,30 e 1.468,29.
// Um crédito no banco de 04/11 (1.468,30) é da parcela 2. A parcela 3 (1.468,29), baixada só em 02/12 e SEM crédito,
// cabia na TOL (0,10) do mesmo crédito e "pegava emprestada" a data 04/11 → aparecia liquidada em NOVEMBRO, inflando
// o Recebido de nov. O vínculo tem que ser um-pra-um: o crédito é da parcela que ele casa MAIS de perto (o irmão).
// Com o guard, a parcela 3 não acha crédito e cai na data da baixa (02/12 = dezembro).
test('parcela não rouba o crédito de uma parcela irmã com valor quase igual', async ({ page }) => {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _dataBancoBoleto === 'function', { timeout: 60000 });
  const out = await page.evaluate(() => {
    // Fixtures controladas: um único crédito de 1.468,30 em 04/11 vinculado ao pedido 40741.
    extratoBancario.length = 0;
    extratoBancario.push({ id: 'E_SIB', _uid: 'E_SIB', data: '2026-11-04T03:00:00.000Z', memo: 'BOLETOS RECEBIDOS', tipo: 'C', banco: 'Itaú', valor: 1468.30 });
    for (const k in extratoLinks) delete extratoLinks[k];
    extratoLinks['E_SIB'] = { pedido: '40741', data: '2026-11-04' };
    recebimentosConsolidado.length = 0;

    const sibDaP2 = [1468.29]; // irmã da parcela 2 é a parcela 3
    const sibDaP3 = [1468.30]; // irmã da parcela 3 é a parcela 2 (dona do crédito)

    // Parcela 2 (1.468,30) baixada 04/11 → casa o crédito 04/11 (novembro).
    const d2 = _dataBancoBoleto('40741', '2026-11-04T03:00:00.000Z', 1468.30, sibDaP2);
    // Parcela 3 (1.468,29) baixada 02/12, sem crédito próprio → NÃO pode pegar o 04/11; cai na baixa (dezembro).
    const d3 = _dataBancoBoleto('40741', '2026-12-02T03:00:00.000Z', 1468.29, sibDaP3);
    // Controle: sem o guard (3 args = comportamento antigo), a parcela 3 roubava o 04/11.
    const d3Bug = _dataBancoBoleto('40741', '2026-12-02T03:00:00.000Z', 1468.29);
    // _bancoOk da parcela 3 tem que ser FALSO (não caiu no banco por crédito próprio).
    const okP3 = !!_dataBancoBoleto('40741', null, 1468.29, sibDaP3);
    return {
      m2: new Date(d2).getUTCMonth() + 1, d2: new Date(d2).toISOString().slice(0, 10),
      m3: new Date(d3).getUTCMonth() + 1, d3: new Date(d3).toISOString().slice(0, 10),
      m3Bug: new Date(d3Bug).getUTCMonth() + 1,
      okP3,
    };
  });
  expect(out.m2, 'parcela 2 (dona do crédito) liquida em novembro (04/11)').toBe(11);
  expect(out.d2).toBe('2026-11-04');
  expect(out.m3, 'parcela 3 NÃO rouba o 04/11 → cai na baixa 02/12 (dezembro)').toBe(12);
  expect(out.d3).toBe('2026-12-02');
  expect(out.okP3, 'parcela 3 não tem crédito próprio no banco').toBe(false);
  // Prova de que o guard é o que corrige: sem ele a parcela 3 ia parar em novembro.
  expect(out.m3Bug, 'comportamento ANTIGO (sem guard) punha a parcela 3 em novembro').toBe(11);
});

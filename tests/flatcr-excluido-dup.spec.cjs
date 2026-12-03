const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRESSÃO (03/12): recebimento marcado com _excluidoDup (duplicata de uma baixa avulsa, ex.: #37811 Juliana)
// tem que SAIR da conta de recebido. A flag existia no dado mas o código não a respeitava — agora o builder
// (pagamentosDaLinha) ignora r._excluidoDup. Assim a duplicata não infla o recebido do mês.
test('recebimento com _excluidoDup não conta no recebido', async ({ page }) => {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof pagamentosDaLinha === 'function', { timeout: 60000 });
  const out = await page.evaluate(() => {
    const ped = '99999';
    recebimentosConsolidado = recebimentosConsolidado.filter(r => String(r.nped || '') !== ped);
    recebimentosConsolidado.push({ _uid: 'dup_ok', data: '2026-11-10T03:00:00.000Z', nome: 'TESTE', nped: ped, taxa: 0, tipo: 'PIX', bruto: 100, liq: 100, status: 'pago', gateway: 'PIX (Extrato)' });
    recebimentosConsolidado.push({ _uid: 'dup_x', data: '2026-11-10T03:00:00.000Z', nome: 'TESTE', nped: ped, taxa: 0, tipo: 'PIX', bruto: 200, liq: 200, status: 'pago', gateway: 'PIX (Extrato)', _excluidoDup: true });
    const l = { f: { pedido: ped }, cat: 'PIX', _avulso: false };
    const pgs = pagamentosDaLinha(l);
    return { n: pgs.length, total: +pgs.reduce((a, p) => a + (p.liq || 0), 0).toFixed(2), valores: pgs.map(p => p.liq) };
  });
  expect(out.n, 'só o recebimento SEM _excluidoDup entra').toBe(1);
  expect(out.total, 'recebido = 100 (a duplicata de 200 saiu)').toBe(100);
  expect(out.valores).not.toContain(200);
});

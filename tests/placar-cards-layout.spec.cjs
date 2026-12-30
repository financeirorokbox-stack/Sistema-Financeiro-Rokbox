const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Layout dos cards por segmento da tela principal do Placar: o valor (.col-tot) não pode ser cortado
// (sem ellipsis, sem transbordar) e o card "Total geral" ocupa 2 colunas.
test('Placar: valor dos cards não é cortado e Total geral ocupa 2 colunas', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/placar.html');
  await page.waitForSelector('#view-main .tops .col-tot', { timeout: 30000 });
  const r = await page.evaluate(() => {
    const ct = document.querySelector('#view-main .tops .col-tot');
    const cs = getComputedStyle(ct);
    const total = document.querySelector('#view-main .tops .card-total');
    const tcs = total ? getComputedStyle(total) : null;
    const transborda = [...document.querySelectorAll('#view-main .tops .col-tot')].some(e => e.scrollWidth > e.clientWidth + 1);
    return { textOverflow: cs.textOverflow, temTotal: !!total, gridColumn: tcs ? tcs.gridColumn : '', transborda };
  });
  expect(r.textOverflow, 'col-tot sem ellipsis').not.toBe('ellipsis');
  expect(r.temTotal, 'card Total geral existe').toBe(true);
  expect(r.gridColumn, 'Total geral ocupa 2 colunas (span 2)').toContain('span 2');
  expect(r.transborda, 'nenhum valor cortado/transbordando').toBe(false);
  expect(errors, 'console sem erros: ' + errors.join(' | ')).toEqual([]);
});

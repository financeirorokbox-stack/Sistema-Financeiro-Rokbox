const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRESSÃO (03/12): a trava de mês fechado bloqueava TODA gravação do contasPagar porque _mesCongeladoCR tratava
// novembro (REABERTO, fora de mesesFechados) como congelado só porque existia a foto crFechado/cpFechado 2026-11.
// Agora: congelado ⟺ mesesFechados. Mês reaberto com foto NÃO congela → _contaEmMesFechado=false → a trava libera.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _mesCongeladoCR === 'function' && typeof _contaEmMesFechado === 'function', { timeout: 60000 });
}

test('mês reaberto (fora de mesesFechados) NÃO é congelado mesmo com foto crFechado/cpFechado', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const _o = { mf: mesesFechados, cr: crFechado, cp: cpFechado };
    mesesFechados = ['2026-09', '2026-10'];                 // nov REABERTO
    crFechado = Object.assign({}, crFechado, { '2026-10': [{}], '2026-11': [{}] }); // foto de nov ainda guardada
    cpFechado = Object.assign({}, cpFechado, { '2026-10': [{}], '2026-11': [{}] });
    const out = {
      out: _mesCongeladoCR('2026-10-20'),                   // fechado → true
      nov: _mesCongeladoCR('2026-11-08'),                   // reaberto + tem foto → FALSE
      dez: _mesCongeladoCR('2026-12-01'),                   // aberto → false
      contaNovVenc: _contaEmMesFechado({ vencimento: '2026-11-08', valor: 2000 }), // false (era o bug)
      contaOutVenc: _contaEmMesFechado({ vencimento: '2026-10-15', valor: 500 }),  // true
      contaNovPag:  _contaEmMesFechado({ vencimento: '2026-12-10', dataPag: '2026-11-30', valor: 10 }) // dataPag nov → false
    };
    mesesFechados = _o.mf; crFechado = _o.cr; cpFechado = _o.cp;
    return out;
  });
  expect(r.out, 'outubro (em mesesFechados) continua congelado').toBe(true);
  expect(r.nov, 'novembro reaberto com foto NÃO congela (correção)').toBe(false);
  expect(r.dez, 'dezembro aberto não congela').toBe(false);
  expect(r.contaNovVenc, 'conta com venc em nov reaberto NÃO é de mês fechado (trava libera)').toBe(false);
  expect(r.contaOutVenc, 'conta com venc em out fechado é de mês fechado').toBe(true);
  expect(r.contaNovPag, 'conta paga em nov reaberto NÃO é de mês fechado').toBe(false);
});

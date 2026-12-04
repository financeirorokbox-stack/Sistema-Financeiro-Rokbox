const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRA (04/12): as FOTOS de mês fechado (crFechado, cpFechado, balanceteFechado) e a lista mesesFechados entram no
// fail-closed (_CONCORR_CRITICAS). Se a aba não tem como confirmar a versão do banco (sem baseline), NÃO grava por
// cima — segura como PENDENTE (não perde). Com baseline normal (como no boot real), FECHAR O MÊS continua gravando.
async function boot(page) {
  await page.addInitScript(() => { try { Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true }); window.__ROBO = false; } catch (e) {} });
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof saveData === 'function' && typeof _CONCORR_CRITICAS !== 'undefined', { timeout: 45000 });
}

test('fotos de mês fechado são chaves críticas (fail-closed)', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => ({
    temCr: _CONCORR_CRITICAS.has('crFechado'),
    temCp: _CONCORR_CRITICAS.has('cpFechado'),
    temBal: _CONCORR_CRITICAS.has('balanceteFechado'),
    temMeses: _CONCORR_CRITICAS.has('mesesFechados'),
  }));
  expect(r.temCr && r.temCp && r.temBal && r.temMeses, 'as 4 fotos estão no fail-closed').toBe(true);
});

test('sem baseline: saveda da foto é BARRADO e vira pendente (não grava por cima)', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(async () => {
    _versaoVelha = false; _ultChecagemVer = Date.now();     // não é aba velha; não força re-checagem
    const _a = window.alert; window.alert = () => {};
    delete _verKey['balanceteFechado'];                      // simula: sem referência do banco nesta aba
    delete _pendentesSync['balanceteFechado'];
    const ret = await saveData('balanceteFechado', { '2026-11': [{ x: 1 }] });
    window.alert = _a;
    return { ret, pendente: !!_pendentesSync['balanceteFechado'] };
  });
  expect(r.ret, 'não gravou por cima (fail-closed)').toBe(false);
  expect(r.pendente, 'ficou pendente (não sumiu)').toBe(true);
});

test('com baseline (boot normal): fechar o mês continua gravando as fotos e mesesFechados', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(async () => {
    _versaoVelha = false; _ultChecagemVer = Date.now();
    const _a = window.alert; window.alert = () => {};
    const BASE = '2026-11-05T12:00:00+00:00';               // mesmo carimbo do mock (= não é mais novo → grava)
    _verKey['crFechado'] = BASE; _verKey['cpFechado'] = BASE; _verKey['balanceteFechado'] = BASE; _verKey['mesesFechados'] = BASE;
    const okCr = await saveData('crFechado', { '2026-11': [{ a: 1 }] });
    const okCp = await saveData('cpFechado', { '2026-11': [{ a: 1 }] });
    const okBal = await saveData('balanceteFechado', { '2026-11': [{ a: 1 }] });
    const okMeses = await saveData('mesesFechados', ['2026-11']);
    window.alert = _a;
    return { okCr, okCp, okBal, okMeses };
  });
  expect(r.okCr, 'crFechado grava').toBe(true);
  expect(r.okCp, 'cpFechado grava').toBe(true);
  expect(r.okBal, 'balanceteFechado grava').toBe(true);
  expect(r.okMeses, 'mesesFechados grava').toBe(true);
});

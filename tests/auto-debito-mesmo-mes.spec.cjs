const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// Trava do _autoDebitosCore: um débito só auto-concilia conta do MESMO MÊS, OU de mês ANTERIOR ainda EM ABERTO
// (boleto atrasado). Conta FUTURA nunca entra (adiantado → manual); conta de OUTRO mês JÁ PAGA nunca entra (bug jun/jul/ago).
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _autoDebitosCore === 'function' && typeof chaveContaPagar === 'function'
    && typeof _ymDia === 'function', { timeout: 60000 });
}

test('_autoDebitosCore: mesmo mês ✓, outro mês em aberto ✓, outro mês já paga ✗', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const _o = { ext: extratoBancario, cp: contasPagar, dl: debitoLinks, mf: mesesFechados, df: diasFechados, cf: crFechado, cpf: cpFechado, save: saveData };
    saveData = async () => {};
    mesesFechados = []; diasFechados = []; crFechado = {}; cpFechado = {};
    extratoBancario = [{ id: 'DX', valor: -100, data: new Date('2026-11-04T03:00:00.000Z'), banco: 'TST' }];
    const base = { numero: '', fornecedor: 'Fulano', categoria: 'TARIFAS', empresa: 'Rokbox', valor: 100, cancelado: false };
    const run = (conta) => { contasPagar = [conta]; debitoLinks = {}; _autoDebitosCore(() => true); return !!debitoLinks['DX']; };
    // 1) mesmo mês (nov), paga ou não → entra
    const mesmoMes = run({ ...base, vencimento: new Date('2026-11-10T03:00:00.000Z'), pago: false });
    // 2) outro mês (out) EM ABERTO → entra (boleto atrasado pago agora)
    const outroAberto = run({ ...base, vencimento: new Date('2026-10-10T03:00:00.000Z'), pago: false });
    // 2b) outro mês FUTURO (dez) EM ABERTO → NÃO entra (adiantado vai p/ conciliação manual)
    const outroFuturoAberto = run({ ...base, vencimento: new Date('2026-12-10T03:00:00.000Z'), pago: false });
    // 3) outro mês (out) JÁ PAGA → NÃO entra
    const outroPaga = run({ ...base, vencimento: new Date('2026-10-10T03:00:00.000Z'), pago: true });
    // 3b) outro mês futuro JÁ PAGA → NÃO entra
    const outroFuturoPaga = run({ ...base, vencimento: new Date('2026-12-10T03:00:00.000Z'), pago: true });
    // controle: mesmo mês já paga → entra (regra "mesmo mês entra pago ou não")
    const mesmoMesPaga = run({ ...base, vencimento: new Date('2026-11-20T03:00:00.000Z'), pago: true });
    extratoBancario = _o.ext; contasPagar = _o.cp; debitoLinks = _o.dl; mesesFechados = _o.mf; diasFechados = _o.df; crFechado = _o.cf; cpFechado = _o.cpf; saveData = _o.save;
    return { mesmoMes, outroAberto, outroFuturoAberto, outroPaga, outroFuturoPaga, mesmoMesPaga };
  });
  expect(r.mesmoMes, 'mesmo mês em aberto → concilia').toBe(true);
  expect(r.outroAberto, 'outro mês em aberto (atrasado) → concilia').toBe(true);
  expect(r.outroFuturoAberto, 'outro mês futuro em aberto (adiantado) → NÃO concilia (vai p/ manual)').toBe(false);
  expect(r.outroPaga, 'outro mês JÁ PAGA → NÃO concilia').toBe(false);
  expect(r.outroFuturoPaga, 'outro mês futuro já paga → NÃO concilia').toBe(false);
  expect(r.mesmoMesPaga, 'mesmo mês já paga → concilia (regra do mesmo mês)').toBe(true);
});

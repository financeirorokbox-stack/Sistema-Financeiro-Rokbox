const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRA (04/12): vínculo de lançamento de extrato de MÊS FECHADO não pode ser desfeito/alterado pela tela.
// Brecha real: deu pra DESFAZER e refazer o vínculo do PIX de 30/11 com novembro FECHADO, porque as funções do
// Extrato só checavam diaFechado, não o MÊS fechado. Agora _travaVinculoExtratoFechado barra (unlink/link/cb*),
// e "Ajuste de mês fechado" (_permitirAjusteMesFechado) passa.
test('extrato: vínculo de mês fechado é bloqueado (desfazer/vincular); Ajuste passa', async ({ page }) => {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _travaVinculoExtratoFechado === 'function' && typeof unlinkExtrato === 'function', { timeout: 60000 });
  const out = await page.evaluate(() => {
    window.alert = () => {};            // não abre diálogo no teste
    mesesFechados = ['2026-11'];        // novembro fechado
    extratoBancario = [
      { id: 'EXTF', data: '2026-11-30T03:00:00.000Z', banco: 'Itau', valor: 100 }, // mês fechado
      { id: 'EXTA', data: '2026-12-02T03:00:00.000Z', banco: 'Itau', valor: 50 },  // mês aberto
    ];
    extratoLinks = { 'EXTF': { pedido: '41863' }, 'EXTA': { pedido: '999' } };
    const gFechado = _travaVinculoExtratoFechado('EXTF');  // true = bloqueia
    const gAberto  = _travaVinculoExtratoFechado('EXTA');  // false = livre
    try { unlinkExtrato('EXTF'); } catch (e) {}            // desfazer no fechado: barrado antes de qualquer render
    const aindaTemFechado = !!extratoLinks['EXTF'];
    _permitirAjusteMesFechado = true;
    const gComAjuste = _travaVinculoExtratoFechado('EXTF');
    _permitirAjusteMesFechado = false;
    return { gFechado, gAberto, aindaTemFechado, gComAjuste };
  });
  expect(out.gFechado, 'crédito de mês fechado => bloqueia').toBe(true);
  expect(out.gAberto, 'crédito de mês aberto => livre').toBe(false);
  expect(out.aindaTemFechado, 'unlinkExtrato NÃO removeu o vínculo do mês fechado').toBe(true);
  expect(out.gComAjuste, 'com "Ajuste de mês fechado" ligado, passa').toBe(false);
});

const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRESSÃO (04/12): parcela de boleto NÃO paga sumia do flatCR ao fechar o mês. Caso #40669 (Thais Verão):
// P1/P2 pagas, P3 (venc 30/11, 643,58) EM ABERTO. Ao fechar novembro, o filtro de "fantasma" tirava qualquer linha
// em aberto cujo PEDIDO já constava na foto oficial do mês (a foto tinha a P2) — e levava a P3 junto, derrubando o
// "A receber (em aberto)" de 7.185,61 para 6.542,03. Agora _ehFantasmaFechado só considera fantasma a linha SEM
// dívida real (atraso_real ~0): a P3 (atraso_real 643,58) é parcela de verdade e FICA.
test('_ehFantasmaFechado: P3 do #40669 (em aberto, com dívida) NÃO é fantasma; #357 pago continua sendo', async ({ page }) => {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _ehFantasmaFechado === 'function' && typeof TOL_RECEB !== 'undefined', { timeout: 45000 });

  const o = await page.evaluate(() => {
    const oficialNov = { '2026-11': new Set(['40669']) };   // a foto de nov tem o 40669 (via P2 liquidada 03/11)
    const oficialJul = { '2026-07': new Set(['357']) };     // a foto de jul tem o 357 (pago)

    // P3 do #40669: em aberto, sem liquidação, COM dívida real → NÃO é fantasma (fica)
    const p3 = _ehFantasmaFechado({ pedido: '40669', vencimento: '2026-11-30', data_liquidacao: null, atraso_real: 643.58 }, oficialNov);
    // #357 pago-mas-sem-baixa-casada: em aberto, sem dívida (atraso_real 0) → É fantasma (sai), mesmo com venc != foto
    const f357 = _ehFantasmaFechado({ pedido: '357', vencimento: '2026-07-11', data_liquidacao: null, atraso_real: 0 }, oficialJul);
    // linha REALIZADA (tem liquidação) nunca é fantasma por esta regra (sai pela regra 1 das realizadas)
    const realizada = _ehFantasmaFechado({ pedido: '40669', vencimento: '2026-10-30', data_liquidacao: '2026-11-03', atraso_real: 0 }, oficialNov);
    // pedido que NÃO está na foto daquele mês → fica
    const foraDaFoto = _ehFantasmaFechado({ pedido: '99999', vencimento: '2026-11-15', data_liquidacao: null, atraso_real: 0 }, oficialNov);

    // Composição das 2 regras do overlay sobre um flatCR mínimo do #40669 com novembro fechado:
    const mesesFech = ['2026-11'];
    const crFlat = [
      { pedido: '40669', vencimento: '2026-09-30', data_liquidacao: '2026-09-30', atraso_real: 0, valor_bruto: 643.59 }, // P1 (foto set)
      { pedido: '40669', vencimento: '2026-10-30', data_liquidacao: '2026-11-03', atraso_real: 0, valor_bruto: 643.58 }, // P2 (realizada nov) → regra 1
      { pedido: '40669', vencimento: '2026-11-30', data_liquidacao: null, atraso_real: 643.58, valor_bruto: 643.58 },     // P3 em aberto → FICA
      { pedido: '40669', vencimento: '2026-12-30', data_liquidacao: null, atraso_real: 643.58, valor_bruto: 643.58 },     // P4 em aberto (dez, mês aberto)
    ];
    const kept = crFlat.filter(r => {
      if (r.data_liquidacao && mesesFech.includes(String(r.data_liquidacao).slice(0, 7))) return false; // regra 1
      if (_ehFantasmaFechado(r, oficialNov)) return false;                                                // regra 2
      return true;
    });
    const p3Fica = kept.filter(r => r.vencimento === '2026-11-30').length;         // esperado 1
    const abertoNov = kept.filter(r => !r.data_liquidacao && String(r.vencimento).slice(0, 7) === '2026-11').reduce((s, r) => s + r.atraso_real, 0);

    return { p3, f357, realizada, foraDaFoto, p3Fica, abertoNov: +abertoNov.toFixed(2) };
  });

  expect(o.p3, 'P3 do #40669 NÃO é fantasma (tem dívida real)').toBe(false);
  expect(o.f357, '#357 pago sem dívida continua sendo fantasma (fix antigo preservado)').toBe(true);
  expect(o.realizada, 'linha realizada não é fantasma por esta regra').toBe(false);
  expect(o.foraDaFoto, 'pedido fora da foto do mês não é fantasma').toBe(false);
  expect(o.p3Fica, 'P3 aparece UMA vez, em aberto, venc 30/11').toBe(1);
  expect(o.abertoNov, 'o aberto de nov do #40669 volta a contar os 643,58').toBe(643.58);
});

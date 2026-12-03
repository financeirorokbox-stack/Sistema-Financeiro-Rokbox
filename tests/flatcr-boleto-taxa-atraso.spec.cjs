const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRESSÃO (03/12): no flatCR, a parcela de boleto EM ABERTO saía com atraso_real MENOR que o valor da parcela,
// porque o cálculo de "falta" (_faltaPedido = ped.valor − recebido) NÃO incluía a taxa/juros do boleto, que as
// PARCELAS embutem. A diferença (a taxa) virava "pago fantasma" e abatia da parcela em aberto. Ex.: #40669 P3
// (30/11) saía 581,24 em vez de 643,58 (taxa 62,34). O Painel tem que mostrar o MESMO valor da tela do Gestão.
test('boleto com taxa: parcela em aberto sai com o valor da parcela (não desconta a taxa)', async ({ page }) => {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _syncPowerBI === 'function' && Array.isArray(pedidos) && pedidos.length > 100, { timeout: 60000 });
  const out = await page.evaluate(async () => {
    boletoConfig['40669'] = { prazo: '30/60/90/120', dataSaida: '2026-08-31', taxa: '62,32', vencParc: { '3': '2026-11-30', '4': '2026-12-30' } };
    ['40669-3', '40669-4'].forEach(k => delete boletoCobrancaStatus[k]);
    boletoCobrancaStatus['40669-1'] = { pago: true, valorPago: 643.59, valorTitulo: 643.59, dataPagamento: '2026-09-30T03:00:00.000Z' };
    boletoCobrancaStatus['40669-2'] = { pago: true, valorPago: 643.59, valorTitulo: 643.59, dataPagamento: '2026-10-30T03:00:00.000Z' };
    boletoStatus['40669-1'] = boletoStatus['40669-2'] = boletoStatus['40669-3'] = boletoStatus['40669-4'] = true;
    formaOverrideMap['40669'] = 'Boleto Itaú';
    recebimentosConsolidado = recebimentosConsolidado.filter(r => !String(r.nped || '').split(',').map(s => s.trim()).includes('40669'));
    recebimentosConsolidado.push({ _uid: 'x1', data: '2026-09-30T03:00:00.000Z', nome: 'THAIS VERÃO DOS SANTOS', nped: '40669', taxa: 0, tipo: 'Boleto', bruto: 643.59, liq: 643.58, status: 'pago', gateway: 'Boleto Itaú' });
    recebimentosConsolidado.push({ _uid: 'x2', data: '2026-10-30T03:00:00.000Z', nome: 'THAIS VERÃO DOS SANTOS', nped: '40669', taxa: 0, tipo: 'Boleto', bruto: 643.59, liq: 643.58, status: 'pago', gateway: 'Boleto Itaú' });
    repasseLinks['20261001001'] = { data: '2026-10-01T03:00:00.000Z', itens: ['Boleto Itaú|2026-09-30|643.59|thais verão dos santos|40669'], total: 643.59, gateway: 'Boleto Itaú' };
    repasseLinks['20261103004'] = { data: '2026-11-03T03:00:00.000Z', itens: ['Boleto Itaú|2026-10-30|643.59|thais verão dos santos|40669'], total: 643.59, gateway: 'Boleto Itaú' };
    if (!mesesFechados.includes('2026-10')) mesesFechados.push('2026-10');
    mesesFechados = mesesFechados.filter(m => m !== '2026-11'); // nov reaberto
    crFechado = Object.assign({}, crFechado, { '2026-11': [{ pedido: '40669', vencimento: '2026-10-30', data_liquidacao: '2026-11-03', situacao: 'Pago', competencia: '01/11/2026', valor_bruto: 643.59, canal_pagamento: 'Boleto Itaú' }] });

    let cap = null; const orig = saveData;
    saveData = async (k, v) => { if (k === 'flatCR') cap = v; return true; };
    try { await _syncPowerBI(); } finally { saveData = orig; }
    return (cap || []).filter(r => String(r.pedido) === '40669' && r.situacao === 'Em Aberto').map(r => ({ venc: r.vencimento, vb: r.valor_bruto, atraso: r.atraso_real }));
  });
  const p3 = out.find(r => r.venc === '2026-11-30');
  expect(p3, 'parcela 3/4 (30/11) está em aberto').toBeTruthy();
  expect(p3.atraso, 'atraso_real = valor da parcela (643,58), NÃO 581,24 (sem descontar a taxa)').toBeCloseTo(643.58, 2);
  expect(p3.atraso, 'atraso = valor_bruto da parcela').toBeCloseTo(p3.vb, 2);
  const p4 = out.find(r => r.venc === '2026-12-30');
  expect(p4 && p4.atraso, 'parcela 4/4 (30/12) também cheia').toBeCloseTo(643.59, 2);
});

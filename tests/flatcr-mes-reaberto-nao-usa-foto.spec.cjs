const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRESSÃO (03/12): o overlay de congelamento do _syncPowerBI usava Object.keys(crFechado)/cpFechado pra decidir
// qual mês congela. Novembro foi REABERTO (saiu de mesesFechados) mas a foto crFechado['2026-11'] ficou guardada.
// Resultado no flatCR do #40669 (boleto 4x): a parcela 30/11 EM ABERTO sumia (virava "fantasma" pela foto) e as
// pagas saíam em dobro (foto de set 30/09 + foto de out 01/10). Correção: o overlay só congela mês em mesesFechados.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _crRowsAOA === 'function' && Array.isArray(pedidos) && pedidos.length > 100, { timeout: 60000 });
}

// Reproduz o overlay do _syncPowerBI (mesma lógica dos trechos _mesCR/_mesCP) sobre um crFlat computado.
function overlay(page) {
  return page.evaluate(() => {
    const dISO = v => { const d = v instanceof Date ? v : (v ? new Date(v) : null); return (d && !isNaN(d)) ? (d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')) : null; };
    const aoa = _crRowsAOA(true);
    let crFlat = aoa.slice(1).map(r => ({ data_liquidacao: dISO(r[0]), vencimento: dISO(r[1]), pedido: r[2] || null, situacao: r[4] || '', competencia: r[5] || '', valor_bruto: +(+r[6] || 0).toFixed(2), canal_pagamento: r[15] || '' }));
    // === MESMO trecho do _syncPowerBI (congelamento) ===
    const _mesCR = Object.keys(crFechado || {}).filter(m => mesesFechados.includes(m));
    if (_mesCR.length) {
      const _normPed = p => String(p == null ? '' : p).replace(/\.0+$/, '').trim();
      const _oficialPed = {}; _mesCR.forEach(m => { const s = new Set(); (crFechado[m] || []).forEach(r => { const np = _normPed(r.pedido); if (np) s.add(np); }); _oficialPed[m] = s; });
      crFlat = crFlat.filter(r => {
        if (r.data_liquidacao && _mesCR.includes(String(r.data_liquidacao).slice(0, 7))) return false;
        if (!r.data_liquidacao && r.pedido) { const vm = String(r.vencimento || '').slice(0, 7); if (_oficialPed[vm] && _oficialPed[vm].has(_normPed(r.pedido))) return false; }
        return true;
      });
      _mesCR.forEach(m => (crFechado[m] || []).forEach(r => crFlat.push(r)));
    }
    return crFlat.filter(r => String(r.pedido) === '40669').map(r => ({ venc: r.vencimento, liq: r.data_liquidacao, sit: r.situacao }));
  });
}

test('mês reaberto (nov) com foto guardada: parcela 30/11 em aberto sobrevive e pagas não duplicam', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => {
    // 40669 no estado atual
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
    // NOV REABERTO (fora de mesesFechados) + foto velha de 2026-11 ainda guardada (o cenário do bug).
    // Fotos LIMPAS pra isolar só o mecanismo do mês reaberto (o double-count entre fotos de meses fechados
    // set/out é outro assunto — diagnóstico, não mexer). out (2026-10) é a única fechada aqui.
    mesesFechados = ['2026-10'];
    crFechado = {
      '2026-10': [{ pedido: '40669', vencimento: '2026-09-30', data_liquidacao: '2026-10-01', situacao: 'Pago', competencia: '01/10/2026', valor_bruto: 643.59, canal_pagamento: 'Boleto Itaú' }],
      '2026-11': [{ pedido: '40669', vencimento: '2026-10-30', data_liquidacao: '2026-11-03', situacao: 'Pago', competencia: '01/11/2026', valor_bruto: 643.59, canal_pagamento: 'Boleto Itaú' }]
    };
    try { _invalidarAloc && _invalidarAloc(); } catch (e) {}
    _renderContasImpl(document.createElement('div'));
  });
  const linhas = await overlay(page);
  // deve haver EXATAMENTE a parcela 30/11 em aberto (não pode sumir) e a 30/12 em aberto
  const aberto = linhas.filter(l => l.sit === 'Em Aberto').map(l => l.venc).sort();
  expect(aberto, 'parcelas 30/11 e 30/12 ficam em aberto (a 30/11 não vira fantasma)').toEqual(['2026-11-30', '2026-12-30']);
  // não pode haver DUAS linhas com o mesmo vencimento 30/09 (P1 em dobro das fotos)
  const venc0930 = linhas.filter(l => l.venc === '2026-09-30');
  expect(venc0930.length, 'P1 (venc 30/09) aparece UMA vez, não duplicada pela foto').toBe(1);
  // total de linhas do 40669 = 4 (P1 pago, P2 pago, P3 aberto, P4 aberto)
  expect(linhas.length, '4 linhas no total (sem duplicar)').toBe(4);
});

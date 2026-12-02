const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// Parte 2: a foto do fecharMes (crFechado/cpFechado) leva SÓ o que CAIU NO BANCO no mês (liq_banco !== false).
// O que está "Pago" no sistema mas sem crédito/débito conciliado no mês (ex.: boleto na baixa que compensa depois)
// fica FORA da foto ("a liquidar") e entra no mês em que o banco confirmar — não conta 2x no mês seguinte.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _fotoMesSplit === 'function' && typeof _dataBancoBoleto === 'function'
    && typeof _cpLiqBanco === 'function' && typeof chaveContaPagar === 'function' && typeof recKeyGlobal === 'function'
    && typeof dataRepasseBanco === 'function', { timeout: 60000 });
}

test('_fotoMesSplit: foto só com o que caiu no banco; pago-sem-banco vai p/ "a liquidar"; mês errado fora', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const cr = [
      // boleto 30/11 pago na baixa mas crédito compensa em dezembro → NÃO caiu no banco em nov → a liquidar
      { pedido: '40743', data_liquidacao: '2026-11-30', valor_bruto: 3180.61, canal_pagamento: 'Boleto Itaú', liq_banco: false },
      // PIX 29/11 já no extrato → caiu no banco → foto
      { pedido: '40900', data_liquidacao: '2026-11-29', valor_bruto: 500.00, canal_pagamento: 'Pix (Extrato/OFX)', liq_banco: true },
      // gateway conciliado 15/11 → foto
      { pedido: '40800', data_liquidacao: '2026-11-15', valor_bruto: 1200.00, canal_pagamento: 'PayPal', liq_banco: true },
      // boleto que só caiu em 01/12 (data já é de dezembro) → nem entra no mês de nov
      { pedido: '40950', data_liquidacao: '2026-12-01', valor_bruto: 999.00, canal_pagamento: 'Boleto Itaú', liq_banco: true },
      // linha de foto ANTIGA (sem o campo liq_banco) em nov → compat: conta como confirmada → foto
      { pedido: '40700', data_liquidacao: '2026-11-10', valor_bruto: 250.00, canal_pagamento: 'Dinheiro' },
      // em aberto (sem data de liquidação) → não entra em nenhum
      { pedido: '41000', data_liquidacao: null, valor_bruto: 80.00, canal_pagamento: 'Boleto Itaú', liq_banco: false }
    ];
    const cp = [
      // conta paga mas sem débito conciliado em nov → a liquidar
      { fornecedor: 'Forn A', data_liquidacao: '2026-11-28', valor: 400.00, liq_banco: false },
      // conta com débito conciliado em nov → foto
      { fornecedor: 'Forn B', data_liquidacao: '2026-11-20', valor: 600.00, liq_banco: true }
    ];
    const s = _fotoMesSplit(cr, cp, '2026-11');
    const peds = arr => arr.map(x => x.pedido).sort();
    const forns = arr => arr.map(x => x.fornecedor).sort();
    return {
      fotoCRped: peds(s.fotoCR), aLiqCRped: peds(s.aLiqCR),
      fotoCPf: forns(s.fotoCP), aLiqCPf: forns(s.aLiqCP),
      // prova da fonte do flag: boleto sem vínculo no extrato/repasse → _dataBancoBoleto(ped, null, v) = null
      boletoSemBanco: _dataBancoBoleto('99999', null, 123.45)
    };
  });
  // foto CR = PIX + gateway conciliados + a linha antiga sem campo (compat); fora: boleto 30/11 (a liquidar), 01/12 (mês errado), em aberto
  expect(r.fotoCRped).toEqual(['40700', '40800', '40900']);
  expect(r.aLiqCRped).toEqual(['40743']);
  expect(r.fotoCPf).toEqual(['Forn B']);
  expect(r.aLiqCPf).toEqual(['Forn A']);
  expect(r.boletoSemBanco, 'boleto sem crédito no banco → sem data (base do liq_banco=false)').toBeFalsy();
});

test('_cpLiqBanco estorno: repasse em OUTRO mês (Camila 30/11 abatida no repasse 01/12) sai da foto; mesmo mês fica; sem vínculo fica', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const _o = { cp: contasPagar, rc: recebimentosConsolidado, rl: repasseLinks, eb: extratoBancario, dl: debitoLinks, mf: mesesFechados };
    debitoLinks = {}; mesesFechados = [];
    // estorno pago 30/11 cujo recebimento negativo caiu no repasse de 01/12 (dezembro) → NÃO é de novembro
    const estCross  = { numero: '', fornecedor: 'Camila Luqueti', vencimento: '2026-11-30', valor: 422.77, empresa: 'Rokbox', categoria: 'ESTORNO', _origemEstorno: true, pago: true, dataPag: '2026-11-30' };
    // estorno pago 13/11 com repasse em 13/11 (mesmo mês) → fica
    const estSame   = { numero: '', fornecedor: 'PayPal', vencimento: '2026-11-12', valor: 287.86, empresa: 'Rokbox', categoria: 'ESTORNO', _origemEstorno: true, pago: true, dataPag: '2026-11-13' };
    // estorno sem recebimento ligado (_estornoChave) → confia no dataPag, fica
    const estNoLink = { numero: '', fornecedor: 'Thamara', vencimento: '2026-11-04', valor: 10529.80, empresa: 'Rk', categoria: 'ESTORNO', _origemEstorno: true, pago: true, dataPag: '2026-11-04' };
    contasPagar = [estCross, estSame, estNoLink];
    const recCross = { gateway: 'PayPal', data: '2026-11-30', bruto: -422.77, liq: -422.77, nome: 'Camila Luqueti', nped: '' };
    const recSame  = { gateway: 'PayPal', data: '2026-11-12', bruto: -287.86, liq: -287.86, nome: 'PayPal', nped: '' };
    recCross._estornoChave = chaveContaPagar(estCross);
    recSame._estornoChave = chaveContaPagar(estSame);
    recebimentosConsolidado = [recCross, recSame];
    extratoBancario = [ { id: 'DEZ1', data: '2026-12-01', valor: 5000, banco: 'ITAU' }, { id: 'NOV1', data: '2026-11-13', valor: 8000, banco: 'ITAU' } ];
    repasseLinks = { DEZ1: { itens: [recKeyGlobal(recCross)], total: 5000 }, NOV1: { itens: [recKeyGlobal(recSame)], total: 8000 } };
    const out = { cross: _cpLiqBanco(estCross), same: _cpLiqBanco(estSame), noLink: _cpLiqBanco(estNoLink) };
    contasPagar = _o.cp; recebimentosConsolidado = _o.rc; repasseLinks = _o.rl; extratoBancario = _o.eb; debitoLinks = _o.dl; mesesFechados = _o.mf;
    return out;
  });
  expect(r.cross, 'estorno com repasse em dezembro NÃO entra em novembro (liq_banco=false)').toBe(false);
  expect(r.same, 'estorno com repasse no mesmo mês entra (liq_banco=true)').toBe(true);
  expect(r.noLink, 'estorno sem vínculo seguro: confia no dataPag, mantém (liq_banco=true)').toBe(true);
});

const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// Estorno de gateway (chargeback/disputa) vira PAGO quando o recebimento negativo ligado a ele
// está num REPASSE conciliado no banco — dataPag = data do repasse. Vale p/ status "pendente".
// Mantém a regra antiga (reembolso "concluído" → pago na data do gateway). Nunca mês fechado.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _reconciliarEstornosConcluidos === 'function'
    && typeof chaveContaPagar === 'function' && typeof recKeyGlobal === 'function'
    && typeof dataRepasseBanco === 'function', { timeout: 60000 });
}

test('Estorno vira Pago quando o repasse é conciliado (pendente) e mantém o concluído', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const _oCP = contasPagar, _oRC = recebimentosConsolidado, _oRL = repasseLinks,
          _oEB = extratoBancario, _oMF = mesesFechados, _oCF = crFechado, _oCPf = cpFechado,
          _oPed = pedidos, _oSave = saveData;
    saveData = async () => {};
    crFechado = {}; cpFechado = {}; pedidos = []; mesesFechados = [];

    const bank = new Date('2026-11-13T03:00:00.000Z');
    // chargeback PENDENTE
    const chg = { gateway:'PayPal', data:new Date('2026-11-12T03:00:00.000Z'), bruto:-287.86, liq:-287.86, nome:'PayPal', nped:'chargeback', status:'pendente', _reembolso:true };
    const conta = { numero:'', fornecedor:'PayPal', vencimento:new Date('2026-11-12T03:00:00.000Z'), valor:287.86, empresa:'Rokbox', categoria:'ESTORNO', _origemEstorno:true, pago:false, cancelado:false, situacao:'Em Aberto' };
    chg._estornoChave = chaveContaPagar(conta);
    // reembolso CONCLUÍDO (sem repasse)
    const conc = { gateway:'PayPal', data:new Date('2026-11-30T03:00:00.000Z'), bruto:-422.77, liq:-422.77, nome:'Camila', nped:'estorno', status:'concluído', _reembolso:true };
    const contaConc = { numero:'', fornecedor:'Camila', vencimento:new Date('2026-11-30T03:00:00.000Z'), valor:422.77, empresa:'Rokbox', categoria:'ESTORNO', _origemEstorno:true, pago:false, cancelado:false, situacao:'Em Aberto' };
    conc._estornoChave = chaveContaPagar(contaConc);

    contasPagar = [conta, contaConc];
    recebimentosConsolidado = [chg, conc];
    extratoBancario = [{ id:'EX1', data:bank, valor:8099.6, banco:'Bradesco' }];
    repasseLinks = {};
    const iso = d => d && new Date(d).toISOString().slice(0,10);

    // 1) SEM repasse: pendente continua em aberto; concluído vira pago (na data do gateway)
    _reconciliarEstornosConcluidos();
    const a = { chgPago: conta.pago, concPago: contaConc.pago, concData: iso(contaConc.dataPag) };

    // 2) concilia o repasse (13/11) que abateu o chargeback → vira pago na data do banco
    repasseLinks = { EX1: { gateway:'PayPal', total:8099.6, data:bank, itens:[recKeyGlobal(chg)] } };
    const m2 = _reconciliarEstornosConcluidos();
    const b = { chgPago: conta.pago, chgData: iso(conta.dataPag), via: (m2.find(x=>Math.abs(x.valor-287.86)<0.01)||{}).via };

    // 3) mês fechado: não mexe
    conta.pago=false; conta.dataPag=null; conta.situacao='Em Aberto';
    mesesFechados = ['2026-11'];
    _reconciliarEstornosConcluidos();
    const c = { chgPagoFechado: conta.pago };

    contasPagar=_oCP; recebimentosConsolidado=_oRC; repasseLinks=_oRL; extratoBancario=_oEB;
    mesesFechados=_oMF; crFechado=_oCF; cpFechado=_oCPf; pedidos=_oPed; saveData=_oSave;
    return { a, b, c };
  });
  // 1) pendente sem repasse NÃO paga; concluído paga na data do gateway
  expect(r.a.chgPago, 'chargeback pendente sem repasse continua em aberto').toBe(false);
  expect(r.a.concPago, 'reembolso concluído vira pago').toBe(true);
  expect(r.a.concData, 'concluído liquida na data do gateway').toBe('2026-11-30');
  // 2) com repasse conciliado, vira pago na data do banco
  expect(r.b.chgPago, 'chargeback com repasse conciliado vira pago').toBe(true);
  expect(r.b.chgData, 'dataPag = data do repasse no banco').toBe('2026-11-13');
  expect(r.b.via, 'marca a via do pagamento').toBe('repasse conciliado no banco');
  // 3) mês fechado nunca é tocado
  expect(r.c.chgPagoFechado, 'mês fechado não vira pago').toBe(false);
});

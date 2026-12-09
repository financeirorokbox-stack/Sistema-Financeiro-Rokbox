const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// REGRA: Compras NUNCA apaga/altera conta a pagar PAGA ou CONCILIADA. O que não serve mais é
// CANCELADO (nunca removido do array). Reparcelar cobre só o SALDO (total − já pago − abertas em
// mês fechado). Desfazer com conta paga é BLOQUEADO. Parcela em aberto em mês fechado não é tocada.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try {
      return typeof _compraReparcelarCalc === 'function' && typeof _contaCompraProtegida === 'function'
        && typeof desfazerPedidoCompra === 'function' && typeof updateCompra === 'function' && Array.isArray(pedidos);
    } catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

test('(a) reparcelar com 1 parcela paga: paga intacta, novas só do saldo, aberta CANCELADA (não removida)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    mesesFechados = []; debitoLinks = {}; extratoBancario = [];
    contasPagar = [
      { _uid: 'p1', _compraPedidoId: 'PA', numero: '', valor: 100, pago: true, dataPag: '2026-11-10', vencimento: '2026-11-10', empresa: 'Rk', situacao: 'Em Aberto' },
      { _uid: 'a1', _compraPedidoId: 'PA', numero: '', valor: 100, pago: false, vencimento: '2026-12-10', empresa: 'Rk', situacao: 'Em Aberto' }
    ];
    const calc = _compraReparcelarCalc('PA', 300);
    _compraReparcelarCancelar(calc.cancelaveis);
    const paga = contasPagar.find(c => c._uid === 'p1'), ab = contasPagar.find(c => c._uid === 'a1');
    return {
      ok: calc.ok, jaPago: calc.jaPago, saldo: calc.saldo, nCanc: calc.cancelaveis.length,
      pagaIntacta: paga.pago === true && !paga.cancelado && paga.valor === 100,
      abCancelada: ab.cancelado === true && ab.pago === false && ab.situacao === 'Cancelado' && ab.dataPag === null,
      aindaNoArray: contasPagar.length === 2
    };
  });
  expect(r.ok, 'não é total < já pago').toBe(true);
  expect(r.jaPago, 'já pago = 100').toBe(100);
  expect(r.saldo, 'saldo = 300 − 100').toBe(200);
  expect(r.nCanc, '1 aberta cancelável').toBe(1);
  expect(r.pagaIntacta, 'paga ficou exatamente como estava').toBe(true);
  expect(r.abCancelada, 'aberta virou cancelada pela convenção').toBe(true);
  expect(r.aindaNoArray, 'nada removido do array').toBe(true);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(e) #204: 1 paga 238 + 2 canceladas 119 → reparcelar não cria nada, sem aviso de "total menor", nada muda', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    mesesFechados = []; debitoLinks = {}; extratoBancario = [];
    contasPagar = [
      { _uid: 'pg', _compraPedidoId: 'P204', numero: '40982', valor: 238, pago: true, dataPag: '2026-12-01', vencimento: '2026-12-01', empresa: 'Rk' },
      { _uid: 'c1', _compraPedidoId: 'P204', numero: '', valor: 119, pago: false, cancelado: true, situacao: 'Cancelado', vencimento: '2026-12-01', empresa: 'Rk' },
      { _uid: 'c2', _compraPedidoId: 'P204', numero: '', valor: 119, pago: false, cancelado: true, situacao: 'Cancelado', vencimento: '2026-12-03', empresa: 'Rk' }
    ];
    const antes = JSON.stringify(contasPagar);
    const calc = _compraReparcelarCalc('P204', 238);
    _compraReparcelarCancelar(calc.cancelaveis);
    return {
      ok: calc.ok, jaPago: calc.jaPago, saldo: calc.saldo, nCanc: calc.cancelaveis.length,
      avisoMenor: calc.avisos.some(a => /menor que o já pago/i.test(a)),
      naoMudou: JSON.stringify(contasPagar) === antes
    };
  });
  expect(r.ok).toBe(true);
  expect(r.jaPago, 'já pago = 238 (canceladas não contam)').toBe(238);
  expect(r.saldo, 'saldo zero').toBe(0);
  expect(r.nCanc, 'nada a cancelar').toBe(0);
  expect(r.avisoMenor, 'não avisa "total menor"').toBe(false);
  expect(r.naoMudou, 'nada mudou').toBe(true);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(f) conta conciliada no debitoLinks com pago:false é tratada como paga (intacta e conta no saldo)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    mesesFechados = [];
    contasPagar = [{ _uid: 'cc', _compraPedidoId: 'PF', numero: '40982', valor: 238, pago: false, vencimento: '2026-12-01', empresa: 'Rk', situacao: 'Em Aberto' }];
    debitoLinks = { '20261201001_1': { itens: [{ chave: '40982§2026-12-01§Rk', valor: 238 }], total: 238 } };
    extratoBancario = [{ id: '20261201001_1', data: '2026-12-01', banco: 'Itaú - Rk', valor: -238 }];
    const conc = _contaConciliadaBanco(contasPagar[0]);
    const prot = _contaCompraProtegida(contasPagar[0]);
    const calc = _compraReparcelarCalc('PF', 238);
    _compraReparcelarCancelar(calc.cancelaveis);
    const c = contasPagar.find(x => x._uid === 'cc');
    return { conc, prot, jaPago: calc.jaPago, saldo: calc.saldo, nCanc: calc.cancelaveis.length, intacta: !c.cancelado && c.valor === 238 };
  });
  expect(r.conc, 'é conciliada no banco').toBe(true);
  expect(r.prot, 'é protegida (não mexer)').toBe(true);
  expect(r.jaPago, 'conciliada conta como já pago').toBe(238);
  expect(r.saldo, 'saldo zero').toBe(0);
  expect(r.nCanc, 'não cancela conciliada').toBe(0);
  expect(r.intacta, 'conciliada ficou intacta').toBe(true);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(g) conta em aberto em mês FECHADO não é cancelada e aparece o aviso', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    mesesFechados = ['2026-10']; debitoLinks = {}; extratoBancario = [];
    contasPagar = [{ _uid: 'f1', _compraPedidoId: 'PG', numero: '', valor: 100, pago: false, vencimento: '2026-10-15', empresa: 'Rk', situacao: 'Em Aberto' }];
    const calc = _compraReparcelarCalc('PG', 100);
    _compraReparcelarCancelar(calc.cancelaveis);
    const f = contasPagar.find(c => c._uid === 'f1');
    return {
      nCanc: calc.cancelaveis.length, nFech: calc.mantidasFechadas.length,
      aviso: calc.avisos.some(a => /mês FECHADO/i.test(a)),
      naoCancelada: !f.cancelado && f.situacao === 'Em Aberto'
    };
  });
  expect(r.nCanc, 'não cancela a de mês fechado').toBe(0);
  expect(r.nFech, 'contada como mantida/fechada').toBe(1);
  expect(r.aviso, 'tem aviso de mês fechado').toBe(true);
  expect(r.naoCancelada, 'ficou como estava').toBe(true);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(b) desfazer pedido com conta paga é BLOQUEADO (aviso, nada muda, nem pede confirm)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    mesesFechados = []; debitoLinks = {}; extratoBancario = [];
    compras = [{ id: 'i1', _pedidoId: 'PB', status: 'recebido', fornecedor: 'X', insumo: 'x', qtd: 1, custoUnit: 1, custoTotal: 1, colecao: '', empresa: 'Rk', unidade: 'un' }];
    contasPagar = [{ _uid: 'pg', _compraPedidoId: 'PB', numero: '', valor: 238, pago: true, dataPag: '2026-12-01', vencimento: '2026-12-01', empresa: 'Rk' }];
    let alertMsg = '', confirmCalled = false;
    window.alert = m => { alertMsg = String(m); };
    window.confirm = () => { confirmCalled = true; return true; };
    desfazerPedidoCompra('PB');
    const pg = contasPagar.find(c => c._uid === 'pg'), it = compras.find(c => c.id === 'i1');
    return {
      bloqueou: /não dá para desfazer/i.test(alertMsg) && /paga\/conciliada/i.test(alertMsg),
      confirmCalled, pagaIntacta: pg.pago === true && !pg.cancelado, statusIgual: it.status === 'recebido', pedidoMantido: it._pedidoId === 'PB'
    };
  });
  expect(r.bloqueou, 'avisou que não dá para desfazer').toBe(true);
  expect(r.confirmCalled, 'nem chegou a pedir confirmação').toBe(false);
  expect(r.pagaIntacta, 'conta paga intacta').toBe(true);
  expect(r.statusIgual, 'item segue recebido').toBe(true);
  expect(r.pedidoMantido, 'pedido não foi desfeito').toBe(true);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(c) editar data de faturamento de item recebido: nada some, status igual, parcelas iguais, avisa que vencimentos não mudaram', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    mesesFechados = []; debitoLinks = {}; extratoBancario = [];
    compras = [{ id: 'i1', _pedidoId: 'PC', status: 'recebido', dataFatur: '2027-11-03', fornecedor: 'X', insumo: 'x', qtd: 1, custoUnit: 1, custoTotal: 1, colecao: '', empresa: 'Rk', unidade: 'un' }];
    contasPagar = [{ _uid: 'a1', _compraPedidoId: 'PC', numero: '', valor: 100, pago: false, vencimento: '2026-12-10', empresa: 'Rk', situacao: 'Em Aberto' }];
    let alertMsg = '';
    window.alert = m => { alertMsg = String(m); };
    updateCompra('i1', 'dataFatur', '2026-11-03');
    const it = compras.find(c => c.id === 'i1'), ab = contasPagar.find(c => c._uid === 'a1');
    return {
      dataGravou: it.dataFatur === '2026-11-03', statusIgual: it.status === 'recebido',
      parcelaIgual: ab.valor === 100 && !ab.cancelado && ab.vencimento === '2026-12-10' && ab.pago === false,
      avisou: /vencimentos das parcelas NÃO foram alterados/i.test(alertMsg)
    };
  });
  expect(r.dataGravou, 'data de faturamento gravada').toBe(true);
  expect(r.statusIgual, 'status segue recebido').toBe(true);
  expect(r.parcelaIgual, 'parcela intacta').toBe(true);
  expect(r.avisou, 'avisou que vencimentos não mudaram').toBe(true);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(d) desfazer pedido sem nada pago: parcelas CANCELADAS (não removidas), itens voltam p/ aprovado', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    mesesFechados = []; debitoLinks = {}; extratoBancario = [];
    compras = [{ id: 'i1', _pedidoId: 'PD', status: 'pedido', fornecedor: 'X', insumo: 'x', qtd: 1, custoUnit: 1, custoTotal: 1, colecao: '', empresa: 'Rk', unidade: 'un' }];
    contasPagar = [{ _uid: 'a1', _compraPedidoId: 'PD', numero: '', valor: 100, pago: false, vencimento: '2026-12-10', empresa: 'Rk', situacao: 'Em Aberto' }];
    let confirmCalled = false;
    window.confirm = () => { confirmCalled = true; return true; };
    window.alert = () => {};
    desfazerPedidoCompra('PD');
    const ab = contasPagar.find(c => c._uid === 'a1'), it = compras.find(c => c.id === 'i1');
    return {
      confirmCalled, abCancelada: ab.cancelado === true && ab.situacao === 'Cancelado' && ab.pago === false,
      naoRemovida: contasPagar.length === 1, itemAprovado: it.status === 'aprovado', pedidoLimpo: it._pedidoId === undefined
    };
  });
  expect(r.confirmCalled, 'pediu confirmação').toBe(true);
  expect(r.abCancelada, 'parcela cancelada pela convenção').toBe(true);
  expect(r.naoRemovida, 'não removeu do array').toBe(true);
  expect(r.itemAprovado, 'item voltou p/ aprovado').toBe(true);
  expect(r.pedidoLimpo, '_pedidoId removido do item').toBe(true);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

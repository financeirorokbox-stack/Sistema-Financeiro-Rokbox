const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Guardas do "⚡ Vincular automáticos" (autoVincularExtrato):
//  (a) nunca liga a pedido de mês FECHADO nem de mês ANTERIOR ao do crédito;
//  (b) nunca liga a troca/amostra/brinde/garantia/não-venda (e desconta a devolução já abatida);
//  (c) nunca liga crédito de GATEWAY (Pagaleve/PayPal/Braavo/Barte/…) por valor — vai pela conciliação de repasse.
// Regressão do #40526: crédito Pagaleve de 251,88 x troca de agosto não pode mais grudar.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try { return typeof autoVincularExtrato === 'function' && typeof _ehCreditoGatewayAuto === 'function' && typeof mesKeyOf === 'function'; }
    catch (e) { return false; }
  }, { timeout: 60000 });
  // Neutraliza efeitos colaterais e fixa a classificação do pedido pelo campo _op do próprio objeto de teste.
  await page.evaluate(() => {
    window.alert = () => {};
    window.saveData = () => {};
    window.syncExtratoToRecebimentos = () => {};
    window.renderExtrato = () => {};
    window.getClassificacao = (p) => ({ operacao: p._op || 'venda', naoAplicavel: !!p._na, segmento: '' });
    window.devolPorPedidoMap = () => ({ porPed: {} });
    formaPagamento = [];
    recebimentosConsolidado = [];
    diasFechados = [];
  });
  return erros;
}

// Monta um cenário com 1 crédito e 1 pedido que BATE o valor, roda o auto-vínculo e devolve se ligou.
async function ligou(page, memo, credData, credVal, pedData, pedVal, pedOp, fechados) {
  return page.evaluate(({ memo, credData, credVal, pedData, pedVal, pedOp, fechados }) => {
    mesesFechados = fechados || [];
    extratoLinks = {};
    extratoBancario = [{ id: 'C1', data: credData, valor: credVal, banco: 'Itau', memo }];
    pedidos = [{ id: '40526', data: pedData, valor: pedVal, situacao: 'atendido', _op: pedOp }];
    autoVincularExtrato();
    return !!(extratoLinks['C1'] && extratoLinks['C1'].pedido);
  }, { memo, credData, credVal, pedData, pedVal, pedOp, fechados });
}

test('(controle) crédito PIX comum de cliente, pedido de VENDA do mesmo mês: CONTINUA ligando', async ({ page }) => {
  await abrir(page);
  const r = await ligou(page, 'PIX RECEBIDO FULANO DE TAL', '2026-12-05', 100.00, '2026-12-01', 100.00, 'venda', []);
  expect(r, 'PIX comum de venda do mês deve ligar').toBe(true);
});

test('(c) crédito de GATEWAY (Pagaleve) não liga por valor, mesmo com pedido de venda do mês', async ({ page }) => {
  await abrir(page);
  const r = await ligou(page, 'PIX QR CODE RECEBIDO PAGALEVE 42.563.672/0001-55', '2026-12-05', 251.88, '2026-12-01', 251.88, 'venda', []);
  expect(r, 'crédito Pagaleve não pode auto-vincular a pedido').toBe(false);
});

test('(a) pedido de mês FECHADO não liga', async ({ page }) => {
  await abrir(page);
  const r = await ligou(page, 'PIX RECEBIDO CLIENTE', '2026-12-05', 200.00, '2026-08-10', 200.00, 'venda', ['2026-08']);
  expect(r, 'pedido de mês fechado não pode auto-vincular').toBe(false);
});

test('(a) pedido de mês ANTERIOR ao crédito (aberto) não liga', async ({ page }) => {
  await abrir(page);
  const r = await ligou(page, 'PIX RECEBIDO CLIENTE', '2026-12-05', 300.00, '2026-10-10', 300.00, 'venda', []);
  expect(r, 'pedido de mês anterior ao crédito não pode auto-vincular').toBe(false);
});

test('(b) pedido de TROCA do mesmo mês não liga', async ({ page }) => {
  await abrir(page);
  const r = await ligou(page, 'PIX RECEBIDO CLIENTE', '2026-12-05', 150.00, '2026-12-01', 150.00, 'troca', []);
  expect(r, 'troca não entra no cash-first nem liga').toBe(false);
});

test('(#40526) crédito Pagaleve 251,88 x troca de agosto: NÃO liga (regressão)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await ligou(page, 'PIX QR CODE RECEBIDO PAGALEVE', '2026-11-27', 251.88, '2026-08-10', 251.88, 'troca', ['2026-08']);
  expect(r, 'o caso que grudou no #40526 não pode mais acontecer').toBe(false);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

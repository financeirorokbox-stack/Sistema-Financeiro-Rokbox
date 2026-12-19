const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Quadro "🧾 Fechar comissão por vendedor":
//  - Comissão e Pedidos = SÓ os pedidos com ✓ conferido (comConferido[p.id]===true).
//  - A FAIXA da meta continua sobre TODOS os pedidos do mês (o ✓ não muda a % da faixa).
//  - comissaoTotalVendedor devolve X (conferidos), Y (todos), quanto fica de fora e os ids que entram.
//  - "Fechar → Folha": pergunta se há pedidos sem ✓ e grava a lista de ids em comissaoFechada.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try { return typeof comissaoTotalVendedor === 'function' && typeof fecharComissaoVendedor === 'function'; }
    catch (e) { return false; }
  }, { timeout: 60000 });
  await page.evaluate(() => {
    // Classificação/base/% controladas pelo próprio objeto de teste (p._op, p._base, p._pct, p._seg, p._vend).
    window.getClassificacao = (p) => ({ operacao: p._op || 'venda', naoAplicavel: false, segmento: p._seg || '' });
    window.devolPorPedidoMap = () => ({ porPed: {} });
    window.vendDoPedido = (p) => p._vend;
    window.comissaoBaseDoPedido = (p) => p._base;
    window.pctComissaoPedido = (p) => (p._pct != null ? p._pct : 0);
    window.dfAtivo = () => false; // ignora o filtro de data no cálculo
  });
  return erros;
}

// Roda comissaoTotalVendedor('Karen') com pedidos/conferidos/meta controlados.
async function calc(page, s) {
  return page.evaluate((s) => {
    window.pctPorFaixa = (seg, ating) => (s.faixa ? (ating >= 50 ? 0.05 : 0.02) : null);
    window.metaDoVendedor = () => (s.meta || 0);
    comissaoExcecoes = s.excecoes || [];
    pctOverride = {};
    pedidos = s.pedidos;
    comConferido = s.conf || {};
    dateFilter = { ano: s.meta ? [2026] : [], mes: s.meta ? [12] : [], dia: [], de: '', ate: '' };
    return comissaoTotalVendedor('Karen');
  }, s);
}

const P = (id, base, pct) => ({ id, _vend: 'Karen', _op: 'venda', _base: base, _pct: pct, situacao: 'atendido', data: '2026-12-10' });

test('Comissão e Pedidos usam SÓ os conferidos; totalAll/semConf/comissaoSemConf de referência', async ({ page }) => {
  await abrir(page);
  const r = await calc(page, { pedidos: [P('p1', 1000, 0.03), P('p2', 1000, 0.03), P('p3', 1000, 0.03)], conf: { p1: true, p2: true } });
  expect(r.total).toBeCloseTo(60, 2);     // 2 conferidos x 1000 x 3%
  expect(r.qtd).toBe(2);
  expect(r.qtdConf).toBe(2);
  expect(r.qtdAll).toBe(3);
  expect(r.semConf).toBe(1);
  expect(r.comissaoSemConf).toBeCloseTo(30, 2);
  expect(r.totalAll).toBeCloseTo(90, 2);
  expect(r.idsConf).toEqual(['p1', 'p2']);
});

test('A FAIXA da meta é sobre TODOS os pedidos; o ✓ não baixa a faixa', async ({ page }) => {
  await abrir(page);
  // meta 5000, base total (todos) = 3000 -> ating 60% -> faixa 0.05 p/ TODOS.
  // Se a faixa olhasse só conferidos (2000 -> 40%), cairia p/ 0.02 e o total seria 40.
  const r = await calc(page, { meta: 5000, faixa: true, pedidos: [P('p1', 1000, 0.02), P('p2', 1000, 0.02), P('p3', 1000, 0.02)], conf: { p1: true, p2: true } });
  expect(r.total).toBeCloseTo(100, 2);          // 2 x 1000 x 5% (faixa dos 60%)
  expect(r.comissaoSemConf).toBeCloseTo(50, 2); // 1 x 1000 x 5%
  expect(r.totalAll).toBeCloseTo(150, 2);
});

test('Nenhum conferido: total 0, tudo fica de fora, mas a faixa de todos segue valendo', async ({ page }) => {
  await abrir(page);
  const r = await calc(page, { pedidos: [P('p1', 1000, 0.03), P('p2', 1000, 0.03)], conf: {} });
  expect(r.total).toBe(0);
  expect(r.qtd).toBe(0);
  expect(r.semConf).toBe(2);
  expect(r.comissaoSemConf).toBeCloseTo(60, 2);
  expect(r.totalAll).toBeCloseTo(60, 2);
  expect(r.idsConf).toEqual([]);
});

test('Vendedor em comissaoExcecoes zera (não entra)', async ({ page }) => {
  await abrir(page);
  const r = await calc(page, { excecoes: ['Karen'], pedidos: [P('p1', 1000, 0.03)], conf: { p1: true } });
  expect(r.total).toBe(0);
  expect(r.qtdAll).toBe(0);
});

// ── Fechar → Folha ──────────────────────────────────────────────────────────────────────────
async function fechar(page, s) {
  return page.evaluate((s) => {
    window.pctPorFaixa = () => null;
    window.metaDoVendedor = () => 0;
    window.confirm = () => s.confirm;
    window.alert = () => {};
    window._pedirFuncRH = () => 'F1';
    window._fRow = () => ({ comissao: 0 });
    window.saveData = () => {};
    window.renderComissao = () => {};
    comissaoExcecoes = []; pctOverride = {}; folhaRH = []; comissaoFechada = {};
    pedidos = s.pedidos;
    comConferido = s.conf || {};
    dateFilter = { ano: [2026], mes: [12], dia: [], de: '', ate: '' }; // 1 mês + 1 ano (habilita a folha)
    fecharComissaoVendedor('Karen');
    return Object.values(comissaoFechada)[0] || null;
  }, s);
}

test('Fechar sem nenhum ✓: não fecha nada', async ({ page }) => {
  await abrir(page);
  const r = await fechar(page, { confirm: true, pedidos: [P('p1', 1000, 0.03)], conf: {} });
  expect(r).toBeNull();
});

test('Fechar com pedidos sem ✓ e usuário cancela o aviso: não fecha', async ({ page }) => {
  await abrir(page);
  const r = await fechar(page, { confirm: false, pedidos: [P('p1', 1000, 0.03), P('p2', 1000, 0.03)], conf: { p1: true } });
  expect(r).toBeNull();
});

test('Fechar confirmando: grava só os conferidos e a lista de ids em comissaoFechada.pedidos', async ({ page }) => {
  const erros = await abrir(page);
  const r = await fechar(page, { confirm: true, pedidos: [P('p1', 1000, 0.03), P('p2', 1000, 0.03), P('p3', 1000, 0.03)], conf: { p1: true, p2: true } });
  expect(r).not.toBeNull();
  expect(r.total).toBeCloseTo(60, 2);
  expect(r.qtd).toBe(2);
  expect(r.pedidos).toEqual(['p1', 'p2']);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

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
    window.prompt = (msg, def) => def;      // _pedirMesFolha: aceita o mês padrão (= mês da comissão)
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

test('Fechar confirmando: grava o LOTE 1 só com os conferidos e a lista de ids em lotes[0].pedidos', async ({ page }) => {
  const erros = await abrir(page);
  const r = await fechar(page, { confirm: true, pedidos: [P('p1', 1000, 0.03), P('p2', 1000, 0.03), P('p3', 1000, 0.03)], conf: { p1: true, p2: true } });
  expect(r).not.toBeNull();
  expect(Array.isArray(r.lotes)).toBe(true);
  expect(r.lotes.length).toBe(1);        // primeiro fechamento = Lote 1
  const l1 = r.lotes[0];
  expect(l1.lote).toBe(1);
  expect(l1.total).toBeCloseTo(60, 2);
  expect(l1.qtd).toBe(2);
  expect(l1.pedidos).toEqual(['p1', 'p2']);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

// ── Atualização NA HORA do quadro ao marcar/desmarcar um ✓ (toggleComConferido) ───────────────
// Monta o quadro num container #quadroFecharComissao e usa a função real toggleComConferido.
// Desmarcar 1 pedido deve derrubar o valor do vendedor no quadro na hora (sem F5); remarcar volta.
async function montarQuadro(page, conf) {
  return page.evaluate((conf) => {
    window.pctPorFaixa = () => null;      // dezembro sem meta -> sem faixa (usa o _pct do pedido)
    window.metaDoVendedor = () => 0;
    window.saveData = () => {};           // não persistir/gerar ruído no teste
    comissaoExcecoes = []; pctOverride = {}; comissaoFechada = {}; vendedorOverride = {};
    // NÃO definir window.vendedores: o quadro tem que montar a lista sozinho (via _vendedoresComissao,
    // a partir de p.vendedor). Se alguém voltar a referenciar um "vendedores" que só existe dentro do
    // renderComissao, isto estoura ReferenceError e o teste pega.
    pedidos = [
      { id: 'p1', vendedor: 'Karen', _vend: 'Karen', _op: 'venda', _base: 1000, _pct: 0.03, situacao: 'atendido', data: '2026-12-10' },
      { id: 'p2', vendedor: 'Karen', _vend: 'Karen', _op: 'venda', _base: 1000, _pct: 0.03, situacao: 'atendido', data: '2026-12-10' },
      { id: 'p3', vendedor: 'Karen', _vend: 'Karen', _op: 'venda', _base: 1000, _pct: 0.03, situacao: 'atendido', data: '2026-12-10' },
    ];
    comConferido = Object.assign({}, conf);
    dateFilter = { ano: [2026], mes: [12], dia: [], de: '', ate: '' };
    let d = document.getElementById('quadroFecharComissao');
    if (!d) { d = document.createElement('div'); d.id = 'quadroFecharComissao'; document.body.appendChild(d); }
    d.innerHTML = _quadroFecharComissaoHTML();
  }, conf);
}
// Lê do quadro a comissão (cél. 2) e o texto de "X de Y / sem ✓" (cél. 3) da linha da Karen.
async function lerQuadro(page) {
  return page.evaluate(() => {
    const row = document.querySelector('#quadroFecharComissao tbody tr');
    if (!row) return null;
    const td = row.querySelectorAll('td');
    return { comissao: (td[1].textContent || '').trim(), pedidos: (td[2].textContent || '').replace(/\s+/g, ' ').trim() };
  });
}

test('Marcar/desmarcar um ✓ atualiza o quadro NA HORA (sem F5)', async ({ page }) => {
  const erros = await abrir(page);
  await montarQuadro(page, { p1: true, p2: true, p3: true });
  // Começo: 3 conferidos -> 3 x 1000 x 3% = 90,00; "3 de 3".
  let q = await lerQuadro(page);
  expect(q).not.toBeNull();
  expect(q.comissao).toContain('90,00');
  expect(q.pedidos).toContain('3 de 3');
  expect(q.pedidos).not.toContain('sem ✓');

  // Desmarca p2 pela função REAL -> quadro cai NA HORA para 60,00; "2 de 3" + "1 sem ✓ · R$ 30,00 de fora".
  await page.evaluate(() => toggleComConferido('p2', false));
  q = await lerQuadro(page);
  expect(q.comissao).toContain('60,00');
  expect(q.pedidos).toContain('2 de 3');
  expect(q.pedidos).toContain('1 sem ✓');
  expect(q.pedidos).toContain('30,00');
  // E o estado gravado reflete o desmarque.
  expect(await page.evaluate(() => !!comConferido.p2)).toBe(false);

  // Remarca p2 -> volta para 90,00; "3 de 3", sem aviso.
  await page.evaluate(() => toggleComConferido('p2', true));
  q = await lerQuadro(page);
  expect(q.comissao).toContain('90,00');
  expect(q.pedidos).toContain('3 de 3');
  expect(q.pedidos).not.toContain('sem ✓');
  expect(await page.evaluate(() => !!comConferido.p2)).toBe(true);

  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

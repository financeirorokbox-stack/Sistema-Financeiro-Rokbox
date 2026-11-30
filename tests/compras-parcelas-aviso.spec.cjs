const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// PARTE 4: (B) parcelas do editor renumeram (parc. 1/N, 2/N…) em vez de todas "1/2";
// (A) a trava de mês fechado avisa que NADA foi salvo, inclusive contas novas.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof descricaoPedidoCompra === 'function'
    && typeof salvarConferirPedido === 'function' && typeof saveData === 'function', { timeout: 60000 });
}

test('Compras: numeração das parcelas e avisos da parte 4', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const out = {};
    // (B1) a função base numera certo
    out.d1 = descricaoPedidoCompra('188', 'Col A', 0, 3); // 1/3
    out.d3 = descricaoPedidoCompra('188', 'Col A', 2, 3); // 3/3
    // (B2) o editor NÃO copia mais template.descricao (bug do "1/2") e passa a renumerar
    const src = salvarConferirPedido.toString();
    out.editorRenumera = src.includes('descricaoPedidoCompra(_numPed');
    out.editorNaoCopiaTemplate = !/descricao:\s*template\.descricao\s*\|\|/.test(src);
    // (A) a trava de mês fechado avisa que NADA foi salvo (saveData é embrulhado por A(); leio a fonte servida)
    const src2 = await (await fetch('/index.html')).text();
    out.avisaNadaSalvo = src2.includes('NADA desta') && src2.includes('salve de novo');
    return out;
  });
  expect(r.d1, 'parcela 1 de 3').toBe('Pedido #188 — Col A (parc. 1/3)');
  expect(r.d3, 'parcela 3 de 3').toBe('Pedido #188 — Col A (parc. 3/3)');
  expect(r.editorRenumera, 'editor renumera via descricaoPedidoCompra(_numPed…)').toBe(true);
  expect(r.editorNaoCopiaTemplate, 'editor não copia mais a descrição da 1ª parcela').toBe(true);
  expect(r.avisaNadaSalvo, 'trava de mês fechado avisa que nada foi salvo').toBe(true);
});

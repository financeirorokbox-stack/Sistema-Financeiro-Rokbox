const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// REGRA (Elaine 21/12): loja trocada à mão no Gestão (lojaFixes[pedido]) VENCE o Bling.
//  - Bling sem loja  + fix "Atacado" -> fica "Atacado"
//  - Bling "Varejo"  + fix "Atacado" -> fica "Atacado"
//  - sem fix                          -> segue o Bling (quando mapeado)
//  - "voltar a usar a loja do Bling" (desfazerLojaFix) apaga o fix e volta à loja do Bling.
// Usa a função REAL _lojaFinalSync (a mesma que o sync _impBlingConta chama) e o lojaFixes real
// (global de produção), sem inventar nenhum global só pro teste.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try { return typeof _lojaFinalSync === 'function' && typeof desfazerLojaFix === 'function'; }
    catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

async function decide(page, fixes, num, lB) {
  return page.evaluate(([fixes, num, lB]) => {
    lojaFixes = fixes;                 // global REAL de produção (let lojaFixes = {})
    return _lojaFinalSync(num, lB);
  }, [fixes, num, lB]);
}

test('Bling SEM loja + correção manual -> fica a manual', async ({ page }) => {
  await abrir(page);
  expect(await decide(page, { '42052': 'Atacado' }, '42052', '')).toBe('Atacado');
});

test('Bling com OUTRA loja + correção manual -> fica a manual', async ({ page }) => {
  await abrir(page);
  expect(await decide(page, { '42052': 'Atacado' }, '42052', 'Varejo')).toBe('Atacado');
});

test('Sem correção manual -> segue o Bling (mapeado)', async ({ page }) => {
  await abrir(page);
  expect(await decide(page, {}, '42052', 'Varejo')).toBe('Varejo');
});

test('Sem fix e Bling vazio/ não-mapeado -> null (não mexe aqui)', async ({ page }) => {
  await abrir(page);
  expect(await decide(page, {}, '42052', '')).toBeNull();
  expect(await decide(page, {}, '42052', 'loja#99')).toBeNull();
  // Manual vence até sobre loja não-mapeada do Bling.
  expect(await decide(page, { '42052': 'Atacado' }, '42052', 'loja#99')).toBe('Atacado');
});

test('desfazerLojaFix apaga o fix e volta à loja do Bling', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    window.confirm = () => true; window.saveData = () => {}; window.renderPedidosTable = () => {};
    lojaFixes = { '42052': 'Atacado' };
    pedidos = [{ id: '42052', loja: 'Atacado', _lojaBling: 'Varejo' }];
    desfazerLojaFix('42052');
    return { temFix: lojaFixes['42052'] != null, loja: pedidos[0].loja };
  });
  expect(r.temFix).toBe(false);
  expect(r.loja).toBe('Varejo');
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('desfazerLojaFix sem loja do Bling -> fica sem loja', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    window.confirm = () => true; window.saveData = () => {}; window.renderPedidosTable = () => {};
    lojaFixes = { '42052': 'Atacado' };
    pedidos = [{ id: '42052', loja: 'Atacado' }]; // sem _lojaBling (Bling nunca informou loja)
    desfazerLojaFix('42052');
    return { temFix: lojaFixes['42052'] != null, loja: pedidos[0].loja };
  });
  expect(r.temFix).toBe(false);
  expect(r.loja).toBe('');
});

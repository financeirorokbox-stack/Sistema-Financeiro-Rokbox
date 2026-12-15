const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// v848: faixa "Armazenamento local cheio" que ficava ligada p/ sempre.
// - _quotaCheia desliga quando uma gravacao local volta a dar certo.
// - Diagnostico (so admin) lista chaves por app/prefixo; destaca PENDENTES.
// - "Limpar caches seguros": apaga SO caches grandes do Gestao (recarregam da nuvem);
//   NUNCA pendencias (PEND_/_pendentesSync), sessao, prefs, nem chaves de outros apps.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try {
      return typeof limparCachesSeguros === 'function' && typeof _cachesSegurosParaLimpar === 'function'
        && typeof _diagArmazenamento === 'function' && typeof _atualizarAvisoSync === 'function'
        && _CHAVES_GRANDES && _CHAVES_GRANDES.has('pedidos');
    } catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

// prepara um cenario controlado no localStorage e retorna o estado apos limparCachesSeguros()
async function cenario(page, opts) {
  return page.evaluate((o) => {
    const P = LS_PREFIX; // 'pgst_'
    // caches grandes do Gestao (seguros de apagar) — simula caches antigos ocupando espaco
    localStorage.setItem(P + 'pedidos', 'x'.repeat(2000));
    localStorage.setItem(P + 'contasPagar', 'y'.repeat(3000));
    // NUNCA apagar:
    if (o.pend) { localStorage.setItem(P + 'PEND_compras', 'pend-compras'); localStorage.setItem('_pendentesSync', '{"compras":{"em":"x"}}'); }
    localStorage.setItem('rk_sb_sess', '{"role":"admin"}');     // sessao
    localStorage.setItem(P + 'cmpColsOcultas', '["un"]');        // preferencia de tela (pequena, nao e cache grande)
    localStorage.setItem('placar_cacheX', 'z'.repeat(1500));     // OUTRO app
    _sbSess = { role: 'admin' };
    _pendentesSync = o.pend ? { compras: { em: 'x' } } : {};
    _quotaCheia = true;
    window.confirm = () => true; window.alert = () => {};
    limparCachesSeguros();
    const has = k => localStorage.getItem(k) !== null;
    const aviso = document.getElementById('aviso-sync');
    return {
      pedidosFoi: !has(P + 'pedidos'), contasFoi: !has(P + 'contasPagar'),
      pendFicou: has(P + 'PEND_compras'), pendSyncFicou: has('_pendentesSync'),
      sessaoFicou: has('rk_sb_sess'), prefFicou: has(P + 'cmpColsOcultas'),
      outroAppFicou: has('placar_cacheX'),
      quotaCheia: _quotaCheia,
      avisoDisplay: aviso ? aviso.style.display : 'sem-elemento'
    };
  }, opts);
}

test('(a) quota cheia: limpar caches seguros libera espaco, _quotaCheia desliga e a faixa some', async ({ page }) => {
  const erros = await abrir(page);
  const r = await cenario(page, { pend: false });
  expect(r.pedidosFoi, 'cache grande pedidos apagado').toBe(true);
  expect(r.contasFoi, 'cache grande contasPagar apagado').toBe(true);
  expect(r.quotaCheia, '_quotaCheia desligou apos a gravacao-teste').toBe(false);
  expect(r.avisoDisplay, 'sem pendencia e sem quota -> faixa some').toBe('none');
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(b) pendencia NUNCA e apagada pela limpeza', async ({ page }) => {
  await abrir(page);
  const r = await cenario(page, { pend: true });
  expect(r.pedidosFoi, 'cache grande apagado (esse pode)').toBe(true);
  expect(r.pendFicou, 'pgst_PEND_* preservado').toBe(true);
  expect(r.pendSyncFicou, '_pendentesSync preservado').toBe(true);
  expect(r.sessaoFicou, 'sessao/login preservada').toBe(true);
  expect(r.prefFicou, 'preferencia de tela preservada').toBe(true);
});

test('(c) chaves de outros apps NAO sao apagadas (so aparecem no diagnostico)', async ({ page }) => {
  await abrir(page);
  const r = await cenario(page, { pend: false });
  expect(r.outroAppFicou, 'placar_* (outro app) preservado').toBe(true);
  // e a lista de "seguros" nunca inclui outro app nem pendencia
  const lista = await page.evaluate(() => {
    localStorage.setItem('placar_cacheX', 'z'.repeat(1500));
    localStorage.setItem(LS_PREFIX + 'PEND_x', 'p');
    return _cachesSegurosParaLimpar().map(c => c.nome);
  });
  expect(lista.some(n => n.indexOf('placar_') === 0), 'nenhum outro app na lista de limpeza').toBe(false);
  expect(lista.some(n => n.indexOf('PEND_') >= 0), 'nenhuma pendencia na lista de limpeza').toBe(false);
});

test('(d) diagnostico agrupa por app e marca pendencia e cache', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    localStorage.setItem(LS_PREFIX + 'pedidos', 'x'.repeat(1000));
    localStorage.setItem(LS_PREFIX + 'PEND_compras', 'p');
    localStorage.setItem('placar_cacheX', 'z'.repeat(500));
    const d = await _diagArmazenamento();
    const temGrupo = sub => Object.keys(d.grupos).some(g => g.indexOf(sub) >= 0);
    const flag = nome => { for (const g of Object.values(d.grupos)) { const c = g.chaves.find(x => x.nome === nome); if (c) return c; } return null; };
    return {
      temOutroApp: temGrupo('Outro app: placar_'),
      pendMarcada: !!(flag(LS_PREFIX + 'PEND_compras') || {}).pend,
      cacheMarcado: !!(flag(LS_PREFIX + 'pedidos') || {}).cache
    };
  });
  expect(r.temOutroApp, 'agrupa outro app pelo prefixo').toBe(true);
  expect(r.pendMarcada, 'PEND_ marcada como pendencia').toBe(true);
  expect(r.cacheMarcado, 'cache grande marcado como reciclavel').toBe(true);
});

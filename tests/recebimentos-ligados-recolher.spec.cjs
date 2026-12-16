const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// v850: quadro "🔗 Ligados automaticamente" recolhível (começa recolhido, lembra a escolha),
// 20 mais recentes + "ver todas (N)"; desfazer intacto. E remoção do botão "Limpar todos os recebimentos".

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try { return typeof renderRecebimentos === 'function' && typeof toggleRecLigados === 'function' && document.getElementById('v-receb'); }
    catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

async function render(page, prep) {
  return page.evaluate((prep) => {
    recebimentosConsolidado = [];
    ligadosAutoReceb = Array.from({ length: 25 }, (_, k) => { const i = k + 1; return { rk: 'rk' + i, pedido: 'P' + String(i).padStart(3, '0'), nome: 'Cliente ' + i, valor: i * 10, ts: i }; });
    if (prep === 'reset') { try { localStorage.removeItem('rk_recLigadosOpen'); } catch (e) {} _recLigadosVerTodas = false; }
    if (prep === 'open') { try { localStorage.setItem('rk_recLigadosOpen', '1'); } catch (e) {} _recLigadosVerTodas = false; }
    renderRecebimentos();
    const h = document.getElementById('v-receb').innerHTML;
    const nDesfazer = (h.match(/desfazerLigacaoAutoIdx\(/g) || []).length;
    const bs = h.indexOf('🔗 Ligados automaticamente'); const head = bs >= 0 ? h.slice(Math.max(0, bs - 70), bs) : ''; // só o cabeçalho do quadro (a seta ▸/▾ fica aqui)
    return {
      h, nDesfazer,
      temRecolhido: head.includes('▸'), temAberto: head.includes('▾'),
      temTitulo: h.includes('🔗 Ligados automaticamente (25)'),
      temVerTodas: h.includes('ver todas (25)'),
      temP025: h.includes('P025'), temP001: h.includes('P001'),
      prefOpen: (() => { try { return localStorage.getItem('rk_recLigadosOpen'); } catch (e) { return null; } })()
    };
  }, prep);
}

test('(a) começa recolhido: só o título com (N), sem linhas; e o botão "Limpar" sumiu', async ({ page }) => {
  const erros = await abrir(page);
  const r = await render(page, 'reset');
  expect(r.temTitulo, 'título com contador (25)').toBe(true);
  expect(r.temRecolhido, 'seta ▸ (recolhido)').toBe(true);
  expect(r.temAberto, 'não mostra ▾').toBe(false);
  expect(r.nDesfazer, 'recolhido não renderiza nenhuma linha').toBe(0);
  expect(r.temVerTodas).toBe(false);
  // botão "Limpar todos os recebimentos" removido
  expect(r.h.includes('Limpar todos os recebimentos'), 'botão Limpar removido').toBe(false);
  expect(r.h.includes("recebimentosConsolidado=[]"), 'sem limpar tudo inline').toBe(false);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(b) expandido: 20 mais recentes + "ver todas (25)"; lembra a preferência', async ({ page }) => {
  await abrir(page);
  // abre pelo toggle (simula clique) a partir do estado recolhido
  await render(page, 'reset');
  const r = await page.evaluate(() => {
    toggleRecLigados();
    const h = document.getElementById('v-receb').innerHTML;
    const bs = h.indexOf('🔗 Ligados automaticamente'); const head = bs >= 0 ? h.slice(Math.max(0, bs - 70), bs) : '';
    return { prefOpen: localStorage.getItem('rk_recLigadosOpen'), nDesfazer: (h.match(/desfazerLigacaoAutoIdx\(/g) || []).length, verTodas: h.includes('ver todas (25)'), aberto: head.includes('▾'), p025: h.includes('P025'), p001: h.includes('P001') };
  });
  expect(r.prefOpen, 'preferência salva como aberta').toBe('1');
  expect(r.aberto, 'seta ▾').toBe(true);
  expect(r.nDesfazer, 'mostra no máximo 20').toBe(20);
  expect(r.verTodas, 'botão ver todas (25)').toBe(true);
  expect(r.p025, 'mostra o mais recente (P025)').toBe(true);
  expect(r.p001, 'esconde o mais antigo (P001) enquanto limitado').toBe(false);
});

test('(c) "ver todas" mostra as 25; recolher de novo zera e esconde', async ({ page }) => {
  await abrir(page);
  await render(page, 'open');
  const r = await page.evaluate(() => {
    recLigadosVerTodas();
    let h = document.getElementById('v-receb').innerHTML;
    const todas = (h.match(/desfazerLigacaoAutoIdx\(/g) || []).length;
    const p001 = h.includes('P001'), semVerTodas = !h.includes('ver todas (25)');
    // recolher de novo
    toggleRecLigados();
    h = document.getElementById('v-receb').innerHTML;
    return { todas, p001, semVerTodas, prefOpenDepois: localStorage.getItem('rk_recLigadosOpen'), nDepois: (h.match(/desfazerLigacaoAutoIdx\(/g) || []).length };
  });
  expect(r.todas, 'ver todas = 25 linhas').toBe(25);
  expect(r.p001, 'agora mostra P001').toBe(true);
  expect(r.semVerTodas, 'sem botão ver todas quando já mostra todas').toBe(true);
  expect(r.prefOpenDepois, 'recolheu: preferência 0').toBe('0');
  expect(r.nDepois, 'recolhido: 0 linhas').toBe(0);
});

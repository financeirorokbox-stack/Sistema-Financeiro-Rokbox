const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Aba Compras: ao digitar e apertar Tab, o foco tem que ir pro PRÓXIMO campo da MESMA linha
// (não voltar pro começo da tela). Causa antiga: updateCompra redesenhava a <tbody> inteira em
// qtd/custoUnit/frete/desconto e os selects empresa/categoria chamavam renderCompras() no onchange,
// recriando os inputs no blur do Tab. Agora updateCompra só atualiza as células (NÃO redesenha).
// Provar a correção = provar que, ao editar um campo, a tabela NÃO é redesenhada: os nós dos
// inputs da linha continuam os MESMOS objetos (então o Tab nativo cai no próximo campo da linha).

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try { return typeof renderCompras === 'function' && typeof updateCompra === 'function' && typeof _cmpAtualizaLinha === 'function' && Array.isArray(pedidos); } catch (e) { return false; }
  }, { timeout: 60000 });
  await page.evaluate(() => {
    _planilhasCarregou = true; cmpTab = 'pendente'; cmpOrigem = ''; cmpColsOcultas = [];
    if (typeof empresasCadastro !== 'undefined') empresasCadastro = ['Rk', 'Rokbox'];
    compras = [{ id: 'r1', status: 'pendente', fornecedor: 'ACME', empresa: '', insumo: 'Tecido X', unidade: '', qtd: 10, custoUnit: 2, custoTotal: 20, frete: 0, desconto: 0, dataFatur: '', colecao: '', categoria: '', solicitante: '', origem: 'manual' }];
    renderCompras();
  });
  await page.waitForFunction(() => !!document.querySelector('tr[data-cmpid="r1"] .cmpcol-qtd input'), { timeout: 10000 });
  return erros;
}

test('Editar um campo NÃO redesenha a tabela: inputs da linha continuam os mesmos nós (Tab segue na linha) e valores salvos certos', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    const row = () => document.querySelector('tr[data-cmpid="r1"]');
    const inp = sel => row().querySelector(sel + ' input');
    // espiona renderCompras: não pode ser chamado ao editar célula
    let rc = 0; const _orig = renderCompras; renderCompras = function () { rc++; return _orig.apply(this, arguments); };
    const change = (sel, val) => { const el = inp(sel); el.value = String(val); el.dispatchEvent(new Event('change', { bubbles: true })); return el; };

    // guarda os nós ANTES de qualquer edição
    const nos0 = { insumo: inp('.cmpcol-insumo'), un: inp('.cmpcol-un'), qtd: inp('.cmpcol-qtd'), custou: inp('.cmpcol-custou'), frete: inp('.cmpcol-frete'), desc: inp('.cmpcol-desc'), cat: inp('.cmpcol-cat') };

    change('.cmpcol-insumo', 'Tecido Y');
    change('.cmpcol-qtd', '12');
    change('.cmpcol-custou', '3');
    change('.cmpcol-frete', '5');

    // os MESMOS nós ainda estão no DOM (nada foi recriado)
    const mesmos = Object.keys(nos0).every(k => inp('.cmpcol-' + k) === nos0[k] && document.contains(nos0[k]));
    const c = compras[0];
    renderCompras = _orig; // restaura
    return {
      renderChamado: rc, mesmosNos: mesmos,
      vals: { insumo: c.insumo, qtd: c.qtd, custoUnit: c.custoUnit, custoTotal: c.custoTotal, frete: c.frete },
      totalCell: row().querySelector('.cmpcol-total').textContent,
      totalgCell: row().querySelector('.cmpcol-totalg').textContent,
      footer: document.querySelector('#cmp-footer-soma').textContent
    };
  });
  expect(r.renderChamado, 'renderCompras NÃO é chamado ao editar célula').toBe(0);
  expect(r.mesmosNos, 'os inputs da linha continuam os mesmos nós (tabela não redesenhada)').toBe(true);
  expect(r.vals.insumo).toBe('Tecido Y');
  expect(r.vals.qtd).toBe(12);
  expect(r.vals.custoUnit).toBe(3);
  expect(r.vals.custoTotal, 'qtd 12 × custo 3 = 36').toBe(36);
  expect(r.vals.frete).toBe(5);
  expect(r.totalCell, 'célula Total atualizada em lugar').toContain('36,00');
  expect(r.totalgCell, 'Total geral = 36 + 5 frete').toContain('41,00');
  expect(r.footer, 'rodapé reflete o total geral').toContain('41,00');
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('Categoria TECIDO PL deixa a unidade "kg" sozinha (só se vazia/un), não sobrescreve escolha manual, e não redesenha', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    const row = () => document.querySelector('tr[data-cmpid="r1"]');
    let rc = 0; const _orig = renderCompras; renderCompras = function () { rc++; return _orig.apply(this, arguments); };
    const catInput = row().querySelector('.cmpcol-cat input');
    const unInputNo = row().querySelector('.cmpcol-un input');

    // 1) unidade vazia + categoria TECIDO PL → vira kg
    catInput.value = 'TECIDO PL'; catInput.dispatchEvent(new Event('change', { bubbles: true }));
    const un1 = compras[0].unidade, unCel1 = row().querySelector('.cmpcol-un input').value;
    const mesmoCat = row().querySelector('.cmpcol-cat input') === catInput; // não recriou

    // 2) unidade escolhida à mão ("m") → NÃO sobrescreve
    compras[0].unidade = 'm'; compras[0].categoria = '';
    updateCompra('r1', 'categoria', 'TECIDO PL');
    const un2 = compras[0].unidade;

    // 3) AVIAMENTOS não mexe na unidade
    compras[0].unidade = ''; compras[0].categoria = '';
    updateCompra('r1', 'categoria', 'AVIAMENTOS');
    const un3 = compras[0].unidade;

    renderCompras = _orig;
    return { un1, unCel1, mesmoCat, un2, un3, status: compras[0].status, renderChamado: rc, unMesmoNo: row().querySelector('.cmpcol-un input') === unInputNo };
  });
  expect(r.un1, 'TECIDO PL + unidade vazia → kg').toBe('kg');
  expect(r.unCel1, 'célula da unidade mostra kg').toBe('kg');
  expect(r.mesmoCat, 'input de categoria não foi recriado (Tab segue na linha)').toBe(true);
  expect(r.unMesmoNo, 'input de unidade não foi recriado').toBe(true);
  expect(r.un2, 'unidade escolhida à mão ("m") não é sobrescrita').toBe('m');
  expect(r.un3, 'AVIAMENTOS não vira kg').toBe('');
  expect(r.status, 'status do item não muda').toBe('pendente');
  expect(r.renderChamado, 'não redesenha a tabela ao mexer na categoria').toBe(0);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

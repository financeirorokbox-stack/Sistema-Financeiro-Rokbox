const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Contas a Pagar: esconder as CANCELADAS da LISTA (só exibição). Nada muda em dados nem nos totais
// (elas já ficavam fora das somas). Aviso "N canceladas ocultas · mostrar"; a escolha fica no navegador.
test('CP esconder canceladas: lista só ativas por padrão, totais idênticos, dados intactos, toggle mostra/esconde', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/index.html');

  const r = await page.evaluate(async () => {
    await carregarTudo();
    try { localStorage.removeItem('cpMostrarCanceladas'); } catch (e) {}
    setView('pagar');
    // filtros permissivos (isola o teste de qualquer filtro persistido, inclusive o de data)
    try { cpCatSel.clear(); } catch (e) {}
    try { buscaPersist.pagar = ''; } catch (e) {}
    try { dateFilters['renderPagar'] = { ano: [], mes: [], dia: [], de: '', ate: '' }; } catch (e) {}
    // cenário controlado: 3 ativas (1 paga, 2 em aberto) + 2 canceladas
    contasPagar.length = 0;
    contasPagar.push(
      { fornecedor: 'Ativa Aberto A', descricao: 'A', categoria: 'TARIFAS', valor: 100, vencimento: '2026-10-05', pago: false, cancelado: false },
      { fornecedor: 'Ativa Aberto B', descricao: 'B', categoria: 'TARIFAS', valor: 200, vencimento: '2026-10-06', pago: false, cancelado: false },
      { fornecedor: 'Ativa Paga C',   descricao: 'C', categoria: 'TARIFAS', valor: 50,  vencimento: '2026-10-07', pago: true,  cancelado: false, dataPag: '2026-10-07' },
      { fornecedor: 'Cancelada D',    descricao: 'D', categoria: 'TARIFAS', valor: 999, vencimento: '2026-10-08', pago: false, cancelado: true },
      { fornecedor: 'Cancelada E',    descricao: 'E', categoria: 'TARIFAS', valor: 777, vencimento: '2026-10-09', pago: true,  cancelado: true, dataPag: '2026-10-09' },
    );
    const lerTela = () => {
      const trs = [...document.querySelectorAll('#v-pagar .cp-tbl tbody tr')];
      const canc = trs.filter(tr => /CANCELADO/.test(tr.textContent || ''));
      const cards = (document.querySelector('#v-pagar .cards-row') || {}).innerText || '';
      const avisoEl = [...document.querySelectorAll('#v-pagar div')].find(d => /cancelada/.test(d.textContent || '') && /mostrar|ocultar/.test(d.textContent || ''));
      return { linhas: trs.length, canceladasVisiveis: canc.length, cards, aviso: avisoEl ? avisoEl.textContent.replace(/\s+/g, ' ').trim() : '' };
    };

    // ESTADO 1: padrão (escondido). O 1º render estabiliza os _uid (via _garantirUids, pré-existente);
    // capturo os dados DEPOIS dele pra isolar o efeito do esconder/mostrar.
    cpMostrarCanceladas = false; renderPagar();
    const antes = JSON.stringify(contasPagar);
    const escondido = lerTela();

    // ESTADO 2: mostrar (simula o clique no "mostrar")
    toggleCanceladasCP();
    const mostrando = lerTela();
    const lsAposMostrar = (() => { try { return localStorage.getItem('cpMostrarCanceladas'); } catch (e) { return null; } })();

    // ESTADO 3: esconder de novo
    toggleCanceladasCP();
    const escondidoDeNovo = lerTela();
    const lsAposEsconder = (() => { try { return localStorage.getItem('cpMostrarCanceladas'); } catch (e) { return null; } })();

    const depois = JSON.stringify(contasPagar);
    return { escondido, mostrando, escondidoDeNovo, dadosIntactos: antes === depois, lsAposMostrar, lsAposEsconder };
  });

  // Escondido (padrão): só as 3 ativas, zero cancelada na lista
  expect(r.escondido.linhas, 'escondido: 3 ativas').toBe(3);
  expect(r.escondido.canceladasVisiveis, 'escondido: nenhuma cancelada na lista').toBe(0);
  expect(r.escondido.aviso, 'aviso "2 canceladas ocultas · mostrar"').toMatch(/2 canceladas oculta/);
  expect(r.escondido.aviso, 'aviso tem o link mostrar').toMatch(/mostrar/);

  // Mostrando: as 5, com as 2 canceladas visíveis
  expect(r.mostrando.linhas, 'mostrando: 5 contas').toBe(5);
  expect(r.mostrando.canceladasVisiveis, 'mostrando: 2 canceladas').toBe(2);
  expect(r.mostrando.aviso, 'aviso vira "ocultar canceladas"').toMatch(/ocultar canceladas/);

  // Totais IDÊNTICOS escondido × mostrando (canceladas nunca somam): A Pagar 2/R$300, Pago 1/R$50, Total R$350
  expect(r.escondido.cards, 'cards idênticos escondido × mostrando').toBe(r.mostrando.cards);
  expect(r.escondido.cards).toMatch(/300,00/);   // A Pagar (em aberto) = 100 + 200
  expect(r.escondido.cards).toMatch(/50,00/);    // Pago = 50
  expect(r.escondido.cards).toMatch(/350,00/);   // Total = 350 (as 999 e 777 canceladas NÃO entram)

  // Toggle volta a esconder; preferência lembrada no navegador
  expect(r.escondidoDeNovo.linhas, 'esconder de novo: 3').toBe(3);
  expect(r.lsAposMostrar, 'localStorage lembra "mostrar"').toBe('1');
  expect(r.lsAposEsconder, 'localStorage lembra "esconder"').toBe('0');

  // Nenhuma conta alterada
  expect(r.dadosIntactos, 'contasPagar idêntico antes/depois (só exibição)').toBe(true);

  expect(errors, 'console sem erros: ' + errors.join(' | ')).toEqual([]);
});

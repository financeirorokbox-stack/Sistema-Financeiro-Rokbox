const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Janela "☁ Sincronizar do Drive": a escolha do mês virou uma CAIXA SUSPENSA (select) + Continuar/Cancelar.
// Só muda a 1ª tela do modal; o fluxo de sincronização (escolher o que puxar, só adiciona) não muda.
test('Sincronizar do Drive: select de meses, atual pré-selecionado, Continuar segue o fluxo, Cancelar fecha', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/index.html');

  const r = await page.evaluate(async () => {
    await carregarTudo();
    // stub do Drive: lista de meses (mais recente primeiro) e nenhum arquivo (não importa nada)
    const MESES = [
      { id: 'm12', nome: '12 Dezembro26' },
      { id: 'm11', nome: '11 Novembro26' },
      { id: 'm10', nome: '10 Outubro26' },
      { id: 'm9',  nome: '9 Setembro26' },
      { id: 'm5',  nome: '5 Maio 26' },
    ];
    window._drivePasta = async (action) => (action === 'meses' ? { meses: MESES } : { arquivos: [] });

    // Abre a janela
    await abrirSincronizarDrive();
    const sel = document.getElementById('drive-mes-sel');
    const opts = sel ? [...sel.options].map(o => o.textContent) : [];
    const selecionadoTexto = sel ? sel.options[sel.selectedIndex].textContent : '';
    const temContinuar = !![...document.querySelectorAll('#drive-modal button')].find(b => /Continuar/.test(b.textContent));
    const temCancelar = !![...document.querySelectorAll('#drive-modal button')].find(b => /Cancelar/.test(b.textContent));

    // Escolhe outro mês (Outubro, id m10) e clica Continuar → deve ir para o passo "o que puxar"
    sel.value = '2';
    _driveContinuarMes();
    const passo2 = (document.querySelector('#drive-modal div') || {}).innerHTML || '';
    const temCheckSoNovos = !!document.getElementById('drive-so-novos');
    const temTudo = /Tudo de uma vez/.test(passo2);
    const cabecalhoPasso2 = (() => { const h = document.querySelector('#drive-modal div > div'); return h ? h.textContent : ''; })();

    // Reabre e Cancela → fecha
    await abrirSincronizarDrive();
    const cancelBtn = [...document.querySelectorAll('#drive-modal button')].find(b => /Cancelar/.test(b.textContent));
    cancelBtn.click();
    const fechou = !document.getElementById('drive-modal');

    return { opts, selecionadoTexto, temContinuar, temCancelar, temCheckSoNovos, temTudo, cabecalhoPasso2, fechou };
  });

  // Select com os mesmos meses, na mesma ordem (mais recente primeiro)
  expect(r.opts, 'select tem os 5 meses na ordem').toEqual(['12 Dezembro26', '11 Novembro26', '10 Outubro26', '9 Setembro26', '5 Maio 26']);
  // Mês atual (Dezembro, data do ambiente = dez/2026) pré-selecionado
  expect(r.selecionadoTexto, 'mês atual pré-selecionado').toMatch(/Dezembro/);
  expect(r.temContinuar, 'botão Continuar presente').toBe(true);
  expect(r.temCancelar, 'botão Cancelar presente').toBe(true);

  // Continuar leva ao mesmo passo de hoje, com o mês escolhido (Outubro)
  expect(r.cabecalhoPasso2, 'passo 2 mostra o mês escolhido').toMatch(/Outubro/);
  expect(r.temCheckSoNovos, 'passo 2 tem a caixinha "só os novos"').toBe(true);
  expect(r.temTudo, 'passo 2 tem o "Tudo de uma vez"').toBe(true);

  // Cancelar fecha a janela
  expect(r.fechou, 'Cancelar fecha a janela').toBe(true);

  expect(errors, 'console sem erros: ' + errors.join(' | ')).toEqual([]);
});

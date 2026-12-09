const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Contas a Pagar -> Recorrencias: ao mudar o valor de uma recorrencia (ou pelo botao 💲), aplicar o
// novo valor SO as contas EM ABERTO ja geradas (nao pagas, nao conciliadas, nao canceladas, fora de
// mes fechado), a partir de um mes escolhido. Nunca toca em protegidas. Nada e apagado.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try {
      return typeof updateRecorrencia === 'function'
        && typeof abrirAplicarValorRec === 'function'
        && typeof _recAplicarConfirmar === 'function'
        && typeof _recQtdDif === 'function'
        && typeof recMesAnoHTML === 'function';
    } catch (e) { return false; }
  }, { timeout: 60000 });
  await page.evaluate(() => {
    renderPagar = () => {};                 // isola a logica (nao redesenha a tela toda no teste)
    saveData = () => Promise.resolve(true); // nao grava em lugar nenhum
    window.__alertas = []; window.alert = m => window.__alertas.push(String(m));
    _contaConciliadaBanco = c => c._testConc === true; // forca uma conta como conciliada
    mesesFechados = ['2027-01'];
    recorrencias = [{ id: 'rec_t', fornecedor: 'Bradesco', categoria: 'Financiamento', empresa: 'Rk', valor: 19875.58, diaVenc: 10, mesIni: '2027-01', mesFim: '2029-12', ativa: true }];
    const mk = (mes, extra) => Object.assign({ fornecedor: 'Bradesco', empresa: 'Rk', valor: 410000, situacao: 'Em Aberto', pago: false, _recorrenciaId: 'rec_t', _recMes: mes, vencimento: new Date(+mes.slice(0, 4), +mes.slice(5, 7) - 1, 10, 12) }, extra || {});
    contasPagar = [
      mk('2027-05'),                     // aberta -> muda
      mk('2027-06'),                     // aberta -> muda
      mk('2027-07', { pago: true, dataPag: new Date(2027, 6, 10, 12) }), // paga -> NAO
      mk('2027-01'),                     // mes FECHADO -> NAO
      mk('2027-08', { cancelado: true }),// cancelada -> NAO
      mk('2027-09', { _testConc: true }) // conciliada -> NAO
    ];
  });
  return erros;
}

const valoresPorMes = page => page.evaluate(() => {
  const o = {}; contasPagar.filter(c => c._recorrenciaId === 'rec_t').forEach(c => { o[c._recMes] = +c.valor; }); return o;
});

test('(a) aplica so nas abertas fora de mes fechado; paga/fechada/cancelada/conciliada ficam intactas', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(() => {
    const nDif = _recQtdDif('rec_t');                 // quantas elegiveis diferentes (botao 💲)
    abrirAplicarValorRec('rec_t');
    const sel = document.getElementById('rec-aplicar-mes');
    const def = sel.value;                             // padrao = proximo mes em aberto
    _recAplicarConfirmar();                            // aplica a partir do padrao
    return { nDif, def };
  });
  expect(r.nDif, 'so as 2 abertas fora de mes fechado contam como diferentes').toBe(2);
  expect(r.def, 'padrao = proximo mes em aberto (2027-05)').toBe('2027-05');
  const v = await valoresPorMes(page);
  expect(v['2027-05'], 'aberta -> novo valor').toBe(19875.58);
  expect(v['2027-06'], 'aberta -> novo valor').toBe(19875.58);
  expect(v['2027-07'], 'PAGA intacta').toBe(410000);
  expect(v['2027-01'], 'MES FECHADO intacta').toBe(410000);
  expect(v['2027-08'], 'CANCELADA intacta').toBe(410000);
  expect(v['2027-09'], 'CONCILIADA intacta').toBe(410000);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(b) "a partir de" respeita o mes escolhido (meses anteriores nao mudam)', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => {
    abrirAplicarValorRec('rec_t');
    document.getElementById('rec-aplicar-mes').value = '2027-06'; // escolhe a partir de junho
    _recAplicarConfirmar();
  });
  const v = await valoresPorMes(page);
  expect(v['2027-05'], 'maio NAO muda (antes do escolhido)').toBe(410000);
  expect(v['2027-06'], 'junho muda').toBe(19875.58);
});

test('(c) cancelar o quadro nao muda nenhuma conta', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => {
    abrirAplicarValorRec('rec_t');
    _recAplicarFechar(); // Cancelar
  });
  const v = await valoresPorMes(page);
  expect(v['2027-05']).toBe(410000);
  expect(v['2027-06']).toBe(410000);
  const aberto = await page.evaluate(() => !!document.getElementById('rec-aplicar-ov'));
  expect(aberto, 'quadro fechou').toBe(false);
});

test('(d) seletor de ano inclui 2031 e 2035', async ({ page }) => {
  await abrir(page);
  const html = await page.evaluate(() => recMesAnoHTML('rec_t', 'mesIni', ''));
  expect(html).toContain('>2031<');
  expect(html).toContain('>2035<');
});

test('(e) recorrencia ja com o valor digitado, mas contas com outro valor: botao aparece e corrige so as elegiveis', async ({ page }) => {
  await abrir(page); // recorrencia ja vem com 19875.58; contas com 410000
  const nDif = await page.evaluate(() => _recQtdDif('rec_t'));
  expect(nDif, 'botao 💲 aparece (2 contas diferentes)').toBe(2);
  await page.evaluate(() => { abrirAplicarValorRec('rec_t'); _recAplicarConfirmar(); });
  const v = await valoresPorMes(page);
  expect(v['2027-05']).toBe(19875.58);
  expect(v['2027-06']).toBe(19875.58);
  expect(v['2027-07'], 'paga intacta').toBe(410000);
});

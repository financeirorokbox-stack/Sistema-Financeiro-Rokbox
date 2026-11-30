const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// Ajuste conservador da sync: pedido de MÊS ABERTO desta conta que NÃO veio na foto do Bling
// (saiu da janela, ex.: "Em aberto" recarimbado p/ o 1º do mês seguinte) vira Pendência
// "saiu da janela — conferir data". A sync NÃO re-data sozinha.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _impBlingConta === 'function'
    && typeof loadData === 'function' && typeof saveData === 'function'
    && Array.isArray(_blingPendBuf), { timeout: 60000 });
}

test('Bling: pedido que saiu da janela vai para Pendências (sem re-datar)', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const _oL = loadData, _oS = saveData, _oP = pedidos;
    // foto do Bling: cobre nov/26 (janela out+nov); só traz o 99000
    const rico = { mes: '2026-11', registros: [{ numero: '99000', data: '2026-11-01', situacao: 'Em aberto', valor: 50, cliente: 'Base' }] };
    loadData = async (k) => (k === 'blingVendasRico' ? rico : (k === 'blingDetCache' ? {} : null));
    saveData = async () => {}; // neutraliza gravação
    pedidos = [
      { id: '99000', _blingAcct: 1, _autoBling: true, data: new Date('2026-11-01T03:00:00.000Z'), situacao: 'Em aberto', valor: 50, frete: 0, nome: 'Base', linhas: [] }, // na foto → ok
      { id: '99001', _blingAcct: 1, _autoBling: true, data: new Date('2026-11-10T03:00:00.000Z'), situacao: 'Em aberto', valor: 100, frete: 0, nome: 'Dentro', linhas: [] }, // dentro da janela, sumiu → FLAG
      { id: '99002', _blingAcct: 1, _autoBling: true, data: new Date('2026-12-01T03:00:00.000Z'), situacao: 'Em aberto', valor: 200, frete: 0, nome: 'Dezembro', linhas: [] }, // dezembro, fora da janela → NÃO flag
      { id: '99003', _blingAcct: 2, _autoBling2: true, data: new Date('2026-11-12T03:00:00.000Z'), situacao: 'Em aberto', valor: 300, frete: 0, nome: 'OutraConta', linhas: [] } // outra conta → NÃO flag nesta varredura
    ];
    _blingPendBuf.length = 0;
    await _impBlingConta('blingVendasRico', 'blingDetCache', 'Rokbox', '_autoBling');
    const chaves = _blingPendBuf.map(x => x.chave);
    const datas = { d99001: _diaCalBling(pedidos.find(p => p.id === '99001').data), d99002: _diaCalBling(pedidos.find(p => p.id === '99002').data) };
    loadData = _oL; saveData = _oS; pedidos = _oP; _blingPendBuf.length = 0;
    return { chaves, datas };
  });
  // 99001 (dentro da janela, ausente) → Pendência
  expect(r.chaves, 'pedido dentro da janela que sumiu').toContain('saiu-janela|Rokbox|99001');
  // 99002 (dezembro, fora da janela) → NÃO
  expect(r.chaves, 'pedido de dezembro não deve ser flag').not.toContain('saiu-janela|Rokbox|99002');
  // 99003 (conta 2) não entra na varredura da conta 1
  expect(r.chaves.some(c => /99003/.test(c)), 'outra conta não flag').toBe(false);
  // a sync NÃO re-datou nada (datas intactas)
  expect(r.datas.d99001, '99001 não re-datado').toBe('2026-11-10');
  expect(r.datas.d99002, '99002 não re-datado').toBe('2026-12-01');
});

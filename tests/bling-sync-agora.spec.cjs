const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Botão "🔄 Sincronizar Bling agora" (busca NOVA via Edge bling-sync-now).
// Testa as funções REAIS puras: trava de 2 min e o resumo (o que mudou / o que foi pulado).

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try { return typeof _blingNowFaltamSeg === 'function' && typeof _resumoSyncBlingTxt === 'function'; }
    catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

test('trava de 2 min: bloqueia antes de 2 min, libera depois', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const agora = 1_000_000_000;
    return {
      nunca: _blingNowFaltamSeg(0, agora),                 // nunca buscou
      recem: _blingNowFaltamSeg(agora - 10000, agora),     // 10s atrás
      velho: _blingNowFaltamSeg(agora - 200000, agora),    // 200s atrás
    };
  });
  expect(r.nunca).toBe(0);
  expect(r.recem).toBe(110);   // faltam 110s
  expect(r.velho).toBe(0);     // já pode
});

test('resumo lista o que mudou e o que foi pulado (mês fechado / loja manual)', async ({ page }) => {
  const erros = await abrir(page);
  const txt = await page.evaluate(() => {
    const resp = { ok: true, baixados: { rokbox: 5, rk: 3 } };
    const novos = [
      { pedido: '42052', campo: 'situacao', de: 'Em aberto', para: 'Atendido', resultado: 'aplicado' },
      { pedido: '40001', campo: 'valor', motivo: 'mês fechado/travado', resultado: 'bloqueado' },
      { pedido: '42052', campo: 'loja', de: 'Varejo', para: 'Atacado', motivo: 'mantida loja manual (Bling não vence loja ajustada à mão)', resultado: 'bloqueado' },
      { pedido: '40500', campo: 'loja', motivo: 'loja nova NÃO mapeada na tabela da Edge', resultado: 'bloqueado' },
    ];
    return _resumoSyncBlingTxt(resp, 1, novos);
  });
  expect(txt).toContain('8 pedidos no mês');              // 5 + 3
  expect(txt).toContain('#42052');
  expect(txt).toContain('situacao: Em aberto → Atendido');
  expect(txt).toContain('mês fechado');                   // pulado
  expect(txt).toContain('loja manual mantida');           // pulado
  expect(txt).toContain('não mapeado');                   // pulado
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('resumo sem mudanças', async ({ page }) => {
  await abrir(page);
  const txt = await page.evaluate(() => _resumoSyncBlingTxt({ ok: true, baixados: { rokbox: 2, rk: 0 } }, 0, []));
  expect(txt).toContain('Nenhum pedido mudou');
  expect(txt).toContain('2 pedidos no mês');
});

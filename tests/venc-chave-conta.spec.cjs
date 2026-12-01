const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// _vencISOconta tem que devolver date-only (AAAA-MM-DD) seja o vencimento um Date OU uma string ISO completa.
// Senão chaveContaPagar muda conforme o tipo e o débito da Conciliação vira "sem categoria" (alarme falso do Fechar dia).
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _vencISOconta === 'function' && typeof categoriaLancamento === 'function'
    && typeof chaveContaPagar === 'function' && typeof debLinkItens === 'function' && typeof catContaPagar === 'function', { timeout: 60000 });
}

test('_vencISOconta date-only (Date ou string) e categoriaLancamento acha a conta', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const _oCP = contasPagar, _oDL = debitoLinks;
    // _vencISOconta direto
    const vStr = _vencISOconta({ vencimento: '2026-11-04T15:00:00.000Z' });
    const vDate = _vencISOconta({ vencimento: new Date('2026-11-04T15:00:00.000Z') });
    const vDateOnly = _vencISOconta({ vencimento: '2026-11-04' });
    const vVazio = _vencISOconta({ vencimento: null });
    // Cenário real: contas com vencimento STRING + debitoLinks com chave date-only
    contasPagar = [
      { numero: '', fornecedor: 'Vilma Ramos da Silva Nascimento', vencimento: '2026-11-04T15:00:00.000Z', valor: 4860, empresa: 'Rk', categoria: 'MÃO DE OBRA PL' },
      { numero: 'conta-b', fornecedor: 'Frete', vencimento: '2026-11-04T09:00:00.000Z', valor: 60, empresa: 'Rk', categoria: 'FRETE CLIENTE' }
    ];
    debitoLinks = {
      D1: { itens: [{ chave: 'Vilma Ramos da Silva Nascimento|2026-11-04|4860.00|Rk', valor: 4860 }], total: 4860 },
      D2: { itens: [{ chave: 'conta-b§2026-11-04§Rk', valor: 60 }], total: 60 }
    };
    const catStr = categoriaLancamento({ id: 'D1', valor: -4860 });     // venc string
    const catNum = categoriaLancamento({ id: 'D2', valor: -60 });       // formato numero§ com venc string
    contasPagar[0].vencimento = new Date('2026-11-04T15:00:00.000Z');   // pós-F5 (Date)
    const catDate = categoriaLancamento({ id: 'D1', valor: -4860 });
    contasPagar = _oCP; debitoLinks = _oDL;
    return { vStr, vDate, vDateOnly, vVazio, catStr, catNum, catDate };
  });
  expect(r.vStr, 'string ISO completa → date-only').toBe('2026-11-04');
  expect(r.vDate, 'Date → date-only').toBe('2026-11-04');
  expect(r.vDateOnly, 'string já date-only').toBe('2026-11-04');
  expect(r.vVazio, 'sem vencimento → vazio').toBe('');
  expect(r.catStr, 'venc string acha a conta e devolve a categoria').toBe('MÃO DE OBRA PL');
  expect(r.catNum, 'formato numero§ com venc string acha').toBe('FRETE CLIENTE');
  expect(r.catDate, 'venc Date (pós-F5) continua achando').toBe('MÃO DE OBRA PL');
});

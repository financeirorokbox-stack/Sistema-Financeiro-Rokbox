const { test, expect } = require('@playwright/test');

// PROJEÇÃO ENCADEADA: o saldo inicial de cada mês futuro = EXATAMENTE o saldo final projetado do mês anterior
// (M1→M2→M3), com as mesmas regras (a receber = boletos a-vencer no mês; a pagar = em aberto no mês).
// ROBUSTO À DATA (não depende de "hoje"): o MÊS VIGENTE fica VAZIO (fim = saldo = 10.000), e os boletos/contas
// vão para os 3 meses FUTUROS (M1/M2/M3 relativos a hoje). Assim a virada de mês não quebra o teste.
// Boletos: M1 1000, M2 2000, M3 3000; contas: M1 500, M2 800, M3 1200.
const _hoje = new Date();
const _addMes = (k) => { const idx = _hoje.getFullYear() * 12 + _hoje.getMonth() + k; return String(Math.floor(idx / 12)) + '-' + String((idx % 12) + 1).padStart(2, '0'); };
const M1 = _addMes(1), M2 = _addMes(2), M3 = _addMes(3);
const _hojeYMD = `${_hoje.getFullYear()}-${String(_hoje.getMonth() + 1).padStart(2, '0')}-${String(_hoje.getDate()).padStart(2, '0')}`;
const SNAP = {
  saldoDiaCP: { [_hojeYMD]: { 'Itaú - RK': 10000 } },
  flatCR: [
    { numero: 'B-1', cliente: 'A', vencimento: M1 + '-10', data_liquidacao: null, atraso_real: 1000, valor_bruto: 1000, canal_pagamento: 'Boleto Itaú', empresa: 'Rokbox', a_emitir: false },
    { numero: 'B-2', cliente: 'B', vencimento: M2 + '-10', data_liquidacao: null, atraso_real: 2000, valor_bruto: 2000, canal_pagamento: 'Boleto Itaú', empresa: 'Rokbox', a_emitir: false },
    { numero: 'B-3', cliente: 'C', vencimento: M3 + '-10', data_liquidacao: null, atraso_real: 3000, valor_bruto: 3000, canal_pagamento: 'Boleto Itaú', empresa: 'Rokbox', a_emitir: false }
  ],
  flatCP: [
    { fornecedor: 'F1', vencimento: M1 + '-12', data_liquidacao: null, pago: false, cancelado: false, valor: 500, empresa: 'Rokbox' },
    { fornecedor: 'F2', vencimento: M2 + '-12', data_liquidacao: null, pago: false, cancelado: false, valor: 800, empresa: 'Rokbox' },
    { fornecedor: 'F3', vencimento: M3 + '-12', data_liquidacao: null, pago: false, cancelado: false, valor: 1200, empresa: 'Rokbox' }
  ],
  crFechado: {}, cpFechado: {}, balanceteFechado: {}
};

async function boot(page) {
  await page.addInitScript(() => { try { localStorage.setItem('rk_sb_sess', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() + 31536000000, email: 'financeirorokbox+admin@gmail.com', role: 'admin' })); localStorage.setItem('rk_role', 'admin'); localStorage.setItem('rk_gate_fin', '1'); } catch (e) {} });
  await page.route(/\/rest\/v1\/sistema_dados/i, route => {
    const req = route.request();
    if (req.method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    const u = new URL(req.url()); const chave = (u.searchParams.get('chave') || '').replace(/^eq\./, '');
    const v = Object.prototype.hasOwnProperty.call(SNAP, chave) ? SNAP[chave] : null;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(v == null ? [] : [{ chave, valor: JSON.stringify(v), atualizado_em: '2026-11-25T12:00:00+00:00' }]) });
  });
  await page.route(/\/auth\/v1\//i, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: 't', refresh_token: 'r', expires_in: 3600, user: { email: 'financeirorokbox+admin@gmail.com', app_metadata: { role: 'admin' } } }) }));
  await page.route(/\/rest\/v1\/(acessos|historico|conferencia)/i, route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route(/supabase\.co\/(functions|storage)/i, route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto('/financeiro.html');
  await page.waitForFunction(() => { try { return typeof _FIN !== 'undefined' && _FIN && document.getElementById('saldo-final') && document.getElementById('saldo-final').textContent.includes('R$'); } catch (e) { return false; } }, { timeout: 60000 });
}

async function doMes(page, m) {
  return await page.evaluate(async (mes) => {
    try { mudarMes(mes); } catch (e) {}
    await new Promise(r => setTimeout(r, 500));
    const det = document.getElementById('saldo-final-det').textContent;
    const fim = document.getElementById('saldo-final').textContent.replace(/\s+/g, ' ').trim();
    const mi = det.match(/início do mês\s*(R\$[\s\d.,]+?)\s*\+/);
    return { fim, inicio: mi ? mi[1].replace(/\s+/g, ' ').trim() : null, det };
  }, m);
}

test('Projeção encadeada: início de cada mês futuro = fim do anterior (robusto à data)', async ({ page }) => {
  await boot(page);
  const m1 = await doMes(page, M1);
  const m2 = await doMes(page, M2);
  const m3 = await doMes(page, M3);
  // mês vigente VAZIO → fim = saldo (10.000); encadeia p/ os 3 futuros (10.500 → 11.700 → 13.500)
  expect(m1.inicio, 'início de M1 = fim do mês vigente (10.000)').toContain('10.000,00');
  expect(m1.fim, 'fim de M1 = 10000+1000-500').toContain('10.500,00');
  expect(m2.inicio, 'início de M2 = fim de M1').toBe(m1.fim);
  expect(m2.fim, 'fim de M2 = 10500+2000-800').toContain('11.700,00');
  expect(m3.inicio, 'início de M3 = fim de M2').toBe(m2.fim);
  expect(m3.fim, 'fim de M3 = 11700+3000-1200').toContain('13.500,00');
});

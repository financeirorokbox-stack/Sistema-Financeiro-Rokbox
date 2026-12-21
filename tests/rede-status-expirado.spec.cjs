const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Importador da Rede: só entram vendas EFETIVADAS (aprovada, pago, paga, em processamento, agendada, estorno),
// comparação EXATA. "expirado", "estornada", "aguardando pagamento", "negada" etc. ficam de fora.
// Testa o parseRedeSheet REAL, montando um workbook com o XLSX da própria página.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try { return typeof parseRedeSheet === 'function' && typeof XLSX !== 'undefined'; }
    catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

// Monta um relatório de VENDAS da Rede (com coluna "Status da venda") e roda o parser real.
// rows = [{status, bruto}] (cada um vira uma venda distinta via NSU único, modalidade crédito).
async function rodar(page, rows) {
  return page.evaluate((rows) => {
    const head = ['Data da venda', 'Status da venda', 'Valor da venda original', 'Valor líquido', 'Modalidade', 'Bandeira', 'Número do pedido', 'NSU/CV', 'Número de parcelas', 'ID transação'];
    const aoa = [head];
    rows.forEach((r, i) => aoa.push([new Date(2026, 11, 15), r.status, r.bruto, null, 'credito', 'visa', '', 'NSU' + i, '1', '']));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'pagamentos');
    const out = [];
    parseRedeSheet(wb, out);
    return out.map(g => ({ status: g.status, bruto: g.bruto }));
  }, rows);
}

test('entram só os status efetivados; expirado/estornada/aguardando/negada ficam de fora', async ({ page }) => {
  const erros = await abrir(page);
  const out = await rodar(page, [
    { status: 'Aprovada', bruto: 100 },
    { status: 'Pago', bruto: 100 },
    { status: 'Paga', bruto: 100 },
    { status: 'Em processamento', bruto: 100 },
    { status: 'Agendada', bruto: 100 },
    { status: 'Estorno', bruto: -50 },
    { status: 'Expirado', bruto: 100 },          // fora (Pix não pago)
    { status: 'Estornada', bruto: 100 },          // fora (não é "estorno")
    { status: 'Aguardando pagamento', bruto: 100 },// fora (não é "pago")
    { status: 'Negada', bruto: 100 },             // fora
  ]);
  const st = out.map(o => o.status).sort();
  expect(st).toEqual(['agendada', 'aprovada', 'em processamento', 'estorno', 'paga', 'pago']);
  expect(out.length).toBe(6);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('planilha de dezembro: 40 linhas viram 38 (sem os 2 expirado) e bruto 7.698,74', async ({ page }) => {
  await abrir(page);
  const rows = [];
  // 29 aprovada somando 5.428,74
  for (let i = 0; i < 28; i++) rows.push({ status: 'aprovada', bruto: 100 });
  rows.push({ status: 'aprovada', bruto: 2628.74 });
  // 8 pago somando 2.160,00
  for (let i = 0; i < 8; i++) rows.push({ status: 'pago', bruto: 270 });
  // 1 em processamento 110,00
  rows.push({ status: 'em processamento', bruto: 110 });
  // 2 expirado (120 + 350) — devem SAIR
  rows.push({ status: 'expirado', bruto: 120 });
  rows.push({ status: 'expirado', bruto: 350 });

  const out = await rodar(page, rows);
  const total = +out.reduce((s, o) => s + o.bruto, 0).toFixed(2);
  expect(out.length).toBe(38);
  expect(total).toBe(7698.74);
  expect(out.some(o => o.status === 'expirado')).toBe(false);
});

test('relatório de Recebíveis (sem coluna de status) não é filtrado', async ({ page }) => {
  await abrir(page);
  const out = await page.evaluate(() => {
    const head = ['Data do recebimento', 'Valor bruto da parcela', 'Valor líquido da parcela', 'NSU/CV', 'Bandeira', 'Modalidade'];
    const aoa = [head,
      [new Date(2026, 11, 10), 200, 190, 'A1', 'visa', 'credito'],
      [new Date(2026, 11, 11), 300, 285, 'A2', 'master', 'credito'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'recebidos');
    const o = []; parseRedeSheet(wb, o); return o.map(g => ({ status: g.status, bruto: g.bruto }));
  });
  expect(out.length).toBe(2);                 // nada filtrado
  expect(out.every(o => o.status === 'paga')).toBe(true);  // default quando não há coluna de status
});

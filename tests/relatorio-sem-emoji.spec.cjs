const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRA (04/12): o Chrome embute emoji nos PDFs como fonte Type 3 (SegoeUIEmoji), que trava leitores de PDF no celular
// (o diretor recebia o "Contas a Pagar por Banco" pelo WhatsApp e o app piscava e fechava). Agora todo relatório de
// imprimir/PDF passa o HTML por _semEmoji() ANTES de escrever na janela de impressão (ou no beforeprint do Painel),
// então nenhum emoji chega ao PDF. Isso é só na impressão: não altera o dado gravado nem a tela.
test('Gestão: _semEmoji tira emoji do HTML de impressão (texto e nº do pedido ficam)', async ({ page }) => {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _semEmoji === 'function', { timeout: 60000 });
  const out = await page.evaluate(() => ({
    banco:  _semEmoji('🏦 Itaú - Rk').trim(),
    entrada:_semEmoji('📥 Entradas previstas').trim(),
    venc:   _semEmoji('📅 Boletos a vencer ⚠️').trim(),
    pedido: _semEmoji('🛒 Pedido #186').trim(),
    nada:   _semEmoji('🖨️💰🎁🛍️📈⬆⬇🏢✅🟥🟩🟦🔍⚙🧮🎉📱'),
  }));
  expect(out.banco).toBe('Itaú - Rk');
  expect(out.entrada).toBe('Entradas previstas');
  expect(out.venc).toBe('Boletos a vencer');
  expect(out.pedido).toBe('Pedido #186');       // nº do pedido preservado
  expect(out.nada).toBe('');                      // só emoji => vazio
});

test('Painel: _semEmoji existe e os listeners de print não quebram a tela', async ({ page }) => {
  await installMock(page);
  await page.goto('/financeiro.html');
  await page.waitForFunction(() => typeof _semEmoji === 'function', { timeout: 60000 });
  const out = await page.evaluate(() => ({
    fech: _semEmoji('💰 Recebido 🎁 Brinde 🏢 Empresa').trim(),
    // beforeprint/afterprint não devem lançar quando não há #fech-doc na tela
    okPrint: (() => { try { window.dispatchEvent(new Event('beforeprint')); window.dispatchEvent(new Event('afterprint')); return true; } catch(e){ return false; } })(),
  }));
  expect(out.fech).toBe('Recebido  Brinde  Empresa');
  expect(out.okPrint).toBe(true);
});

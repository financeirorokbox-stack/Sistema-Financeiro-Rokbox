const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Relatório de aprovação do Contas a Pagar (relatorioContasPorBanco), bloco "Entradas previstas do dia".
// Regra NOVA (D+1): boleto pago pelo cliente só cai no banco no PRÓXIMO DIA ÚTIL depois do vencimento.
// Entrada de hoje = boletos cuja DATA DE ENTRADA é hoje (venceram no dia útil anterior) + créditos já no
// extrato de hoje. Os que VENCEM hoje entram amanhã (seção à parte, NÃO soma). Feriado de SP (25/01) conta.

test('D+1: _dataEntradaBoletoCP = vencimento efetivo + 1 dia útil (qui→sex, sex→seg, sáb/dom→ter, feriado, 25/01 SP)', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    await carregarTudo();
    const f = v => (typeof _dataEntradaBoletoCP === 'function' ? _dataEntradaBoletoCP(v) : 'SEM_FN');
    return {
      qui: f('2026-01-29'),   // quinta → efetivo qui → +1 útil = sexta
      sex: f('2026-01-30'),   // sexta → efetivo sex → +1 útil = segunda
      sab: f('2026-01-31'),   // sábado → efetivo seg → +1 útil = terça
      dom: f('2026-02-01'),   // domingo → efetivo seg → +1 útil = terça
      feriado: f('2026-12-25'),     // vence no Natal (sex) → efetivo seg 28 → +1 útil = ter 29
      vespFeriado: f('2026-12-24'), // quinta, véspera do Natal → efetivo qui → +1 útil pula o feriado+fds = seg 28
      spHoliday: f('2027-01-22'),   // sexta → efetivo sex → +1 útil pula 25/01 (SP) = ter 26
    };
  });
  expect(r.qui, 'quinta → sexta').toBe('2026-01-30');
  expect(r.sex, 'sexta → segunda').toBe('2026-02-02');
  expect(r.sab, 'sábado → terça').toBe('2026-02-03');
  expect(r.dom, 'domingo → terça').toBe('2026-02-03');
  expect(r.feriado, 'vence no Natal → terça 29').toBe('2026-12-29');
  expect(r.vespFeriado, 'véspera do Natal → seg 28 (pula feriado+fds)').toBe('2026-12-28');
  expect(r.spHoliday, '22/01 sex → ter 26 (pula 25/01 feriado de SP)').toBe('2027-01-26');
  expect(errors, 'console sem erros: ' + errors.join(' | ')).toEqual([]);
});

test('Relatório CP: entradas do dia = boletos que CAEM hoje (D+1) + créditos; vence hoje não soma; pago/credito-no-extrato não entram; saldo projetado bate', async ({ page }) => {
  const errors = trackErrors(page);
  let dialogMsg = '';
  page.on('dialog', async d => { dialogMsg = d.message(); try { await d.dismiss(); } catch (e) {} });
  await installMock(page);
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    await carregarTudo();
    setView('pagar');
    // isola filtros (sem filtro de data; status/cat/busca vazios)
    try { cpCatSel.clear(); } catch (e) {}
    try { buscaPersist.pagar = ''; } catch (e) {}
    try { dateFilters['renderPagar'] = { ano: [], mes: [], dia: [], de: '', ate: '' }; dateFilter = dateFilters['renderPagar']; } catch (e) {}
    const elSt = document.querySelector('#v-pagar #cp-st'); if (elSt) elSt.value = '';
    // dia do relatório = sexta 30/01/2026
    _saldoDiaData = '2026-01-30';
    // sem boletos do sistema nesse teste
    pedidos.length = 0;
    // 1 conta a pagar no Itau vencendo hoje: total a pagar = 1000
    contasPagar.length = 0;
    contasPagar.push({ banco: 'Itau', vencimento: new Date('2026-01-30T12:00:00'), valor: 1000, pago: false, cancelado: false, empresa: 'Rokbox', fornecedor: 'Fornecedor X', descricao: 'conta teste', observacao: '' });
    // saldo inicial do dia (CP) = 2000 no Itau
    saldoDiaCP = { '2026-01-30': { 'Itau': 2000 } };
    // boletos avulsos a receber:
    //  A vence qui 29 → cai hoje (sex 30) → SOMA 500
    //  B vence sex 30 (hoje) → vence hoje, entra seg → NÃO soma (300)
    //  C vence qui 29 mas JÁ PAGO → não entra (700)
    //  D vence qui 29 (cairia hoje) mas crédito já no extrato de hoje ligado ao pedido → não entra (400)
    //  (vencimento como Date, como o app guarda — evita shift de fuso)
    boletosAvulsos.length = 0;
    boletosAvulsos.push(
      { pedido: '9001', cliente: 'Cliente A', valorTitulo: 500, vencimento: new Date('2026-01-29T12:00:00') },
      { pedido: '9002', cliente: 'Cliente B', valorTitulo: 300, vencimento: new Date('2026-01-30T12:00:00') },
      { pedido: '9003', cliente: 'Cliente C', valorTitulo: 700, vencimento: new Date('2026-01-29T12:00:00'), dataPagamento: '2026-01-29' },
      { pedido: '9004', cliente: 'Cliente D', valorTitulo: 400, vencimento: new Date('2026-01-29T12:00:00') },
    );
    // extrato: crédito de 400 hoje, ligado ao pedido 9004 (→ D não é previsto de novo; crédito já conta)
    extratoBancario.length = 0;
    extratoBancario.push({ id: 'ext1', valor: 400, data: new Date('2026-01-30T12:00:00'), banco: 'Itau', memo: 'Credito D' });
    Object.keys(extratoLinks).forEach(k => delete extratoLinks[k]);
    extratoLinks['ext1'] = { pedido: '9004' };

    // captura o HTML do relatório (que normalmente abre em popup)
    let html = '';
    const _open = window.open;
    window.open = () => ({ document: { write: h => { html += h; }, close() {} }, focus() {}, print() {} });
    try { relatorioContasPorBanco(); } finally { window.open = _open; }

    const pick = re => { const m = html.match(re); return m ? m[1].trim() : null; };
    return {
      html,
      f900: fmtVal(900), f1900: fmtVal(1900), f1000: fmtVal(1000), f2000: fmtVal(2000), f500: fmtVal(500), f300: fmtVal(300), f400: fmtVal(400), f700: fmtVal(700),
      totalEntradas: pick(/Entradas previstas do dia:\s*<strong>([^<]+)<\/strong>/),
      saldoProjetado: pick(/Saldo projetado \(com entradas\):\s*<strong[^>]*>([^<]+)<\/strong>/),
      totalPagar: pick(/Total a pagar:\s*<strong>([^<]+)<\/strong>/),
      subCaemHoje: pick(/Subtotal boletos que caem hoje<\/td><td class="r">([^<]+)</),
      subVenceHoje: pick(/Subtotal vencem hoje \(entram amanhã\)<\/td><td class="r">([^<]+)</),
      subCreditos: pick(/Subtotal créditos no extrato<\/td><td class="r">([^<]+)</),
      temAmanha: html.includes('02/02/2026'),
      temCliente700: html.includes('Cliente C'),
    };
  });

  // item 2: só o boleto que CAI hoje (A=500) entra; crédito de hoje (400) conta
  expect(r.subCaemHoje, 'subtotal boletos que caem hoje = 500 (só o A)').toBe(r.f500);
  expect(r.subCreditos, 'subtotal créditos no extrato = 400').toBe(r.f400);
  expect(r.totalEntradas, 'entradas do dia = 900 (500 boleto + 400 crédito)').toBe(r.f900);
  // item 3: o que vence hoje (B=300) fica na seção "vencem hoje", NÃO soma nas entradas
  expect(r.subVenceHoje, 'subtotal vencem hoje = 300 (B)').toBe(r.f300);
  expect(r.temAmanha, 'mostra a data de entrada de amanhã (02/02/2026)').toBe(true);
  // item e: boleto já pago (C=700) não aparece em lugar nenhum das entradas/vence-hoje
  expect(r.temCliente700, 'boleto já pago (Cliente C) não entra').toBe(false);
  // item f: D (400) não é previsto como boleto (crédito já no extrato cobre) → caem hoje continua 500, não 900
  expect(r.subCaemHoje, 'D não duplica: caem hoje segue 500').toBe(r.f500);
  // item g: saldo projetado = saldo inicial (2000) + entradas (900) − a pagar (1000) = 1900
  expect(r.totalPagar, 'total a pagar = 1000').toBe(r.f1000);
  expect(r.saldoProjetado, 'saldo projetado = 1900').toBe(r.f1900);

  expect(errors, 'console sem erros: ' + errors.join(' | ')).toEqual([]);
});

// Linha agregada "BOLETOS RECEBIDOS" do Itaú (todos os boletos pagos do dia numa linha só, sem ligar a cada
// pedido): se ela já está no extrato de hoje, os "boletos que caem hoje" NÃO somam (senão conta em dobro);
// sem ela, somam como previsão.
test('Relatório CP: boletos que caem hoje não somam quando o extrato já tem "BOLETOS RECEBIDOS"; somam quando não tem', async ({ page }) => {
  const errors = trackErrors(page);
  page.on('dialog', async d => { try { await d.dismiss(); } catch (e) {} });
  await installMock(page);
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    await carregarTudo();
    setView('pagar');
    try { cpCatSel.clear(); } catch (e) {}
    try { buscaPersist.pagar = ''; } catch (e) {}
    try { dateFilters['renderPagar'] = { ano: [], mes: [], dia: [], de: '', ate: '' }; dateFilter = dateFilters['renderPagar']; } catch (e) {}
    const elSt = document.querySelector('#v-pagar #cp-st'); if (elSt) elSt.value = '';
    _saldoDiaData = '2026-01-30';
    pedidos.length = 0;
    contasPagar.length = 0;
    contasPagar.push({ banco: 'Itau', vencimento: new Date('2026-01-30T12:00:00'), valor: 1000, pago: false, cancelado: false, empresa: 'Rokbox', fornecedor: 'Fornecedor X', descricao: 'conta teste', observacao: '' });
    saldoDiaCP = { '2026-01-30': { 'Itau': 2000 } };
    // boleto A cai hoje (vence qui 29), R$ 500, pedido 9001 (NÃO ligado individualmente a crédito)
    boletosAvulsos.length = 0;
    boletosAvulsos.push({ pedido: '9001', cliente: 'Cliente A', valorTitulo: 500, vencimento: new Date('2026-01-29T12:00:00') });
    Object.keys(extratoLinks).forEach(k => delete extratoLinks[k]);

    const gera = (memo) => {
      extratoBancario.length = 0;
      extratoBancario.push({ id: 'extAgg', valor: 3000, data: new Date('2026-01-30T12:00:00'), banco: 'Itau', memo });
      let html = '';
      const _open = window.open;
      window.open = () => ({ document: { write: h => { html += h; }, close() {} }, focus() {}, print() {} });
      try { relatorioContasPorBanco(); } finally { window.open = _open; }
      const pick = re => { const m = html.match(re); return m ? m[1].trim() : null; };
      return {
        totalEntradas: pick(/Entradas previstas do dia:\s*<strong>([^<]+)<\/strong>/),
        saldoProjetado: pick(/Saldo projetado \(com entradas\):\s*<strong[^>]*>([^<]+)<\/strong>/),
        subCaemHoje: pick(/Subtotal boletos que caem hoje[^<]*<\/td><td class="r">([^<]+)</),
        temNota: /já incluídos em BOLETOS RECEBIDOS/i.test(html),
      };
    };

    return {
      f500: fmtVal(500), f3000: fmtVal(3000), f3500: fmtVal(3500), f4000: fmtVal(4000), f4500: fmtVal(4500),
      comLinha: gera('BOLETOS RECEBIDOS 30/01'),
      semLinha: gera('PIX RECEBIDO JOAO'),
    };
  });

  // COM a linha agregada: boletos que caem hoje aparecem (500) mas NÃO somam → entradas = só créditos (3000)
  expect(r.comLinha.subCaemHoje, 'com linha: boletos ainda aparecem (500)').toBe(r.f500);
  expect(r.comLinha.temNota, 'com linha: nota "já incluídos em BOLETOS RECEBIDOS"').toBe(true);
  expect(r.comLinha.totalEntradas, 'com linha: entradas = só créditos (3000)').toBe(r.f3000);
  expect(r.comLinha.saldoProjetado, 'com linha: projetado = 2000 + 3000 − 1000 = 4000').toBe(r.f4000);
  // SEM a linha: boletos somam (500 + 3000 = 3500)
  expect(r.semLinha.temNota, 'sem linha: sem a nota').toBe(false);
  expect(r.semLinha.totalEntradas, 'sem linha: entradas = 500 + 3000 = 3500').toBe(r.f3500);
  expect(r.semLinha.saldoProjetado, 'sem linha: projetado = 2000 + 3500 − 1000 = 4500').toBe(r.f4500);

  expect(errors, 'console sem erros: ' + errors.join(' | ')).toEqual([]);
});

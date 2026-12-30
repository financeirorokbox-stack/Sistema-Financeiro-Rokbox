const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Item 3: dedupInserirExtrato casa 1-a-1 por banco+dia+valor+tipo (sem o memo). Renomeio do banco de um dia pro
// outro (mesmo valor/dia/tipo, memo diferente) NÃO duplica: casa, atualiza o memo pro mais novo e mantém
// id/_uid + conciliação/vínculos. Repetidos reais (mais ocorrências que já existem) entram. Re-upload = nada novo.
test('Extrato: renomeio do banco não duplica; repetidos reais entram; conciliação preservada', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/index.html');

  const r = await page.evaluate(() => {
    const E = (id, dia, valor, tipo, banco, memo, uid) => ({ id, _uid: uid || ('u_' + id), data: dia + 'T12:00:00.000Z', valor, tipo, banco, memo });
    const out = {};

    // A) RENOMEIOS reais que apareceram: casa, atualiza memo, NÃO cria, mantém id/_uid/vínculos
    extratoBancario = [
      E('N1', '2026-12-07', 2628.83, 'CREDIT', 'Bradesco - Rokbox', 'TED-TRANSF ELET DISPON REMET.PAYPAL B. I. P. LTDA'),
      E('Nprov', '2026-12-15', -25335.79, 'DEBIT', 'Bradesco - Rokbox', 'PROVISAO GASTO CART CRED'),
      E('Nresg1', '2026-12-15', 2955.56, 'CREDIT', 'Bradesco - Rokbox', 'RESG/VENCTO CDB'),
      E('Nresg2', '2026-12-23', 34.48, 'CREDIT', 'Bradesco - Rokbox', 'RESG/VENCTO CDB'),
      E('Nrend', '2026-12-03', 0.04, 'CREDIT', 'Itaú - Rk', 'REND PAGO APLIC AUT APR'),
    ];
    extratoLinks = { 'N1': { nped: '999' } };
    repasseLinks = {}; receitaLinks = {};
    debitoLinks = { 'Nprov': { chave: 'conta-cartao' } };

    const brad = dedupInserirExtrato([
      E('X1', '2026-12-07', 2628.83, 'CREDIT', 'Bradesco - Rokbox', 'TED-TRANSF ELET DISPON REMET.PAYPAL DO BRASIL INS'),
      E('X2', '2026-12-15', -25335.79, 'DEBIT', 'Bradesco - Rokbox', 'GASTOS CARTAO DE CREDITO'),
      E('X3', '2026-12-15', 2955.56, 'CREDIT', 'Bradesco - Rokbox', 'RESG AUTOMATICO INVESTIM'),
      E('X4', '2026-12-23', 34.48, 'CREDIT', 'Bradesco - Rokbox', 'RESGATE DE INVESTIMENTOS'),
    ], 'Bradesco - Rokbox');
    const ita = dedupInserirExtrato([
      E('X5', '2026-12-03', 0.04, 'CREDIT', 'Itaú - Rk', 'RENDIMENTOS REND PAGO APLIC AUT MAIS'),
    ], 'Itaú - Rk');

    const byId = id => extratoBancario.find(t => t.id === id);
    out.A = {
      bradAdd: brad.add, bradJaTinha: brad.jaTinha, bradMemoAtual: brad.memoAtualizado,
      itaAdd: ita.add, itaMemoAtual: ita.memoAtualizado, total: extratoBancario.length,
      n1memo: (byId('N1') || {}).memo, n1uid: (byId('N1') || {})._uid, n1link: !!extratoLinks['N1'],
      provMemo: (byId('Nprov') || {}).memo, provLink: !!debitoLinks['Nprov'],
      resg1Memo: (byId('Nresg1') || {}).memo, resg2Memo: (byId('Nresg2') || {}).memo, rendMemo: (byId('Nrend') || {}).memo,
      x1existe: !!byId('X1'),
    };

    // B) 2 TEDs reais de mesmo valor (sem existente) → entram as 2
    extratoBancario = []; extratoLinks = {}; repasseLinks = {}; receitaLinks = {}; debitoLinks = {};
    const b = dedupInserirExtrato([
      E('Y1', '2026-12-10', 500, 'CREDIT', 'Bradesco - Rokbox', 'PIX RECEBIDO ANA'),
      E('Y2', '2026-12-10', 500, 'CREDIT', 'Bradesco - Rokbox', 'PIX RECEBIDO MARIA'),
    ], 'Bradesco - Rokbox');
    out.B = { add: b.add, total: extratoBancario.length };

    // B2) existe 1, arquivo traz 2 do mesmo banco+dia+valor+tipo → 1 casa + 1 novo (só o excedente)
    extratoBancario = [E('Z1', '2026-12-10', 500, 'CREDIT', 'Bradesco - Rokbox', 'PIX RECEBIDO ANA')];
    extratoLinks = {}; repasseLinks = {}; receitaLinks = {}; debitoLinks = {};
    const b2 = dedupInserirExtrato([
      E('W1', '2026-12-10', 500, 'CREDIT', 'Bradesco - Rokbox', 'PIX RECEBIDO ANA'),
      E('W2', '2026-12-10', 500, 'CREDIT', 'Bradesco - Rokbox', 'PIX RECEBIDO MARIA'),
    ], 'Bradesco - Rokbox');
    out.B2 = { add: b2.add, jaTinha: b2.jaTinha, total: extratoBancario.length };

    // C) mesmo arquivo duas vezes → nada novo na 2ª
    extratoBancario = []; extratoLinks = {}; repasseLinks = {}; receitaLinks = {}; debitoLinks = {};
    const file = () => [
      E('F1', '2026-12-11', 100, 'CREDIT', 'Bradesco - Rokbox', 'PIX X'),
      E('F2', '2026-12-11', -1, 'DEBIT', 'Bradesco - Rokbox', 'TARIFA BANCARIA TRANSF PGTO PIX'),
    ];
    const c1 = dedupInserirExtrato(file(), 'Bradesco - Rokbox');
    const c2 = dedupInserirExtrato(file(), 'Bradesco - Rokbox');
    out.C = { primeiraAdd: c1.add, segundaAdd: c2.add, segundaJaTinha: c2.jaTinha, total: extratoBancario.length };

    return out;
  });

  // A) renomeios: nada criado; casados; memos atualizados; id/_uid/vínculos mantidos
  expect(r.A.bradAdd, 'Bradesco: nenhum novo').toBe(0);
  expect(r.A.bradJaTinha, 'Bradesco: 4 casados').toBe(4);
  expect(r.A.bradMemoAtual, 'Bradesco: 4 memos atualizados').toBe(4);
  expect(r.A.itaAdd, 'Itaú: nenhum novo').toBe(0);
  expect(r.A.itaMemoAtual, 'Itaú: 1 memo atualizado').toBe(1);
  expect(r.A.total, 'total continua 5 (nada duplicou)').toBe(5);
  expect(r.A.n1memo, 'N1 memo virou DO BRASIL INS').toMatch(/DO BRASIL INS/);
  expect(r.A.n1uid, 'N1 _uid preservado').toBe('u_N1');
  expect(r.A.n1link, 'N1 conciliação preservada').toBe(true);
  expect(r.A.provMemo, 'PROVISAO virou GASTOS CARTAO').toMatch(/GASTOS CARTAO/);
  expect(r.A.provLink, 'débitoLink do cartão preservado').toBe(true);
  expect(r.A.resg1Memo, 'resgate 15/12 vira RESG AUTOMATICO').toMatch(/RESG AUTOMATICO/);
  expect(r.A.resg2Memo, 'resgate 23/12 vira RESGATE DE INVESTIMENTOS').toMatch(/RESGATE DE INVESTIMENTOS/);
  expect(r.A.rendMemo, 'rendimento vira RENDIMENTOS...MAIS').toMatch(/RENDIMENTOS REND PAGO APLIC AUT MAIS/);
  expect(r.A.x1existe, 'id novo não entra (casou com o existente)').toBe(false);

  // B) 2 reais de mesmo valor entram
  expect(r.B.add, '2 TEDs reais entram').toBe(2);
  expect(r.B.total).toBe(2);

  // B2) existe 1, arquivo traz 2 → 1 casa, 1 novo
  expect(r.B2.add, 'só o excedente vira novo').toBe(1);
  expect(r.B2.jaTinha, '1 casado').toBe(1);
  expect(r.B2.total, 'fica com 2').toBe(2);

  // C) mesmo arquivo 2x
  expect(r.C.primeiraAdd, '1ª vez: 2 novos').toBe(2);
  expect(r.C.segundaAdd, '2ª vez: nada novo').toBe(0);
  expect(r.C.segundaJaTinha, '2ª vez: 2 casados').toBe(2);
  expect(r.C.total, 'continua 2').toBe(2);

  expect(errors, 'console sem erros: ' + errors.join(' | ')).toEqual([]);
});

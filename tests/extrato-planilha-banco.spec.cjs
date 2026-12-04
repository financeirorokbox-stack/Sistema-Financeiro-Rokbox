const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// FEATURE (04/12): exportação "Extrato por banco (planilha)" — 1 aba, 1 linha por lançamento do extrato.
// Regras exigidas pela Elaine:
//  - Só o que PASSOU NO BANCO (1 linha = 1 lançamento, sem estorno netado) → soma dos C e dos D de TODOS os bancos
//    bate com a Conciliação daquele mês (= o próprio movimento do extrato); C − D por banco = variação do saldo.
//  - Nenhuma linha COM vínculo pode sair sem Categoria.
test('Extrato por banco (planilha): novembro/2026 — somas batem e todo vínculo tem Categoria', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _extratoRows === 'function' && typeof mesKeyOf === 'function' && Array.isArray(extratoBancario), { timeout: 60000 });

  const o = await page.evaluate(() => {
    const MES = '2026-11';
    const nov = extratoBancario.filter(t => mesKeyOf(t.data) === MES);
    const rows = _extratoRows(nov);

    // soma direta sobre o extrato (a "Conciliação do mês" = movimento do banco)
    let cDir = 0, dDir = 0;
    nov.forEach(t => { const v = +Math.abs(t.valor || 0).toFixed(2); if ((t.valor || 0) >= 0) cDir += v; else dDir += v; });
    cDir = +cDir.toFixed(2); dDir = +dDir.toFixed(2);

    // soma pela planilha (1 linha por lançamento)
    let cRow = 0, dRow = 0;
    rows.forEach(r => { if (r.tipo === 'C') cRow += r.valor; else dRow += r.valor; });
    cRow = +cRow.toFixed(2); dRow = +dRow.toFixed(2);

    // vínculo sem categoria?
    const vincSemCat = rows.filter(r => r._vinc && !String(r.cat).trim());

    // C − D por banco (variação do saldo) — só pra olho; confere que soma por banco = total
    const porBanco = {};
    rows.forEach(r => { const b = r.banco || '(sem)'; (porBanco[b] = porBanco[b] || { c: 0, d: 0 }); if (r.tipo === 'C') porBanco[b].c += r.valor; else porBanco[b].d += r.valor; });
    const somaBancoC = +Object.values(porBanco).reduce((s, x) => s + x.c, 0).toFixed(2);
    const somaBancoD = +Object.values(porBanco).reduce((s, x) => s + x.d, 0).toFixed(2);

    return {
      nLanc: nov.length, nRows: rows.length,
      cDir, dDir, cRow, dRow, somaBancoC, somaBancoD,
      vincSemCat: vincSemCat.length,
      amostra: vincSemCat.slice(0, 5).map(r => ({ id: r.id, tipo: r.tipo, hist: r.hist.slice(0, 30) })),
      idTexto: rows.length ? (typeof rows[0].id === 'string') : true,
    };
  });

  expect(o.nLanc, 'há lançamentos de nov/2026 no snapshot (teste significativo)').toBeGreaterThan(0);
  expect(o.nRows, '1 linha por lançamento (não explode nem some)').toBe(o.nLanc);
  expect(o.cRow, 'soma dos Créditos = movimento do extrato (Conciliação do mês)').toBe(o.cDir);
  expect(o.dRow, 'soma dos Débitos = movimento do extrato (Conciliação do mês)').toBe(o.dDir);
  expect(o.somaBancoC, 'soma dos C por banco = total de C').toBe(o.cRow);
  expect(o.somaBancoD, 'soma dos D por banco = total de D').toBe(o.dRow);
  expect(o.vincSemCat, 'nenhuma linha COM vínculo sem Categoria: ' + JSON.stringify(o.amostra)).toBe(0);
  expect(o.idTexto, 'Id sai como texto').toBe(true);
  expect(errors, 'console limpo: ' + errors.join(' | ')).toEqual([]);
});

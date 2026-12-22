const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// Melhoria 2 (robô Power BI):
//  (a) _syncPowerBI só grava cada flat* se o conteúdo MUDOU (hash-gate via 'flatHashes').
//  (b) o robô (headless, role robo) NEM TENTA gravar chave não-flat (sai sem HTTP) — RLS continua a trava real.
//  + trava: _congelarBalanceteMes não regrava a foto de um mês que já está fechado.
// Testa as funções REAIS, sem criar global só pro teste.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try {
      return typeof _flatHash === 'function' && typeof _saveFlatSeMudou === 'function'
        && typeof _saveDataNow === 'function' && typeof _congelarBalanceteMes === 'function';
    } catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

test('_flatHash é determinístico e distingue conteúdos', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => ({
    igual: _flatHash('abc') === _flatHash('abc'),
    difConteudo: _flatHash('abc') !== _flatHash('abd'),
    difTamanho: _flatHash('abc') !== _flatHash('abcabc'),
    objIgual: _flatHash(JSON.stringify([{ a: 1 }])) === _flatHash(JSON.stringify([{ a: 1 }])),
    objDif: _flatHash(JSON.stringify([{ a: 1 }])) !== _flatHash(JSON.stringify([{ a: 2 }])),
    vazioEstavel: typeof _flatHash('') === 'string',
  }));
  expect(r.igual).toBe(true);
  expect(r.difConteudo).toBe(true);
  expect(r.difTamanho).toBe(true);
  expect(r.objIgual).toBe(true);
  expect(r.objDif).toBe(true);
  expect(r.vazioEstavel).toBe(true);
});

test('_saveFlatSeMudou grava na 1ª vez e pula quando o conteúdo é igual', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const H = {};
    const r1 = await _saveFlatSeMudou('flatTesteX', [{ a: 1 }], H);   // novo → grava
    const hApos1 = H['flatTesteX'];
    const r2 = await _saveFlatSeMudou('flatTesteX', [{ a: 1 }], H);   // igual → pula
    const r3 = await _saveFlatSeMudou('flatTesteX', [{ a: 2 }], H);   // mudou → grava
    const hApos3 = H['flatTesteX'];
    return { r1, r2, r3, mudouHash: hApos1 !== hApos3, temHash: !!hApos1 };
  });
  expect(r.r1).toBe(true);   // gravou
  expect(r.r2).toBe(false);  // pulou (conteúdo idêntico)
  expect(r.r3).toBe(true);   // gravou de novo (conteúdo mudou)
  expect(r.temHash).toBe(true);
  expect(r.mudouHash).toBe(true);
});

test('_saveFlatSeMudou com hashSrc ignora campo volátil (ex.: geradoEm do flatConferencias)', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const H = {};
    const semTs = (o) => { const { geradoEm, ..._resto } = o; return JSON.stringify(_resto); };
    const a = { checks: [1, 2], geradoEm: 1000 };
    const b = { checks: [1, 2], geradoEm: 99999 };   // só o timestamp mudou
    const c = { checks: [1, 2, 3], geradoEm: 1000 };  // conteúdo de verdade mudou
    const r1 = await _saveFlatSeMudou('flatConfTst', a, H, semTs(a)); // novo → grava
    const r2 = await _saveFlatSeMudou('flatConfTst', b, H, semTs(b)); // só geradoEm → PULA
    const r3 = await _saveFlatSeMudou('flatConfTst', c, H, semTs(c)); // checks mudou → grava
    return { r1, r2, r3 };
  });
  expect(r.r1).toBe(true);
  expect(r.r2).toBe(false);  // rodada sem mudança real não regrava (ignora geradoEm)
  expect(r.r3).toBe(true);
});

test('robô (headless) NÃO tenta gravar chave não-flat; flat* passa', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const antes = window.__ROBO;
    window.__ROBO = true;                                   // simula o robô (mesma checagem do _ehRoboVer)
    try {
      const naoFlat = await _saveDataNow('pedidos', [{ id: 1 }]);        // deve sair sem gravar
      const naoFlat2 = await _saveDataNow('blingSyncLog', { x: 1 });     // idem
      const flat = await _saveDataNow('flatTesteRobo', [{ a: 1 }]);      // flat* → passa
      return { naoFlat, naoFlat2, flat };
    } finally { window.__ROBO = antes; }
  });
  expect(r.naoFlat).toBe(false);   // robô não grava 'pedidos'
  expect(r.naoFlat2).toBe(false);  // robô não grava 'blingSyncLog'
  expect(r.flat).not.toBe(false);  // robô grava flat*
});

test('fora do robô (sem __ROBO), chave não-flat NÃO é cortada — mesmo no gate (webdriver=true)', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    // No gate o navigator.webdriver é true (logo _ehRoboVer()===true), MAS __ROBO não está ligado.
    // O corte de gravação não-flat casa com __ROBO (robô de verdade), então aqui NÃO deve cortar.
    const roboVer = _ehRoboVer();     // true no Playwright
    const roboReal = _ehRoboReal();   // false (ninguém ligou __ROBO)
    const naoFlat = await _saveDataNow('testeNaoFlatGate', [{ a: 1 }]); // não-flat, não-crítica → deve gravar (mock)
    return { roboVer, roboReal, naoFlat };
  });
  expect(r.roboReal).toBe(false);     // __ROBO desligado no gate
  expect(r.naoFlat).not.toBe(false);  // não foi cortada (o corte depende de __ROBO, não do webdriver)
});

test('_congelarBalanceteMes não regrava foto de mês já fechado', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const mesFake = '1999-01';                                  // mês impossível de ser real no snapshot
    const mfAntes = Array.isArray(mesesFechados) ? mesesFechados.slice() : [];
    const bfAntes = Object.assign({}, balanceteFechado);
    try {
      balanceteFechado[mesFake] = [{ mes: mesFake, emp: 'Rokbox', tipo: 'R', grupo: 'G', sub: 'S', col: '(sem coleção)', valor: 10 }];
      if (!mesesFechados.includes(mesFake)) mesesFechados.push(mesFake);
      const res = await _congelarBalanceteMes(mesFake);         // já fechado + já tem foto → deve PULAR
      return { jaTinha: res && res.jaTinha === true, ok: res && res.ok === true, n: res && res.n };
    } finally {
      // restaura o estado que havia antes do teste
      mesesFechados.length = 0; mfAntes.forEach(m => mesesFechados.push(m));
      Object.keys(balanceteFechado).forEach(k => { if (!(k in bfAntes)) delete balanceteFechado[k]; });
    }
  });
  expect(r.jaTinha).toBe(true);  // pulou a regravação
  expect(r.ok).toBe(true);       // fecharMes continua achando a foto ok
  expect(r.n).toBe(1);           // devolveu o tamanho da foto que já existia
});

const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// REGRESSÃO (03/12): _congelarBalanceteMes NÃO pode engolir a falha de gravação da foto do Balancete.
// Incidente de novembro: o saveData('balanceteFechado') dava 409 (id da linha fora do padrão, batia na UNIQUE
// device_id+chave), mas um try{}catch(e){} vazio escondia o erro e o fechamento seguia achando que gravou — o mês
// fechou SEM a foto. Agora: se o saveData falhar, _congelarBalanceteMes retorna ok:false e NÃO "commita" a foto na
// memória; assim o fecharMes aborta e o mês NÃO fecha.
test('congelar Balancete: saveData falhou => ok:false e não grava na memória', async ({ page }) => {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _congelarBalanceteMes === 'function' && typeof _exportBalancete === 'function', { timeout: 60000 });
  const out = await page.evaluate(async () => {
    const mes = '2099-01'; // mês sem dados: a foto sai vazia, o que importa é o retorno/commit
    balanceteFechado = {};
    const _orig = window.saveData;
    // 1) saveData FALHA (simula 409)
    window.saveData = async () => false;
    const rFail = await _congelarBalanceteMes(mes);
    const commitouFail = Object.prototype.hasOwnProperty.call(balanceteFechado, mes);
    // 2) saveData OK
    window.saveData = async () => true;
    const rOk = await _congelarBalanceteMes(mes);
    const commitouOk = Object.prototype.hasOwnProperty.call(balanceteFechado, mes);
    window.saveData = _orig;
    return { rFailOk: rFail && rFail.ok, commitouFail, rOkOk: rOk && rOk.ok, commitouOk };
  });
  expect(out.rFailOk, 'falha de gravação => ok:false').toBe(false);
  expect(out.commitouFail, 'NÃO commita a foto na memória quando a gravação falhou').toBe(false);
  expect(out.rOkOk, 'gravou => ok:true').toBe(true);
  expect(out.commitouOk, 'commita a foto na memória quando gravou').toBe(true);
});

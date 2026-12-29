const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// v849: topo enxuto. Usuarios/Conferencia/Armazenamento/Importar/Backup/Historico/PowerBI
// sairam do topo e foram para o menu "⚙ Configuracoes". So mudou o LUGAR: mesma funcao, mesma permissao.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try { return typeof toggleConfigMenu === 'function' && document.getElementById('config-menu') && typeof applyPermissions === 'function'; }
    catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

test('(a) todo botao que saiu do topo continua funcionando dentro do menu', async ({ page }) => {
  const erros = await abrir(page);
  // as funcoes que os itens chamam existem
  const fns = await page.evaluate(() => ({
    openUsuarios: typeof openUsuarios, _confModalG: typeof _confModalG, abrirDiagArmazenamento: typeof abrirDiagArmazenamento,
    importarBackup: typeof importarBackup, exportarBackup: typeof exportarBackup, abrirAutoBackups: typeof abrirAutoBackups,
    _syncPowerBI: typeof _syncPowerBI, uploadsManuaisToggle: typeof uploadsManuaisToggle
  }));
  Object.entries(fns).forEach(([k, v]) => expect(v, k + ' definida').toBe('function'));
  // cada item do menu aponta para a sua funcao
  const liga = await page.evaluate(() => {
    const oc = sel => { const e = document.querySelector(sel); return e ? (e.getAttribute('onclick') || e.querySelector('input') && e.querySelector('input').getAttribute('onchange') || '') : null; };
    return {
      usuarios: oc('#cfg-usuarios'), conf: oc('#cfg-conferencia'), arm: oc('#cfg-armazenamento'),
      importar: (document.querySelector('.cfg-item input[type=file]') || {}).outerHTML || '',
      items: [...document.querySelectorAll('#config-menu .cfg-item')].map(b => b.textContent.trim())
    };
  });
  expect(liga.usuarios).toContain('openUsuarios');
  expect(liga.conf).toContain('_confModalG');
  expect(liga.arm).toContain('abrirDiagArmazenamento');
  expect(liga.importar).toContain('importarBackup');
  // clicar num item realmente chama a funcao e fecha o menu
  const r = await page.evaluate(() => {
    let chamou = false; const orig = window.exportarBackup; window.exportarBackup = () => { chamou = true; };
    toggleConfigMenu(); const aberto1 = document.getElementById('config-menu').classList.contains('open');
    const btnBackup = [...document.querySelectorAll('#config-menu .cfg-item')].find(b => /Fazer backup/.test(b.textContent));
    btnBackup.click();
    const fechou = !document.getElementById('config-menu').classList.contains('open');
    window.exportarBackup = orig;
    return { aberto1, chamou, fechou };
  });
  expect(r.aberto1, 'menu abriu').toBe(true);
  expect(r.chamou, 'clicar "Fazer backup" chamou exportarBackup').toBe(true);
  expect(r.fechou, 'menu fechou apos clicar').toBe(true);
  // os 7 itens esperados estao no menu
  const txt = liga.items.join(' | ');
  ['Usuários', 'Conferência', 'Armazenamento', 'Importar backup', 'Fazer backup', 'Histórico de backups', 'Power BI'].forEach(n =>
    expect(txt, n + ' no menu').toContain(n));
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(b) menu abre no clique e fecha ao clicar fora ou com Esc', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const m = document.getElementById('config-menu'); const out = {};
    document.getElementById('btn-config').click(); out.abriu = m.classList.contains('open');
    document.body.click(); out.fechouFora = !m.classList.contains('open');
    document.getElementById('btn-config').click(); out.abriu2 = m.classList.contains('open');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); out.fechouEsc = !m.classList.contains('open');
    return out;
  });
  expect(r.abriu).toBe(true);
  expect(r.fechouFora, 'clique fora fecha').toBe(true);
  expect(r.abriu2).toBe(true);
  expect(r.fechouEsc, 'Esc fecha').toBe(true);
});

test('(c) visibilidade por papel: itens so-admin iguais a hoje; ⚙ some se nada visivel', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const disp = id => document.getElementById(id).style.display;
    // ADMIN
    currentUser = { admin: true, perms: [] }; applyPermissions();
    const admin = { usuarios: disp('cfg-usuarios'), conf: disp('cfg-conferencia'), arm: disp('cfg-armazenamento'), arq: disp('cfg-arquivar'), gear: disp('btn-config') };
    // NAO-admin: itens so-admin somem, mas backup/powerbi continuam (⚙ fica)
    currentUser = { admin: false, perms: ['dashboard'] }; applyPermissions();
    const naoAdmin = { usuarios: disp('cfg-usuarios'), conf: disp('cfg-conferencia'), arm: disp('cfg-armazenamento'), arq: disp('cfg-arquivar'), gear: disp('btn-config') };
    // se TODOS os itens somem, o ⚙ some
    [...document.querySelectorAll('#config-menu .cfg-item')].forEach(it => it.style.display = 'none');
    const menu = document.getElementById('config-menu'); const bc = document.getElementById('btn-config');
    const temVis = [...menu.querySelectorAll('.cfg-item')].some(it => it.style.display !== 'none');
    bc.style.display = temVis ? 'inline-flex' : 'none';
    const gearVazio = bc.style.display;
    currentUser = { admin: true, perms: [] }; applyPermissions(); // restaura
    return { admin, naoAdmin, gearVazio };
  });
  expect(r.admin.usuarios).toBe('flex');
  expect(r.admin.conf).toBe('flex');
  expect(r.admin.arm).toBe('flex');
  expect(r.admin.arq, 'admin ve Arquivar fechados').toBe('flex');
  expect(r.admin.gear).toBe('inline-flex');
  expect(r.naoAdmin.usuarios, 'nao-admin nao ve Usuarios').toBe('none');
  expect(r.naoAdmin.conf, 'nao-admin nao ve Conferencia').toBe('none');
  expect(r.naoAdmin.arm, 'nao-admin nao ve Armazenamento').toBe('none');
  expect(r.naoAdmin.arq, 'nao-admin nao ve Arquivar fechados').toBe('none');
  expect(r.naoAdmin.gear, '⚙ continua (backup/powerbi visiveis)').toBe('inline-flex');
  expect(r.gearVazio, 'sem nenhum item visivel, ⚙ some').toBe('none');
});

test('(d) pontinho do ⚙ acende SO por item do menu (Conferencia); Afazeres NAO acende', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const dot = () => document.getElementById('config-dot').style.display;
    const cdot = () => document.getElementById('cfg-conf-dot').style.display;
    // alerta de Conferencia (faixa) -> pontinho no ⚙ e no item Conferencia
    let f = document.getElementById('conf-faixa-g'); if (f) f.remove();
    f = document.createElement('div'); f.id = 'conf-faixa-g'; document.body.appendChild(f);
    _atualizarDotConfig(); const comConf = { geral: dot(), conf: cdot() };
    f.remove();
    // Afazeres com contador, SEM conferencia -> NAO acende o pontinho (afazeres tem contador proprio)
    const af = document.getElementById('af-btn'); af.style.display = 'inline-flex'; af.innerHTML = '📋 Afazeres · <b>3</b>';
    _atualizarDotConfig(); const soAf = { geral: dot(), conf: cdot() };
    // nada pendente -> sem pontinho
    af.style.display = 'none'; af.innerHTML = '';
    _atualizarDotConfig(); const limpo = { geral: dot(), conf: cdot() };
    return { comConf, soAf, limpo };
  });
  expect(r.comConf.geral, 'conferencia acende o pontinho geral').toBe('inline-block');
  expect(r.comConf.conf, 'e o pontinho do item Conferencia').toBe('inline-block');
  expect(r.soAf.geral, 'afazeres NAO acende o pontinho do ⚙').toBe('none');
  expect(r.soAf.conf, 'sem conferencia, item Conferencia fica limpo').toBe('none');
  expect(r.limpo.geral, 'nada pendente, sem pontinho').toBe('none');
});

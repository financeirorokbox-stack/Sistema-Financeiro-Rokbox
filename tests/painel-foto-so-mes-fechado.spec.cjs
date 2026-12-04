const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// REGRA (04/12): o Painel só sobrepõe a FOTO dos meses que estão em mesesFechados. Mês REABERTO (tem foto gravada,
// mas saiu de mesesFechados) volta ao AO-VIVO. Antes, _overlayFoto/_overlayFotoBal usavam TODO mês com foto, então
// com novembro reaberto o card "Recebido dos clientes" mostrava a foto velha (321.686,27) em vez do ao-vivo.
test('Painel: overlay da foto SÓ nos meses em mesesFechados (mês reaberto = ao vivo)', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/financeiro.html');
  const o = await page.evaluate(async () => {
    await carregar();
    // outubro FECHADO; novembro REABERTO (os dois têm foto). A foto de nov deve ser IGNORADA.
    const flat = [
      { data_liquidacao: '2026-10-05', valor: 111 },   // outubro ao-vivo (derivado): SAI, foto entra
      { data_liquidacao: '2026-11-07', valor: 999 },   // novembro ao-vivo: FICA (nov reaberto)
    ];
    const foto = {
      '2026-10': [ { data_liquidacao: '2026-10-15', valor: 278248.84 } ],
      '2026-11': [ { data_liquidacao: '2026-11-15', valor: 321686.27 } ], // foto VELHA de nov
    };
    const fechados = ['2026-10']; // só outubro fechado; novembro reaberto
    const out = _overlayFoto(flat, foto, fechados);
    const somaOut = +out.filter(r => String(r.data_liquidacao).slice(0,7)==='2026-10').reduce((s,r)=>s+r.valor,0).toFixed(2);
    const somaNov = +out.filter(r => String(r.data_liquidacao).slice(0,7)==='2026-11').reduce((s,r)=>s+r.valor,0).toFixed(2);
    // Compatibilidade: chamada SEM a lista (2 args) mantém o comportamento antigo (sobrepõe tudo que tem foto)
    const outCompat = _overlayFoto(flat, foto);
    const somaNovCompat = +outCompat.filter(r => String(r.data_liquidacao).slice(0,7)==='2026-11').reduce((s,r)=>s+r.valor,0).toFixed(2);
    // Balancete: idem
    const bal = { rows: [ {mes:'2026-10',valor:1}, {mes:'2026-11',valor:2} ], base: 0 };
    const fb = { '2026-10':[{mes:'2026-10',valor:50}], '2026-11':[{mes:'2026-11',valor:60}] };
    const balOut = _overlayFotoBal(bal, fb, fechados);
    const balFotoOut = balOut.rows.some(r=>r.mes==='2026-10'&&r.valor===50);
    const balNovAoVivo = balOut.rows.some(r=>r.mes==='2026-11'&&r.valor===2) && !balOut.rows.some(r=>r.mes==='2026-11'&&r.valor===60);
    return { somaOut, somaNov, somaNovCompat, balFotoOut, balNovAoVivo, finOk: !!(_FIN && Array.isArray(_FIN.cp)) };
  });
  expect(o.finOk, 'carregar() rodou e _FIN.cp é lista').toBe(true);
  expect(o.somaOut, 'outubro (fechado) vem da FOTO').toBe(278248.84);
  expect(o.somaNov, 'novembro (reaberto) fica no AO-VIVO, foto ignorada').toBe(999);
  expect(o.somaNovCompat, 'sem a lista (2 args) = comportamento antigo (foto de nov sobrepõe)').toBe(321686.27);
  expect(o.balFotoOut, 'Balancete outubro = foto').toBe(true);
  expect(o.balNovAoVivo, 'Balancete novembro reaberto = ao vivo (foto ignorada)').toBe(true);
  expect(errors, 'console limpo: ' + errors.join(' | ')).toEqual([]);
});

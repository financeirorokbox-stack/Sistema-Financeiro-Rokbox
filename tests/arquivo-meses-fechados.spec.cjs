const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// MELHORIA 1 — ARQUIVO DE MESES FECHADOS (OLD × NEW + segurança).
// Testa as funções REAIS do index.html (nada de global só-pro-teste que mascare escopo).
// O mock: GET lê o snapshot, TODA escrita é no-op (200). Então o estado do arquivo vive EM MEMÓRIA
// (pedidos, pedidosArqIndex, _arqCache, _pedidosHist) dentro de cada page.evaluate — e cada teste abre
// uma página NOVA (dados frescos), então não preciso restaurar globais entre testes.
//
// Cobre: classificação do vivo (os sinais), simular, arquivar (ordem segura), verificador (cada nº 1×),
// garantirHistorico + busca por número (pedidoPorId), OLD×NEW no leitor de Vendas (mesmos ids antes do
// arquivamento e depois de arquivar+garantirHistorico), sync do Bling restaurando (admin) × robô marcando
// flatArqPendentes (RLS só flat*), criação/planilha restaurando sem duplicar, edição de arquivado restaurando
// antes, devolução/crédito de arquivado restaurando antes, reabrirMes, e a garantia foto (mês arquivável
// tem vendas fechadas → placar/robô/Fluxo/Balancete/DRE leem a FOTO, não mudam).

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try {
      return typeof _pedidoVivo === 'function' && typeof _arquivarMes === 'function'
        && typeof _restaurarDoArquivo === 'function' && typeof _verificarArquivo === 'function'
        && typeof garantirHistorico === 'function' && typeof pedidosTodos === 'function'
        && typeof _simularArquivar === 'function' && typeof _arqPrePassSync === 'function'
        && typeof getFilteredPedidos === 'function' && Array.isArray(pedidos);
    } catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

// Monta o cenário (mês 2026-07 fechado + vendas fechadas; hoje=2026-12-29 → janela do Bling termina em 2026-11,
// então 2026-07 é elegível). 5 pedidos: A resolvido (arquivável), B saldo, C sem vendedor, D receb em mês aberto,
// E crédito não usado. Roda dentro do page.evaluate.
const MONTAR = `
  pedidos = [
    { id:'990001', nome:'Cliente A', loja:'Loja T', vendedor:'Vend T', situacao:'Atendido', valor:100, data:new Date('2026-07-10') },
    { id:'990002', nome:'Cliente B', loja:'Loja T', vendedor:'Vend T', situacao:'Atendido', valor:200, data:new Date('2026-07-11') },
    { id:'990003', nome:'Cliente C', loja:'Loja T', vendedor:'',       situacao:'Atendido', valor:150, data:new Date('2026-07-12') },
    { id:'990004', nome:'Cliente D', loja:'Loja T', vendedor:'Vend T', situacao:'Atendido', valor:120, data:new Date('2026-07-13') },
    { id:'990005', nome:'Cliente E', loja:'Loja T', vendedor:'Vend T', situacao:'Atendido', valor:130, data:new Date('2026-07-14') }
  ];
  pedidosArqIndex = {}; _pedidosHist = []; _arqCache = {}; _histCarregados = {}; _histVer++;
  mesesFechados = ['2026-07']; vendasFechadas = ['2026-07'];
  lojaCadastro = Object.assign({}, lojaCadastro, { 'Loja T': { operacao:'venda', segmento:'Acessórios', naturezaNF:'' } });
  recebimentosConsolidado = [ { nped:'990001', data:new Date('2026-07-15'), bruto:100 }, { nped:'990004', data:new Date('2026-12-10'), bruto:120 }, { nped:'990005', data:new Date('2026-07-16'), bruto:130 } ];
  creditosCliente = [ { id:'cc1', pedidoOrigem:'990005', valor:20, usadoEm:'' } ];
  comissaoFechada = {}; sistemaAcordo = {}; ajustesMesFechado = []; devolucaoAcao = {}; devolucoes = [];
  lojaFixes = {}; vendedorFixes = {};
  vendasFilters = { empresa:[], situacao:[], loja:[], vendedor:[], operacao:[] };
  dateFilter = { mes:[], ano:[], dia:[] };
  _dataVersion++;
`;

// page.evaluate aqui recebe STRING (pra interpolar MONTAR): embrulho num IIFE async, onde await/return são válidos.
const run = (body) => `(async () => { ${MONTAR} ${body} })()`;

test('_pedidoVivo classifica certo e _simularArquivar separa arquiva × vivos', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(run(`
    const motivo = {};
    pedidos.forEach(p => { motivo[p.id] = _pedidoVivo(p); });
    const sim = _simularArquivar();
    return { motivo, sim };
  `));
  expect(r.motivo['990001']).toBe('');                                   // A resolvido = arquivável
  expect(r.motivo['990002']).toContain('saldo');                         // B saldo a receber
  expect(r.motivo['990003']).toBe('sem vendedor');                       // C
  expect(r.motivo['990004']).toContain('mês aberto');                    // D recebimento em mês aberto
  expect(r.motivo['990005']).toContain('crédito');                       // E crédito não usado
  // simulação: 1 mês (2026-07), arquiva 1, ficam 4 vivos
  const jul = r.sim.find(m => m.mk === '2026-07');
  expect(jul).toBeTruthy();
  expect(jul.arquiva).toBe(1);
  expect(jul.vivos).toBe(4);
  expect(jul.idsArquiva).toEqual(['990001']);
  expect(erros).toEqual([]);
});

test('arquivar move só o resolvido, verificador ok, garantirHistorico traz de volta pra leitura (busca por número) e OLD × NEW no leitor de Vendas', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(run(`
    // OLD: ids que a tela de Vendas mostra ANTES de arquivar (sem filtro)
    const idsOld = getFilteredPedidos().map(p => String(p.id)).filter(x => x.startsWith('99')).sort();
    const res = await _arquivarMes('2026-07');
    const noPedidos = pedidos.some(p => String(p.id) === '990001');
    const noIndice = pedidosArqIndex['990001'] === '2026-07';
    const noArquivo = (_arqCache['2026-07'] || []).some(p => String(p.id) === '990001');
    const chk1 = await _verificarArquivo();
    // antes de carregar o histórico, Vendas perde o arquivado:
    const idsSemHist = getFilteredPedidos().map(p => String(p.id)).filter(x => x.startsWith('99')).sort();
    // busca por número ANTES do histórico não acha (está só no arquivo):
    const achaAntes = !!pedidoPorId('990001');
    await garantirHistorico(['2026-07']);
    const achaDepois = !!pedidoPorId('990001');                           // agora acha pelo índice→mês
    const idsNew = getFilteredPedidos().map(p => String(p.id)).filter(x => x.startsWith('99')).sort();
    const histNaoGrava = _pedidosHist.some(p => String(p.id) === '990001') && !pedidos.some(p => String(p.id) === '990001');
    return { res, noPedidos, noIndice, noArquivo, chk1, idsOld, idsSemHist, achaAntes, achaDepois, idsNew, histNaoGrava };
  `));
  expect(r.res.n).toBe(1);
  expect(r.noPedidos).toBe(false);          // saiu de pedidos
  expect(r.noIndice).toBe(true);            // entrou no índice
  expect(r.noArquivo).toBe(true);           // entrou no arquivo do mês
  expect(r.chk1.ok).toBe(true);             // cada nº aparece 1× só
  expect(r.idsSemHist).toEqual(['990002', '990003', '990004', '990005']); // sem histórico, A sai da tela
  expect(r.achaAntes).toBe(false);          // busca por número não acha antes de carregar o histórico
  expect(r.achaDepois).toBe(true);          // acha depois (pelo índice)
  expect(r.histNaoGrava).toBe(true);        // A está em _pedidosHist e NÃO em pedidos (nunca gravado)
  expect(r.idsNew).toEqual(r.idsOld);       // OLD × NEW: Vendas mostra exatamente os mesmos ids
  expect(erros).toEqual([]);
});

test('sync do Bling restaura o arquivado (admin) e, no robô, só marca flatArqPendentes (RLS só flat*)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(run(`
    await _arquivarMes('2026-07');
    // 1) ADMIN: a foto do Bling cita o arquivado → pré-passagem traz de volta
    window.__ROBO = false;
    await _arqPrePassSync(['990001']);
    const voltouAdmin = pedidos.some(p => String(p.id) === '990001') && !pedidosArqIndex['990001'];
    const chkA = await _verificarArquivo();
    // 2) ROBÔ: re-arquiva e, como robô, NÃO move — só marca em flatArqPendentes
    await _arquivarMes('2026-07');
    const gravou = [];
    const _sd = window.saveData;
    window.saveData = async (k, v) => { gravou.push({ k, v }); return _sd(k, v); };
    window.__ROBO = true;
    await _arqPrePassSync(['990001']);
    window.__ROBO = false;
    const aindaArquivado = !pedidos.some(p => String(p.id) === '990001') && pedidosArqIndex['990001'] === '2026-07';
    const marcouFlat = gravou.find(g => g.k === 'flatArqPendentes');
    const soFlat = gravou.every(g => /^flat/.test(g.k));   // o robô só gravou chave flat*
    return { voltouAdmin, chkA, aindaArquivado, marcouFlatOk: !!marcouFlat && marcouFlat.v.map(String).includes('990001'), soFlat };
  `));
  expect(r.voltouAdmin).toBe(true);       // admin trouxe de volta
  expect(r.chkA.ok).toBe(true);
  expect(r.aindaArquivado).toBe(true);    // robô NÃO moveu
  expect(r.marcouFlatOk).toBe(true);      // robô marcou o nº em flatArqPendentes
  expect(r.soFlat).toBe(true);            // robô só tocou em chave flat* (RLS intacta)
  expect(erros).toEqual([]);
});

test('criação/planilha com pedido arquivado restaura em vez de duplicar', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(run(`
    await _arquivarMes('2026-07');
    const restaurado = await _antesDeCriarPedido('990001');              // caminho genérico de criação (planilha/sync/manual)
    const qtd = pedidos.filter(p => String(p.id) === '990001').length;   // não pode duplicar
    const foraDoIndice = !pedidosArqIndex['990001'];
    const chk = await _verificarArquivo();
    return { restaurou: !!restaurado, qtd, foraDoIndice, chk };
  `));
  expect(r.restaurou).toBe(true);
  expect(r.qtd).toBe(1);                  // aparece 1 vez só
  expect(r.foraDoIndice).toBe(true);
  expect(r.chk.ok).toBe(true);
  expect(erros).toEqual([]);
});

test('editar pedido arquivado restaura ANTES (aparece 1×, some do arquivo e do índice, verificador ok)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(run(`
    window.alert = () => {};
    await _arquivarMes('2026-07');
    // simula a edição inline de vendedor na tela de Vendas (a tela já mostra o arquivado via histórico):
    const inp = document.createElement('input'); inp.id = 've-990001'; inp.value = 'Vendedora Nova';
    document.body.appendChild(inp);
    await salvarVendedorInline('990001');                                 // deve restaurar ANTES de editar
    const qtd = pedidos.filter(p => String(p.id) === '990001').length;
    const p = pedidos.find(x => String(x.id) === '990001');
    const aplicou = !!p && p.vendedor === 'Vendedora Nova' && vendedorFixes['990001'] === 'Vendedora Nova';
    const foraDoIndice = !pedidosArqIndex['990001'];
    const chk = await _verificarArquivo();
    return { qtd, aplicou, foraDoIndice, chk };
  `));
  expect(r.qtd).toBe(1);                  // 1 vez só
  expect(r.aplicou).toBe(true);           // a edição foi aplicada no pedido vivo
  expect(r.foraDoIndice).toBe(true);      // saiu do arquivo/índice
  expect(r.chk.ok).toBe(true);
  expect(erros).toEqual([]);
});

test('devolução/crédito de pedido arquivado restaura ANTES de registrar (vira vivo pela regra 3)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(run(`
    window.alert = () => {}; window.confirm = () => true;
    await _arquivarMes('2026-07');
    const estavaArquivado = pedidosArqIndex['990001'] === '2026-07';
    await virarCreditoCliente('990001');                                  // registrar crédito deve restaurar o arquivado primeiro
    const voltou = pedidos.some(p => String(p.id) === '990001');
    const foraDoIndice = !pedidosArqIndex['990001'];
    const chk = await _verificarArquivo();
    return { estavaArquivado, voltou, foraDoIndice, chk };
  `));
  expect(r.estavaArquivado).toBe(true);
  expect(r.voltou).toBe(true);            // crédito reabriu o arquivado
  expect(r.foraDoIndice).toBe(true);
  expect(r.chk.ok).toBe(true);
  expect(erros).toEqual([]);
});

test('reabrirMes desarquiva o mês inteiro (tudo volta, verificador ok)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(run(`
    window.alert = () => {}; window.confirm = () => true;
    currentUser = { admin: true };   // reabrirMes exige admin
    await _arquivarMes('2026-07');
    const arquivados = Object.keys(pedidosArqIndex).length;
    await reabrirMes('2026-07');
    const voltou = pedidos.some(p => String(p.id) === '990001');
    const indiceVazio = Object.keys(pedidosArqIndex).length === 0;
    const foraDeFechados = !(mesesFechados || []).includes('2026-07');
    const chk = await _verificarArquivo();
    return { arquivados, voltou, indiceVazio, foraDeFechados, chk };
  `));
  expect(r.arquivados).toBe(1);
  expect(r.voltou).toBe(true);
  expect(r.indiceVazio).toBe(true);       // arquivo/índice esvaziados
  expect(r.foraDeFechados).toBe(true);    // mês reaberto
  expect(r.chk.ok).toBe(true);
  expect(erros).toEqual([]);
});

test('OLD × NEW com DADOS REAIS (snapshot): arquivar os meses elegíveis não muda NENHUM número', async ({ page }) => {
  const erros = await abrir(page);
  // Espera o snapshot real carregar (pedidos de verdade)
  await page.waitForFunction(() => Array.isArray(pedidos) && pedidos.length > 500, { timeout: 60000 });
  const r = await page.evaluate(async () => {
    const MESES = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
    const _ym = p => { const d = p && p.data; if (!d) return ''; return (d instanceof Date ? d.toISOString() : String(d)).slice(0, 7); };
    const vis = src => src.filter(p => !SITUACOES_OCULTAS_GESTAO.includes((p.situacao || '').toLowerCase()));
    // Agregado por mês do que as telas de pedidos mostram (Vendas/Comissão/Produtos/Devoluções/Cadastro leem a MESMA fonte)
    const agg = src => { const o = {}; MESES.forEach(m => o[m] = { n: 0, valor: 0, frete: 0, ids: [] });
      vis(src).forEach(p => { const m = _ym(p); if (!o[m]) return; o[m].n++; o[m].valor = +(o[m].valor + (+p.valor || 0)).toFixed(2); o[m].frete = +(o[m].frete + (+p.frete || 0)).toFixed(2); o[m].ids.push(String(p.id)); });
      MESES.forEach(m => o[m].ids.sort()); return o; };

    // captura os flat* EXATOS que o robô grava (placar principal + Painel Fluxo/Balancete/DRE/Despesas± leem deles)
    const cap = {};
    const _origSave = _saveFlatSeMudou;
    _saveFlatSeMudou = async (k, d, h, s) => { cap[k] = JSON.stringify(d); return _origSave(k, d, h, s); };

    // ───── OLD: tudo em `pedidos` (nada arquivado) ─────
    const aggOld = agg(pedidos);
    let syncErr = null;
    // Aquecimento: o _syncPowerBI faz gross-up de estorno que muta contasPagar na 1ª vez (não é idempotente).
    // Rodo 1x e descarto, pra comparar OLD×NEW já no estado estável (isola o efeito do ARQUIVAMENTO).
    try { await _syncPowerBI(); } catch (e) { syncErr = 'warmup _syncPowerBI: ' + (e && e.message); }
    for (const k in cap) delete cap[k];
    try { await _syncPowerBI(); } catch (e) { syncErr = 'OLD _syncPowerBI: ' + (e && e.message); }
    const flatOld = { flatCR: cap.flatCR, flatCP: cap.flatCP, flatVendas: cap.flatVendas, flatBalancete: cap.flatBalancete };

    // ───── arquiva TODOS os meses elegíveis (de verdade) ─────
    const sim = _simularArquivar();
    const tabela = sim.map(m => ({ mk: m.mk, arquiva: m.arquiva, vivos: m.vivos, motivos: m.motivos }));
    for (const m of sim) { if (m.arquiva) await _arquivarMes(m.mk); }
    const chk = await _verificarArquivo();
    await garantirHistorico();   // traz os arquivos de volta pra leitura

    // ───── NEW: parte arquivada, telas leem pedidosTodos() / flat* pela foto ─────
    const aggNew = agg(pedidosTodos());
    for (const k in cap) delete cap[k];
    try { flatHashes = {}; } catch (e) {}   // força regravar pra capturar de novo
    try { await _syncPowerBI(); } catch (e) { syncErr = (syncErr ? syncErr + ' | ' : '') + 'NEW _syncPowerBI: ' + (e && e.message); }
    const flatNew = { flatCR: cap.flatCR, flatCP: cap.flatCP, flatVendas: cap.flatVendas, flatBalancete: cap.flatBalancete };

    // diffs por mês nos leitores de pedidos
    const difPed = {};
    MESES.forEach(m => { const a = aggOld[m], b = aggNew[m];
      const d = []; if (a.n !== b.n) d.push('n ' + a.n + '→' + b.n); if (a.valor !== b.valor) d.push('valor ' + a.valor + '→' + b.valor);
      if (a.frete !== b.frete) d.push('frete ' + a.frete + '→' + b.frete); if (a.ids.join(',') !== b.ids.join(',')) d.push('ids diferentes');
      if (d.length) difPed[m] = d; });
    // diffs nos flat*: compara o CONJUNTO de linhas (ordena antes), não a ordem.
    // A ordem muda (arquivados entram depois dos vivos) mas NENHUM número muda — o Power BI/placar agregam, ordem é irrelevante.
    const _canon = s => { try { const a = JSON.parse(s || '[]'); if (!Array.isArray(a)) return s || ''; return JSON.stringify(a.map(x => JSON.stringify(x)).sort()); } catch (e) { return s || ''; } };
    const difFlat = {};
    ['flatCR', 'flatCP', 'flatVendas', 'flatBalancete'].forEach(k => { if (_canon(flatOld[k]) !== _canon(flatNew[k])) difFlat[k] = 'DIFERENTE'; });
    // DIAGNÓSTICO do flatCR: por mês (competencia) e por pedido, pra achar o que mudou
    let diagCR = null;
    if (difFlat.flatCR) {
      const parse = s => { try { return JSON.parse(s || '[]'); } catch (e) { return []; } };
      const mesDe = r2 => String(r2.competencia || r2.vencimento || '').length >= 7 ? (String(r2.vencimento || '').slice(0, 7) || (String(r2.competencia).split('/').reverse().join('-').slice(0, 7))) : '';
      const porMes = arr => { const o = {}; arr.forEach(r2 => { const m = (String(r2.vencimento || '')).slice(0, 7); o[m] = o[m] || { n: 0, bruto: 0 }; o[m].n++; o[m].bruto = +(o[m].bruto + (+r2.valor_bruto || 0)).toFixed(2); }); return o; };
      const keyset = arr => new Set(arr.map(r2 => String(r2.pedido) + '|' + String(r2.vencimento) + '|' + (r2.valor_bruto)));
      const A = parse(flatOld.flatCR), B = parse(flatNew.flatCR);
      const mA = porMes(A), mB = porMes(B), meses = [...new Set([...Object.keys(mA), ...Object.keys(mB)])].sort();
      const porMesDif = meses.map(m => ({ m, old: mA[m] || { n: 0, bruto: 0 }, new: mB[m] || { n: 0, bruto: 0 } })).filter(x => x.old.n !== x.new.n || x.old.bruto !== x.new.bruto);
      const kA = keyset(A), kB = keyset(B);
      const soOld = [...kA].filter(k => !kB.has(k)).slice(0, 6);
      const soNew = [...kB].filter(k => !kA.has(k)).slice(0, 6);
      diagCR = { lenOld: A.length, lenNew: B.length, porMesDif, soOld, soNew };
    }

    const capturouFlat = !!(flatOld.flatVendas && flatOld.flatCR && flatNew.flatVendas && flatNew.flatCR);
    return { total: pedidos.length + Object.keys(pedidosArqIndex).length, tabela, chkOk: chk.ok, difPed, difFlat, syncErr, capturouFlat, diagCR,
             aggOldResumo: MESES.map(m => m + ':' + aggOld[m].n + '/' + aggOld[m].valor.toFixed(0)) };
  });
  console.log('OLD×NEW real — meses:', JSON.stringify(r.aggOldResumo));
  console.log('OLD×NEW real — arquivaria×vivos:', JSON.stringify(r.tabela));
  if (r.diagCR) console.log('DIAG flatCR:', JSON.stringify(r.diagCR, null, 1));
  expect(r.syncErr, 'syncPowerBI rodou nos 2 lados').toBeNull();
  expect(r.capturouFlat, 'capturou os flat* nos 2 lados (senão a comparação seria vazia)').toBe(true);
  expect(r.chkOk, 'verificador: cada nº 1×').toBe(true);
  expect(r.difPed, 'leitores de pedidos (Vendas/Comissão/Produtos/Devoluções/Cadastro): zero diferença por mês').toEqual({});
  expect(r.difFlat, 'flat* (placar principal + Painel Fluxo/Balancete/DRE/Despesas± + robô): byte a byte iguais').toEqual({});
  expect(erros).toEqual([]);
});

test('só arquiva mês com vendas fechadas (garante que placar/robô/Fluxo/Balancete/DRE leem a FOTO)', async ({ page }) => {
  const erros = await abrir(page);
  const r = await page.evaluate(run(`
    const comFoto = _mesElegivelArquivar('2026-07');     // fechado + vendas fechadas + fora da janela
    vendasFechadas = [];                                 // tira a foto de vendas
    const semFoto = _mesElegivelArquivar('2026-07');     // sem vendas fechadas NÃO pode arquivar
    vendasFechadas = ['2026-07'];
    const dentroJanela = _mesElegivelArquivar('2026-11'); // mês anterior (janela do Bling) nunca arquiva
    const futuro = _mesElegivelArquivar('2026-12');
    return { comFoto, semFoto, dentroJanela, futuro, janela: _arqJanelaBlingFim() };
  `));
  expect(r.comFoto).toBe(true);
  expect(r.semFoto).toBe(false);          // sem vendas fechadas (sem foto) → nunca arquiva
  expect(r.dentroJanela).toBe(false);     // janela do Bling protege o mês anterior
  expect(r.futuro).toBe(false);
  expect(r.janela).toBe('2026-11');
  expect(erros).toEqual([]);
});

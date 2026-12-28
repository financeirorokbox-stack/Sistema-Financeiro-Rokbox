const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// COMISSÃO EM LOTES (mesmo mês, Folha escolhida por lote). Testa as funções REAIS
// (fecharComissaoVendedor / reabrirComissaoVendedor / _comissaoProxLote), sem criar global só pro teste.
// Cenário montado só com DADOS: liga ✓ em pedidos reais e troca window.prompt/confirm/alert.
// Verifica: (1) pedido do lote 1 não entra no lote 2; (2) lote 2 só com ✓; (3) Folha escolhida recebe
// o valor; (4) reabrir tira só o ÚLTIMO lote.

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try {
      return typeof fecharComissaoVendedor === 'function' && typeof reabrirComissaoVendedor === 'function'
        && typeof _comissaoProxLote === 'function' && typeof _comLotes === 'function'
        && typeof comissaoTotalVendedor === 'function' && Array.isArray(pedidos);
    } catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

// Helpers puros dos lotes (sem diálogo): migração, pedidos-em-lote, próximo lote.
test('_comLotes migra o formato antigo (1 objeto) para lotes:[{lote:1,...}]', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const K = 'ZZ§teste§2099-12-';
    const antes = comissaoFechada[K];
    try {
      comissaoFechada[K] = { vend: 'ZZ', total: 100, qtd: 3, pedidos: ['1', '2', '3'], _folhaMes: '2099-12' }; // formato ANTIGO
      const l = _comLotes(K);
      const em = _pedidosEmLotes(K);
      return { n: l.length, lote1: l[0] && l[0].lote, total: l[0] && l[0].total, temPed: em.has('2'), tot: _totalLotes(K) };
    } finally { if (antes === undefined) delete comissaoFechada[K]; else comissaoFechada[K] = antes; }
  });
  expect(r.n).toBe(1);
  expect(r.lote1).toBe(1);        // objeto antigo vira Lote 1
  expect(r.total).toBe(100);
  expect(r.temPed).toBe(true);    // pedidos do lote antigo contam como "já em lote"
  expect(r.tot).toBe(100);
});

test('ciclo completo: fecha lote 1, fecha lote 2 (sem repetir), Folha recebe, reabre só o último', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const _p = window.prompt, _c = window.confirm, _a = window.alert;
    const dfMes = dateFilter.mes.slice(), dfAno = dateFilter.ano.slice(), dfDia = (dateFilter.dia || []).slice();
    const confSnap = JSON.stringify(comConferido);
    const fechSnap = JSON.stringify(comissaoFechada);
    const folhaSnap = JSON.stringify(folhaRH);
    let funcInjetado = null;
    try {
      // diálogos automáticos: funcionário #1, mês da Folha = padrão (o próprio mês da comissão), tudo "sim".
      window.confirm = () => true;
      window.alert = () => {};
      window.prompt = (msg, def) => (/mês da FOLHA/i.test(msg) ? def : '1');

      // acha (vendedor, mês) com >=3 pedidos aplicáveis, mês NÃO fechado, vendedor que ganha comissão.
      const meses = [...new Set(pedidos.map(p => {
        const d = p.data instanceof Date ? p.data : (p.data ? new Date(p.data) : null);
        return d && !isNaN(d) ? (d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')) : null;
      }).filter(Boolean))].filter(mk => !(mesesFechados || []).includes(mk));
      let V = null, mesRH = null, pedsV = null;
      for (const mk of ['2026-12', ...meses]) {
        if (!mk || (mesesFechados || []).includes(mk)) continue;
        dateFilter.ano = [mk.split('-')[0]]; dateFilter.mes = [mk.split('-')[1]]; dateFilter.dia = [];
        for (const v of _vendedoresComissao()) {
          if (comissaoExcecoes.includes(v) || v === 'Braavo' || v === 'Sem vendedor') continue;
          const ids = pedidos.filter(p => {
            if (SITUACOES_NAO_APLICAVEL.includes((p.situacao || '').toLowerCase())) return false;
            const op = (getClassificacao(p).operacao || '').toLowerCase(); if (op !== 'venda' && op !== 'troca') return false;
            if (!passaData(p.data)) return false;
            return vendDoPedido(p) === v;
          }).map(p => p.id);
          if (ids.length >= 3) { V = v; mesRH = mk; pedsV = ids; break; }
        }
        if (V) break;
      }
      if (!V) return { skip: 'sem cenário (vendedor com 3+ pedidos aplicáveis num mês aberto)' };

      // garante ao menos 1 funcionário ativo pra receber a Folha
      if (!funcionariosRH.filter(f => f.ativo !== false && (f.nome || '').trim()).length) {
        funcInjetado = { id: 'zztestfolha', nome: 'ZZ Teste Folha', ativo: true, empresa: 'Rokbox' };
        funcionariosRH.push(funcInjetado);
      }
      const fid = funcionariosRH.filter(f => f.ativo !== false && (f.nome || '').trim())[0].id;

      const per = comPeriodoInfo();
      const key = V + '§' + per.key;
      const lote1Ids = pedsV.slice(0, 2).map(String);
      const lote2Ids = pedsV.slice(2, 3).map(String);

      // zera lotes e ✓ desse vendedor; liga ✓ só nos pedidos do lote 1
      delete comissaoFechada[key];
      pedsV.forEach(id => delete comConferido[id]);
      lote1Ids.forEach(id => { comConferido[id] = true; });
      const comAntes = +(((folhaRH[mesRH] || {})[fid] || {}).comissao || 0);

      // ── LOTE 1 ──
      fecharComissaoVendedor(V);
      const l1 = _comLotes(key);
      const l1len = l1.length;                 // captura o tamanho AGORA (o array é a referência viva; reabrir dá pop nele depois)
      const folha1 = +(((folhaRH[mesRH] || {})[fid] || {}).comissao || 0);
      const lote1 = l1[l1.length - 1];

      // agora liga ✓ no pedido do lote 2 e confere o PRÓXIMO lote (não pode repetir os do lote 1)
      lote2Ids.forEach(id => { comConferido[id] = true; });
      const prox = _comissaoProxLote(V, key);
      const proxTemLote1 = prox.ids.some(id => lote1Ids.includes(String(id)));
      const proxSoLote2 = prox.ids.every(id => lote2Ids.includes(String(id)));

      // ── LOTE 2 ──
      fecharComissaoVendedor(V);
      const l2 = _comLotes(key);
      const l2len = l2.length;                 // captura AGORA (antes dos reabrir)
      const lote2 = l2[l2.length - 1];
      const folha2 = +(((folhaRH[mesRH] || {})[fid] || {}).comissao || 0);
      const overlap = (lote1.pedidos || []).some(id => (lote2.pedidos || []).includes(id));

      // ── REABRIR (só o último = lote 2) ──
      reabrirComissaoVendedor(V);
      const lR = _comLotes(key);
      const lRlen = lR.length;                 // captura AGORA
      const lRprimeiroLote = lR[0] && lR[0].lote;
      const folhaR = +(((folhaRH[mesRH] || {})[fid] || {}).comissao || 0);
      const lote1AindaLa = lRlen === 1 && (lRprimeiroLote === lote1.lote);

      // ── REABRIR de novo (último = lote 1) → some a chave ──
      reabrirComissaoVendedor(V);
      const lR2len = _comLotes(key).length;
      const folhaR2 = +(((folhaRH[mesRH] || {})[fid] || {}).comissao || 0);

      return {
        V, mesRH, lote1Num: lote1.lote, lote2Num: lote2.lote,
        l1n: l1len, l2n: l2len,
        lote1Peds: lote1.pedidos, lote2Peds: lote2.pedidos,
        overlap, proxTemLote1, proxSoLote2,
        folhaSobe1: +(folha1 - comAntes).toFixed(2), lote1total: lote1.total,
        folhaSobe2: +(folha2 - comAntes).toFixed(2), somaLotes: +((lote1.total + lote2.total)).toFixed(2),
        reabriuUm: lRlen, lote1AindaLa, folhaAposReabrir: +(folhaR - comAntes).toFixed(2), lote1totalConf: lote1.total,
        reabriuTudo: lR2len, folhaFinal: +(folhaR2 - comAntes).toFixed(2),
        folhaMes1: lote1._folhaMes, folhaMes2: lote2._folhaMes,
      };
    } finally {
      window.prompt = _p; window.confirm = _c; window.alert = _a;
      dateFilter.mes = dfMes; dateFilter.ano = dfAno; dateFilter.dia = dfDia;
      comConferido = JSON.parse(confSnap);
      comissaoFechada = JSON.parse(fechSnap);
      folhaRH = JSON.parse(folhaSnap);
      if (funcInjetado) { const i = funcionariosRH.indexOf(funcInjetado); if (i >= 0) funcionariosRH.splice(i, 1); }
    }
  });

  if (r.skip) { test.skip(true, r.skip); return; }
  // (1) + (2): o próximo lote após o lote 1 não repete pedidos do lote 1 e só traz os ✓ novos
  expect(r.proxTemLote1).toBe(false);
  expect(r.proxSoLote2).toBe(true);
  expect(r.overlap).toBe(false);            // nunca paga 2x
  // lotes numerados 1 e 2
  expect(r.lote1Num).toBe(1);
  expect(r.lote2Num).toBe(2);
  expect(r.l1n).toBe(1);
  expect(r.l2n).toBe(2);
  // (3) Folha escolhida recebe o valor (soma dos lotes), no mês escolhido (= mês da comissão por padrão)
  expect(r.folhaSobe1).toBeCloseTo(r.lote1total, 2);
  expect(r.folhaSobe2).toBeCloseTo(r.somaLotes, 2);
  expect(r.folhaMes1).toBe(r.mesRH);
  expect(r.folhaMes2).toBe(r.mesRH);
  // (4) reabrir tira SÓ o último lote: volta pro lote 1 e pro valor do lote 1; reabrir de novo zera
  expect(r.reabriuUm).toBe(1);
  expect(r.lote1AindaLa).toBe(true);
  expect(r.folhaAposReabrir).toBeCloseTo(r.lote1totalConf, 2);
  expect(r.reabriuTudo).toBe(0);
  expect(r.folhaFinal).toBeCloseTo(0, 2);
});

// Destino CONTAS A PAGAR (Braavo site, opção A): fechar gera conta no CP pro fornecedor, NÃO toca na Folha;
// reabrir remove a conta. Exercita o caminho real mapeando um vendedor com pedidos reais no COMISSAO_FORNECEDOR_CP.
test('Braavo (destino CP): fechar lote gera conta no Contas a Pagar (não na Folha) e reabrir remove', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const _p = window.prompt, _c = window.confirm, _a = window.alert;
    const dfMes = dateFilter.mes.slice(), dfAno = dateFilter.ano.slice(), dfDia = (dateFilter.dia || []).slice();
    const confSnap = JSON.stringify(comConferido);
    const fechSnap = JSON.stringify(comissaoFechada);
    const folhaSnap = JSON.stringify(folhaRH);
    const cpSnap = JSON.stringify(contasPagar);
    const mapKeys = Object.keys(COMISSAO_FORNECEDOR_CP);
    let Vmap = null;
    try {
      window.confirm = () => true; window.alert = () => {};
      window.prompt = (msg, def) => def;   // _pedirVencimentoCP: aceita o vencimento padrão (dia 10 mês seguinte)

      // acha (vendedor, mês aberto) com >=2 pedidos aplicáveis e comissão > 0
      const meses = [...new Set(pedidos.map(p => { const d = p.data instanceof Date ? p.data : (p.data ? new Date(p.data) : null); return d && !isNaN(d) ? (d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')) : null; }).filter(Boolean))].filter(mk => !(mesesFechados || []).includes(mk));
      let V = null, mesRH = null, pedsV = null;
      for (const mk of ['2026-12', ...meses]) {
        if (!mk || (mesesFechados || []).includes(mk)) continue;
        dateFilter.ano = [mk.split('-')[0]]; dateFilter.mes = [mk.split('-')[1]]; dateFilter.dia = [];
        for (const v of _vendedoresComissao()) {
          if (comissaoExcecoes.includes(v) || v === 'Sem vendedor') continue;
          const ids = pedidos.filter(p => {
            if (SITUACOES_NAO_APLICAVEL.includes((p.situacao || '').toLowerCase())) return false;
            const op = (getClassificacao(p).operacao || '').toLowerCase(); if (op !== 'venda' && op !== 'troca') return false;
            if (!passaData(p.data)) return false;
            return vendDoPedido(p) === v;
          }).map(p => p.id);
          if (ids.length >= 2) {
            const t = comissaoTotalVendedor(v);
            if (t.totalAll > 0.01) { V = v; mesRH = mk; pedsV = ids; break; }
          }
        }
        if (V) break;
      }
      if (!V) return { skip: 'sem cenário (vendedor com 2+ pedidos aplicáveis e comissão>0 num mês aberto)' };

      Vmap = V;
      COMISSAO_FORNECEDOR_CP[V] = 'Braavo Tecnologia P C Ltda';   // trata esse vendedor como destino CP (como o Braavo)

      const per = comPeriodoInfo();
      const key = V + '§' + per.key;
      const loteIds = pedsV.slice(0, 2).map(String);
      delete comissaoFechada[key];
      pedsV.forEach(id => delete comConferido[id]);
      loteIds.forEach(id => { comConferido[id] = true; });
      const folhaAntes = JSON.stringify(folhaRH);
      const nContasAntes = contasPagar.length;

      // ── FECHAR → Contas a Pagar ──
      fecharComissaoVendedor(V);
      const cpKey = key + '#1';
      const conta = contasPagar.find(c => c._comissaoCpKey === cpKey);
      const lotes = _comLotes(key);
      const lote = lotes[lotes.length - 1];
      const folhaMexeu = JSON.stringify(folhaRH) !== folhaAntes;
      const obsTemPedidos = conta ? loteIds.every(id => (conta.observacao || '').includes('#' + id)) : false;

      // ── REABRIR → remove a conta ──
      reabrirComissaoVendedor(V);
      const contaDepois = contasPagar.find(c => c._comissaoCpKey === cpKey);
      const lotesDepois = _comLotes(key).length;

      return {
        achouConta: !!conta,
        fornecedor: conta && conta.fornecedor,
        categoria: conta && conta.categoria,
        valorConta: conta && +(+conta.valor).toFixed(2),
        loteTotal: lote && +(+lote.total).toFixed(2),
        loteDestino: lote && lote._destino,
        temVenc: !!(conta && conta.vencimento),
        obsTemPedidos,
        folhaNaoMexeu: !folhaMexeu,
        contasCriou1: contasPagar.length - nContasAntes, // deve ter voltado a 0 após reabrir
        contaRemovida: !contaDepois,
        lotesDepois,
      };
    } finally {
      window.prompt = _p; window.confirm = _c; window.alert = _a;
      dateFilter.mes = dfMes; dateFilter.ano = dfAno; dateFilter.dia = dfDia;
      comConferido = JSON.parse(confSnap);
      comissaoFechada = JSON.parse(fechSnap);
      folhaRH = JSON.parse(folhaSnap);
      contasPagar.length = 0; JSON.parse(cpSnap).forEach(c => contasPagar.push(c));
      if (Vmap && !mapKeys.includes(Vmap)) delete COMISSAO_FORNECEDOR_CP[Vmap];
    }
  });

  if (r.skip) { test.skip(true, r.skip); return; }
  expect(r.achouConta).toBe(true);
  expect(r.fornecedor).toBe('Braavo Tecnologia P C Ltda');
  expect(r.categoria).toBe('COMISSÃO');
  expect(r.valorConta).toBeCloseTo(r.loteTotal, 2);   // conta = total do lote
  expect(r.loteDestino).toBe('cp');
  expect(r.temVenc).toBe(true);
  expect(r.obsTemPedidos).toBe(true);                 // pedidos do lote na descrição/observação
  expect(r.folhaNaoMexeu).toBe(true);                 // NÃO foi pra Folha
  expect(r.contaRemovida).toBe(true);                 // reabrir removeu a conta do CP
  expect(r.lotesDepois).toBe(0);                      // lote reaberto
});

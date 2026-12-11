const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// v847: aviso falso de concorrencia na aba Compras.
// - saveData serializado por chave (uma gravacao por vez) + coalescencia (varias seguidas viram uma, estado mais recente).
// - tempo limite na fila: passou do limite -> PENDENTE e a fila segue (nada se perde).
// - setColecaoCompra grava UMA vez (antes gravava 2x).
// - 'compras' no _idFns (merge por item); id ausente/repetido -> _idSeguro falso -> NAO junta (fallback seguro).

async function abrir(page) {
  await installMock(page);
  const erros = trackErrors(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => {
    try {
      return typeof saveData === 'function' && typeof _saveDataNow === 'function'
        && typeof _idSeguro === 'function' && typeof _merge3 === 'function'
        && typeof setColecaoCompra === 'function' && _idFns && typeof _idFns.compras === 'function';
    } catch (e) { return false; }
  }, { timeout: 60000 });
  return erros;
}

// Instala um "banco" fake em memoria: GET devolve o atualizado_em/valor guardados; POST grava com atraso
// e marca quantas gravacoes rodaram em paralelo (pra provar serializacao).
async function fakeNet(page) {
  await page.evaluate(() => {
    window.__store = { compras: { at: '2026-12-01T00:00:00.000Z', valor: JSON.stringify(typeof compras !== 'undefined' ? compras : []) } };
    window.__postDelay = 80; window.__hangFirst = false;
    window.__posts = []; window.__inflight = 0; window.__maxInflight = 0;
    window.__alert = []; window.alert = m => window.__alert.push(String(m));
    _postSupabaseStr = async (key, valorStr, atIso) => {
      const conta = key === 'compras'; // só medimos a chave em teste (o boot grava outras em paralelo)
      if (conta) { window.__inflight++; window.__maxInflight = Math.max(window.__maxInflight, window.__inflight); }
      if (conta && window.__hangFirst) { window.__hangFirst = false; await new Promise(() => {}); } // trava p/ sempre (tempo limite)
      await new Promise(r => setTimeout(r, window.__postDelay));
      window.__store[key] = { at: atIso || new Date().toISOString(), valor: valorStr };
      if (conta) { window.__posts.push({ key, at: window.__store[key].at }); window.__inflight--; }
    };
    sbFetch = async (method, body, qs) => {
      const q = String(qs || ''); const mk = /chave=eq\.([^&]+)/.exec(q); const key = mk ? decodeURIComponent(mk[1]) : '';
      const row = window.__store[key];
      if (/select=atualizado_em/.test(q)) return row ? [{ atualizado_em: row.at }] : [];
      if (/select=valor/.test(q)) return row ? [{ valor: row.valor }] : [];
      return [];
    };
  });
}

test('(a) rajada Tab/Tab/Tab: saves serializam (nunca em paralelo), coalescem, sem aviso falso, estado final certo', async ({ page }) => {
  const erros = await abrir(page);
  await page.evaluate(() => { compras = [{ id: 'r1', status: 'pendente', fornecedor: 'ACME', qtd: 1, custoUnit: 2, custoTotal: 2, frete: 0 }]; });
  await fakeNet(page);
  const r = await page.evaluate(async () => {
    _verKey['compras'] = window.__store.compras.at; // baseline = banco
    const proms = [];
    for (let i = 1; i <= 4; i++) { compras[0].qtd = i * 10; proms.push(saveData('compras', compras)); } // 4 edicoes seguidas
    const res = await Promise.all(proms);
    return {
      maxInflight: window.__maxInflight, posts: window.__posts.length,
      todosOk: res.every(x => x === true),
      avisosConc: window.__alert.filter(a => /MAIS NOVA/i.test(a)),
      finalQtd: JSON.parse(window.__store.compras.valor)[0].qtd
    };
  });
  expect(r.maxInflight, 'nunca dois saves de compras ao mesmo tempo (serializado)').toBe(1);
  expect(r.posts, 'coalesceu: menos de 4 gravacoes').toBeLessThan(4);
  expect(r.posts).toBeGreaterThanOrEqual(1);
  expect(r.avisosConc, 'nenhum aviso falso de "banco mais novo"').toEqual([]);
  expect(r.todosOk, 'todas as chamadas resolveram ok').toBe(true);
  expect(r.finalQtd, 'banco fica com o estado mais recente (ultima edicao)').toBe(40);
  expect(erros, 'console limpo: ' + JSON.stringify(erros)).toEqual([]);
});

test('(b) tempo limite na fila: vira PENDENTE (nada se perde) e resolve sem travar a aba', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => { compras = [{ id: 'r1', qtd: 1 }]; });
  await fakeNet(page);
  const r = await page.evaluate(async () => {
    _SAVE_FILA_TIMEOUT = 150; // encurta o limite pro teste
    _verKey['compras'] = window.__store.compras.at;
    window.__hangFirst = true;           // a 1a gravacao trava (simula POST pendurado)
    const p1 = saveData('compras', compras); // fica em andamento (nao aguardo)
    compras[0].qtd = 99;
    const r2 = await saveData('compras', compras); // coalescida; passa do limite -> PENDENTE + resolve false
    return { r2, pendente: !!(_pendentesSync && _pendentesSync['compras']), p1pendente: typeof p1 };
  });
  expect(r.r2, 'a chamada que estourou o limite resolve (false), nao trava').toBe(false);
  expect(r.pendente, 'a alteracao virou PENDENTE (nao se perdeu)').toBe(true);
});

test('(c) setColecaoCompra grava UMA vez so', async ({ page }) => {
  await abrir(page);
  const n = await page.evaluate(() => {
    compras = [{ id: 'r1', status: 'pendente', colecao: '', fornecedor: 'ACME' }];
    let cnt = 0; const orig = saveData; saveData = (k, d, o) => { if (k === 'compras') cnt++; return Promise.resolve(true); };
    setColecaoCompra('r1', 'Tecido comum'); // nao-PL: so grava e ajusta a linha
    saveData = orig;
    return cnt;
  });
  expect(n, 'um unico saveData("compras") por edicao de colecao').toBe(1);
});

test('(d) duas abas: linhas diferentes juntam sem aviso; mesma linha avisa so aquela', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const base = [{ id: 'a', qtd: 1 }, { id: 'b', qtd: 1 }];
    // linhas DIFERENTES: eu mudei a, o banco mudou b
    const ours1 = [{ id: 'a', qtd: 5 }, { id: 'b', qtd: 1 }];
    const theirs1 = [{ id: 'a', qtd: 1 }, { id: 'b', qtd: 2 }];
    const m1 = _merge3('compras', JSON.parse(JSON.stringify(ours1)), JSON.parse(JSON.stringify(theirs1)), JSON.parse(JSON.stringify(base)));
    const byId = arr => Object.fromEntries(arr.map(x => [x.id, x.qtd]));
    // MESMA linha: eu mudei a=5, o banco mudou a=9
    const ours2 = [{ id: 'a', qtd: 5 }, { id: 'b', qtd: 1 }];
    const theirs2 = [{ id: 'a', qtd: 9 }, { id: 'b', qtd: 1 }];
    const m2 = _merge3('compras', JSON.parse(JSON.stringify(ours2)), JSON.parse(JSON.stringify(theirs2)), JSON.parse(JSON.stringify(base)));
    return { m1vals: byId(m1.merged), m1conf: m1.conflitos, m2vals: byId(m2.merged), m2conf: m2.conflitos };
  });
  expect(r.m1vals.a, 'minha alteracao da linha a preservada').toBe(5);
  expect(r.m1vals.b, 'alteracao do banco da linha b preservada').toBe(2);
  expect(r.m1conf, 'linhas diferentes: sem conflito/aviso').toEqual([]);
  expect(r.m2vals.a, 'mesma linha: mantem a do banco').toBe(9);
  expect(r.m2conf, 'avisa so a linha "a"').toEqual(['a']);
});

test('(e) _idSeguro: id ausente ou repetido -> NAO e seguro (fallback: nao junta)', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => ({
    ok: _idSeguro('compras', [{ id: 'a' }, { id: 'b' }, { id: 'c' }]),
    semId: _idSeguro('compras', [{ id: 'a' }, { id: '' }, { id: 'c' }]),
    semIdNull: _idSeguro('compras', [{ id: 'a' }, {}, { id: 'c' }]),
    repetido: _idSeguro('compras', [{ id: 'a' }, { id: 'a' }, { id: 'c' }])
  }));
  expect(r.ok, 'ids unicos e presentes -> seguro').toBe(true);
  expect(r.semId, 'id vazio -> nao seguro').toBe(false);
  expect(r.semIdNull, 'id ausente -> nao seguro').toBe(false);
  expect(r.repetido, 'id repetido -> nao seguro').toBe(false);
});

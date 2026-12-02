const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// Trava de concorrência FAIL-CLOSED nas chaves críticas (contasPagar, recebimentosConsolidado, debitoLinks, pedidos):
// se não dá pra confirmar o atualizado_em do banco (sem baseline OU a checagem falha 3x), NÃO grava (return false),
// mas a alteração NÃO some: fica PENDENTE (_pendentesSync). Antes de bloquear por rede, tenta 3x (1-2s): se uma
// tentativa der certo, grava normal. Chaves não-críticas seguem fail-open (offline não trava).
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof saveData === 'function' && typeof sbFetch === 'function'
    && typeof _CONCORR_CRITICAS !== 'undefined' && typeof _verKey !== 'undefined'
    && typeof _pendentesSync !== 'undefined', { timeout: 60000 });
}

test('FAIL-CLOSED: crítica sem confirmação não grava (fica pendente); retry recupera; não-crítica grava', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const _orig = sbFetch;
    // modo controla o GET de atualizado_em: 'throw'=sempre falha; 'old'=banco antigo; 'retry2'=falha 2x, acerta na 3ª
    let modo = 'throw';
    let tentGet = 0;
    sbFetch = async (method, body, extraPath) => {
      const p = String(extraPath || '');
      if (method === 'GET' && /select=atualizado_em/.test(p)) {
        if (modo === 'throw') throw new Error('rede caiu');
        if (modo === 'retry2') { tentGet++; if (tentGet < 3) throw new Error('rede instável'); return [{ atualizado_em: '2000-01-01T00:00:00.000Z' }]; }
        return [{ atualizado_em: '2000-01-01T00:00:00.000Z' }]; // bem antigo → banco não é mais novo
      }
      if (method === 'GET' && /select=valor/.test(p)) return []; // trunc/mês-fechado: vazio = sem bloqueio
      return [];
    };
    const out = {};
    // 1) CRÍTICA + checagem falha (3x) → bloqueia e guarda pendente
    delete _pendentesSync['contasPagar'];
    _verKey['contasPagar'] = '2026-11-01T00:00:00.000Z';
    modo = 'throw';
    out.c1_critThrow = await saveData('contasPagar', [{ _uid: 'tt1', fornecedor: 'X', valor: 1 }]);
    out.c1_pendente = !!_pendentesSync['contasPagar'];
    // 2) CRÍTICA sem baseline (_verKey ausente) → bloqueia e guarda pendente
    delete _pendentesSync['debitoLinks'];
    delete _verKey['debitoLinks'];
    out.c2_critNoVer = await saveData('debitoLinks', { N1: { itens: [], total: 0 } });
    out.c2_pendente = !!_pendentesSync['debitoLinks'];
    // 3) NÃO-crítica + checagem falha → grava (fail-open)
    _verKey['boletoStatus'] = '2026-11-01T00:00:00.000Z';
    modo = 'throw';
    out.c3_nonCritThrow = await saveData('boletoStatus', { a: 1 });
    // 4) CRÍTICA + checagem OK e banco NÃO é mais novo → grava normal
    delete _pendentesSync['pedidos'];
    _verKey['pedidos'] = '2026-12-31T00:00:00.000Z';
    modo = 'old';
    out.c4_critOkNotNewer = await saveData('pedidos', [{ id: 'tp', _uid: 'up1' }]);
    // 5) CRÍTICA + rede instável (falha 2x, acerta na 3ª) → o retry recupera e grava
    delete _pendentesSync['recebimentosConsolidado'];
    _verKey['recebimentosConsolidado'] = '2026-12-31T00:00:00.000Z';
    modo = 'retry2'; tentGet = 0;
    out.c5_retryRecupera = await saveData('recebimentosConsolidado', [{ _uid: 'ur1', valor: 1 }]);
    out.c5_naoPendente = !_pendentesSync['recebimentosConsolidado'];
    sbFetch = _orig;
    return out;
  });
  expect(r.c1_critThrow, 'crítica + checagem falhou 3x → NÃO grava').toBe(false);
  expect(r.c1_pendente, 'crítica bloqueada → alteração fica PENDENTE (não some)').toBe(true);
  expect(r.c2_critNoVer, 'crítica sem baseline → NÃO grava').toBe(false);
  expect(r.c2_pendente, 'crítica sem baseline → alteração fica PENDENTE (não some)').toBe(true);
  expect(r.c3_nonCritThrow, 'não-crítica + falha → grava (fail-open)').not.toBe(false);
  expect(r.c4_critOkNotNewer, 'crítica confirmada e banco não mais novo → grava').not.toBe(false);
  expect(r.c5_retryRecupera, 'crítica com rede instável: 3ª tentativa confirma → grava').not.toBe(false);
  expect(r.c5_naoPendente, 'recuperou no retry → não fica pendente').toBe(true);
});

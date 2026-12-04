const { test, expect } = require('@playwright/test');
const { installMock, trackErrors } = require('./support/mock.cjs');

// FEATURE (04/12) Parte A: quadro "Diferenças de meses fechados" (lê ajustesMesFechadoManual). Diferença de valor
// (pendente/acertado) soma no topo por mês; entrada "sem efeito em valor" (vínculo faltante, correção de id) fica
// numa seção à parte, FORA da soma. Pendente = ainda não acertada. Só leitura, não toca foto.
const LOG = [
  { mes: '2026-10', tipo: 'conferencia_foto', situacao: 'pendente', valorDif: 2499.85, itens: [{ pedido: '40072', valor: 1803.49 }, { pedido: '40407', valor: 696.36 }], motivo: 'Foto de outubro a mais', ts: '2026-12-03' },
  { mes: '2026-10', tipo: 'auditoria-duplicidade-foto', situacao: 'pendente', valorDif: 643.59, itens: [{ pedido: '40669' }], motivo: 'P1 duplicada set+out', ts: '2026-12-04' },
  { mes: '2026-11', tipo: 'ajuste-foto-cr-mes-fechado', itens: [{ pedido: '37811', valor: 668.57 }], motivo: 'Juliana duplicado (já acertado)', ts: 1796222489309 },
  { mes: '2026-10', tipo: 'vinculo-faltante', semEfeitoValor: true, motivo: 'faltava o vínculo de um débito', ts: '2026-11-20' },
];

test('Gestão: quadro _quadroDifFechadoHTML soma pendentes (3.143,44), separa acertado e "sem efeito"', async ({ page }) => {
  const errors = trackErrors(page);
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _quadroDifFechadoHTML === 'function', { timeout: 45000 });
  const o = await page.evaluate((log) => {
    ajustesMesFechadoManual = log;
    const html = _quadroDifFechadoHTML();
    return {
      temTotal: html.includes('3.143,44'),
      temPendente: /pendente/.test(html),
      temAcertado: /acertado/.test(html),
      temSemEfeito: html.includes('sem efeito em valor') && html.includes('faltava o vínculo'),
      // o "sem efeito" não pode entrar na soma (se entrasse, o total mudaria)
      pedOut: html.includes('#40072') && html.includes('#40407') && html.includes('#40669'),
    };
  }, LOG);
  expect(o.temTotal, 'soma das pendentes de out = 3.143,44').toBe(true);
  expect(o.temPendente, 'mostra situação pendente').toBe(true);
  expect(o.temAcertado, 'mostra situação acertado (ajuste de nov já feito)').toBe(true);
  expect(o.temSemEfeito, 'registro sem efeito em valor fica em seção à parte').toBe(true);
  expect(o.pedOut, 'lista os pedidos das diferenças').toBe(true);
  expect(errors, 'console limpo: ' + errors.join(' | ')).toEqual([]);
});

test('Painel: classificadores de diferença (situação/valor/sem-efeito) corretos', async ({ page }) => {
  await installMock(page);
  await page.goto('/financeiro.html');
  await page.waitForFunction(() => typeof _difSituacao === 'function' && typeof _difValor === 'function', { timeout: 45000 });
  const o = await page.evaluate((log) => ({
    sit0: _difSituacao(log[0]),            // pendente
    sit2: _difSituacao(log[2]),            // acertado (tipo ajuste-*)
    val0: _difValor(log[0]),               // 2499.85 (valorDif explícito)
    val1: _difValor(log[1]),               // 643.59 (valorDif, não a soma dos itens)
    semEf3: _difSemEfeito(log[3]),         // true
    semEf0: _difSemEfeito(log[0]),         // false
  }), LOG);
  expect(o.sit0).toBe('pendente');
  expect(o.sit2).toBe('acertado');
  expect(o.val0).toBe(2499.85);
  expect(o.val1).toBe(643.59);
  expect(o.semEf3).toBe(true);
  expect(o.semEf0).toBe(false);
});

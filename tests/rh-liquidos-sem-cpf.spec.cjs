const { test, expect } = require('@playwright/test');
const { installMock } = require('./support/mock.cjs');

// RH (03/12): o "Relatório de Líquidos" do contador mudou de layout — virou "Código | Nome | Valor" SEM a coluna CPF,
// com seções "Empregados"/"Contribuintes". O parser antigo exigia CPF e casava 0 → "não reconheci". Agora lê os dois
// formatos (com e sem CPF) e ignora cabeçalhos/seções/total.
async function abrir(page) {
  await installMock(page);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof _parseRelatorioLiquidos === 'function', { timeout: 60000 });
}

test('Relatório de Líquidos sem CPF (layout novo) é lido: 4 pessoas, competência e total', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const linhas = [
      'Empresa: ROKBOX FITNESS COMERCIO DE ROUPAS E ARTI Página: 1 / 1',
      'CNPJ: 18.736.192/0001-64 Emissão: 02/12/2026',
      'Cálculo: Folha Mensal Horas: 10:51:07',
      'Competência: 11/2026',
      'RELAÇÃO GERAL DOS LÍQUIDOS',
      'Código Nome do empregado Valor',
      'Empregados',
      '45 ANA JULIA PALOCO PORFIRIO 3.046,21',
      '9 ELAINE PASTOR DE LIMA 3.227,29',
      '28 KAREN APARECIDA DE SOUZA CAMPOS 3.163,41',
      'Contribuintes',
      '10 FELLIPHE HENRIQUE FURTADO DE CASTRO 1.442,69',
      'Empregados: 3 Estagiários: 0 Contribuintes: 1 Total da Empresa: 10.879,60',
      'SAO PAULO, 02/12/2026 Responsável:',
      'Sistema licenciado para ENTRATE CONSULTORIA CONTABIL LTDA'
    ];
    const rel = _parseRelatorioLiquidos(linhas);
    // formato ANTIGO (com CPF) continua lendo
    const antigo = _parseRelatorioLiquidos(['Competência: 10/2026', '45 ANA JULIA PALOCO PORFIRIO 537.961.758-13 2.361,12']);
    return { rel, antigoN: antigo ? antigo.empregados.length : 0, antigoCpf: antigo && antigo.empregados[0] ? antigo.empregados[0].cpf : '' };
  });
  expect(r.rel, 'reconheceu o PDF').not.toBeNull();
  expect(r.rel.competencia).toBe('2026-11');
  expect(r.rel.empregados.length, 'leu os 4 (3 empregados + 1 contribuinte), sem pegar cabeçalho/seção/total').toBe(4);
  const porNome = Object.fromEntries(r.rel.empregados.map(e => [e.nome, e.liquido]));
  expect(porNome['ANA JULIA PALOCO PORFIRIO']).toBeCloseTo(3046.21, 2);
  expect(porNome['ELAINE PASTOR DE LIMA']).toBeCloseTo(3227.29, 2);
  expect(porNome['KAREN APARECIDA DE SOUZA CAMPOS']).toBeCloseTo(3163.41, 2);
  expect(porNome['FELLIPHE HENRIQUE FURTADO DE CASTRO']).toBeCloseTo(1442.69, 2);
  expect(r.rel.total, 'total da empresa').toBeCloseTo(10879.60, 2);
  expect(+r.rel.empregados.reduce((s, e) => s + e.liquido, 0).toFixed(2), 'soma dos itens = total').toBeCloseTo(10879.60, 2);
  // compat: formato com CPF segue funcionando
  expect(r.antigoN, 'formato antigo (com CPF) ainda lê').toBe(1);
  expect(r.antigoCpf).toBe('537.961.758-13');
});

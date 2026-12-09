# Pendências e estado da sessão (Rokbox) , atualizado 24/11/2026

Documento de continuidade: se abrir uma conversa nova, começar daqui. Regra fixa: **mês
fechado (jun–set) nunca muda** (só vai para "Ajustes de meses fechados"); **nada publica
sem "pode publicar"**; **toda gravação direta no banco → rodar "Atualizar Power BI"**
(o automático só dispara por ação na tela); **backup antes de gravar**; **mostrar antes
de publicar**; **teste automático junto**.

## 30/11 (domingo) — ESTADO ATUAL

**Selos no ar:** Gestão **v824/10-877**; Painel **BUILD 2026-11-25.8**.

- **#188 (Vilma, J.C.M não, Mão de Obra) recriado no banco:** o pedido de compra #188 (pedcompra_1795782531326, R$1.264, Rk, MÃO DE OBRA, Babylook 1.120+Camiseta 144) estava "recebido" no compras mas SEM conta no contasPagar. Causa (confirmada pelo histórico de 27/11): a trava de mês fechado barrou o save do contasPagar porque o array continha a conta da Lucelma com vencimento em outubro (fechado) — o compras salvou (609→611), o contasPagar não (ficou 2016). Só o #188 se perdeu naquela manhã (2 órfãos de julho são antigos/não relacionados). Recriado por SQL (append com guarda anti-dup, _uid umx188vilma_rk1, venc 01/12/2026), contasPagar 2018→2019. Backups: privado.bkp_contaspagar_20261130 / _pre188 / _189.
- **Parte 4 no ar (v824/10-877):** (A) a trava de mês fechado no saveData agora avisa que NADA da ação foi salvo, inclusive contas NOVAS (só a mensagem mudou, lógica igual); (B) o editor de conferência (salvarConferirPedido) renumera as parcelas (parc. 1/N…) em vez de copiar a descrição da 1ª — era o que fazia as 3 parcelas do #189 saírem todas "(parc. 1/2)". Teste compras-parcelas-aviso.spec.cjs. Gate 93/93.
- **#189 (J.C.M, 3×R$1.347,50) corrigido no banco:** descrição das 3 parcelas 1/2→**1/3, 2/3, 3/3** (venc 30/11, 29/12, 28/01), só a descrição.

## 27/11 (quinta)

**Selos no ar:** Gestão **v822/10-875** (parte 2 prevenção Compras AINDA NÃO publicada, só local); Painel **BUILD 2026-11-25.8** (atualiza sozinho).

**No ar hoje/ontem (continuação da Margem + correções):**
- **Custos fixos não gravavam → CORRIGIDO (BUILD 25.7):** causa = o auto-reload de versão (`checkVersao`) recarregava a página e abortava o save em voo (publiquei .4/.5/.6 enquanto ela testava). Fix (protege TODOS os campos): checkVersao não recarrega com campo focado nem com save em voo (`_skSalvando`/`_editandoCampo`); custos fixos gravam em Enter/Tab/blur (não mais onchange).
- **Custo opção A (BUILD 25.8):** a aba Margem resolve custo por empresa — **Rk busca 1º no Bling da Rk (conta 2, blingCustos2), depois na 1; Rokbox 1º na 1, depois na 2; "sem custo" só se faltar nas duas.** Em analiseDoPedido (linha+brinde), bloco de dims e lente 🔍. Só a aba Margem (não DRE/Fechamento/Balancete/fotos). Antes/depois reais 27/11: Rk out custo 12.003,03→57.335,44 (sem custo 1397→230), nov 4.753,10→10.407,30 (172→0); Rokbox sem mudança. Gate 92/92.
- **CP #187 vencimento em mês fechado → CORRIGIDO NO BANCO:** conta Lucelma R$712,50 Pedido #187 (empresa Rk, em `contasPagar`, não estava na foto) nasceu com venc 26/10 (faturamento 16/10) e a trava barrou. Troca direta no banco (só o campo `vencimento`, jsonb_set): 26/10 → **27/11/2026**. Precisa F5 + Atualizar Power BI.
- **PARTE 2 — prevenção no Compras: CODADA, NÃO PUBLICADA** (só no index.html local, aguardando "pode publicar"): `_ajustarVencsMesFechado` — ao GERAR parcela de compra com vencimento em mês fechado, pergunta a data real (sugere hoje, 1x por data) e aplica; cancelar/ inválida/ outra fechada → aborta. Fluxo "fazer pedido" + reparcelamento (editor manual não entra). Teste `compras-venc-mesfechado.spec.cjs` ✓. Publicar = bump APP_VERSION do Gestão.

## 25/11 (terça)

**Selos no ar:** Gestão **v822/10-875**; Painel **BUILD 2026-11-25.6** (atualiza sozinho).

**No ar hoje (reorganização da aba 💰 Margem, por partes, cálculo IDÊNTICO — só a tela muda; prova OLD×NEW nas 5 abas):**
- **Projeção encadeada (BUILD 25.1):** saldo inicial de cada mês futuro = saldo final projetado do mês anterior (nov→dez→jan), mesmas regras do vigente; meses fechados não mudam.
- **Margem parte 1 (BUILD 25.2):** topo + 3 cartões (Receita líq. | Margem contrib. R$ e % | Lucro) + alertas compactos em botões + abas com "Analisar pedido nº" + **tabela enxuta 6 colunas** com "Mostrar detalhes" (volta às 12 de hoje) + **Configurações recolhidas** (só admin) + rodapé em `<details>`. Bloco de cálculo intacto.
- **Margem parte 2 (BUILD 25.3):** card **✨ Destaques** (seletor de coleção: Todas=mês do filtro, uma coleção=todos os meses dela) com "🏆 Produto que mais lucrou" (sem custo fora) e "📦 Produto que mais vendeu". `_destaquesColMeses` só roda ao escolher coleção (pré-filtro).
- **Margem filtro de empresa (BUILD 25.4):** seletor **Todas | Rokbox | Rk** no topo; filtra a aba toda (cards, alertas, tabela, Destaques) pela empresa do pedido no Bling; só filtra, nenhum cálculo muda. Prova Rokbox+Rk=Todas exato (out+nov). Pedido sem empresa → Rokbox + aviso listando (produção hoje: 0).
- **Margem custos fixos POR EMPRESA (BUILD 25.5):** em Configurações, "Custos fixos Rokbox" e "Custos fixos Rk" por mês, persistidos em `custosFixosMes` (não zera mais ao recarregar); só admin, mês fechado só-leitura. Lucro = margem da empresa − fixo da empresa (Todas = soma); vazio → "informe os custos fixos". Prova lucro Rokbox+Rk=Todas. Gate 89/89.

- **Margem Campanha (BUILD 25.6):** seção recolhida (1 linha/campanha: nome·período·ped·desc·margem); aberta = editor (criar/editar nome/início/fim/SEGMENTOS obrigatórios/custo%) + comparação Campanha × Venda normal (base = mesmos segmentos+empresa, 30 dias antes do início, fora de qualquer campanha, período exibido) + lista ordenada por maior desconto. Auto-aplica por período+segmentos (calcula na tela, não grava por pedido; manual na Análise segue valendo). Respeita filtro de empresa; período multi-mês; mês fechado só-leitura. Só agrega margens já calculadas (nenhum cálculo muda). Gate 90/90.

**FILA DA MARGEM:** custo PL opção A (Rk→conta2 1º, Rokbox→conta1 1º, sem custo só se faltar nas 2; mostrar antes/depois out+nov antes de publicar). Importar coleções por planilha segue PARADO até o modelo.

**DEPLOY mudou (25/11):** Pages passou de "GitHub Actions" para **"Deploy from a branch" (main, /)** porque o `actions/deploy-pages@v4` falhava em todo deploy ("No artifacts named github-pages found" — infra de artefatos do Actions). Agora: push + `POST /pages/builds`, confere `/pages/builds/latest` + busca o arquivo publicado. Tirei o gatilho `push` do `deploy-pages.yml`.

**FILA DA MARGEM (nesta ordem):**
- **Parte 3 — Campanha recolhida com segmentos** (recolher o "Resumo por campanha", mostrar por segmento). Mostrar print antes de publicar.
- **Custo do PL (opção A) — DEPOIS da parte 3:** Margem lê custo só da conta 1; produtos PL/White Label têm custo na conta 2 e entram como "sem custo". Regra aprovada: Rk→conta2 1º; Rokbox→conta1 1º; senão a outra; "sem custo" só se faltar nas duas. Nov ao vivo: 194 sem custo, 172 têm na conta 2 (PL), 22 reais. Mostrar antes/depois (PL e "sem custo", out e nov) antes de publicar. Importar coleções por planilha segue PARADO até o modelo.

## 24/11 (segunda) — ESTADO ATUAL

**Selos no ar:** Gestão **v822/10-875** (F5 pra atualizar — o Gestão só troca de versão no F5; mostra faixa laranja "versão nova" quando há); Painel **BUILD 2026-11-23.4** (atualiza sozinho).

**No ar desde 17/11 (lote pós-Painel + segurança):**
- v810 lixeira recuperável do extrato; v811 prévia de boletos (mostra os do sistema + nº duplicado); v812 desempenho Conciliação; v813 Barte no import; v814 desempenho Contas a Receber.
- **Barte na Conciliação Bancária (v815):** gateway com repasse igual Braavo (crédito "BARTE" abre com Barte, concilia o PIX com os recebíveis).
- **Registro de ACESSOS (Painel 18.2 / placar 18.1):** tabela `acessos`, quem/papel do JWT (não dá pra disfarçar), só admin lê, grava aparelho+código; quadro só-admin por conta→aparelhos.
- **Aviso de VERSÃO NOVA + trava de aba velha (v816/v818):** faixa laranja + bloqueia o salvar em aba velha (avisa o quê não salvou); checa na abertura/5min/foco/antes de gravar; robô nunca afetado.
- **Projeção do Painel (23.2):** "Saldo no fim do mês (projetado)" usa o mesmo "a vencer (boletos emitidos)" (crVencerBol).
- **SEGURANÇA (a) HISTÓRICO (v817/18.2):** toda gravação registra quem/quando/chave/qtd antes→depois/tela (tabela `historico`); quadro só-admin, vermelho quando DIMINUI; fire-and-forget (nunca trava o salvar); robô não entra.
- **SEGURANÇA (b) CONFERÊNCIA 8h/18h (v819/23.3):** `conferencia` + `rodar_conferencia()` (pg_cron) compara contagens (extrato/vínculos/contas a pagar) + md5 das fotos de mês fechado; AMARELO = redução explicada pelo histórico, VERMELHO = sem explicação ou foto mudou; faixa no topo + botão "Conferir agora" + lista; SÓ LÊ. Brecha de EXECUTE (anon) fechada e provada.
- **SEGURANÇA (c) BACKUP (v821/23.4):** flat* + fotos no backup (falha não derruba o backup; marca "sem flat*"); guarda nova = últimos 30 dias + segundas de 6 meses + todo dia 1º (sempre); **auto-delete DESLIGADO** (fora-da-guarda = sugestão no 🛡 Conferência, apaga só com ok); % do banco na conferência, amarelo acima de 60% (hoje 11% de 500MB).
- **SEGURANÇA (d) OFX data futura (v822):** lançamento com dia > hoje (Brasília) não entra; prévia mostra "futuros — ignorados (N)".
- **Sincronizar do Drive "Nada novo" (v820):** lista os arquivos achados + "espere 1 minuto e sincronize de novo".
- **saldoDiaCP:** Painel "Saldo em banco" voltou a ler o saldoDiaCP (digitado), não o extrato.

**PENDÊNCIAS ABERTAS (não mexer sem "pode"):**
1. **RECEBIMENTOS DUPLICADOS** (ver seção 16/11 abaixo): `recebimentosConsolidado` com ~158 "Boleto Itaú" em dobro (jun–nov). NÃO resolvido ainda. Dar ao import de boletos as regras do extrato (dedup por conteúdo + prévia) + listar pedidos pagos pela duplicata que estão em aberto + limpeza (backup antes, lixeira). **Prioridade quando ela pedir.**
2. **Fluxo de Caixa novembro ~74k Painel×Gestão** (ver seção abaixo): diagnóstico pronto (é caixa×vencimento + flatCP velho); lista dos ~74k a entregar; NÃO corrigir antes da Elaine ver.
3. **Extrato parte 2:** pausado pela Elaine ("volto se sentir lentidão"). Escopo a definir.
4. **Drive "Nada novo" — HORA:** o robozinho (Apps Script) hoje devolve só nome (sem hora); o código já mostra a hora assim que vier. Opcional: ajustar o Apps Script (`getLastUpdated`) pra ligar a hora.
5. **Deploy do GitHub Pages:** andou falhando (infra, transitório) — re-disparar com commit vazio quando o passo "Deploy to GitHub Pages" der failure; o conteúdo entra.

## 16/11 (segunda) — o que entrou no ar + fila
**NO AR:** item 1 (v796/10-849: conta paga sem conciliação conta pela dataPag, "não conciliada") e **importação de
extrato SEGURA (v797/10-850)**: só acrescenta (dedup por conteúdo, ids estáveis); PRÉVIA antes de gravar
(novas/já existentes/possíveis duplicatas/"não vieram"/saldo do arquivo); `_healConciliacaoLinks` NUNCA apaga
(órfão="revisar"); trava contra QUALQUER redução automática de debitoLinks/extratoLinks/repasseLinks/receitaLinks/
extratoBancario (só ação manual com `{reduzOk:true}`); Drive automático de extrato DESLIGADO. Testes
`import-extrato-seguro.spec.cjs`, `pago-datapag.spec.cjs`. Painel em MANUTENÇÃO; robô DESLIGADO.
**FILA:**
- Prévia da importação: acrescentar o **saldo do SISTEMA** ao lado do saldo do arquivo (conferência na hora).
- **RECEBIMENTOS DUPLICADOS (prioridade):** `recebimentosConsolidado` tem **158 linhas "Boleto Itaú" em dobro**
  (idênticas, só `_uid` diferente): jun 28 (54.556,14), jul 28 (83.073,88), ago 19 (95.638,56), set 21 (22.725,65),
  out 27 (32.255,51), nov 13 (14.194,14). Mais: 28/09 Laura 3.516,92 e Lucas 3.232,24 com cópia "sem pedido";
  05/10 Ferreira Clothes 1.338,78 com nped "4.016,34" (lixo). (a) achar o dia/rotina (import de boletos pagos 2x?) e
  dar ao import de boletos as MESMAS regras do extrato (dedup por conteúdo + prévia); (b) listar pedidos/parcelas que
  aparecem PAGOS pela duplicata mas estão EM ABERTO (nov + parcelas futuras) — muda Atrasado/A vencer; (c) limpeza:
  lista das duplicatas a remover (fica a mais antiga, vínculos mantidos), backup antes, vai p/ lixeira; mês fechado:
  fotos não mudam; (d) auditor diário: "recebimentos duplicados" e "pedido pago a mais que o valor".

## Fluxo de Caixa novembro: Painel ~217k × Gestão ~291k (DIAGNÓSTICO, 13/11/2026)
Elaine viu diferença ~74k. **NÃO é regressão da competência** (provado: `compDe`/`_compDespesa` só dentro de
`_dreCalcTudo`; os 3 commits de competência não tocaram `flatCP`/`cpAberto`/"a pagar"). Causa estrutural:
- **Gestão CP novembro** = por **VENCIMENTO** (todo título que vence no mês). **Painel Fluxo** (financeiro.html
  linha 933) = **CAIXA**: pago pelo dia do pagamento (`data_liquidacao`) + em aberto pelo vencimento. Título que
  vence em nov mas foi pago antes de nov entra no Gestão/nov mas no caixa do mês do pagamento → Painel menor.
- **flatCP desatualizado:** Painel lê `flatCP` (foto do _syncPowerBI); Gestão lê `contasPagar` ao vivo.
- **PENDENTE (banco caiu):** lista dos ~74k classificada (a) vence-nov/pago-antes; (b) pago-nov/venc-outro-mês;
  (c) flatCP velho; (d) sem empresa; (e) cartão/transferência/investimento/empréstimo. Entregar quando o
  conector do Supabase voltar (esteve em erro 500 toda a sessão de 13/11). **NÃO corrigir antes da Elaine ver.**
- **Teste de regra no gate (PRONTO):** `tests/fluxo-caixa.spec.cjs` trava Fluxo = caixa e que competência ≠ caixa.

## flat* sempre regravável pelo botão (sem trava de concorrência) , 13/11/2026 (PRONTO, aguardando "pode publicar")
"Atualizar Power BI" dava "Concorrência: banco tem versão MAIS NOVA de flatVendas… NÃO gravei por cima" (o robô
gravou antes). Os `flat*` são relatórios gerados (recalculados dos dados), não dados digitados. Fix em `saveData`
(index.html ~717): `const _ehFlat=/^flat/.test(key)` e `if(_verKey[key] && !_ehFlat)`, o botão/robô sempre regrava
`flat*` por cima; a trava de concorrência continua nas chaves de DADOS (pedidos, contasPagar, lojaCadastro…). A trava
anti-truncado do flatCR (não gravar foto incompleta por cima) **permanece**. Teste: `tests/flat-overwrite.spec.cjs`.
APP_VERSION v794/10-847. Provável causa também do flatCP velho do diagnóstico acima.

## ESTADO 13/11 fim do dia + PLANO DE SEGUNDA
**Hoje (no ar):** Painel em MANUTENÇÃO (`FIN_MANUTENCAO=true`, BUILD 2026-11-13.3): só admin vê; diretor/vendas
veem o banner; Placar normal. Funções de diagnóstico `bkp-inspect` e `relink-prop` NEUTRALIZADAS (410) — APAGAR
no dashboard. Robô (pg_cron jobid 14 + schedule do GitHub em powerbi.yml) DESLIGADO.

**Achados que mudam o plano:**
- **Backups não têm flatBalancete** (`_montarBackup` não inclui) → a foto do Balancete de outubro NÃO pode vir do
  backup de 11/11. Reconstruir de outra fonte: do `cpFechado` (despesas por grupo via mapa categoria→grupo) +
  receitas (vendas que caíram), ou corrigir o flatBalancete ao vivo. Gabarito (PDF 10/11): Receitas 258.148,54 ·
  Despesas 278.248,85 · RK 8.458,12 · ROKBOX −28.558,43. Hoje o vivo põe as 10 contas em AJUSTE/Não conciliado e
  tira 864,88 de ESTORNOS (joga na receita de Cartão).
- **Folha de 05/11 NÃO está no extrato importado:** busquei por nome (Karen/Cristian/Lucelma/Diego/Marjorie/
  Henrique/Elaine Pastor) e por soma por funcionário (±3d): nenhum débito. Condomínio 1.838,71 (05/11) ≠ débito
  CONDOMINIO 2.049,10 (11/11). Viviane 600 não achada. Religação impossível sem o débito → falta importar o extrato
  da conta que pagou a folha (ou confirmar a conta). É o gap de novembro (pago vivo 97.332,52 × esperado 117.581,96).

**PLANO DE SEGUNDA (versão completa aprovada 13/11 — NÃO executar sem ok; mostrar cada passo antes de publicar;
Painel em MANUTENÇÃO e robô DESLIGADO até a Elaine liberar; não mexer em jun–set; gate verde; backup antes).**
PRINCÍPIO: o Painel é só um DASHBOARD do Gestão (mesmas fórmulas); nada se perde, tudo conversa.

1. **REGRA NOVA (primeiro) [IMPLEMENTADO 16/11, provado, aguardando publicar v796/10-849]:** conta PAGA sem
   conciliação entra no "pago no mês" pela `dataPag` (flag `nao_conciliada` no flatCP), em vez de sumir. Vale Gestão,
   Painel e Fechamento. Mudança: `dataLiquidacaoConta` (as 2 cópias, index.html) retorna `dataPag` quando `c.pago` e
   sem débito; `_contaConciliadaBanco(c)` marca; `nao_conciliada` no flatCP. Teste `tests/pago-datapag.spec.cjs`.
   Prova na live (16/11): outubro 278.248,84 (foto); nov pago 97.332,52→**117.582,96** (≈117.581,96; +20.250,44 pela
   dataPag = folha+Condomínio+Viviane). O *aberto por vencimento* deu 166.383,36 (× esperado 174.892,64), ligado às
   linhas do extrato que sumiram (item 2c) — alinhar no item 5.
2. **BLINDAGEM (2b):** (a) nenhuma rotina automática apaga conciliação (debitoLinks/extratoLinks/repasseLinks/
   receitaLinks); `_healConciliacaoLinks` nunca apaga, órfão="revisar"; só desvínculo manual da Elaine libera.
   (b) Descobrir a rotina que zerou o debitoLinks entre 11/11 09:42 e 12/11 10:04 e tirou 11 às 14:43 de 13/11.
   (c) **LINHAS DO EXTRATO SUMIRAM (provável CAUSA RAIZ):** a Elaine já tinha conciliado a folha de nov (PIX 04–05/11
   Bradesco-Rokbox: Karen/Elaine/Cristian/Lucelma/Marjorie/Diego/Henrique); hoje essas linhas NÃO existem no
   extratoBancario (só sobraram 5 "TARIFA BANCARIA TRANSF PGTO PIX" de 04/11). Elas sumindo órfanam o debitoLinks →
   `_healConciliacaoLinks` apaga. **Fazer:** comparar o extratoBancario dos backups 06/11→13/11 com o atual, listar as
   linhas que sumiram e em que dia, e RESTAURAR sem duplicar. Provável causa do zeramento de 12/11.
   (d) **IMPORTAÇÃO DE EXTRATO SEGURA:** só acrescenta (nunca apaga/substitui; id estável por conteúdo); prévia antes
   de gravar (novas / existentes / "não vieram no arquivo" só como aviso / possíveis duplicatas p/ a Elaine decidir);
   conferência saldo final do arquivo × saldo do sistema; alerta "tarifa PIX sem PIX enviado"; Drive automático de
   extrato DESLIGADO até testar. Teste: importar o mesmo arquivo 2× não muda nada; arquivo com menos linhas não apaga nada.
3. **SEGURANÇA + DOUBLE-CHECK (no Supabase, sem custo):**
   (a) HISTÓRICO: trigger guarda a versão anterior das chaves críticas (vínculos, contasPagar, extratoBancario,
       recebimentosConsolidado, cpFechado, crFechado, balanceteFechado, mesesFechados) com data/hora + quem gravou,
       30 dias, no plano free (máx 1 versão/hora por chave + sempre que a qtd de itens cair). Mostrar tamanho estimado +
       rotina para restaurar uma chave para um horário.
   (b) TRAVA NO BANCO: trigger recusa reduzir chaves de vínculo e alterar dados de mês fechado, venha de onde vier
       (Gestão/robô/Edge/SQL), exceto ação manual da Elaine com flag explícita.
   (c) AUDITOR (pg_cron 8h e 18h) → tabela "auditoria" + alerta Afazeres + aviso no Painel (admin): mês fechado=foto
       (Pago/Recebido/Entrou/Saldo fim/A receber/despesas por grupo); vínculos não caem dia a dia; Gestão×Painel iguais
       no mês aberto; saldo por conta (inicial+entradas−saídas=final do extrato); extrato duplicado ou "tarifa PIX sem
       PIX enviado"; contas pagas há +5 dias sem conciliação; robô e backup do dia ok.
   (d) Backup diário inclui `flat*` + fotos (cpFechado, crFechado, balanceteFechado).
   (e) Imprimir o Relatório de Fechamento = fechar o mês (CP, CR e Balancete viram foto no mesmo ato).
   (f) Nenhuma gravação direta no banco em mês reportado/fechado; correção só via "Ajuste de mês fechado" com ok.
4. **OUTUBRO = PDF 10/11 (gabarito):** (a) Balancete pág.3: foto `balanceteFechado` reconstruída de cpFechado/crFechado
   + extrato de outubro (mesma regra do Balancete de 10/11), aceita só se bater LINHA POR LINHA (Receitas 258.148,54 ·
   Despesas 278.248,85 · RK 8.458,12 · ROKBOX −28.558,43 · grupos iguais). (b) Gestão lê a foto no mês fechado:
   Dashboard (Pago 278.248,84 / Recebido 263.253,35), CP/CR por liquidação (as 239 contas da foto), Fluxo por período.
   (c) Teste fixo com os números do PDF no Gestão E Painel (Pago 278.248,84 · Recebido 263.253,35 · Entrou 281.998,02 ·
   Saldo fim 46.417,75 · A receber 5.365,03).
5. **NOVEMBRO (só depois do item 2 no ar):** (a) extrato Bradesco-Rokbox importado está INCOMPLETO: 04/11 tem 5
   "TARIFA BANCARIA TRANSF PGTO PIX" mas nenhum "PIX ENVIADO" (a folha 05/11); 09/11 tem 8 tarifas e menos PIX —
   investigar por que o import perdeu linhas. (b) possíveis duplicatas 09/11: TED PayPal 3.718,20 e 5.606,93 (2x cada)
   e OPERACAO CAPITAL GIRO 12.277,26 (2x) → mostrar antes, vão p/ lixeira. (c) Elaine reimporta o Bradesco Rokbox de
   01/11 em diante, dedup por conteúdo. (d) folha 05/11 (Karen/Elaine/Cristian/Lucelma/Marjorie/Diego/Henrique): 1 PIX
   por pessoa = várias contas → conciliar por SOMA por funcionário; Condomínio 1.838,71 e Viviane 600: achar o débito;
   lista antes de gravar. (e) novembro Gestão × Painel lado a lado, diferença zero.
6. **PAINEL = DASHBOARD DE VERDADE (plano + implementar):** Painel lê as MESMAS chaves do Gestão e calcula com as
   MESMAS funções em arquivos compartilhados (pago/recebido/a vencer/atrasado/saldo/Balancete/Fechamento/DRE). flat*
   deixam de ser fonte do Painel financeiro (ficam só para exportação/Power BI). Teste: cada número Painel=Gestão jun–nov.
7. **Quadro "A receber" do Fluxo (Painel):** 3 linhas (Recebido dos clientes no mês; A vencer SÓ BOLETOS EMITIDOS;
   Atrasado boletos 4+ dias); remover A conciliar / Sem forma / Sobras a resolver. Não mudar projeção do saldo nem o Fechamento.
8. **2c — vínculo pelo `_uid`** (fallback na chave antiga); migrar; Bling sync e gravação direta nunca alteram `_uid`.
   Prova: "pago no mês" jun–nov idêntico antes/depois.
9. **Tabela semanal do Fluxo:** causa e correção.
10. **FINAL:** com tudo conferido, tirar a manutenção (com ok) e religar o robô se ainda necessário. Atualizar este doc.

**Observação de execução (do que já apurei em 13/11):** o Painel 1c (overlay) JÁ está no ar para o Fechamento/Fluxo
(BUILD 2026-11-13.2); o item 4b/4c (Gestão) e o item 1 (regra nova) é que fecham outubro no Gestão. O item 1 (pago por
dataPag quando sem conciliação) é a alternativa à religação para novembro caso o extrato da folha não venha.

## 1c — mês FECHADO lê a FOTO (cpFechado/crFechado) , 13/11/2026
Motivo: o vivo de outubro DERIVOU do fechamento de 06/11 (Facebook 6.558 vs 3.720, GISLAINE 2.300 vs 2.000+1.900,
ICMS 178,70 sumiu, Braspress 502,70 vs 232,43), então religar o vivo NÃO fecha 278.248,84. A foto é a verdade do
mês fechado. Gabarito (PDF 10/11 15:36): Pago 278.248,84 · Recebido clientes 263.253,35 · Entrou 281.998,02 ·
Saldo fim 46.417,75 · A receber 5.365,03.
- **Painel (financeiro.html) — NO AR BUILD 2026-11-13.2:** `_overlayFoto(flat, foto)` sobrepõe cpFechado/crFechado
  no flatCP/flatCR por data_liquidacao nos meses congelados, no load. Fluxo/Fechamento/Balancete/por grupo/semanal/
  DRE de caixa leem a foto no mês fechado, mesmo com flatCP derivado. Teste `tests/foto-mes-fechado.spec.cjs`.
- **Gestão (index.html) — PENDENTE (próxima rodada):** 3 lugares lerem a foto no mês fechado: (1) Dashboard cards
  "A PAGAR → Pago no mês" e "A Receber → Recebido"; (2) Contas a Pagar/Receber filtro por LIQUIDAÇÃO (listar as 239
  contas da foto, não as 6 ao vivo); (3) Fluxo de Caixa por período (trecho em mês fechado usa a foto). Incluir os
  números do PDF no teste fixo (Gestão + Painel).
- Ordem de segunda: Gestão 1c → 2b → quadro "A receber" → 2c → folha/Condomínio/Viviane/semanal → religar o robô.

## INCIDENTE debitoLinks zerado (conciliação de outubro) , 13/11/2026
Sintoma: Painel/Gestão mostrando outubro ~3.958 (conciliação "desfeita"). **Causa real (dos backups):**
`debitoLinks` estava ~1019 no backup de **11/11**, **0 no de 12/11**, 17 em 13/11 09:11, 18 agora. A perda foi
**entre 11/11 e 12/11**, NÃO hoje. Os **ids do extrato são estáveis** (os 1019 do dia 11 casam 100% com o extrato
de agora) → não foi "FITID trocou"; a importação de hoje e o save das 11:58 (17→18, adicionou 1) são inocentes.
`contasPagar` intacto (234 contas out pago/dataPag, 269.434). A `data_liquidacao` do flatCP vem do `debitoLinks`
(dataLiquidacaoConta linha ~5420), por isso sumiu a liquidação sem o vínculo.
- **Trava anti-truncamento (v795/10-848, NO AR):** `saveData` bloqueia gravar debitoLinks/extratoLinks/repasseLinks/
  receitaLinks com queda >20% ou para 0 (confere a contagem no banco antes), salvo `_permitirTruncLinks=true`.
  Teste: `tests/trunc-guard.spec.cjs`. Teria barrado o zeramento de 12/11.
- **Recuperação:** restaurar `debitoLinks` como UNIÃO (1019 do backup 11/11 + 18 atuais, atuais prevalecem);
  backup do estado atual em `privado.bkp_debitoLinks_20261113`. Depois ☁ Power BI → outubro volta a ~278.248,85.
- **PENDENTE (investigar):** o que zerou o debitoLinks entre 11/11 e 12/11 10:04 (janela com v790 tolerância 0,05,
  v791 cobrança, v792 Painel, e a gravação de empresas direto no contasPagar). Hipótese: sessão que carregou o
  debitoLinks vazio e salvou {} por cima.
- Função de diagnóstico só-leitura `bkp-inspect` (edge) usada p/ ler os backups; APAGAR após o restore.
- Robô: pg_cron (jobid 14) SUSPENSO; religar (pg_cron + schedule do GitHub em powerbi.yml) só após conferir outubro.

## Custo manual por linha sem SKU (DRE + Margem) , 13/11/2026 (NO AR, BUILD 2026-11-13.1, commit 2dc26e8)
Itens lançados à mão sem SKU não têm custo no Bling → CMV zerado. Criada chave própria
`custoManualLinha` (mapa `"<pedido>|<descrição da linha>" → custo unitário`), usada pelo **DRE**
e pela **Margem** quando não há custo no Bling. **NÃO altera o pedido nem o faturamento.**
- **Helpers (financeiro.html):** `_chaveCustoManual(ped,l)`, `_custoManualU(ped,l)`, `_linhaSemSku(l)`.
  Carregada no boot em `_FIN.custoManualLinha`.
- **DRE:** aviso editável "⚠ N linha(s) sem SKU e sem custo" (campo de custo unitário por linha);
  ao preencher, a linha entra no CMV e some do aviso.
- **Gravado no banco:** `custoManualLinha = {"420|Geis":1.9}` (#420 Projeto Orsi, Rk, out/26: 230 un × 1,90 = 437,00).
- **Prova (harness):** Rk CMV out **57.329,44 → 57.766,44** (+437,00); Total EBITDA −14.550 → −14.987;
  LL −42.861,37 → −43.298,37; Receita Líquida e Rokbox **não mudam**. Gate novo `tests/custo-manual.spec.cjs`.
- **Ainda sem custo (o aviso lista para a Elaine preencher):** #40125 (Plano Gold, jul), #382 (Bolsa Preta MV Club, Rk jul),
  #40338 (Plano Gold, ago), #40545 (Plano Gold, ago), #40864 (Plano Gold, set). Os "Plano Gold" são serviço (pode ficar 0).
- **Gate:** `competencia.spec.cjs` agora fixa `custoManualLinha={}` na trava da competência (isola do custo manual);
  `playwright.config.cjs` passou a `retries: 1` (flake por lentidão tenta de novo; falha real reprova 2×).

## Robô do Power BI (GitHub Actions) , estado 09/11/2026
Objetivo: tirar o `_syncPowerBI` (~25 s, congela a tela) de dentro do navegador da Elaine.
O robô roda o **mesmo** `_syncPowerBI` do Gestão publicado, num navegador sem tela, no servidor
do GitHub , mesmo código = mesmo número.
- **Workflow:** `.github/workflows/powerbi.yml`. Agendado `cron: '0 11-23 * * *'` (UTC) =
  **8h–20h de Brasília, de hora em hora, todo dia**. Tem `workflow_dispatch` com o toggle
  **`so_teste`** (roda só o teste de bloqueio, NÃO grava o Power BI).
- **Como roda:** `robo/sync.cjs` (Playwright 1.56.0) abre o Gestão publicado, loga como a conta
  do robô, confere `role=robo`, faz o **teste de bloqueio** e então chama `_syncPowerBI()`.
  `robo/package.json` fixa a versão do Playwright; o CI roda `npm install` +
  `npx playwright install --with-deps chromium` dentro de `robo/`.
- **Conta dedicada:** `robo1@rokbox.com.br`, `app_metadata.role = 'robo'`. A senha vive **só nos
  GitHub Secrets** `ROBO_EMAIL` / `ROBO_SENHA` , eu nunca manuseio a senha.
- **Permissão mínima (RLS):** 3 policies RESTRICTIVE travam `role='robo'` a gravar **só chaves
  `flat*`**. Provado no banco: robô gravando não-flat (contasPagar) → bloqueado `42501`; gravando
  `flat*` → ok. O próprio robô repete esse teste a cada run e **aborta** se a trava falhar.
- **`runs-on: ubuntu-24.04`** (commit `3d81f9a` da Elaine): o `ubuntu-latest` virou 26.04 e o
  Playwright 1.56.0 não suporta. **Só o `powerbi.yml` usa Playwright**; o `deploy-pages.yml` é só
  o deploy do Pages (sem navegador) e fica no `ubuntu-latest`.
- **Status 09/11:** `so_teste` passou ✅ (sync verde, 3m56s). Aguardando ver o robô rodar sozinho
  nos horários agendados (a partir das 17h).
- **PRÓXIMO (preparado, NÃO publicado):** quando a Elaine confirmar que o robô roda sozinho sem
  erro, **desligar o Power BI automático dentro do Gestão** (fica só o botão ☁ Power BI). Mudança
  pronta: flag `POWERBI_AUTO_GESTAO = false` + guard no topo de `_rodarPowerBIBg` (`if (auto &&
  !POWERBI_AUTO_GESTAO) return;`). Não desativa o botão manual, nem o sync ao exportar o CR, nem
  o congelamento de flat ao fechar o mês. Aguardando "pode publicar".

## Ajustes de meses fechados: empresa vazia (11/11/2026) — Elaine decide depois
Lançamentos do CP SEM empresa em MESES FECHADOS (NÃO mexer sem ok dela). Gravei empresa só nos de
out/nov/dez (12 _uid, ver abaixo); estes ficaram de fora por serem de mês fechado:
- **Mavicom** (Sacolas/Embalagens) **725,50 venc 15/08** (`umsgi4oul_8ir5an`) — provável Rk.
- **Itamarati Express** (Motoboy) **1.433,78 venc 24/08** (`umsorv25i_479y81`) — provável Rk.
- **Estorno Camila Puntim 254,28 venc 30/07** (`umsjaclm4_49wy7h`) — provável Rokbox.
- **Estorno camila ARAUJO 30,83 venc 26/06** (`ums7lrj7j_u3wo46`) — provável Rokbox.
GRAVADO em 11/11 (backup `privado.bkp_contasPagar_20261111`, 1895 contas, soma 2.486.803,53 inalterada):
13º + estornos Rafael/Clayton/Ana/Debora/Camila Couto/Rede → Rokbox; Mavicom out+nov+dez, Itamarati
out, ICMS DIFAL → Rk. Prova: só o campo empresa mudou (0 itens diferentes fora disso).
**#420 linha "Geis" (SKU vazio, item manual) entra na lista de itens sem custo p/ cadastrar.** A
"vírgula" no SKU era artefato da minha lista, NÃO vem do Bling (as 5 linhas PL têm custo no Bling RK).

## Parte 2: competência (função única competencia.js) (12/11/2026)
Regra ÚNICA de competência em `competencia.js` (IIFE `window.Competencia`), carregado por index.html
e financeiro.html (sem cópia local). Receita = mês da NF senão pedido; Despesa = competencia gravada
senão sugestão (folha/DAS = mês anterior ao pagamento; demais = vencimento). O DRE usa estas funções
(provado: out/26 idêntico — RL 224.447,22 · EBITDA −14.550 · LL −42.861,37). Mudanças (v793/10-846,
BUILD 2026-11-12.1): CR export competência = NF/pedido (antes = liquidação; ~156 linhas mudam, jun+13/
jul+31/ago+31/set+3/out+1); CP export ganhou coluna "Competência sugerida" (além da gravada); CP
competência editável em LOTE (botão 📅 Competência em lote, pula meses fechados jun–set); boot do
Gestão carrega blingPedidoNF (mapa de NF). Meses fechados: só a coluna do export recalcula, NÃO grava
dado. Teste no gate: tests/competencia.spec.cjs (DRE out + #398/#425/#41327 → 2026-10).

## Desempenho (10/11/2026)
Medido com dados reais (Chrome + snapshot), os tempos abaixo são de CPU.
- **Power BI automático DESLIGADO no Gestão** (`POWERBI_AUTO_GESTAO=false`, v787/10-840): o robô
  faz nos horários; o botão ☁ Power BI continua. Acabou o travão de ~30 s ao salvar uma conta.
- **Filtro do Contas a Receber: ~1,2 s → ~0,18 s** (v788/10-841): `renderContas` cacheia o modelo
  da tela (linhas + pedidos conciliados) por `_dataVersion`; ao trocar só o filtro, reaproveita um
  clone (clona só `l.st`) e não reconstrói os 1.819 pedidos. Números idênticos (gate trava).
- **Abertura do Gestão: ~13 s → ~3,9 s (CPU)** (v789/10-842): o gargalo NÃO era baixar/parsear
  (331 ms), eram duas rotinas O(n²) que rodam a cada boot. Indexei as duas (mesmas regras, prova
  OLD×NEW item a item = diferença ZERO nos 2 cenários, inclusive reset):
  - `aplicarBaixaConciliada` ~7,0 s → 0,01 s (índice extrato por id + contas por chave).
  - `autoVincularPorValor` ~4,6 s → ~1,2 s (índices: formas por pedido, candidatos PayPal/Braavo por
    gateway+faixa de valor, recebimentos por pedido; só paga a trava cara nos pedidos com forma gw).
- **Tolerância do `autoVincularPorValor` baixada 0,50 → 0,05** (v790/10-843, 11/11): `const TOL_VINC = 0.05`
  (um ponto só, usado no some/filtro/buckets). Avaliação registrada: do universo completo (nped zerado), perde
  **só 1** (#39526 Natália PayPal, forma 279,91 × receb 279,71, dif 0,20 → vai pra mão) e **ganha 26** recebimentos
  de valor EXATO (dif 0,00/0,03) que a janela larga travava por ambiguidade (vários candidatos → desempate por
  nome falhava). NÃO desfaz vínculo existente (só adiciona). A trava de "pedido quitado" segue em 0,5 (outro fim).
- **PENDENTE (perf, p/ depois):**
  1. **~1,2 s restantes no `autoVincularPorValor`**: a trava de "pedido quitado" chama, por pedido
     PayPal/Braavo, o ajudante compartilhado `getRecebimentosDoPedido` (O(R) por pedido). Dá pra cortar
     com um índice de recebimentos por pedido, mas mexe num ajudante usado em muitos lugares, então
     fica pra uma próxima, com a mesma prova item a item.
  2. **"CR sem filtro" (ver todos os meses) ~1 s**: é o desenho de ~1.780 linhas; paginar se incomodar.
  3. **Abertura ~3,9 s**: se quiser baixar mais, o caminho é lazy-load (pintar a 1ª tela e puxar o resto
     em 2º plano). Risco médio; só se ela pedir.

## Publicado hoje (06/11/2026)
- **Painel financeiro em MANUTENÇÃO só-admin (financeiro.html)** , `FIN_MANUTENCAO = true`:
  não-admin vê só "Painel financeiro em manutenção"; admin vê tudo com faixa. **Para voltar:
  `FIN_MANUTENCAO = false` + publicar.** Placar não afetado. (Commit 89a2076.)
- **v781/10-834 (Gestão) + BUILD 2026-11-06.1 (Painel RK)** , bloco grande do CR/Caixa:
  - CR Liquidação = Clientes/Rendimentos/Resgates/Total; Vencimento = Valor dos pedidos/
    Recebido/A vencer/Atrasado. Status (quitado/parcial/atrasado) vem da **tela de
    Recebimentos** (soma de TODOS os recebimentos: gateway inclusive pendente, PIX, boleto,
    crédito de devolução), não da conciliação. Tolerância **0,05**. `difAceita='aceito'` some
    de TODAS as listas (atrasado, parcial, sobra, ajustes).
  - `atraso_real` gravado no flatCR (abate pago nas parcelas mais antigas); resgate vira
    **TRANSFERÊNCIA INTERNA** no Balancete (entra no SALDO, fora da receita); `flatConferencias`
    (sobras a resolver + ajustes de meses fechados).
  - Painel RK Fechamento em base **CAIXA**: Entrou no banco (vendas+resgates), Resultado do
    caixa (=variação do saldo), Resultado operacional (sem resgates), Recebido dos clientes
    (apoio), Saldo fim pelo caixa. A receber/atrasado por `atraso_real`.
  - Boletos a Emitir: pedido já pago não aparece. Exportar conciliado: resgate = transferência
    interna.
  - **Teste fixo out/26 no gate:** fat 251.152,02 · pedidos 211 · peças 2.854 · entrou no
    banco 281.998,02 · resgates 23.849,48 · pago 278.248,84 · saldo início 42.668,58 · saldo
    fim 46.417,76 (±0,02) · **atrasado 16.602,74** (#41041 é aceito, fora) · recebido clientes
    263.253,35. Sobras = banda de centavos (#40414/#41165/#41107/#40039/#40900); ajustes
    fechados = #39526/#40060/#40254/#40514/#40608. **20 testes verdes.**
  - Snapshot do gate = dados AO VIVO + flatCR/flatBalancete/flatConferencias **regerados** pelo
    próprio código (simula o Atualizar Power BI). Ao refazer: regerar o snapshot.
- **v782/10-835 (Gestão)** , CR visão Liquidação ganhou card **"Entrou no banco"** (caixa =
  créditos do Balancete do período, = Painel RK/Fechamento; out/26 = **281.998,02** nas 3 telas)
  + linha "Diferença competência × caixa 5.104,81 · ver detalhe" (motivo: venda paga no gateway
  com repasse pro banco depois; o detalhe mostra o motivo+nota, NÃO fecha pedido-a-pedido exato
  , a Elaine aprovou publicar assim). `_balanceteCR()` em cache.
- **v783/10-836 (Gestão) + BUILD 2026-11-09.1 (Painel RK) , 09/11**: relatório (flatCR/Painel
  RK/Fechamento) usa EXATAMENTE o status da tela de Recebimentos: (1) **tolerância 0,05** no
  flatCR , pedido quitado (falta ≤ 0,05) zera `atraso_real` (ex.: #40749 dif 0,04 some do em
  aberto); (2) **AMOSTRA** (operação amostra, loja "Envio de Planos") nunca é conta a receber
  (`_pedidoAmostra`): fica fora de atrasado/parcial/sobras; o recebido conta normal (ex.: #41127
  PIX 30 recebido, 269,90 amostra). **FIN_MANUTENCAO = false** (Painel liberado pro Diretor).
  "A receber em aberto" out/26 = **5.365,03** (AV103 3.527,50 + #40419 1.134,52 + #40276 703,01;
  #41327 0,80 aceita). **Vendas Out/26 Total geral = 256.153,16** (venda+troca; amostra de Envio
  de Planos 46.110,68 NÃO conta). Snapshot do gate = dados ao vivo 09/11.
- **09/11 Painel RK BUILD 2026-11-09.2/.3/.4** , correções do SALDO (fechado não pode mudar):
  (.2) Balancete: resgate volta pro Saldo final (fora da receita) , out 46.417,75 (era 22.568,27);
  (.3) **Fechamento Saldo fim = movimento do banco (= Balancete)** em todos os meses , a v781 tinha
  trocado pra "entrou − CP liquidado", que divergia em jun–set (CP≠extrato). Valores de volta:
  **jun 339.383,24 · jul 184.138,91 · ago 126.022,14 · set 42.668,58 · out 46.417,75**. `resultadoCaixa`
  = netMes (variação do saldo). (.4) Rodapé "Resultado por empresa": operacional −20.100,31 + resgates
  23.849,48 = variação do caixa +3.749,17. Teste fixo: Fechamento saldo = Balancete = esses 5 valores.
- **DIAGNÓSTICO DO TRAVAMENTO (só medido, nada mudado)** , dados 11,32 MB (pedidos 2,5 MB o maior).
  Tempos: **Atualizar Power BI `_syncPowerBI` ~25 s (congela a tela)**; **filtro no Contas a Receber ~6,5 s**
  (renderContas 4,3 s = `_crRowsAOA` 1,4 s + `_exportBalancete` 1,5 s + falta por pedido, a cada render ,
  parte veio das features v781–783, otimizável); Conciliação 3,5 s; Comissão 1,9 s; Banco 1,6 s; as outras
  <40 ms. **Proposta (maior→menor):** B) cachear `_crRowsAOA`/só-Liquidação no CR (risco BAIXO, 6,5 s→~1 s);
  C) não re-renderizar aba escondida (BAIXO); A) Power BI fora do navegador/Web Worker (ALTO); D) carregar só
  meses abertos (ALTO); E) dividir pedidos por mês (ALTO). Recomendado começar por B+C. **Aguardando a Elaine
  dizer "trava mais quando" e aprovar o que mexer. Nada pode mudar número de mês fechado nem teste fixo.**
- PENDENTE: **CHECKUP COMPLETO** (a Elaine vai pedir). Split exato da ponte 5.104,81 só se ela pedir. Ponte 263.253,35→
  258.148,54 (5.104,81) está só no card; split PayPal-a-PayPal se ela pedir. Itens antigos:
  vínculo extrato↔CP por _uid (tarifa 17/06), CR completo ago–nov, Conciliação A/B/C, junho
  sem empresa. **Lembrar: desligar FIN_MANUTENCAO quando ela mandar.**
- **Gestão v775/10-828** , filtro de mês voltou a filtrar (o `perf()` da v772 deixava as
  funções de render anônimas e `setDateFilterRender` caía no bucket vazio; fix = `perf`
  preserva o `.name`).
- **Painel de Vendas + Financeiro BUILD 2026-11-05.2** , `pecas-vendidas.js` (regra única
  de Peças vendidas / amostras / brindes, Out/26 = 2.854) + **selo visível "BUILD" no
  rodapé** dos dois painéis.
- **Gestão v776/10-829** , extrato: `dedupInserirExtrato` casa por banco+dia+valor+
  descrição (não pelo FITID, que o Bradesco troca a cada download) + **gate de testes
  automático** (`tests/`, Playwright, hook `pre-push` que BLOQUEIA o push se reprovar;
  dados reais em `tests/.data/snapshot.json`, gitignorado).
- **Gestão v777/10-830** , Contas a Receber: a mini-barra (setDfMes/setDfAno/setDfDia/
  limparDfMini) passou a limpar o De/Até preso.
- **Gestão v778/10-831** , CR: o botão "✕ limpar" (`limparFiltrosContas`) e o de Vendas
  (`limparFiltrosVendas`) agora limpam o De/Até; e **pedido sem formaPagamento** (nada
  desde ago/26) usa a **data do pedido** na visão Vencimento (antes `venc=null` sumia com
  filtro). Só afeta a visão Vencimento; Liquidação e o resto não mudam.
- **Gestão v779/10-832** , estorno de gateway (`estornoParaPagar`): `dataPag` passa a ser
  a **data do repasse conciliado** (`dataRepasseBanco`); sem repasse → "a liquidar". Só
  criações novas; não mexe em estorno existente.
- **Correção de dados** , 3 estornos PayPal de 30/10 (Camila Couto 260,91, Clayton Silva
  332,91, Ana Valeretto 332,91) → `dataPag` 03/11 (repasse TED PayPal 25.862,86 no
  Bradesco-Rokbox). **Backup: `privado.bkp_contasPagar_20261106`** (1887 itens). Confirmado:
  CP Out liquidado 279.175,57 → **278.248,84** (−926,73); Nov +926,73. flatCP re-exportado
  (export 12:10) já em 278.248,84.

## Gate de testes (tests/)
Roda no Chrome do sistema; `npm run gate`. Mock do Supabase (lê do snapshot, escrita
no-op). 12 testes verdes: peças 2.854 nas duas telas, soma por vendedor/segmento, fotos
jun–set, filtro de mês do Gestão, CR limpar De/Até + Out nas duas visões, **CR completude
(nenhum Venda/Troca some, Out=211)**, estorno liquida no repasse, extrato 2x não duplica,
Margem #41020=527,47, Conciliação. **Atualizar o snapshot = puxar as chaves do device
`rokbox_financeiro` (sem backups) para `tests/.data/snapshot.json`.**

## Lista 0→6 (status)
- **0) Power BI/recebido , DECOMPOSTO (dados congelados 06/11), aguardando ok p/ unificar.**
  CP Out = 278.248,84 ✅. **Recebido Out, instante congelado:** tela `vPagoLiq`
  (só pedidos) = **269.778,45**; export `_crRowsAOA`/flatCR = **287.102,83**
  (251 linhas). Gap export−tela = **17.324,38**, fecha EXATO por 3 motivos:
  - **+23.851,78 resgates/rendimentos de banco** (29 linhas avulsas, pedido vazio):
    RESG AUTOMATICO 15.435,98 + RESG/VENCTO CDB 8.413,50 (= 23.849,48, item 6) + 2,30
    de juros/rendimento de centavos. Estão no export (→ Power BI/Balancete), NÃO na tela.
    São transferência interna / receita financeira, não recebimento de cliente → devem
    SAIR da conta de recebíveis.
  - **−4.416,16 duplicata multi-linha** (tela conta o MESMO pagamento 1x por linha; o
    export deduplica por `_rowKeyEmit`): #40454 2.509,52, #40669 643,59, #40312 632,32,
    #40323 510,78, #40110 119,95. **Export certo, tela infla.**
  - **−2.111,24 #40352** (entrada PIX de 28/07 que a tela joga em outubro; o export, pelo
    `_entradaFixa`, data a entrada em julho e em out conta só o boleto 08/10 = 2.158,01).
    **Export certo, tela erra a data.**
  Conclusão: no grão de pedido o **export é a conta certa**; a tela `vPagoLiq` super-conta
  6.527,40 (4.416,16 duplicata + 2.111,24 entrada mal datada) e NÃO carrega os resgates.
  "Recebido dos clientes no mês" correto (Out) = export pedidos **263.251,05** (dedup +
  data certa, resgates fora). Unificar: tela passa a ler o cálculo do `_crRowsAOA` (menos
  resgates). Raiz: `vPagoLiq` (3668-3670) não tem dedup nem o pulo de repasse/entrada que
  o `_crRowsAOA` (5350+) tem.
- **1) Vínculo extrato↔CP por _uid , PENDENTE.** Hoje casa por `fornecedor|data|valor`
  (não é único): a tarifa de 17/06 (`_uid ums7lrj7i_69h84b`) está pegando um débito de
  04/11. Usar o `_uid` do CP no vínculo (débitoLinks). Junho não muda.
- **2) Painel RK "A receber" = status da tela de Recebimentos , PENDENTE.** Quitado (cliente
  pagou o cheio, qualquer meio) = recebido, nunca Atrasado (ex.: #40877 PayPal 30/10,
  #41020 PayPal 31/10). Atrasado = vencido e NÃO quitado. Troca paga com crédito de
  devolução = quitada (conferir #41041 Laura 899,65). "Recebido no mês" pela data que o
  dinheiro entrou no banco. Trocar rótulo "Recebido no mês (entrou no banco)" →
  **"Recebido dos clientes no mês"**. Mostrar Atrasado de out antes/depois, pedido a pedido.
- **3) CR completo (conferência) , FEITO (diagnóstico).** Sem filtro, 100% dos pedidos
  Venda/Troca aparecem no CR em ago–nov (faltam=0). Out/26 = **211 pedidos / 256.153,16**.
  Mismatches soma-linhas × valor: #408 (+125.858,95 = dois boletos avulsos Itaú/CORAVI
  grudados, venc 24/07 e 27/08, títulos separados) + pequenos (multa de boleto). Teste de
  completude no gate.
- **4) Conciliação A/B/C , PARTE A PRONTA (LOCAL, não publicada).** A) saldo inicial do dia
  = final do dia útil anterior CALCULADO (`saldoFinalDia` encadeado, deixa de ancorar no
  último gravado) + alerta neutro "difere R$ X desde DD/MM , falta lançamento no extrato
  ou saldo gravado velho". B) corrigir Bradesco-Rokbox 19/10 → 4.124,73 (final 6.853,99).
  C) selo "possível duplicado" + Excluir (lixeira com restaurar) + "Não é duplicado"; mês
  fechado não exclui. **Código da Parte A está em
  `<scratchpad>/index_both.html`** (reaplicar sobre o index atual, com teste
  `Bradesco-Rokbox 19/10 final=6.853,99`). Divergências de saldo já levantadas (dados ao
  vivo): Bradesco-Rokbox 19/10 gravado 14.278,16→calc 4.124,73; Bradesco-Rkbx −183 (tarifa
  Max Empresarial faltando no extrato do Rkbx); Itaú-Rokbox +47,67; Itaú-Rk saltos (saldo
  gravado velho em dias sem movimento). O calculado é a fonte certa.
- **5) Junho: 20 despesas sem empresa → "Rokbox" , PENDENTE.** Os 20 batem com a foto
  (cpFechado 2026-06) como "Rokbox" (só preencher empresa; nenhum outro campo). Junho
  continua 333 / R$ 398.706,00. Backup + lista antes de gravar. (Há também ~8 despesas com
  data de pagamento diferente da foto , só listar, não tocar.)
- **6) Resgates fora da receita , FEITO (diagnóstico).** RESG AUTOMATICO / RESG VENCTO CDB
  estão em `receitasAvulsas` como "RENDIMENTOS / APLICAÇÃO": **só em outubro, R$ 23.849,48**
  (3 lançamentos: 13.705,81 + 8.413,50 + 1.730,17); jun–set = 0; nov = 0. Entram em
  receitasAvulsas → flatCR (Painel RK/Power BI) → Balancete/DRE → card "Outras receitas".
  Resgate é **transferência interna**, não receita. Proposta: marcar como transf. interna
  (fora de receita/CR/flatCR/Balancete); manter rendimento de centavos (RENTAB) como
  receita financeira separada. PENDENTE: implementar.

## CR "uma conta só" (bloco que fecha o item 0) , FEITO LOCAL (v780/10-833), aguardando "pode publicar"
A **tela do CR agora lê o mesmo cálculo do `_crRowsAOA`** (a conta que vai pro Power BI):
- `vPagoLiq` dos cards deixou de ser o laço inline (que super-contava) e passa a somar as
  linhas "Pago" do `_crRowsAOA(false)` com pedido → **dedup, entrada na data certa, repasse
  não-conciliado fora**. Card "Pago" mostra **"Valor dos pedidos"** (vPago), **"Recebido
  bruto"** (Valor do pagamento) e **"Recebido dos clientes no mês"** (líquido no banco).
- **Item 6:** `_ehResgateReceita(r)` = `/\bresg/i` na descrição (RESG AUTOMATICO /
  RESG/VENCTO CDB). Resgate sai de `_receitasCRExport` (→ fora de flatCR/Power BI/Painel RK),
  de `avulsasVis` (card Outras receitas) e do `_exportBalancete` (crédito do extrato ligado a
  resgate não vira receita). Rendimento de centavos (RENTAB/REND/JUROS, sem "RESG") fica como
  receita financeira.
- As duas "Conferência Recebido/Pago × Banco" (`relatorioConferencia`,
  `conferenciaPeriodoHTML`) passaram a usar `_recebidoExportFiltrado(false)` (mesma conta
  dedup; inclui rendimento que cai no banco).
**Provado no gate (snapshot congelado 06/11), out/26:** tela "Recebido dos clientes" =
flatCR/Power BI = **263.251,05**; #40454=2.509,52, #40669=643,59, #40312=632,32,
#40110=119,95, #40352=2.158,01 (entrada PIX 2.111,23 fica em julho); resgate=0 no export e
na tela; rendimento 2,30 mantido; **resgates em jun–set = 0 → fotos inalteradas**. 13/13 verde.
FALTA: "pode publicar" (push dispara o gate). Export conciliado (banco) linha 4750 ainda
mostra resgate como "Outras receitas" (fora do escopo pedido; avisar se quiser alinhar).

## FILA — bug: editar pedido de compra recebido apaga conta PAGA
**Regra a garantir:** editar um pedido de compra já recebido (ex.: corrigir a data de
faturamento) **nunca** pode desfazer o pedido nem apagar conta a pagar PAGA.
**Diagnóstico (09/12, sem corrigir ainda):** os fluxos de pedido de compra reconstroem as
parcelas com `contasPagar = contasPagar.filter(c => c._compraPedidoId !== pedidoId)`
(index.html linhas ~17586, ~17657, ~17703). Só o ramo de "conferir recebimento" (17586)
recoloca as pagas (`pagasParc.forEach(p => contasPagar.push(p))`). O ramo de
**reparcelamento** (`receberPedidoCompra`, 17657) e o **`desfazerPedidoCompra`** (17703)
removem TODAS as contas do pedido, **incluindo as pagas**, e só repõem as novas em aberto
(ou nenhuma). Foi o que apagou a conta paga do #181 (238,00, _uid umwl2k16a_9uz5ggh6) ao
mexer na data de faturamento. **Correção futura:** todo ramo que filtra por `_compraPedidoId`
deve preservar e recolocar as parcelas pagas (como o 17586 faz), e `desfazerPedidoCompra`
não deve remover conta paga (cancelar, no máximo). Corrigido na mão o incidente #181/#204 em
09/12 (conta paga restaurada no #204, 2 parcelas de 119 canceladas).

## Decisões fixas (combinadas)
- Tolerância de arredondamento: **R$ 0,05** por lançamento.
- Drive automático: processa **só os novos** (sync só adiciona).
- Forma de pagamento: a do **Gestão** (manual / trocar forma / boleto / recebimento); a da
  Bling só complementa meses antigos, nunca obrigatória.
- **Boletos + Cobrança numa tela só** (combinado, ainda não feito).
- **Fechamentos separados** (combinado).
- Depois dos itens 0–3 conferidos: **REGRA ÚNICA do Contas a Receber + Drive automático**
  (prompt já combinado).

Ver também `docs/regras.md` (regras de negócio) e a memória da sessão.

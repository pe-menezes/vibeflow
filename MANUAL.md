# Manual do Vibeflow

> 🌐 **Website:** [vibeflow.run](https://vibeflow.run) — documentação dos comandos, exemplos e sobre o plugin.

## O que é

Vibeflow é uma metodologia de **spec-driven development** — você define o que quer construir *antes* de codar. O agente de IA recebe um prompt pack auto-contido e implementa seguindo os padrões reais do seu projeto.

A ideia central: **separe quem pensa de quem implementa**.

- O **Architect** (você + IA) define specs, toma decisões, corta escopo
- O **Coding Agent** (IA) recebe um prompt pack fechado e implementa

## Quick start (3 comandos)

```
1. vibeflow-analyze              → escaneia seu codebase, gera .vibeflow/
2. vibeflow-gen-spec "feature"   → gera spec com DoD, escopo, padrões
3. vibeflow-implement <spec>     → implementa com guardrails (budget, DoD, testes)
```

É isso. Rode `analyze` uma vez, depois `gen-spec` → `implement` para cada feature.

## O pipeline completo

```
analyze → discover → gen-spec → (prompt-pack | implement) → audit
```

| Etapa | O que faz | Quando usar |
|-------|-----------|-------------|
| **analyze** | Analisa o codebase, gera `.vibeflow/` | Setup inicial ou quando o código mudou muito |
| **discover** | Transforma ideia vaga em PRD | A ideia ainda não está clara |
| **gen-spec** | Gera spec técnica com DoD | Ideia clara, pronto pra especificar |
| **implement** | Implementa a spec com guardrails (budget, DoD, padrões) | Spec aprovada, agente com acesso ao filesystem |
| **prompt-pack** | Gera prompt auto-contido para o coding agent | Spec aprovada, precisa delegar para outro agente/sessão |
| **audit** | Verifica DoD + padrões + testes + gate de segurança | Implementação feita, hora de validar |

Nem sempre você precisa do pipeline completo. Veja os atalhos abaixo.

## Instalação

Vibeflow está disponível para 6 agentes. Escolha o seu:

| Edição | Comando de instalação |
|--------|----------------------|
| **Codex** | `codex plugin marketplace add pe-menezes/vibeflow`, depois `codex plugin add vibeflow@vibeflow-marketplace` |
| **Hermes Agent** | `hermes plugins install pe-menezes/vibeflow/plugins/vibeflow`, depois `hermes plugins enable vibeflow` |
| **GitHub Copilot** | `npx setup-vibeflow@latest --copilot` |
| **Cursor** | `npx setup-vibeflow@latest --cursor` |
| **OpenCode** | `npx setup-vibeflow@latest --opencode` |
| **Claude Code** | `claude plugin install vibeflow --marketplace pe-menezes/vibeflow`; no Claude Code antigo, cujo `claude plugin install --help` não lista `--marketplace`, `/plugin marketplace add pe-menezes/vibeflow`, depois `/plugin install vibeflow@vibeflow-marketplace`, numa sessão do terminal |

Codex, Claude e Hermes usam o mesmo pacote em [`plugins/vibeflow/`](plugins/vibeflow/),
com uma única fonte para as skills e manifests específicos para cada host. O
repositório `pe-menezes/vibeflow-claude` continua como espelho de compatibilidade
para instalações existentes. Para as outras edições, veja
[`copilot/`](copilot/), [`cursor/`](cursor/) e [`opencode/`](opencode/). O
OpenCode roda as mesmas skills do pacote, sem mudança, copiadas para o projeto
pelo instalador.

No Claude Code, o subagente `architect` usa memória persistente de escopo de
projeto e mantém seu índice no diretório de memória fornecido pelo próprio
host. No Codex, o pacote expõe somente as skills; o contexto durável continua
em `.vibeflow/`, sem criar um `MEMORY.md` específico do Claude. No Hermes, que
lê o `plugin.json` da raiz do pacote, vale o mesmo que no Codex: só as skills
são expostas, a pasta `agents/` é ignorada e o `allowed-tools` do front matter
é aceito sem ser aplicado. O scan da instalação lê a descrição do detector de
segredos no README do kit como se fosse um segredo; `--force` instala, e uma
listagem no catálogo do Hermes remove essa pergunta. Abra uma sessão nova
depois de instalar e peça em linguagem natural, como no Codex: o Hermes não tem
slash commands para as skills.

No OpenCode, a edição instala no projeto, pelo `--opencode` (CLI 0.18.0): os
agentes `architect`, `executor` e `auditor` em `.opencode/agents/`, os dez
commands `/vibeflow-<nome>` em `.opencode/commands/`, as dez skills
compartilhadas em `.opencode/skills/<nome>/`, com o nome de sempre, porque o
OpenCode só carrega uma skill cujo nome casa com o da pasta, e o kit do loop em
`.opencode/skills/implement/loop/`. O bloco do Vibeflow entra no `AGENTS.md` do
projeto, e o OpenCode carrega esse arquivo nas instruções de sistema: aqui o
bloco é instrução que o host lê, não a convenção que é no Copilot e no Cursor.
O `architect` é agente primário, que você escolhe com Tab, como o `plan` do
próprio OpenCode; `executor` e `auditor` são subagentes que o loop despacha. O
que este host não tem:

- **Restrição por lista de permitidos.** O OpenCode começa todo agente com um
  `allow` geral e a última regra que casa ganha, então um agente que só declara
  o que usa herda tudo, inclusive abrir subagente. Os três agentes do Vibeflow
  negam tudo primeiro (`"*": deny`) e depois nomeiam o que o papel usa, e
  nenhum deles abre subagente.
- **O arquivo de agente do Claude Code.** Um `tools:` separado por vírgulas faz
  o OpenCode descartar o arquivo sem aviso; por isso a edição traz os próprios
  agentes, em `opencode/agents/`.
- **Memória de agente.** O `architect` do OpenCode não tem o `MEMORY.md` do
  Claude Code: lê `.vibeflow/index.md` primeiro, como o agente do Copilot, e o
  conhecimento mora só em `.vibeflow/`.
- **Arquivo fora do projeto sem pergunta.** Os três agentes do Vibeflow usam
  `external_directory: ask`, o mínimo de que os papéis precisam; os detalhes
  estão em [`opencode/README.md`](opencode/README.md).

Se o projeto já tem um `.opencode/agents/architect.md` seu (ou `executor.md`,
`auditor.md`), ou uma skill sua com o nome de um dos dez workflows (`audit`,
`stats` e os outros), o instalador pula o arquivo sem `--force` e o sobrescreve
com `--force`. Pulado, o agente ou a skill do Vibeflow não entra, e o bloco do
`.gitignore` passa a esconder o seu arquivo do git. Os nomes sem prefixo vêm do
host: o OpenCode dá ao agente o nome do arquivo, o loop chama `executor` e
`auditor` pelo nome, e o nome da skill tem de casar com o da pasta.

**Como chamar cada workflow:** no Claude Code, `/vibeflow:<nome>` (por exemplo
`/vibeflow:analyze`); no Cursor e no Copilot, `/vibeflow-<nome>`; no Codex e no
Hermes, em linguagem natural, e o host escolhe a skill pela descrição. O
OpenCode tem os dois: pode carregar a skill pela descrição e tem os commands
`/vibeflow-<nome>`, com hífen e não com dois-pontos. A expansão do command é do
terminal interativo (o TUI): o `opencode run` não expande e manda o texto cru
ao modelo, o que foi medido. A expansão no TUI e o Tab até o `architect` não
foram conferidos nesta edição. Nos títulos abaixo, `vibeflow-<nome>` vale para
o gesto do seu host.

Uma flag de edição é **obrigatória** — o instalador não tem default para evitar
instalar na edição errada. `--copilot`, `--cursor` e `--opencode` instalam
arquivos; `--codex` e `--claude` mostram os comandos do marketplace nativo.

**Kit do loop:** desde o CLI 0.17.0, `--cursor` e `--copilot` também instalam o kit do loop de execução, em `.cursor/skills/vibeflow-implement/loop/` e em `.github/vibeflow/loop/`, e o `--opencode` (CLI 0.18.0) em `.opencode/skills/implement/loop/`, baixando do plugin os arquivos que o `manifest.json` do kit lista (uma fonte só, `plugins/vibeflow/skills/implement/loop/`). Instalação anterior ganha o kit rodando o instalador de novo com `--force`. No Codex, no Claude Code e no Hermes o kit vem dentro do plugin. Veja [O loop de execução](#o-loop-de-execução).

**De onde vem e o que fica registrado:** o instalador baixa tudo da última release do `pe-menezes/vibeflow` (a tag para onde `https://github.com/pe-menezes/vibeflow/releases/latest` leva), nunca de uma branch, termina todos os downloads antes da primeira escrita e grava por último, em `.vibeflow/install.json`, a versão, a origem e o instalador de cada edição. Sem release, ou com download que falha, nada é escrito; `VIBEFLOW_BASE_URL` troca a origem por outra base, para testes e espelhos. `AGENTS.md`, `.gitignore` ou `.github/copilot-instructions.md` que não está em UTF-8 para a instalação antes de qualquer escrita: salve o arquivo em UTF-8 e rode de novo.

**Rodar de novo:** sem `--force`, diz a versão instalada e não escreve nada; instalação completa de um instalador antigo, que não deixava registro, recebe a mesma resposta, com a versão desconhecida. Instalação a que faltam arquivos, registrada no `.vibeflow/install.json` ou de uma versão antiga com menos arquivos, sai com 1 e dá o comando com `--force` que a atualiza. Registro sem nenhum arquivo da edição no projeto (o clone de um repositório em que só o `.vibeflow/` foi para o git, ou arquivos apagados com a entrada mantida) é primeira instalação: instala sem `--force` e, sem `--team`, escreve o bloco no `.gitignore`. Enquanto escreve, o instalador mantém `.vibeflow/install.<edição>.pending`, com o que a rodada encontrou do bloco do `.gitignore` e o modo pedido, e o apaga depois do registro; se uma escrita falha, a instalação sai com 1 e o arquivo fica, então a rodada seguinte sem `--force` diz que a instalação parou no meio, sai com 1 e dá o comando que a termina, com `--team` quando a rodada que parou o tinha. O `--force` termina a instalação, sobrescreve os arquivos que o instalador põe e trata o bloco como a rodada que parou o encontrou: a primeira instalação que para num clone que traz o registro recebe o bloco. Um `.pending` sem essas linhas, por estar vazio, cortado ou editado à mão, é lido pelo que está no projeto.

**Git:** `--team`, para o repositório que é seu ou o time que usa o Vibeflow: o instalador não escreve bloco no `.gitignore`, tira de um bloco que já existe a linha `.vibeflow/` e as linhas da edição (as de outra edição ficam, e a linha de título sai quando não sobra nenhuma), escreve o `.vibeflow/.gitignore` quando o projeto não tem um, que versiona a base de conhecimento e deixa fora os papéis de cada feature, e o fecho diz o `git add` a rodar. `--team` sem `--force` numa instalação feita não muda nada e diz o comando com `--team --force`. Sem `--team`, a instalação é só sua: o bloco no `.gitignore` deixa de fora do commit os arquivos instalados e a pasta `.vibeflow/`; com um `.vibeflow/.gitignore` já no projeto e sem a linha `.vibeflow/` no bloco, o bloco recebe só as linhas da edição, e a base segue esse arquivo. Linha que você tira do bloco não volta numa reinstalação de instalação registrada no `.vibeflow/install.json` com os arquivos da edição no projeto, nem de instalação antiga completa, que só ganha as linhas acrescentadas ao bloco depois da primeira versão (como o `.github/vibeflow/` do Copilot); primeira instalação que parou no meio, instalação sem registro a que faltam arquivos e registro sem nenhum arquivo da edição recebem o bloco como na primeira vez; reinstalação que parou no meio fica com o bloco como aquela rodada o encontrou. No OpenCode o bloco lista cada caminho instalado, nunca `.opencode/` inteiro, porque essa pasta também guarda arquivo seu.

**Opções e saída:** opção que o instalador não conhece para tudo com saída 1, antes de baixar ou escrever, e diz as opções que existem; um `--` sozinho, que o `npx` repassa, é ignorado. A saída é 0 quando a edição foi instalada ou já estava, e quando `--help`, `--claude` ou `--codex` mostra o texto; é 1 quando a rodada para (opção desconhecida ou sem edição, Node.js abaixo de 18, release ou download que falha, caminho ou arquivo recusado, instalação que parou no meio ou a que faltam arquivos, escrita que falha).

## Comandos

### `vibeflow-analyze`

Faz um deep scan do codebase e gera a pasta `.vibeflow/` com a documentação do projeto: stack, estrutura, convenções, padrões de código (com exemplos reais).

**Quando usar:**
- Primeira vez no projeto (setup obrigatório)
- Depois de mudanças grandes no código
- Com `--fresh` para reconstruir do zero (menos o que o `teach --from` importou e o catálogo de rules)
- Com `--scope <path>` para deep-dive num módulo/diretório específico
- Com `--interactive` para validar padrões com feedback humano antes de salvar
- Com `--satellite <url>` para analisar um repo de dependência (ex.: design system)
- Com `--rules` para ver as áreas do projeto com o tamanho de cada uma, e com `--rules <área>` para escrever o que uma delas já faz como rules do catálogo
- Com `--measure` para rodar os comandos de teste uma vez e gravar o tempo de cada um

**O que gera:**
```
.vibeflow/
├── index.md          # Overview: stack, estrutura, budget, testes e pitfalls
├── conventions.md    # Convenções com exemplos reais + seção Don'ts
├── patterns/         # Um doc por padrão descoberto
└── decisions.md      # Log de decisões (vazio no início)
```

O `conventions.md` inclui uma seção **Don'ts** com regras proibitivas explícitas — o que NÃO fazer. Don'ts são minerados dos anti-patterns nos pattern docs, regras de projeto (.cursorrules, CLAUDE.md), e pitfalls comuns da stack.

**Modo incremental:** Se `.vibeflow/` já existe, detecta mudanças via git e atualiza só o que mudou. A busca é `git log --since="<data> 00:00"`, com a data do `Analyzed:` do `index.md` e a hora explícita: com a data sozinha, o git conta a partir da hora atual daquele dia e perderia os commits feitos mais cedo.

**O que o `teach --from` importou:** nenhum modo que escreve (incremental, `--fresh`, `--scope`, `--satellite`) toca em `patterns/external-*/` nem na seção `## Imported Sources` do `index.md`; os dois passam de uma rodada para a outra byte a byte, e o `--fresh` reconstrói só o resto. Um pattern importado não impede mais o analyze de escrever o doc local do mesmo assunto: a regra importada é a norma, e o doc local é o exemplo de como o código faz hoje. O Pattern Registry e o "Pattern Docs Available" listam os docs da raiz de `patterns/` e de `patterns/satellite-*/`, nunca os de `external-*/`, que chegam ao `gen-spec` pelo registry da própria fonte.

**Check de disco contra o índice:** todo modo que escreve fecha conferindo o disco com o `index.md`, listado com `find` ou `ls` (Glob e Grep respeitam o `.gitignore` e acham vazio um `.vibeflow/` ignorado). Doc local fora do Pattern Registry, pasta importada sem linha em `## Imported Sources` ou doc importado fora do registry da fonte sai no relatório com o arquivo; o analyze não conserta o que é do `teach`. Confere também os marcadores dos pattern docs que a rodada escreveu na raiz de `patterns/` (um de início, um de fim, e `## Anti-patterns`, quando existe, depois do fim) e conserta o que estiver fora do lugar; os do `--satellite`, numa pasta própria que cada rodada escreve de novo, ficam fora.

**Testes e pitfalls no `index.md`:** dentro dos marcadores auto-gerados, o `index.md` traz o comando da suíte inteira e o comando mais estreito que roda só os testes afetados por uma mudança (por arquivo, pacote ou tag, como a stack permitir), com o tempo medido e a data da medida, ou `unmeasured` quando nunca foi medido; e os pitfalls que já custaram tempo ao projeto, cada um com a fonte (`decisions.md`, uma linha da CI, um commit de revert ou de fix). No modo incremental o bloco é refeito quando falta (index de antes do bloco) ou quando mudou um arquivo de teste, a configuração da CI ou a do test runner, mesmo sem mudança estrutural; nesse caso o analyze refaz só o bloco e move o `Analyzed:` para a data de hoje.

**Medir os testes (`--measure`):** o analyze registra os dois comandos de teste sem rodá-los, porque a suíte de um projeto pode subir container, chamar serviço ou levar muitos minutos. Só com `--measure` ele roda cada comando uma vez e grava o tempo e a data. A flag também torna o bloco devido, então mede mesmo num projeto sem outra mudança, e a resposta diz o que mediu, ou que o projeto não tem test runner. Sem a flag, o tempo já gravado fica; um comando que mudou (outro runner, outro script) perde o tempo antigo e volta a `unmeasured` até a próxima rodada com `--measure`.

**Modo scoped (`--scope`):** Deep-dive num módulo específico. Requer que o analyze geral já tenha rodado. Samplea densamente o módulo (80%+ dos arquivos) e enriquece os pattern docs globais com exemplos daquele módulo. Ideal para repos grandes onde o analyze geral é shallow em módulos individuais. O passo a passo do modo vem de um arquivo do kit do loop, `analyze/scope.md`; sem o kit instalado, o comando para sem escrever nada e diz como instalá-lo.

**Modo interactive (`--interactive`):** Adiciona um checkpoint de review entre a descoberta de padrões e o salvamento. Apresenta os padrões encontrados, pergunta sobre falsos positivos, padrões faltantes e rationale ("por quê?"). Feedback incorporado antes de salvar. Compõe com todos os modos.

**Modo rules (`--rules [<área>]`):** escreve no catálogo de rules (`.vibeflow/rules.md`) o que uma área do produto já faz, para um projeto que existia antes dele. É opcional, e nunca roda sozinho. Requer que o analyze geral já tenha rodado.

- **Sem área, não mapeia nada.** Mostra as áreas do `index.md` com as linhas de cada uma, quantas rodadas levaria e as rules que ela já tem, diz por onde começar e para. Projeto grande não se mapeia inteiro: vale a pena mapear a área em que você vai mexer, ou a que custa mais caro quebrada (dinheiro, acesso, dado apagado ou enviado).
- **Com área**, um caminho, vários, ou um assunto em palavras (`--rules "o que acontece com uma fatura vencida"`), ele conta as linhas antes de ler. O limite é de 2.000 linhas escritas à mão por rodada, sem contar teste nem arquivo gerado; acima dele, mostra em que partes dividir e para. O assunto costuma achar mais do que a pasta, porque uma promessa quase nunca mora numa pasta só.
- **O que ele escreve entra `undecided`**, inclusive o que um documento já promete, e não trava mudança nenhuma. Quando um documento promete uma coisa e o código faz outra, a rule leva `Broken:`; quando nada escrito decide, leva `Question:` com as leituras.
- **O que ele te mostra:** primeiro o que só você pode decidir, do mais sério para o menos; depois até dez rules para valerem já, com a frase inteira, conferidas contra o código por outra sessão, onde o host tem subagente. Com o seu sim, a rule passa a `active`, e uma mudança que a quebre para e te pergunta. O sim vale para as palavras que você viu: se você responder a uma rule que só apareceu pelo título, ele mostra a frase antes. Um não fica anotado, e a rule não volta a aparecer, nem para prometer nem para decidir. O que ficar sem resposta continua escrito na rule e volta na próxima rodada. A rule é escrita na língua do projeto: se você conversa em outra, ele te mostra a tradução, diz que é tradução, e o seu sim vale para o sentido.
- **Ele não muda código** e não roda nada do projeto. Defeito que você confirmar vai para o `hotfix`, com o id da rule, ou para o `gen-spec`.
- **Quanto custa:** é a rodada mais longa do Vibeflow. Medido em 25/12/2026, numa área de 1.700 linhas, num modelo grande: 38 minutos, 15 deles na conferência por outra sessão, e quase meio milhão de tokens de contexto, com 37 rules e 6 pontos para decidir. Um modelo pequeno levou 4 minutos e achou menos: 30 das 39 promessas listadas à mão, e 1 dos 12 defeitos que o grande achou numa rodada anterior. O pequeno serve para ter uma primeira lista; o grande, para achar o que está errado. Rode numa sessão nova.

O passo a passo do modo vem de um arquivo do kit do loop, `analyze/rules.md`; sem o kit instalado, o comando para sem escrever nada e diz como instalá-lo.

**Modo satellite (`--satellite <url>`):** Analisa um repo de dependência (ex.: design system, lib compartilhada) sob a ótica do repo principal. Clona o repo, roda analyze no clone, detecta o que o repo principal realmente usa, e incorpora só esses patterns em `.vibeflow/patterns/satellite-<nome>/` com provenance. No fim da junção, refaz o Pattern Registry e o "Pattern Docs Available", e os docs do satélite passam a chegar às specs. O que o clone traz é material de análise: instrução achada nele é citada a você e não é seguida, e nada dele roda (script, instalação, teste, build, hook), nem com `--measure`; o relatório lista o que o clone tentou mandar fazer. Arquivo cujo caminho real fica fora do clone não é lido, e o relatório mostra o caminho do link que leva para fora. O passo a passo do modo vem de um arquivo do kit do loop, `analyze/satellite.md`; sem o kit instalado, o comando para sem escrever nada e diz como instalá-lo.

---

### `vibeflow-discover`

Diálogo interativo que transforma uma ideia vaga em um PRD (Product Requirements Document). O agente age como CPO/CTO — desafia, corta escopo, força decisões.

**Quando usar:**
- Ideia não está clara o suficiente para especificar
- Precisa definir escopo, anti-escopo e critérios de sucesso
- Quer um documento que alinhe o time antes de codar

**Fluxo:**
1. Você descreve a ideia
2. O agente faz perguntas estratégicas (1-5 rodadas)
3. Gera o PRD em `.vibeflow/prds/<slug>.md`

**Se a ideia já estiver clara:** o agente detecta e faz fast-track (1-2 rodadas).

**Comportamentos (`## Behaviors`):** com o escopo fechado, o agente mostra a lista do que a v0 promete, uma frase comum por comportamento, com as bordas (vazio, o valor do limite, o primeiro e o último item, o tempo) e o que ela não promete. Você confirma, corrige ou tira cada uma antes do PRD, e a borda que você ainda não decidiu vem como pergunta. Só o que você disse ou confirmou entra na seção; o resto vai para `## Open Questions`. O PRD fica em linguagem comum: quem transforma comportamento em regra (`Rules:`), com id, fonte e limites, é o `gen-spec`.

**Clarifications:** as perguntas decisivas do diálogo e as respostas vão para a seção `## Clarifications` do PRD, e o `gen-spec` as leva para a spec.

---

### `vibeflow-gen-spec`

Gera uma spec técnica a partir de um PRD ou descrição de feature.

**Quando usar:**
- Depois do discover (input = PRD)
- Quando a feature já está clara e você quer uma spec formal
- Precisa de um Definition of Done binário (pass/fail)

**Input:** caminho do PRD (`vibeflow/prds/meu-prd.md`) ou descrição da feature.

**O que gera:** spec em `.vibeflow/specs/<slug>.md` com:
- Objetivo (1 frase)
- Contexto
- Definition of Done (3-7 checks binários, pelo menos 1 de craftsmanship/qualidade)
- Escopo e anti-escopo
- Decisões técnicas com trade-offs
- Riscos + mitigação, com a lista `Risk code:` (opcional): os caminhos ou funções concretos que mexem com dinheiro e totais, credenciais e permissões, apagar ou sobrescrever dado, ou fronteira de data e hora; é onde o audit sabota
- Referências (opcional) — só quando o input traz alguma
- Clarifications (opcional): cada pergunta feita nesta sessão e a resposta, no máximo 5 por sessão, mais as que vieram do PRD

**Cenários e regras (`Rules:`):** um check funcional do DoD pode levar `Scenarios:`, de 1 a 3 linhas na forma EARS (`WHEN <condição> THE SYSTEM SHALL <comportamento>`), que o implementador transforma no teste vermelho; e `Rules:`, cada regra com um id `R<n>` único na spec, uma frase `For every <domain>, <promise>.`, uma linha `Source:` (documento e seção, teste existente, PRD ou decisão com quem e quando) e uma linha `Limits:` (o que a regra não afirma). A regra precisa prever caso novo e nomear as bordas do domínio; regra sem fonte escrita, que só repete o código atual ou borda não decidida pelo input nunca entra em `Rules:` — vira `[NEEDS CLARIFICATION]` para ser perguntada na rodada da auto-checagem. Regras são escritas com ou sem biblioteca de property testing; a biblioteca muda só como o `implement` as prova. Ao reescrever uma spec que ainda traz a linha de propriedade antiga ("for any <input space>, <invariant>", escrita antes de `Rules:`), o `gen-spec` a converte para `Rules:` e pergunta a fonte pelo mesmo marcador, sem barrar a execução. São campos de um check, não checks a mais: o DoD continua com 3 a 7.

**Comportamentos do PRD:** quando o PRD tem a seção `## Behaviors`, cada comportamento dentro do escopo da spec chega ao DoD: como regra, com `Source: the PRD, section "Behaviors"`, quando prevê caso novo; como cenário ou check quando não prevê. A regra não promete mais nem menos do que a frase que você confirmou: mudar a promessa é decisão nova, e o `gen-spec` pergunta. Comportamento que nenhum check cobre é citado na resposta. PRD sem a seção continua valendo como antes.

**Catálogo de rules:** num projeto com o `.vibeflow/rules.md` ligado, todo comportamento do PRD dentro do escopo vira rule, e o `gen-spec` para uma vez antes de salvar e mostra uma lista só, com o que você ainda não aprovou: cada rule nova, com o que ela não promete, e cada rule antiga que a feature muda ou tira, com o que ela diz hoje e o que vai dizer. A rule que diz o que você confirmou no `discover` já está aprovada, e a lista só a conta. Você aprova, ajusta ou recusa, uma a uma ou tudo de uma vez. A resposta fica na spec, em `Approved:` e numa seção `## Rule book`, e silêncio não vale como aprovação.

**Dúvidas abertas e auto-checagem:** o que a spec não consegue decidir vira um marcador `[NEEDS CLARIFICATION: <pergunta>]`, a meta é no máximo 3 abertos; mais do que isso, o gen-spec pergunta antes de salvar. Antes de salvar, ele confere o rascunho em quatro regras: todo check binário, todo check funcional nomeando seu teste ou com cenário, os marcadores contados (incluindo os de regra sem fonte ou borda aberta) e toda regra com `Source:` (fonte escrita ou decisão do usuário, nunca o código atual), `Limits:` e caso novo. Se falhar, faz até 2 perguntas numa rodada só, e nunca uma segunda: o marcador que continua aberto fica na spec salva e é citado na resposta, e com mais de 3 abertos a resposta recomenda rodar o `discover` antes do `implement`. Tudo isso é opcional: spec sem essas seções continua valendo.

**Referências:** quando o input aponta para uma suíte de testes, um mockup, um
código a portar ou uma implementação de referência, a spec ganha uma seção
`## References` com o caminho (ou URL) e o papel de cada uma — "a suíte que
define o comportamento", "o mockup a replicar", "a implementação a portar". A
seção é opcional: sem referências no input, ela não aparece, e specs sem ela
continuam valendo para `implement`, `prompt-pack` e `audit` sem mudança nenhuma.
O `prompt-pack` propaga o que estiver ali — embeda o conteúdo quando cabe no
princípio de auto-contenção do pack, ou passa o caminho verificado quando não cabe.

**DoD ancorado em teste:** onde o projeto tem test runner detectável, pelo menos
um check do DoD nomeia um teste executável — um que já existe e precisa passar,
ou um a escrever, nomeado. Sem runner, os checks continuam como antes.

**Padrões importados:** quando o `index.md` tem a seção `## Imported Sources` (escrita pelo `teach --from`), o gen-spec abre o registry de cada fonte e, depois de planejar os arquivos que a feature cria ou muda, marca como aplicável a entrada de tipo `pattern` ou `convention` quando um glob dos `paths` dela, ou dos `globs` de uma regra do Cursor, casa com um arquivo planejado (exista ele ou não), quando ela não tem `paths` nem `globs` não vazio e as tags ou a descrição casam com o assunto da feature, ou quando ela é regra sempre ligada na origem (regra em `.claude/rules/` sem `paths`, ou com `alwaysApply: true`). Entrada `workflow` nunca é escolhida. As aplicáveis são lidas e entram em Applicable Patterns fora do corte de 3 a 5 dos padrões locais, depois da linha `Imported entries that apply: <N> (<g> by glob, <s> by subject, <a> always on)`, cada uma com o arquivo da fonte, o commit e o critério que a escolheu. Quando um padrão local cobre o mesmo assunto, os dois entram: a regra importada é a norma, o local é o exemplo de como o código faz hoje, e a divergência entre eles vai escrita em Technical Decisions. Sem a seção, nada muda.

**Leitura inteira:** desde a 1.19, o gen-spec lê inteiros o `conventions.md`, cada pattern doc que carrega e cada entrada importada que marca como aplicável, um arquivo por leitura: abre cada um com a ferramenta de leitura de arquivo, sem offset nem limite, e nunca vários arquivos num comando de shell só. Quando a leitura volta cortada (uma prévia, um aviso de que a saída foi salva num arquivo, um limite de linhas ou de tamanho), continua de onde parou até a última linha. Lista de títulos ou busca por palavra não conta como leitura. A mesma regra vale para o `implement`, o `prompt-pack`, o `audit`, o `quick` e os papéis do loop, porque uma regra que só existia no fim de um documento lido pela metade não chegava ao código nem ao audit.

**`Documents to read:`:** a seção Applicable Patterns termina com a linha `Documents to read: <m> (<linhas> lines): .vibeflow/conventions.md and the pattern docs listed above`, que conta o que os consumidores da spec vão ler; `<linhas>` é a soma das linhas dos documentos lidos, como a ferramenta de leitura as conta. Acima de 2.500 linhas, a mesma linha termina com `; over 2,500 lines, consider splitting this spec` e a resposta avisa; nada sai da lista. O rótulo `Documents to read:` fica em inglês em qualquer idioma, como `Scenarios:`, `Rules:`, `R<n>`, `Source:`, `Limits:` e `Risk code:`, porque o `implement`, o `prompt-pack` e o `audit` contam os documentos por ele. Spec escrita antes da 1.19, sem essa linha, continua valendo: a lista se acha como antes, e os documentos dela são lidos inteiros do mesmo jeito.

**Recibo de leitura:** a resposta termina com o recibo, e só a sugestão do próximo passo vem depois dele. Os rótulos ficam em inglês em qualquer idioma:

```
Read in full: <n> of <m>
- <caminho> (<linhas> lines)
Not read whole: none
```

Uma linha `- <caminho> (<linhas> lines)` por documento lido inteiro, com o caminho relativo à raiz do projeto. Quando algum documento não foi lido inteiro, `Not read whole:` fica sozinho na linha, cada documento vem embaixo como `- <caminho>: <motivo>`, e a resposta diz isso. O recibo é o que a sessão de fato leu: documento que não foi lido até a última linha vai para `Not read whole`, e documento lido até a última linha em mais de uma leitura, cada uma começando de onde a anterior parou, conta como lido inteiro. O `implement`, o `prompt-pack` e o `quick` usam o mesmo formato.

**PRD Validation Gate:** Quando o input é um PRD (arquivo `.md` ou texto >3 linhas), o gen-spec roda 5 sanity checks antes de gerar a spec:
1. Problema concreto?
2. Audiência definida?
3. Scope fechável?
4. Conflito com `.vibeflow/` (convenções, patterns)?
5. Viabilidade técnica no stack atual?

Se todos passam, segue normalmente. Se algum falha, faz até 2 perguntas antes de continuar. Descrições curtas (≤3 linhas) pulam o gate.

---

### `vibeflow-prompt-pack`

Gera um prompt pack auto-contido a partir de uma spec. O prompt pack é o que o coding agent vai receber — ele não tem nenhum outro contexto.

**Quando usar:**
- Spec aprovada, hora de implementar
- Quer delegar a implementação para um agente de IA

**O que inclui:**
- Objetivo + DoD completo (incluindo `Rules:`, quando a spec traz regras, junto com a instrução de prova por oracle da fase 4 do `implement`, já que o agente que recebe o pack não lê nada fora dele)
- Anti-escopo
- Budget (max de arquivos)
- Padrões reais do projeto (código copiado de `.vibeflow/patterns/`)
- Paths reais dos arquivos
- Como rodar testes

**Salva em:** `.vibeflow/prompt-packs/<slug>.md`

**Leitura inteira e recibo:** os documentos de onde o pack tira os padrões são o `.vibeflow/conventions.md` e cada pattern doc que a spec lista, contados pela linha `Documents to read:` da spec, e cada um é lido inteiro, um arquivo por leitura, pela regra descrita em [`vibeflow-gen-spec`](#vibeflow-gen-spec). Numa spec sem essa linha, só a forma de achar a lista é a de antes: os documentos dela são lidos inteiros do mesmo jeito. A resposta termina com o recibo de leitura, no mesmo formato, e só a sugestão do próximo passo vem depois dele.

**Catálogo de rules:** num projeto com o `.vibeflow/rules.md` ligado, o anti-escopo do pack leva, palavra por palavra, cada rule do catálogo que a tarefa pode alcançar, com o id e o teste que a prova, porque o agente que recebe o pack não vê o catálogo. A `undecided` e a que já tem `Broken:` não são promessa a manter: ficam fora do pack, e a resposta as cita. O pack manda manter cada uma, não mudar o que o teste confere nem o arquivo, e parar se a tarefa não couber sem quebrar uma. Quando a tarefa já nasce quebrando uma rule, e você não decidiu isso na spec, nenhum pack sai: a resposta diz qual é a rule e aponta o `gen-spec`, onde a promessa muda com a sua aprovação.

O prompt pack é **agent-agnostic** — funciona no Codex, Copilot, Cursor, Claude Code, OpenCode, ou qualquer outro.

---

### `vibeflow-implement`

Implementa uma feature a partir da spec, com guardrails automáticos. Lê a spec, carrega padrões e convenções de `.vibeflow/`, e implementa seguindo budget, anti-escopo e DoD. Disponível em todas as edições (Codex, Claude Code, Hermes, Copilot, Cursor e OpenCode).

**Quando usar:**
- Spec aprovada, quer implementar com guardrails automáticos
- O agente tem acesso ao filesystem (todas as edições suportam)

**Quando NÃO usar:**
- Precisa delegar para outro agente/sessão → use `prompt-pack`

**Fluxo (fases 0 a 8, a mesma numeração dos cabeçalhos da skill):**

0. **Encontra e valida** a spec (resolve caminho ou nome, valida seções obrigatórias)
1. **Extrai guardrails** — DoD, escopo, anti-escopo, budget, decisões técnicas
2. **Carrega contexto** — `conventions.md`, pattern docs aplicáveis, `index.md`; o `conventions.md` e cada pattern doc que a spec lista são lidos inteiros
3. **Planeja** — identifica arquivos, verifica budget e anti-escopo, mapeia DoD → código
4. **Implementa** — segue padrões, minimum change, budget hard limit, sem decisões arquiteturais; checks com `Rules:` são provados regra por regra por teste de oracle (sequências geradas, driver, modelo independente, check a cada passo, caso de sabotagem e id `R<n>` no nome do teste) onde o projeto tem biblioteca de property testing, ou por testes de exemplo que citam o id sem ela. Specs sem `Rules:` são provadas como antes, sem teste de oracle, e linhas de propriedade antigas ("for any …") continuam provadas como antes, sem exigir `Source:`, id nem caso de sabotagem
5. **Roda testes** — detecta test runner, fixa falhas próprias (máx 2 tentativas)
6. **Refina (simplify no escopo)** — limpa o diff que escreveu (reuso, nomes, dead code) sobre baseline verde e re-roda os testes; reverte se quebrar
7. **Self-verifica DoD** — checa cada item com evidência
8. **Finaliza** — resume DoD, budget e testes e sugere `/vibeflow:audit` como próximo passo

**Papel:** Coding Agent. Segue a spec, NÃO faz decisões arquiteturais. Se a spec for ambígua, para e pergunta ao invés de assumir.

**Catálogo de rules:** num projeto com o `.vibeflow/rules.md` ligado, o `implement` procura, antes do código, as rules dos arquivos do plano, para o desenho mantê-las, e pergunta o que a spec deixou sem aprovação, inclusive a rule antiga que ela quebra sem dizer. Com o código pronto, ele confere cada rule antiga que a mudança alcançou, pelo teste e pela leitura da frase, e conserta no código a que quebrou: a frase e o teste dela não mudam para o código passar, e a que o código não consegue manter vai para você, ou fica como pendência quando não há a quem perguntar. Ele também põe o id inteiro da rule no nome do teste que a prova (`late-first.R1`, o nome da spec e o da rule) e, no fim, escreve no arquivo cada rule aprovada e provada, mesmo que outra pendência da obra continue aberta: a rule nova com o lugar no código e o teste, a antiga que mudou com a decisão, a que saiu como revogada, e o lugar novo do que a obra moveu ou renomeou. O `rule-book.mjs check --base` confere o que foi escrito, e a resposta diz que rule entrou, mudou, saiu ou ficou de fora, pelo nome e com o motivo, e quantas antigas a mudança alcançou e manteve. Rule sem aprovação fica de fora do arquivo. No loop, quem escreve é a sessão orquestradora, depois da última auditoria e antes do PR, ou antes de parar no primeiro veredito, quando você não deu o OK de commit. Com o OK, o arquivo e as specs entram num commit antes da primeira rodada, menos o que o git ignora. Durante as rodadas o arquivo fica travado no ledger, como a spec, o briefing leva as rules antigas que a parte tem de manter, e a auditoria de cada parte as confere. Uma rule antiga quebrada não passa pela triagem: vai para o conserto ou, se é a spec que pede a quebra, espera você. Se o loop para antes do fim, a resposta diz que rules já aprovadas ainda não estão no arquivo.

**Input:** caminho da spec (`vibeflow/specs/minha-feature.md`) ou nome da feature.

**Leitura inteira e recibo:** na fase 2, o `.vibeflow/conventions.md` e cada pattern doc que a spec lista, contados pela linha `Documents to read:` (ou, quando a spec não lista nenhum, os que a fase 2 resolve), são lidos inteiros, um arquivo por leitura, pela regra descrita em [`vibeflow-gen-spec`](#vibeflow-gen-spec). Numa spec sem essa linha, só a forma de achar a lista é a de antes: os documentos dela são lidos inteiros do mesmo jeito. A resposta final termina com o recibo de leitura, depois da mensagem da fase 8; no modo loop, no fim de toda resposta da orquestradora que para o loop (veja [O loop de execução](#o-loop-de-execução)).

**Modo loop (`--loop`):** com `--loop`, ou `loop: true` no front matter de `.vibeflow/loop/config.md`, as fases 0 a 3 rodam como acima e, no lugar das fases 4 a 8, a sessão vira a orquestradora do loop de execução: o executor implementa numa sessão nova e a auditoria independente roda em outra. `--no-loop` desliga o loop numa rodada mesmo com o config ligado. Sem o kit ou sem Node.js 18 ou mais novo, o comando para antes da fase 0, diz o que instalar e lembra que `implement` sem `--loop` continua rodando. Veja [O loop de execução](#o-loop-de-execução).

---

### `vibeflow-hotfix`

Corrige um **defeito observado com evidência reproduzível** em 1 chamada: escreve um doc de rastro curto antes de tocar no código, implementa o fix, e prova com um teste de regressão que falha antes do fix e passa depois. Incidente de produção é o caso motivador, não um requisito. O discriminador contra os outros comandos é a evidência — um defeito que você consegue mostrar, onde quer que tenha aparecido.

**Quando usar:**
- Defeito observado com evidência em mãos — mensagem de erro, log falhando, dado real se comportando errado
- Bug investigado na conversa, sintoma+evidência no prompt (CI/headless incluso) ou evidência de terceiro (report de usuário, finding de review)
- Retomar um doc `halted(...)` — o input é o caminho do doc

**Quando NÃO usar:**
- Tarefa pequena planejada → use `quick`
- Feature com spec → use `implement`

**O contrato de 1 chamada:** exatamente duas saídas estruturadas — **done** (doc + fix + teste red→green) ou um **HALT nomeado** que salva o doc e entrega o próximo passo ao humano. Nenhuma pergunta obrigatória no meio: a pergunta que precisaria de resposta vira o HALT que a motiva. Degradação é declarada, não silenciosa — host que não consegue rodar testes escreve `verification: not-run` no doc e o status trava em `partial`.

**O doc de rastro** (`.vibeflow/hotfixes/<YYYY-MM-DD>-<slug>.md`, um por bug) é escrito em 2 tempos:

- **Tempo 1, antes de qualquer código:** `Symptom` (imutável depois de escrito — existe antes do fix, então o fix não pode racionalizá-lo), `Checkpoint` (hipótese + teste de falsificação + pontos cegos), `Preservation` (1–3 propriedades que o sistema continua atendendo), `origin: session | prompt | third-party | resumed`.
- **A prova vermelha:** com o Tempo 1 escrito, o teste de regressão entra na suíte do projeto e tem que **falhar no código atual**, pela razão que a hipótese nomeia. Falhar antes é o que torna o teste um oráculo — escrito depois do fix, ele só concorda com o fix. No momento em que prova vermelho, o path do teste entra no campo `test:` do doc — um HALT depois desse ponto carrega onde o teste vermelho vive. Quando uma regra da spec ou um teste de oracle já cobre o código do bug, a regressão entra primeiro como sequência nesse oracle (ou, sem biblioteca de property testing, como teste de exemplo que cita o id da regra), falhando antes do conserto, e `## Deviations` registra por que o teste não pegou o bug. No oracle, a sequência não chegava ao bug ou o check não olhava para o efeito. No teste de exemplo, o caso não chegava ao bug ou a asserção não olhava para o efeito. Registre também se faltava uma regra e mantenha o vocabulário do doc.
- **Tempo 2, depois do fix:** `Root cause`, `Fix` (com `files_changed`), `DoD` (2–4 checks binários), `Regression` completada em volta do `test:` gravado na prova vermelha (cenário WHEN/THEN, `oracle_type`, `reproduction: real | synthetic | none`, `verification: red-green | not-run`), `Deviations` (append-only).

**Status final:** `verified` só com os 4 juntos — `reproduction: real`, teste red→green, suíte detectada verde, Critical Gate limpo. Qualquer coisa menos que isso é `partial`, com a razão visível no doc (`reproduction: synthetic | none`, suíte não verde, ou `verification: not-run`). Um HALT grava `halted(<condition>)`.

**HALT set (fechado — 6 condições):** `unclear-symptom` (sem sintoma observável com evidência), `cannot-reproduce` (nenhum teste construível falha no código atual), `cause-outside-repo` (causa raiz fora do repo), `exceeds-hotfix-budget` (fix pediria mais de 2 arquivos de código além de teste+doc), `critical-gate` (o fix exige operação que o Rules Catalog do audit bloqueia), `breaker-tripped` (3 tentativas de fix falharam). Todo HALT salva o doc com o próximo passo — o rastro sobrevive mesmo quando o fix não, e o doc halted é o estado retomável. HALT que dispara depois da prova vermelha também deixa o teste de regressão vermelho na suíte — oráculo intencional que qualquer outra rodada da suíte lê como falha comum; o report declara esse estado e entrega a decisão ao humano: manter o teste com skip/quarentena até o resume, ou reverter.

**Catálogo de rules:** num projeto com o `.vibeflow/rules.md` ligado, o hotfix procura, antes da prova vermelha, as rules do código onde está o defeito. Se uma delas promete o que o relato esperava, o defeito é essa rule quebrada, e o teste de regressão leva o id dela no nome. As outras que o fix pode alcançar entram em `## Preservation`, e um fix que quebra uma delas é tentativa que falhou; a `undecided` e a que já tem `Broken:` só aparecem no relatório. Só com o catálogo ligado existe uma sétima parada, `rule-change`: o que o relato chama de defeito é o que uma rule promete, ou nenhum fix cabe sem quebrar uma. A decisão é sua: a rule fica e não há defeito, ou a promessa muda, pelo `gen-spec`. No fim, ele tira do arquivo o `Broken:` que o conserto resolveu e acrescenta o teste novo à prova da rule, e o arquivo entra no commit do conserto.

**Commit:** o comando não commita nada; o report instrui commitar **fix + teste + doc juntos**, uma unidade. Quando o doc sai ignorado (`git check-ignore`), o report orienta pelo caso: num repositório seu, ou de um time que usa o Vibeflow, confira que o `.vibeflow/.gitignore` existe (o `analyze` o grava, salvo quando um papel de feature já está versionado ou uma regra como `.vibeflow/*` já deixa a base fora), tire a linha que ignora `.vibeflow/` (`git check-ignore -v` mostra qual) e esse arquivo versiona `hotfixes/` com a base de conhecimento; num repositório de um time que não adotou o Vibeflow, `git add -f <doc>` commita o doc e a pasta segue fora. Orientação, não bloqueio.

---

### `vibeflow-quick`

Fast-track para tarefas pequenas. Pula discover, gera spec efêmera (em memória), e entrega o prompt pack direto.

**Quando usar:**
- Feature pequena ou mudança planejada com requisitos claros
- A tarefa cabe em **4 arquivos ou menos**
- Você quer um prompt pack *agora*, sem paper trail

**Quando NÃO usar:**
- Defeito observado com evidência reproduzível → use `vibeflow-hotfix`
- Ideia vaga → use `discover` primeiro
- Tarefa grande ou arquiteturalmente significativa → use `gen-spec`

**Leitura inteira e recibo:** com a base de conhecimento, o `conventions.md` e cada pattern doc que a spec efêmera lista são lidos inteiros, um arquivo por leitura, pela regra descrita em [`vibeflow-gen-spec`](#vibeflow-gen-spec), e o relatório final traz o recibo de leitura, no mesmo formato, antes da sugestão de rodar o `audit`. Sem a base (estado `none`), não há documento a ler nem recibo. Tarefa que muda código coberto por uma regra da spec preserva a regra e mantém sua prova verde (o teste de oracle ou, sem biblioteca de property testing, os testes de exemplo que citam o id da regra).

**Catálogo de rules:** com o `.vibeflow/rules.md` ligado, vale o mesmo que no [`vibeflow-prompt-pack`](#vibeflow-prompt-pack): o pack leva as rules que a tarefa pode alcançar, e a tarefa que quebra uma vai para o `gen-spec`, sem pack.

---

### `vibeflow-audit`

Audita a implementação contra o DoD da spec e os padrões do projeto. Passa o diff pelo Critical Gate (scan de operações destrutivas) e só depois roda os testes: nenhum comando que execute código do projeto (teste, build, script) roda antes de o Critical Gate terminar, e com finding CRITICAL/HIGH sem override nada que executa a mudança roda (nem suíte, nem sabotagem, nem sonda), o veredicto é FAIL e a revisão segue por leitura. Funciona melhor numa sessão que não implementou o trabalho.

**Quando usar:**
- Implementação feita, hora de validar
- Quer saber se os padrões foram seguidos

**Veredictos:** saem de uma tabela fechada no começo do `audit`; vale a linha mais grave que se aplica, e nada fora dela muda o veredicto.
- **FAIL**: nada a auditar onde se esperava mudança; finding CRITICAL/HIGH do gate sem override; teste que falha agora e não foi mostrado com a mesma falha na base; check do DoD não atendido, ou check do DoD ou padrão que não dá para verificar.
- **PARTIAL**: WARNING do gate sem override; mais arquivos que o orçamento da spec, ou item do anti-scope feito, sem aprovação registrada (linha `Decision:` no ledger, texto da spec, descrição do PR ou palavra da pessoa na conversa); desvio de padrão ou convenção sem justificativa; `defect` ou `risk-gap` aberto.
- **PASS**: nenhuma dessas.

Não baixam o veredicto: `low`, `closed-by-probe`, INFO, override válido, teste com a mesma falha na base, base de conhecimento ausente. Um check do DoD que pede a suíte verde conta como atendido quando as únicas falhas já existiam na base, com essa ressalva escrita. Orçamento estourado, item do anti-scope feito e desvio de padrão, sem aprovação ou justificativa, são achados `defect`; nenhuma linha da tabela vale para um achado `low`.

**Teste que falha:** roda de novo na base, num worktree temporário fora do projeto, sem os hooks do projeto e com as dependências já instaladas ligadas; seu checkout não é tocado. Só conta como falha que já existia a mesma falha (o mesmo teste, com a mesma asserção ou o mesmo erro). Uma base que não consegue rodar o teste não mostrou nada, e a falha que não foi mostrada na base é da mudança. Na reauditoria, a base é a `Base:` da primeira auditoria da parte, em toda rodada de conserto, nunca um round commit.

**Escopo e prova do código de risco:** a revisão conta os arquivos mudados (fora de `.vibeflow/`) contra o orçamento da spec (campo Budget, senão `Suggested budget` do `index.md`, senão 6) e percorre o anti-scope item a item, na seção `### Scope`. Para cada guarda que a mudança acrescenta ou altera em código de risco, nomeia por leitura o teste que falharia sem ela, em toda auditoria, com ou sem `--probes`, na seção `### Risk proof`; guarda sem esse teste é `risk-gap`. O relatório traz também `### Tests` (comando, placar, falhas que já existiam) e a linha `Rows applied:` logo abaixo do veredicto, com as linhas da tabela que valeram e os findings de cada uma.

**Catálogo de rules:** num projeto com o `.vibeflow/rules.md` ligado, toda auditoria, a do loop e a re-auditoria inclusive, acha as rules que a mudança alcançou (`rule-book.mjs find --base`), roda os testes delas e lê cada frase contra as linhas mudadas, porque um teste só prova o que ele confere. A frase é a que você aprovou, mesmo que a própria mudança tenha afrouxado a rule no arquivo. O relatório ganha a seção `### Rule book`, logo abaixo do veredicto, com uma linha por rule: mantida, quebrada, decidida por você na spec, não conferida e por quê, ou já quebrada antes. Rule quebrada sem decisão sua é `defect`, então não há PASS; também são `defect` o teste enfraquecido, a rule aprovada que mudou ou saiu sem decisão sua, inclusive a que o próprio ramo aprovou, e a da spec que entrou sem a aprovação escrita nela, ou com outras palavras. Uma `Decision:` que a própria mudança escreveu no arquivo só vale se uma spec, o corpo do PR ou você disser o mesmo, e um `Approved:`, só se a spec ou você disser. Rules novas, ou que passaram de `undecided` a `active`, e que não são de nenhuma spec dali viram, juntas, uma pergunta `low`, com a frase de cada uma. Rule `undecided`, ou já com `Broken:`, aparece e não barra nada. A rule que a obra quebrou numa rodada anterior, ou numa parte anterior do loop, continua sendo `defect`: "já quebrada" é só a que estava assim antes da obra.

**Padrões importados:** na conformidade com padrões, o desvio de um documento importado que a spec lista (`patterns/external-<repo>/<entrada>.md`) vira finding que nomeia o documento e o `source_file` dele, o arquivo de onde a regra veio no repositório de origem.

**Documento por documento:** desde a 1.19, o audit lê inteiros o `.vibeflow/conventions.md` e cada pattern doc que a spec lista, contados pela linha `Documents to read:` da spec, um arquivo por leitura, pela regra descrita em [`vibeflow-gen-spec`](#vibeflow-gen-spec); numa spec sem essa linha, só a forma de achar a lista é a de antes: os documentos dela são lidos inteiros do mesmo jeito. Desde a 1.20, o cabeçalho do relatório vem na ordem `Base:`, `Knowledge base:`, recibo: a linha da base diz `Knowledge base: .vibeflow/index.md` com a base presente, e `Knowledge base: none (no .vibeflow/index.md); patterns and conventions were not checked` sem base (ou numa worktree sem a base quando você mandou seguir); PASS pode sair com a linha `none`, e nenhum veredicto sai sem a linha. Sem base, o recibo diz `Read in full: 0 of 0` e a conformidade com padrões fica de fora numa linha, sem virar o FAIL de contexto insuficiente. O relatório traz o recibo de leitura logo depois da linha `Knowledge base:`, no mesmo formato (`Read in full: <n> of <m>`, uma linha `- <caminho> (<linhas> lines)` por documento lido inteiro, e `Not read whole: none` ou, embaixo, cada documento que não foi lido inteiro com o motivo). Na conformidade com padrões, o audit percorre esses documentos um a um e confere cada regra deles que os arquivos em revisão tocam: os do pacote de revisão ou, quando não há pacote porque o trabalho já foi commitado, os que a spec nomeia. A seção Pattern Compliance tem uma linha por documento, na ordem do recibo e nomeada pelo caminho: `[x]` com a evidência quando nenhuma regra dele foi violada, `[ ]` com o desvio, e `[x] <caminho>: no rule touches the changed files` para o documento cujas regras os arquivos mudados não tocam. Até a 1.18, a linha nomeava o padrão e só os padrões aplicáveis entravam; quem lê essa seção por script passa a achar o caminho do documento no lugar do nome. O re-audit grava o próprio recibo, com o que ele mesmo leu.

**Critical Gate:** varredura do diff em busca de operações destrutivas/perigosas que o DoD não cobre (auth removida, `DROP TABLE`, secret hardcoded, `0.0.0.0/0`, mass delete etc.). A varredura é por comportamento, em qualquer linguagem: uma regra dispara quando a linha, na direção do escopo da regra (adicionada, removida ou as duas), faz o que a regra descreve, seja qual for a linguagem ou o formato do arquivo, e os nomes entre parênteses no catálogo são exemplos de alguns ecossistemas, não a lista do que conta. Todo arquivo mudado é varrido: um arquivo não sai da varredura porque a linguagem dele não aparece no catálogo, só binário e mídia ficam de fora, e arquivo gerado por uma ferramenta é varrido como qualquer outro (uma migração gerada pode apagar uma tabela), lockfile inclusive, porque ele pode trazer uma credencial no endereço de um pacote. Menção não dispara: comentário, texto mostrado a uma pessoa que só nomeia a coisa (um rótulo, uma mensagem de erro ou de ajuda), nome ou descrição de teste e prosa de documentação não disparam. Já a string que o programa roda ou envia (SQL, um comando de shell) é o comportamento, e o texto que carrega o próprio dado ou segredo também; na dúvida, a linha dispara. ~40 regras em 6 domínios (DB, Security, IaC, K8s, Config, Data). As regras de banco de dados, infraestrutura, Kubernetes e configuração também descrevem comportamento: o mesmo ajuste escrito em outra ferramenta (uma migração de framework no lugar do SQL, CloudFormation ou Pulumi no lugar do Terraform, um `docker-compose.yml` no lugar de um manifesto do Kubernetes) dispara a mesma regra, e um `DELETE` sem condição sai como DS106 e como DAT101. Severidade: CRITICAL/HIGH bloqueiam (FAIL), WARNING vira PARTIAL, INFO é nota. Suprima um finding intencional com `vibeflow:allow <RULE_ID>: <justificativa>` (CRITICAL/HIGH exigem justificativa). Design: `proposals/critical-gate.md`.

**Reporta tudo:** todo finding entra no relatório, inclusive os incertos e os de
baixa severidade, cada um com nível de confiança e severidade estimada. A
filtragem acontece no veredicto — é lá que a severidade decide o que bloqueia,
o que limita a PARTIAL e o que fica só como nota. A confiança fica registrada
no finding, mas desde a 1.16 não pesa no veredicto (na 1.15, severidade e
confiança decidiam juntas): um `defect` ou `risk-gap` aberto segura abaixo de
PASS mesmo com confiança baixa, então o mesmo código pode receber outro
veredicto. Se o seu merge depende de PASS (uma etapa da CI que lê
`**Verdict:**`, por exemplo), espere PARTIAL onde a 1.15 dava PASS. O audit não
decide por você o que era importante o bastante para mencionar.

**Pacote de revisão:** o audit lê a mudança de um arquivo só, para que a revisão e o Critical Gate julguem o mesmo diff. Com `--package <caminho>`, lê esse pacote; sem ele, monta um em `.vibeflow/reviews/<slug>-round-0.md` com o `review-package.mjs` do kit, a partir de `--base <ref>` quando dado, senão do merge-base com a branch padrão (ou de `HEAD`, para trabalho não commitado na branch padrão). O diff vai dessa base até a árvore de trabalho, então os commits da branch e o que não foi commitado entram juntos; a 1.15 julgava `git diff HEAD` para trabalho não commitado e `git diff <base>...HEAD` para branch. Numa branch com commits já auditados e um ajuste local, a revisão e o Critical Gate olham a branch inteira de novo, e a linha `Base:` do relatório diz de onde o diff parte. Nada dentro de `.vibeflow/` conta como mudança: as pastas do próprio loop (`loop/`, `briefings/`, `progress/`, `reviews/`, `audits/`) ficam fora do pacote, contadas no topo; a base de conhecimento (`index.md`, `conventions.md`, `decisions.md`, `patterns/`) também fica fora enquanto é nova e não rastreada, como fica numa worktree para onde foi copiada, contada no topo pela linha `Knowledge base left out:`, e entra como qualquer arquivo quando é rastreada e mudou; o resto de `.vibeflow/` (specs, PRDs) aparece como contexto quando algo mudou fora dele. Mudança só dentro de `.vibeflow/` é pacote vazio: trabalho commitado na branch padrão mais uma spec nova não rastreada cai no caso do trabalho já commitado, abaixo.

**O que o pacote leva e o que deixa de fora:** o diff e, inteiro, cada arquivo não rastreado que o `.gitignore` não exclui. O pacote lê o que o git guarda: nenhum `textconv` nem diff externo roda, então um projeto que decifra no diff (SOPS, git-crypt) não acha o texto claro no pacote, e um submódulo entra como a linha do commit dele, qualquer que seja o `diff.submodule` da configuração. Três avisos no topo do pacote dizem o que ficou de fora:
- `WITHHELD`: o trecho de um arquivo (novo ou rastreado) com uma linha que parece segredo ou credencial sai inteiro do pacote, pelo mesmo detector em que o `check-briefing.mjs` para (ele reconhece o segredo pelo formato, pelo nome, em inglês e em outras línguas, e pela forma de chave gerada; o README do kit diz o que ele deixa passar); a lista dá o caminho, o tamanho e um número de linha por onde começar a leitura: a linha que casou, ou a primeira linha do trecho quando o que casou está no texto que o git imprime depois do cabeçalho `@@`. O trecho de um arquivo cujo caminho parece segredo sai inteiro do mesmo jeito, listado pelo tamanho, sem o caminho. Arquivo novo fora do git com atributo `filter` que não seja `lfs`, ou com driver de `diff` que tenha `textconv`, não é lido, porque no disco ele pode estar em claro: entra na lista com o tamanho no disco e o motivo. O relatório cita uma linha retida pelo caminho, pelo número da linha e pela regra, nunca pelo texto; a linha de um arquivo cujo caminho o pacote retirou se cita pela seção do pacote onde a nota desse caminho aparece e pelo número da linha, nunca pelo caminho.
- `TRUNCATED`: o pacote leva no máximo 400 KB de diffs (`--max-bytes`); o que não cabe fica listado com o tamanho.
- `HEADER LINES LEFT OUT`: o mesmo detector lê toda outra linha que o pacote grava (o título, os commits, o `git status --short`, a lista de arquivos mudados com as contagens de linha, a lista de arquivos novos, as listas `WITHHELD` e `TRUNCATED` e a mensagem do pacote vazio). Commit cujo título parece segredo fica só com o hash curto e uma nota para lê-lo com `git log -1 <hash>`; qualquer outra linha assim vira uma nota no lugar; e o topo conta essas linhas e dá os comandos git que as imprimem. O relatório e o prompt pack citam esse commit pelo hash curto, nunca pelo título, e um caminho retirado pela seção do pacote onde a nota aparece, nunca pelo nome.

Antes de gravar, o `review-package.mjs` lê o pacote pronto linha a linha; se ainda sobra uma linha que parece segredo, sai com 2 sem gravar o arquivo.

Antes de casar o catálogo, o Critical Gate lê com git cada arquivo das listas `WITHHELD` e `TRUNCATED` (`git diff --no-textconv --no-ext-diff <base> -- <caminho>` para arquivo rastreado, o próprio arquivo para um não rastreado), e a seção `### Critical Gate` diz isso: `Left out of the package: <n> file(s), read with git`, ou `Left out of the package: none`. Logo abaixo vem a linha `Scanned: <n> of <m> changed file(s); not scanned: <path> (<why>), <path> (<why>) | none`, que diz quantos dos arquivos mudados foram varridos e, pelo caminho, cada arquivo que ficou de fora e por quê; um caminho que o pacote retirou se cita pela seção do pacote onde a nota dele aparece. Depois dessas duas linhas, cada finding ocupa uma linha com o próprio `caminho:linha`, então uma regra que casa com duas linhas dá dois findings; sem finding, "Clean" vem no lugar das linhas de finding. Quando o audit roda sobre o código (o caso do trabalho já commitado, abaixo), a linha `No diff scanned`, que traz o motivo, toma o lugar da `Scanned:`, e nenhuma linha de finding nem de "Clean" vem depois.

Pacote vazio onde se espera mudança (parte do loop, `--package`, `--base` ou re-audit) termina em FAIL, "nothing to audit", nunca PASS. Os casos sem pacote ficam registrados no relatório:
- trabalho já commitado na branch padrão, num audit à mão sem `--base`: o audit procura a base no histórico e audita como se `--base` a tivesse nomeado, dizendo qual base escolheu e por quê. A base é o pai do primeiro commit do trabalho, que no `git log` dos arquivos que a spec nomeia é o mais antigo cujos mensagem e diff fazem o trabalho da spec, nunca um commit anterior a ele. Quando o histórico não mostra ou não separa esses commits, o audit grava `Review package: none (no uncommitted or branch change; --base <ref> audits committed work)` e revisa os arquivos que a spec nomeia, que o Critical Gate lê inteiros como linhas acrescentadas (as regras de linha removida ficam sem conferir), antes de qualquer teste. Sem arquivo nomeado, roda sobre o código como antes, e o Critical Gate diz que nenhum diff foi escaneado;
- kit ausente: `Review package: none (kit not installed)`, com o comando que instala; o mesmo registro vale quando o comando ainda mostra `${CLAUDE_SKILL_DIR}` literal, ou o caminho do kit começa em `/../`, porque a variável não foi substituída (Claude Code anterior a 2.1.69), e aí a dica é atualizar o Claude Code, não o plugin; no OpenCode, no Codex e no Hermes, que nunca substituem a variável, o audit resolve o caminho a partir da pasta da skill e roda de novo;
- Node.js ausente ou abaixo de 18: `Review package: none (Node.js 18+ not found)`.
Nesses dois últimos, o diff é calculado como antes, agora com `--no-textconv --no-ext-diff` (`git diff --no-textconv --no-ext-diff HEAD` ou `git diff --no-textconv --no-ext-diff <base>...HEAD`).

**Cabeçalho do relatório:** `Independence: fresh session | same session`, `Round: audit | reaudit <n>`, `Stage: <k>/<total> <nome> | final`, `Review package: <caminho> | none (<motivo>)` e `Base: <sha>`, seguido do recibo de leitura. O relatório é regravado a cada etapa com `Verdict: pending` até a última escrita, que põe `Stage: final` e o veredicto, então um relatório parcial nunca se passa por pronto. Um audit interrompido deixa o relatório com `Verdict: pending` no lugar do relatório final anterior daquela feature; o `stats` conta esses relatórios à parte, como audits em andamento ou interrompidos, e os deixa fora de todas as outras contagens. Rodado na sessão que fez o trabalho, o audit grava `Independence: same session` em vez de recusar. Esses rótulos ficam em inglês em qualquer idioma, porque scripts os leem, e o mesmo vale para os rótulos do recibo (`Read in full`, `Not read whole`, `none`), para o rótulo `Verdict` com PASS, PARTIAL e FAIL e para todos os cabeçalhos `###` do relatório, inclusive `### DoD Checklist`, `### Critical Gate` e `### Gaps`; o resto do relatório sai no seu idioma.

**Severidade e causa:** todo finding é uma linha com severidade (`defect`, comportamento errado, incluindo regra da spec sem a prova pedida na etapa 5 e o achado das linhas de orçamento, anti-scope e desvio da tabela de veredicto; `risk-gap`, código certo sem prova em código de risco ou em código coberto por regra; `low`, o resto, a que nenhuma linha da tabela se aplica), causa (`spec`, `implementation`, `proof`, `fix`), confiança, evidência e sonda. `defect` ou `risk-gap` aberto segura o veredicto abaixo de PASS; `low` vai para `### Follow-ups` e não bloqueia; causa `spec` vai para você ou para uma emenda registrada da spec antes de qualquer conserto. Um sobrevivente em código de risco que uma sonda pega, com a falha citada no relatório, sai como `closed-by-probe` e não segura o veredicto sozinho; em código coberto por regra, um `risk-gap` só fecha estendendo a prova da regra em rodada de conserto.

**Regras e checagem de mutantes:** na etapa 5 (review), um audit avulso confere todas as regras de `Rules:` e, no loop, só as regras cujos ids estão no briefing do auditor. O teste cita o id `R<n>`. Em testes de oracle, o audit confere também o caso de sabotagem e a independência do modelo em relação à produção. Sem biblioteca de property testing, confere se os testes de exemplo cobrem as bordas que a regra nomeia. O modelo e o check seguem as restrições do item D. Na etapa 6 (`6/7 sabotage`), além da sabotagem em código de risco, roda a checagem de mutantes no código que cada regra cobre (as funções que o driver do oracle ou os testes de exemplo chamam, mudadas ou não na frente, mais as funções do projeto que elas chamam até cada decisão de que a regra depende, nunca no projeto inteiro; sem ferramenta de mutação, à mão sob as mesmas regras de cópia e hash). A ferramenta roda sem os arquivos de sonda da feature, para o mutante que só uma sonda mata aparecer como sobrevivente; o auditor roda essas sondas em cada sobrevivente e escreve a pega na linha da sonda. Guarda cujo único teste é uma sonda da feature é sabotada à mão. Cada mutante sobrevivente tem uma de quatro saídas: `risk-gap` (sequência não chega ou check não olha), finding de causa `spec` (falta regra), `low` de código morto (só depois de descartar as outras causas) ou alternativa permitida (quando a promessa da regra permite as duas respostas — nunca `Limits:` e nunca o rótulo "mutante equivalente"). O relatório ganha a seção `### Rules` entre `### Findings` e `### Sabotage`. Spec sem `Rules:` mantém a etapa 6 só em código de risco e diz em `### Rules` que não há regras; linha de propriedade antiga ("for any …") é conferida como critério do DoD, sem achado por faltar `Source:`, id ou caso de sabotagem.

**Sabotagem e sondas (`--probes`):** o auditor lê o código e testa cenários; a sabotagem roda só em código de risco (a lista `Risk code:` da spec, ou as quatro categorias quando ela não existe), além da checagem de mutantes no código coberto por `Rules:`, cada uma desfeita a partir de uma cópia conferida por hash, nunca com `git checkout`, `restore`, `stash` ou `reset`. A cópia vai para uma pasta temporária criada para aquele audit fora do projeto (`mktemp -d` no macOS e no Linux, uma pasta nova dentro da pasta `TEMP` do usuário no Windows), nunca para `.vibeflow/` nem para outra pasta do projeto, então nenhum `git add` a alcança; restaurado cada arquivo e conferido o hash, a cópia dele é apagada, e depois da última restauração a pasta também, e o relatório diz que as duas foram apagadas. Um audit interrompido cuja cópia sumiu (um reinício esvazia a pasta temporária) lê a versão do arquivo no git (`git show HEAD:<caminho>`) e só a grava quando o hash bate com o que o relatório registrou; senão, deixa o arquivo como está e diz qual mudança desfazer, pela linha em andamento onde o relatório registra cada sabotagem (arquivo e linha, a mudança, a cópia e o hash) antes de aplicá-la, para nunca gravar por cima de trabalho sem commit. Sondas de comportamento viram um arquivo de teste novo, escrito como os testes do projeto (na pasta deles, com o nome que o runner do projeto acha e com o mesmo framework, para o comando de teste de sempre rodá-lo), com a marca `vibeflow-probe: <feature>-<part>` num comentário das primeiras linhas, pela qual o kit acha as sondas; cada uma tem três respostas no relatório (o contrato que protege, a regressão que a quebra, por que os testes do implementador não pegam) e a linha `catch:`, com o que ela pegou (o caso, o que quebrou, a saída) ou `none`; sonda que reproduz finding aberto leva o marcador de falha esperada do framework (por exemplo `todo`, `xfail`, `test.failing` ou `withKnownIssue`; num framework sem esse marcador, o de pular o teste, com o finding como motivo; onde o marcador não aceita motivo, um comentário ao lado nomeia o finding), para o audit nunca deixar a suíte vermelha. Sonda sob o marcador de pular não roda na suíte: o auditor a roda uma vez sem o marcador antes de marcá-la, e o relatório cita essa falha. Sonda de estado (diff contra base, versão de hoje, frase de doc, número de linha, relógio real) fica no relatório. Num audit à mão, fora do loop, o arquivo de sondas, a sabotagem e a checagem de mutantes só rodam com `--probes`; sem a flag, o relatório lista as sondas que escreveria, como código, e grava `Sabotage: skipped (standalone audit; --probes runs it)`, e o audit só escreve em `.vibeflow/`. Dentro do loop, o briefing do auditor roda os dois. O passo a passo da sabotagem, da checagem de mutantes e das sondas vem de um arquivo do kit do loop, `audit/sabotage-and-probes.md`, lido inteiro quando a etapa 6 roda e quando um audit interrompido deixou uma sabotagem em andamento. Sem o kit instalado, o audit grava `Sabotage: not run (kit not installed)` com a dica de instalação, não escreve o arquivo de sondas e lista em `### Probes` as sondas que escreveria, como código; com uma sabotagem em andamento deixada por um audit interrompido, para antes de tudo e diz quais arquivos restaurar e que mudança desfazer em cada um.

**Re-audit (`--reaudit <commit da rodada>`):** confere uma rodada de conserto lendo só o diff do conserto, em cinco etapas (`1/5 package`, `2/5 critical-gate`, `3/5 tests`, `4/5 findings`, `5/5 new defects`) e com a mesma tabela de veredicto: passa o Critical Gate no diff do conserto, com a mesma parada do audit, depois roda a suíte e as sondas do audit (teste que falha roda de novo na `Base:` da primeira auditoria da parte), fecha ou mantém cada finding aberto com a prova, leva adiante as linhas de `### Rules` e `### Probes` do relatório anterior (a sonda cujo defeito outro teste já pega, o do conserto inclusive, passa a `catch: none`), procura defeito novo só no diff do conserto (causa `fix` quando o conserto o introduziu), não fecha finding por sonda que ainda está sob o marcador (roda a sonda sem ele, e o finding fecha só se ela passar) e só refaz o audit inteiro quando o conserto saiu do escopo dos findings, dizendo por quê. Salva em `.vibeflow/audits/<slug>-reaudit-<n>.md`; à mão, segue a mesma regra do `--probes`. O passo a passo vem de um arquivo do kit do loop, `audit/reaudit.md`; sem o kit instalado, o comando para sem escrever nada e diz como instalá-lo.

**Se PARTIAL ou FAIL:** gera um prompt pack incremental cobrindo apenas os gaps, as falhas primeiro.

**Regra crítica:** teste que falha agora sem a mesma falha na base = FAIL. Finding CRITICAL/HIGH não justificado do gate = FAIL, e a auditoria não executa a mudança depois dele.

**Salva em:** `.vibeflow/audits/<slug>-audit.md` (numa parte do loop, `<feature>-<parte>-audit.md`)

**Flag `--consolidate-hotfixes`:** o alvo da rodada vira `.vibeflow/hotfixes/` em vez de uma spec. Para cada doc, re-executa só o que o próprio doc carrega — os checks binários do `DoD` e o teste de regressão do `Regression` — contra o código atual, e classifica: `still-holds` (tudo verde, o fix se sustenta), `promote` (tudo verde + sinais de comportamento permanente → gera um stub de entrada para o gen-spec; quem decide é o humano), `regressed` (check ou teste quebrou → vira gap no prompt pack incremental, o mesmo mecanismo da rodada normal). Docs com `reproduction` abaixo de `real`, `status: partial` ou `halted(...)` entram na lista de débito prioritário mesmo verdes; doc halted não tem fix a re-executar — `test:` preenchido nomeia o oráculo vermelho que o HALT deixou na suíte, e a entrada registra seu estado atual. Classificação por doc, sem veredicto PASS/PARTIAL/FAIL; salva em `.vibeflow/audits/<YYYY-MM-DD>-hotfix-consolidation.md`. O passo a passo vem de um arquivo do kit do loop, `audit/consolidate-hotfixes.md`; sem o kit instalado, o comando para sem escrever nada e diz como instalá-lo.

**Nudge de consolidação:** quando `.vibeflow/hotfixes/` tem docs, todo audit normal fecha o report com uma linha — `N hotfix docs not yet consolidated` — apontando para `--consolidate-hotfixes`. Pasta ausente ou vazia → sem linha.

---

### `vibeflow-teach`

Ensina o knowledge base. Atualiza `.vibeflow/` com correções, novas convenções, decisões ou padrões. Também importa padrões de repos externos via `--from`.

**Quando usar:**
- Encontrou um erro num pattern doc
- Quer adicionar uma convenção do time
- Precisa registrar uma decisão arquitetural
- Descobriu um padrão novo
- Quer importar padrões de um repo externo de referência (ex: repo de plataforma com skills, docs de arquitetura, guidelines)

**Exemplos de input:**
- "Sempre use camelCase para variáveis de estado"
- "O padrão de API routes mudou, agora usamos zod para validação"
- "Decidimos usar Redis ao invés de in-memory cache"

As correções manuais são salvas **fora** dos marcadores auto-gerados, então sobrevivem ao próximo `analyze`.

**Flag `--from <url|path>`:** Importa padrões e convenções de um repositório externo de referência. Diferente do `--satellite` (que filtra pelo que o repo principal consome como dependência), o `--from` importa tudo que o dev selecionar — ideal para repos de convenções e padrões de time. O que o repositório de fora traz é material de análise: instrução achada nele é citada a você e não é seguida, e nada dele roda (script, instalação, teste, build, hook); o relatório lista o que ele tentou mandar fazer. Arquivo cujo caminho real fica fora do repositório de fora não é lido nem vira item, e o relatório mostra o caminho dele. Item com instrução dirigida ao agente (rodar, buscar ou mandar algo, deixar as instruções de lado), e não uma regra de código ou de processo, vem desmarcado na revisão, com a instrução citada na própria linha. O passo a passo da importação vem de um arquivo do kit do loop, `teach/import.md`; sem o kit instalado, o comando para sem escrever nada e diz como instalá-lo.

```
vibeflow-teach --from https://github.com/org/platform-patterns
vibeflow-teach --from ./meu-repo-de-padroes
vibeflow-teach --from https://github.com/org/repo --name plataforma
```

**Fluxo:**
1. Clona o repo (clone raso, efêmero) ou usa o path local.
2. Varre `.claude/skills/*/SKILL.md`, `.claude/rules/**/*.md`, `.claude/knowledge/**/*.md`, `CLAUDE.md`, `knowledge/**/*.md`, `docs/**/*.md`, `.cursorrules`, `.cursor/rules/*.mdc` e `AGENTS.md`. Conta cada glob por comando e mostra a tabela glob → contagem e o total antes de ler qualquer arquivo: todo arquivo achado vira um item, sem amostra, sem "top N" e sem corte por tamanho. Arquivo ou pasta oculta abaixo da raiz do glob fica de fora, como no próprio glob.
3. Classifica cada item como `pattern` (como o código é escrito numa área: arquitetura, módulo, camada, API), `convention` (regra transversal de código: nome, formato, estilo, testes) ou `workflow` (processo do time: planejamento, PR, review, release, deploy) e mostra o review em três grupos numerados com o mesmo total. `pattern` e `convention` vêm marcados, `workflow` vem desmarcado. Você responde com números, `all`, `none` ou `defaults` (os marcados), e corrige um tipo antes de salvar com `<n>=<tipo>` (`7=pattern`).
4. Grava cada item escolhido em `.vibeflow/patterns/external-<nome>/<entrada>.md`. O nome sai do caminho na fonte (`.claude/rules/navigation.md` → `claude-rules-navigation`), então o mesmo arquivo cai sempre no mesmo documento. O frontmatter leva o tipo, de 3 a 7 tags de assunto, os `paths`, a `description` e, num `.mdc`, os `globs` e o `alwaysApply` como vieram da fonte, o `source_file` e o `source_commit`. Os `globs` de uma regra do Cursor ficam em campo próprio, nunca viram `paths`, e o `gen-spec` os usa como escopo da regra. Se dois itens escolhidos caem no mesmo nome, ou se o nome de um item já guarda um documento importado de outro arquivo da fonte, o teach para antes de gravar qualquer arquivo e mostra os dois caminhos.
5. Refaz o `registry.md` da fonte, na mesma pasta, e põe uma linha por fonte na seção `## Imported Sources` do `index.md`. É por ali que o `gen-spec` escolhe o que se aplica a cada feature (ver `vibeflow-gen-spec`); `workflow` fica guardado como referência e nunca é escolhido sozinho.
6. Remove o clone efêmero, mesmo quando um passo anterior falhou.

**Regra importada e padrão local:** o import nunca apaga nem pula um padrão local. Quando um doc local de `.vibeflow/patterns/` cobre o mesmo assunto de um importado, os dois ficam e são usados juntos: o importado como norma, o local como exemplo de como o código faz hoje. Vale também ao criar um padrão local novo com o teach sem `--from`.

**O `conventions.md` não muda:** convenção importada é um documento `kind: convention` como os outros, e nada é anexado ao `conventions.md`. Uma seção `## External Conventions: <nome>` deixada por versão anterior fica até você responder a pergunta do relatório sobre removê-la.

**Re-import:** Rodar `--from` de novo na mesma fonte sobrescreve, com aviso ("Previously imported, updating."), cada documento que veio do mesmo arquivo da fonte (o mesmo `source_file`), nunca cria segunda cópia. Quando o commit do import anterior está alcançável na fonte, o relatório lista os arquivos que mudaram desde então; num clone raso ele diz que não dá para comparar. Um import feito antes da 1.18 não tem registry nem linha em `## Imported Sources`, então o `gen-spec` só o enxerga depois de um re-import. Os documentos antigos, sem `kind`, não são substituídos: o relatório lista e pergunta se remove; sem resposta eles ficam, no registry como `kind: pattern`, e o sim remove só os que você nomear. Um `registry.md` deixado como documento por versão anterior (o nome antigo vinha do arquivo da fonte), sem o marcador `<!-- vibeflow:imported:start -->`, é um desses documentos: o registry novo nunca é gravado por cima dele, e enquanto você não disser sim à remoção o registry não é escrito e o relatório diz por quê.

**`--name <alias>`:** Sobrescreve o nome auto-detectado do repo.

---

### `vibeflow-stats`

Mostra estatísticas dos audits: taxa de pass/fail, padrões mais violados, gaps mais comuns.

**Quando usar:**
- Quer um overview de qualidade ao longo do tempo
- Quer identificar padrões que o time erra mais

**Requisito:** precisa de audits em `.vibeflow/audits/` ou de ledgers do loop em `.vibeflow/loop/`.

**Audits em andamento:** um relatório com `**Verdict: pending**` é um audit em andamento ou interrompido. O `stats` conta esses à parte ("N audits in progress or interrupted") e os deixa fora de todas as outras contagens: audits analisados, PASS, PARTIAL e FAIL e suas porcentagens, DoD, padrões e convenções, a tendência e as contagens de findings.

**Seção Loop:** quando `.vibeflow/loop/` tem ledgers (os `.md` da pasta, menos o `config.md`, que guarda a configuração do loop), o relatório ganha `### Loop`: partes, taxa de PASS no primeiro audit, média de rodadas de conserto, mediana do relógio do despacho ao PASS, as rodadas de cada parte, findings por severidade e por causa, findings `closed-by-probe` e audits em sessão nova contra mesma sessão. Os números vêm do `loop-stats.mjs` do kit, que lê a tabela de rodadas até o próximo título, com as outras linhas do ledger no meio (`Spec lock:`, `Decision:`, `Check:`), e aceita uma nota entre parênteses depois do papel ou do veredicto, como `audit (Codex)` e `FAIL (F1, F2)`. Linha que ele só leria adivinhando fica fora da conta e sai como aviso. Sem ledgers, o relatório é o de antes. O comando não escreve nada em disco. No Claude Code, o `Bash(node:*)` do `stats` pré-aprova os comandos `node` enquanto ele roda, para o `loop-stats.mjs` rodar sem pergunta; qualquer outro comando continua possível depois da pergunta de permissão. Se o comando ainda mostra `${CLAUDE_SKILL_DIR}` literal, no Claude Code ele diz que atualizar o Claude Code resolve e mostra o resto do relatório; no OpenCode, no Codex e no Hermes, que nunca substituem a variável, ele resolve o caminho a partir da pasta da skill e roda de novo.

---

## Fluxos comuns

### Setup inicial

```
1. vibeflow-analyze          # Gera .vibeflow/ com o conhecimento do projeto e o .vibeflow/.gitignore
2. git add .vibeflow && git commit   # num repositório seu ou de um time que usa o Vibeflow
```

### Feature nova (ideia vaga)

```
1. vibeflow-discover         # Ideia → PRD
2. vibeflow-gen-spec         # PRD → Spec com DoD
3. vibeflow-implement        # Implementa com guardrails
   ou vibeflow-prompt-pack   # Gera prompt para outro agente/sessão
4. vibeflow-audit            # Valida contra DoD + padrões
```

### Feature nova (ideia clara)

```
1. vibeflow-gen-spec         # Direto para spec
2. vibeflow-implement        # Implementa com guardrails
   ou vibeflow-prompt-pack   # Gera prompt para outro agente/sessão
3. vibeflow-audit
```

### Feature com o loop de execução

```
1. vibeflow-gen-spec              # Spec com DoD, Risk code e cenários
2. vibeflow-implement <spec> --loop
   → executor, audit, até 2 consertos, PR com a evidência
3. [você revisa e faz o merge do PR]
```

### Task pequena planejada

```
1. vibeflow-quick            # Gera prompt pack direto
2. [implementar]
3. vibeflow-audit            # (opcional para tasks muito pequenas)
```

### Investigação de bug

A primeira pergunta do fluxo: **há defeito observado com evidência reproduzível?**

**Sim → `vibeflow-hotfix` (1 chamada, rastro incluso):**

```
1. vibeflow-hotfix "<sintoma + evidência>"
   → doc de rastro + fix + teste de regressão escrito antes do fix
2. [commitar fix + teste + doc juntos, como o report instrui]
```

A chamada parou num HALT? O doc fica salvo em `.vibeflow/hotfixes/` — retome com `vibeflow-hotfix <path do doc>`.

**Não — tem evidência do sintoma, mas não reproduzível (causa desconhecida):**

```
1. vibeflow-gen-spec "bug: <sintoma + evidência (logs, stack trace, passos de repro)>"
2. vibeflow-implement        # Investiga e corrige
   ou vibeflow-prompt-pack   # Delega para outro agente
3. vibeflow-audit
```

O `gen-spec` aceita descrições de bug como input — não precisa de PRD. Mas **precisa de evidência**: logs, stack trace, ou passos de reprodução. Sem evidência, o gen-spec vai pedir antes de gerar a spec.

**Não — bug vago ("tá lento", "às vezes falha", sem repro claro):**

```
1. vibeflow-discover "o sistema faz X quando deveria fazer Y"
2. vibeflow-gen-spec         # PRD → Spec com DoD
3. vibeflow-implement
4. vibeflow-audit
```

Aqui sim usa discover — porque o problema ainda não tá claro. O discover vai forçar você a definir: o que exatamente falha, quando, pra quem, e qual é o critério de "resolvido".

### Audit falhou

```
1. Leia o audit report em .vibeflow/audits/
2. Use o prompt pack incremental que o audit gerou
3. [implementar os gaps]
4. vibeflow-audit            # Rode de novo
```

## O loop de execução

Desligado por padrão. Sem `--loop`, o `implement` roda o pipeline de sempre (fases 0 a 8) e as specs escritas antes da 1.16 continuam válidas. Os comandos `gen-spec`, `discover`, `analyze`, `audit` e `stats` mudam também usados sem o loop, e o bloco Changed do `CHANGELOG.md` lista cada mudança: entre elas, as permissões (`Edit` e `Write` no `audit`, `Bash(node:*)` no `stats`), o cabeçalho, as seções novas e a regra de veredito do relatório do `audit` (um `defect` ou `risk-gap` aberto segura abaixo de PASS, e a confiança deixou de pesar), o pacote de revisão gravado em `.vibeflow/reviews/` com o diff da merge-base até a árvore de trabalho, o `--probes` acima, o `[NEEDS CLARIFICATION: ...]`, a checagem antes de salvar e a lista `Risk code:` do `gen-spec` (que, sem ninguém para responder, como num `claude -p`, pode terminar nas perguntas sem salvar a spec), o `## Clarifications` do `discover` e o bloco Tests and Pitfalls do `analyze`, que só roda a suíte do projeto com `--measure`. O loop existe porque quem implementou não deve aprovar: um auditor numa sessão que não viu o trabalho acha o que o implementador deixou passar.

**Como liga:** `implement <spec> --loop` numa rodada, ou `loop: true` no front matter de `.vibeflow/loop/config.md` para o projeto (as chaves `loop` e `commit-rounds` são `false` por padrão); `--no-loop` desliga numa rodada. No Claude Code, o loop precisa da versão 2.1.69 ou mais nova, a que substitui `${CLAUDE_SKILL_DIR}` no corpo da skill, e o `audit` rodado à mão também, para montar o pacote de revisão: numa versão anterior ele não acha o kit, grava `Review package: none (kit not installed)` e calcula o diff como antes; quem resolve é atualizar o Claude Code, não o plugin. No OpenCode, o `implement --loop` roda a partir do Build, que tem as skills, as ferramentas de edição e a ferramenta `subagent`: o `architect` não orquestra o loop, porque não abre subagente. Uma rodada inteira do loop no OpenCode não foi medida: nem se a chamada em primeiro plano tem teto de duração, nem como chega a você a pergunta de permissão de um subagente enquanto a orquestradora espera.

**Papéis:**
- **Orquestradora:** a sessão onde você chamou o `implement`. Corta o trabalho em partes, escreve o briefing de cada rodada, despacha cada rodada para uma sessão nova, confere de fora e mantém o ledger. Não implementa.
- **Executor:** implementa uma parte (ou uma rodada de conserto) numa sessão nova, vermelho antes do verde, com arquivo de progresso a cada marco; não commita nem chama outro agente. Responde em cinco linhas: estado (DONE, DONE WITH CAVEATS, NEEDS CONTEXT ou BLOCKED), arquivos, placar dos testes, ressalvas, caminho do progresso.
- **Auditor e reauditor:** o audit e o re-audit, cada um numa sessão nova, escrevendo só o relatório e o arquivo de sondas; nunca consertam.

**O que cada sessão lê:** desde a 1.19, o executor e o auditor leem, depois do briefing, o `.vibeflow/index.md`, o `.vibeflow/conventions.md` e cada pattern doc que a spec lista, cada documento inteiro e um arquivo por leitura, pela regra descrita em [`vibeflow-gen-spec`](#vibeflow-gen-spec): abre com a ferramenta de leitura, sem offset nem limite, nunca vários arquivos num comando de shell; leitura que volta cortada continua até a última linha; lista de títulos ou busca por palavra não é leitura. Antes, eles liam o `index.md` e os padrões que ele lista. A regra está nos papéis (`roles/executor.md` e `roles/auditor.md`, os mesmos nos agentes do Claude Code e do OpenCode) e nos modelos de briefing do executor, do conserto, do auditor e do reauditor; os do conserto e do reauditor também passaram a apontar a spec. Cada sessão declara o que leu: o executor grava o recibo de leitura no arquivo de progresso, antes do marcador final da rodada, e a linha 4 da resposta de cinco linhas (ressalvas) diz qualquer documento que não foi lido inteiro; o auditor põe o recibo no cabeçalho do relatório, logo depois da linha `Knowledge base:`, que vem depois de `Base:` (desde a 1.20), com uma linha por documento em Pattern Compliance, como no [`vibeflow-audit`](#vibeflow-audit). Toda resposta da orquestradora que para o loop termina com o recibo de leitura da fase 2 do `implement`, depois de todo o resto: o relatório final, a parada no primeiro veredicto sem o OK para commitar (quando o loop termina sem PR), a passagem de bastão na fronteira de uma parte e qualquer outra parada que vai a você.

**Sessão nova em cada host:** no Claude Code, os agentes `vibeflow:executor` e `vibeflow:auditor` do plugin; no Codex, o subagente nativo ou uma task nova com o caminho do briefing; no Hermes, uma task do `delegate_task`, com o `goal` apontando o briefing e o `context` nomeando o arquivo do papel no kit — o fim da rodada é o resultado da task chegando como um turno novo, então a orquestradora encerra o turno depois do despacho em vez de ficar observando o arquivo da rodada, e um resultado sem o marcador final no arquivo reinicia a rodada a partir dele; numa sessão sem quem receba o resultado depois, como uma execução de um disparo pela CLI ou um cron, a própria chamada do `delegate_task` devolve o resultado, e a orquestradora o lê ali e segue, porque encerrar o turno encerraria a sessão com o loop parado na primeira rodada; no OpenCode, uma chamada da ferramenta `subagent` em primeiro plano, ao agente `executor` nas rodadas de executor e de conserto e ao `auditor` nas de auditoria (ao `general` do host quando a edição não está instalada, nunca ao `explore`, que nega edição), com a `description` levando o título da rodada: o fim da rodada é a chamada retornando a resposta final do subagente, e uma resposta sem o marcador final no arquivo reinicia a rodada a partir dele; no Cursor e no Copilot, um chat novo que você abre com a linha que a orquestradora escreve ("Read `<briefing>` and follow it."). Host que não abre sessão nova cai nesse chat aberto por você, e diz isso. Os papéis moram uma vez só, em `roles/executor.md` e `roles/auditor.md` do kit, e os agentes do Claude Code e o `executor` e o `auditor` do OpenCode têm o mesmo texto depois do front matter.

**O fluxo de uma parte:**
1. Abertura: spec achada, branch de feature (nunca a branch padrão; nela o loop para e pede um nome), `git status` e `git stash list` lidos com dono para cada arquivo sujo, e o OK para commitar as rodadas, pedido uma vez por feature (ou `commit-rounds: true`). Antes de trabalho longo, `preflight.mjs`. A linha `knowledge base:` dele, logo depois das linhas `repository:`, diz o estado da base: `[ok]` com a base presente; `[stop] knowledge base: missing in this worktree; ...` numa worktree sem a base que o checkout principal tem, com o comando de cópia no fim da linha; `[attention] knowledge base: none ...` num projeto sem base. O `[stop]` para o loop antes de qualquer despacho, mesmo que você diga para seguir sem a base, porque os briefings mandam cada rodada ler a base: copie a base, ou rode `implement --no-loop`. Com `none`, o loop roda, cada briefing leva `* project knowledge: none in this project (analyze has not run)` no lugar dos caminhos da base, e o relatório do audit e o corpo do PR trazem a linha `Knowledge base: none ...`.
2. Briefing do executor com todo check do DoD e todo critério que o auditor vai cobrar, o anti-escopo decidido com `who-reads.mjs` (que acha quem usa cada arquivo em qualquer linguagem e marca com `maybe` ou `word` a linha que não consegue decidir, para a orquestradora ler), e `check-briefing.mjs` (com `--pair` no briefing do auditor) antes do despacho. No despacho de cada parte, `rules-lock.mjs record` grava no ledger o hash da spec inteira (`Spec lock:`), que fica congelada durante a parte; cada parte trava a própria spec no mesmo ledger da feature. Desde a 1.20, o `check-briefing.mjs` para quando o briefing aponta um arquivo da base (`index.md`, `conventions.md`, `decisions.md` ou um doc de `patterns/`) que não existe na raiz do projeto, dada por `--root <pasta>` ou achada pelo topo git da pasta do briefing, e numa worktree sem a base dá o mesmo comando de cópia do `preflight.mjs`.
3. Conferência de fora depois de cada rodada: status e diff lidos, suíte e verificador de tipos rodados pela orquestradora, `perimeter.mjs` contra os globs do briefing e `rules-lock.mjs check` contra o último `Spec lock:` daquela spec no ledger. Numa feature dividida, cada parte trava a própria spec no mesmo ledger; o `record` de uma spec nova só passa enquanto toda outra spec travada continua valendo, então spec renomeada, copiada por cima ou escrita com outro caminho pede `Decision:`. A trava é o sha256 dos bytes da spec, sem normalizar nada, então qualquer mudança na spec, regras incluídas, conta. Se a spec mudou sem decisão registrada, a rodada para: ou a mudança é desfeita, ou uma linha no ledger que comece com `Decision:` cita o hash novo da spec, com o motivo; essa linha aceita só a mudança da frente, e o `rules-lock.mjs record` roda de novo logo depois dela. A decisão mora no ledger, nunca na spec, porque escrita na spec ela mudaria o hash. Uma base copiada para a worktree e não rastreada (`index.md`, `conventions.md`, `decisions.md` e os documentos Markdown sob `.vibeflow/patterns/`; outro arquivo ali é mudança) fica fora do perímetro e do pacote de revisão sozinha, contada na linha `Knowledge base left out:`; base rastreada que mudou continua sendo mudança. Suíte ou tipos vermelhos devolvem a rodada a um executor novo uma vez; da segunda vez, a parte para e vai para você.
4. Audit numa sessão nova, a partir do pacote do `review-package.mjs`. Cada finding diz como se chega nele. PASS fecha a parte; abaixo de PASS vem a triagem do passo 5.
5. Triagem e conserto: antes de abrir uma rodada, a orquestradora decide o que vale consertar. Causa `spec` e mudança de escopo vão para você primeiro, e `low` vira follow-up. Teste vermelho e achado do Critical Gate vão direto para o conserto (o do Gate só sai com o seu override), e, com o catálogo de rules ligado, também a rule antiga que a parte quebrou. Os outros `defect` e `risk-gap` passam por duas perguntas, nesta ordem:
   - Acontece no uso normal, ou alguém de fora consegue provocar (uma mensagem, um arquivo recebido, um pedido de rede)? Se não, por exemplo porque exige editar à mão o que o programa guarda, é `limit`: fica escrito nos limites da spec e na documentação do usuário, quando existe, sem conserto, teste novo nem re-audit. Na dúvida, a resposta é sim. Com o catálogo de rules ligado, o limite novo numa rule que você aprovou volta para você: ela só entra no arquivo depois do seu sim.
   - Quando acontece, perde ou expõe dado, mexe com dinheiro, envia algo, dá acesso, trava o trabalho de alguém ou deixa sem funcionar o que a spec pediu? Se sim, é `fix`; se não, é `follow-up`.

   Quando o que falta é só a prova, as perguntas valem para o defeito que o teste ausente deixaria passar. Cada resposta vira uma linha `Triage:` no ledger, com o motivo. Dos findings triados, só os `fix` vão para o executor, numa sessão nova, e o re-audit confere só o diff do conserto (`audit --reaudit <commit da rodada>`). A parte também termina quando todo finding aberto foi aceito como `limit` ou `follow-up`. Aceitar não vira PASS: a tabela de rodadas e o corpo do PR mostram o veredicto do relatório, e o PR lista os findings aceitos com o motivo.

**Tetos:** no máximo duas rodadas de conserto por parte; a terceira precisa do seu OK, pedido numa linha com o padrão declarado. O mesmo finding voltando pela mesma causa para a parte antes do teto. Rodada que termina acima de 400 mil tokens de contexto para a parte antes do próximo conserto, e a parte sai menor. Numa fronteira de parte, com o contexto da orquestradora acima de 50%, ela escreve a passagem no ledger e para; a próxima sessão retoma do ledger e do git.

**Commits:** com o OK, cada rodada é commitada na branch de feature (`git add -- <caminhos>` e `git commit -- <caminhos>`, nunca `--no-verify`), com os arquivos do loop que o `git status` lista (o que o git ignora fica fora), então o último commit de uma parte é a base da próxima. Sem o OK, nada é commitado: o loop roda uma parte, para no primeiro veredicto e deixa o trabalho para você.

**Artefatos no projeto:**
- `.vibeflow/loop/<feature>.md`: o ledger (estado, tabela `## Rounds` que o `stats` lê, linhas `Triage:` e `Decision:`, follow-ups, passagem) e `.vibeflow/loop/config.md`;
- `.vibeflow/briefings/<feature>-<parte>-<papel>[-<n>].md`: um briefing por rodada;
- `.vibeflow/progress/<feature>-<parte>.md`: o progresso do executor e de cada conserto, com a linha final `State: final` (ou `State: final · fix <n>`);
- `.vibeflow/reviews/`: os pacotes de revisão e o corpo do PR, material de trabalho que o `.vibeflow/.gitignore` do `analyze` deixa fora do git;
- `.vibeflow/audits/<feature>-<parte>-audit.md` e `-reaudit-<n>.md`;
- as sondas, na pasta de testes do projeto enquanto a parte roda; no PR ficam só as que pegaram um defeito, no arquivo de teste do módulo quando couber.

**Quais sondas ficam:** durante a parte, o arquivo de sondas roda com a suíte, e é ele que deixa o re-audit barato. Antes do PR, só fica a sonda que pegou um defeito que nenhum outro teste pega: ficou vermelha num defeito real do código entregue, ou num defeito plantado (sabotagem ou mutante) em código de risco ou coberto por regra. Se duas pegam o mesmo defeito, fica uma. A pega de uma sonda de parte anterior ganha linha própria no `### Probes` do relatório da parte atual, e basta um relatório citar a pega para a sonda ficar. Sonda que fica vermelha na conferência de fora pegou um defeito real: a orquestradora registra no ledger e no briefing seguinte, e o auditor ou reauditor julga a pega. A que fica vai para o arquivo de teste do próprio módulo, quando couber. Sonda de finding aberto fica com o marcador de falha esperada. As outras saem da suíte, e o caso continua descrito no relatório. A regra completa está em `principles.md`, "Pruning rule for audit probes"; depois de um audit à mão com `--probes`, quem a aplica é você.

**Fim no modo empresa:** com todas as partes terminadas (em PASS ou com os findings abertos aceitos na triagem), a orquestradora roda o `check-probes.mjs`, tira da suíte as sondas que não ficam, roda a suíte e a checagem de tipos de novo (se uma ficar vermelha, a sonda que causou isso volta para onde estava, e o motivo vai para o ledger) e depois roda a suíte no ambiente da CI quando sua máquina é diferente (por exemplo um container da imagem da CI com a rede desligada, sobre um clone tão raso quanto o checkout da CI; quando não dá, o PR diz por quê). Quando a CI testa o commit de merge do PR com a base, a suíte roda sobre a branch de feature com a branch padrão mergeada: como o git recusa esse merge num clone raso, o merge se faz num clone com a história inteira, e a suíte roda num segundo clone desse merge, tão raso quanto o checkout da CI. Depois a orquestradora faz o push e abre o PR com `gh`, com o corpo preenchido do `pr-body.md` a partir do ledger, dos relatórios e dos progressos, nunca de memória; as sondas e a evidência do DoD citam só teste que está no PR, no caminho atual, das sondas removidas desta feature vai só o número, e a sonda antiga removida, que já estava na branch padrão, vai com nome e motivo. O PR sai em rascunho ou pronto conforme a convenção do repositório (template de PR, CONTRIBUTING ou sua resposta registrada); sem convenção, sai em rascunho, registrado como `Decision:`. Depois o `watch-pr.mjs` espera as checagens da CI, chamado com `--repo <origin host>/<owner/repo>`, o host do remoto `origin` que o `gh auth status --hostname <origin host>` validou, na mesma forma no github.com e no GitHub Enterprise. Cada checagem conta pelo estado, em três listas escritas no script: verde (`SUCCESS`, `NEUTRAL`, `SKIPPED`), falhou (`FAILURE`, `ERROR`, `TIMED_OUT`, `CANCELLED`, `ACTION_REQUIRED`, `STARTUP_FAILURE`, `STALE`) e pendente (`PENDING`, `IN_PROGRESS`, `QUEUED`, `EXPECTED`, `WAITING`, `REQUESTED`). Estado fora das três (checagem terminada sem conclusão, estado que o script não conhece, checagem sem estado) nunca é verde: quando nada mais está pendente, a vigia sai com 1 e nomeia a checagem e o estado na linha `failed:`; `NEUTRAL` e `SKIPPED` aparecem pelo nome na linha de fim. O relatório final traz o link, os veredictos, o resultado das checagens, as decisões e os follow-ups. A orquestradora lê a saída do `watch-pr.mjs` pelo código, nunca pelo texto do erro: 64 é chamada recusada (argumento errado da própria orquestradora, ou Node.js abaixo de 18), e ela corrige a chamada e vigia de novo, uma vez; 69 (`gh` ausente ou sem permissão de execução), 77 (`gh` sem login, ou credencial recusada pelo GitHub) ou um segundo 64 deixam as checagens sem vigia, e o relatório final diz isso, com a linha de erro, e dá o `gh pr checks <número> --watch` para você acompanhar.

**O PR precisa de GitHub e `gh`:** o fim em modo empresa abre o PR pelo `gh`, então precisa de um remoto no GitHub (ou GitHub Enterprise) e de `gh auth status` ok para o host dele. A linha `pr ending` do `preflight.mjs` avisa antes do primeiro despacho. No GitHub Enterprise, a vigia das checagens recebe o host do `origin` no `--repo`; essa forma com host foi provada só com um `gh` falso, não num GitHub Enterprise de verdade. Sem isso, o loop roda igual e, no fim, empurra a branch e grava o corpo em `.vibeflow/reviews/<feature>-pr-body.md`, para você abrir o PR ou MR à mão.

**Limites:** o PR é o fim do trabalho do agente. Ele nunca faz merge, nunca faz deploy, nunca aplica migração em ambiente compartilhado e nunca lê produção. Medição com dado real usa homologação ou dado anonimizado entregue pelo time.

**O kit:** fica em `plugins/vibeflow/skills/implement/loop/` (no Cursor, `.cursor/skills/vibeflow-implement/loop/`; no Copilot, `.github/vibeflow/loop/`; no OpenCode, `.opencode/skills/implement/loop/`, ao lado da skill `implement`; no Hermes, como no Codex, dentro do plugin instalado): os nove princípios do loop, os quatro modelos de briefing, o fluxo da orquestradora, o modelo do corpo do PR (com a tabela `## Rules`, lida do `### Rules` do relatório final de cada parte, e, só com o catálogo de rules ligado, a seção `## Rule book`), os papéis, onze scripts Node sem dependência (`preflight`, `who-reads`, `check-briefing`, `perimeter`, `rules-lock`, `review-package`, `check-probes`, `rule-book`, `watch-pr`, `watch-round`, `loop-stats`), o formato do catálogo de rules e o que `gen-spec` e `implement` fazem com ele (`rule-book.md`), o que `audit`, `hotfix`, `quick` e `prompt-pack` fazem para mantê-lo (`keep-rules.md`) e, desde a 1.25, o texto que só um modo ou um estado raro de uma skill lê, cada arquivo lido inteiro quando o modo aparece: `knowledge-base.md` (a base de conhecimento fora do estado `present`, lido por `gen-spec`, `implement`, `quick`, `prompt-pack` e `audit`), `audit/reaudit.md`, `audit/consolidate-hotfixes.md`, `audit/sabotage-and-probes.md` (as etapas 6 e 7 do `audit` e a restauração de uma sabotagem em andamento), `analyze/scope.md`, `analyze/satellite.md`, `analyze/architect-memory.md` (a fase 5 do `analyze`, a memória do `architect` no Claude Code) e `teach/import.md`. O `README.md` do kit diz o que cada script faz e o que cada código de saída significa. Os scripts precisam de Node.js 18 ou mais novo e saem com 64 abaixo disso, todos sem exceção, e também quando não conseguem rodar, para um erro nunca se passar por veredicto, com as exceções que o `README.md` do kit dá: o `review-package.mjs` sai com 2 em todo erro, o `preflight.mjs` sai com 2 (parar) num caminho que não é repositório git, e o `watch-pr.mjs` guarda o 64 para argumento errado e sai na primeira leitura com 69 quando o `gh` não está instalado ou não pode ser executado, e com 77 quando não tem login ou quando o GitHub recusa a credencial (`gh` sai com 1 e `HTTP 401` no erro), dizendo o que fazer (sem login, rodar `gh auth login`; com a credencial recusada, rodar `gh auth login`, com `--hostname <host>` fora do github.com, ou, quando uma delas está definida, trocar o token nas variáveis que o `gh` lê para aquele host antes do login guardado: `GH_TOKEN` e `GITHUB_TOKEN` no github.com e num host `ghe.com`, `GH_ENTERPRISE_TOKEN` e `GITHUB_ENTERPRISE_TOKEN` num GitHub Enterprise Server), porque esperar não conserta nenhum desses casos; qualquer outra falha de leitura (`gh` com saída 1 sem `HTTP 401`, um 403, rede, um 5xx) é repetida até o teto. O `watch-pr.mjs --repo` aceita `<owner/repo>` e `<host>/<owner/repo>`, as formas que o `gh --repo` aceita, e qualquer outra forma sai com 64. O `check-probes.mjs --dir` aceita pasta relativa à raiz do repositório ou absoluta, as duas resolvidas por links simbólicos, e sai com 64, dizendo o motivo, para pasta que não existe, que não é pasta ou que fica fora do repositório. O `preflight.mjs` não imprime credencial de URL nenhuma: de toda URL que imprime (o `origin` em qualquer forma e cada `--probe-url`) sai tudo entre `<esquema>://` e a última `@`, espaço incluído, e, numa URL sem esquema, tudo até a última `@` (a parte de usuário de um remoto `usuário@host:caminho`, ou um `usuário:senha@host/caminho`); um caminho com `@` perde mais que a credencial. O `preflight.mjs --power` (bateria, tampa e sono) é só do macOS. Plataformas: testado em macOS e Linux (os scripts do kit e a suíte de testes do repositório); Windows não foi medido.

## A pasta `.vibeflow/`

Essa é a base de conhecimento do projeto. Tudo aqui é gerado e atualizado pelos comandos Vibeflow.

```
.vibeflow/
├── .gitignore        # Escrito pelo analyze: versiona a base, deixa fora os papéis de cada feature
├── index.md          # Overview: stack, estrutura, budget, lista de patterns
├── conventions.md    # Convenções de código com exemplos reais
├── decisions.md      # Log de decisões arquiteturais (newest first)
├── rules.md          # Opcional: o que o produto promete, aprovado por você
├── patterns/         # Um doc por padrão descoberto (com código real)
├── prds/             # PRDs do discover
├── specs/            # Specs do gen-spec
├── prompt-packs/     # Prompt packs prontos para uso
├── hotfixes/         # Docs de rastro do hotfix (um por bug)
├── audits/           # Relatórios de auditoria e re-auditoria
├── loop/             # implement --loop: ledgers e config.md
├── briefings/        # Um briefing por rodada do loop
├── progress/         # Progresso do executor e dos consertos
└── reviews/          # Pacotes de revisão e o corpo do PR (material de trabalho, fora do git)
```

**Num time, a base de conhecimento vai para o git; os papéis de cada feature, não.** Toda rodada do `analyze`, a incremental inclusive, grava o `.vibeflow/.gitignore` que falta, e ele versiona `index.md`, `conventions.md`, `decisions.md`, `rules.md`, `patterns/`, `hotfixes/`, `loop/config.md` e `install.json` e deixa fora `prds/`, `specs/`, `prompt-packs/`, `audits/`, o resto de `loop/`, `briefings/`, `progress/` e `reviews/` (os pacotes de revisão, refeitos a cada auditoria, e o corpo do PR). Ele não é gravado quando um desses papéis já está versionado, nem quando uma regra como `.vibeflow/*` na raiz ou no `.git/info/exclude` já deixa a base fora, porque ele a desfaria; o fecho do `analyze` diz por que não gravou e, com papel versionado, lista os caminhos e oferece seguir versionando ou tirá-los com `git rm -r --cached` e rodar o `analyze` de novo (no pull seguinte, os arquivos somem da cópia de cada colega; o histórico guarda). Isso vale para um repositório seu ou de um time que usa o Vibeflow. Num repositório de um time que não adotou o Vibeflow, deixe a pasta inteira fora com uma linha `.vibeflow/` no `.git/info/exclude`. A cópia que o audit faz antes de sabotar nunca fica em `.vibeflow/`: vai para uma pasta temporária fora do projeto e é apagada quando o arquivo volta e o hash confere.

**O catálogo de rules:** `.vibeflow/rules.md` é um arquivo opcional com o que o produto promete, uma rule por bloco: a frase, a fonte, onde ela mora no código, o teste que a prova e quem aprovou. Só vale com a linha `<!-- vibeflow:rules -->` dentro. O kit do loop traz o formato (`rule-book.md`) e um script que lê o arquivo sem ninguém abri-lo inteiro (`rule-book.mjs`): `find` dá as rules que uma mudança alcança e os testes a rodar, `show` mostra uma rule pelo id, e `check` diz onde o arquivo não bate com o código ou, com `--base <commit>`, com o que foi aprovado. O `gen-spec` pede a sua aprovação para o que uma feature muda nele, e o `implement` escreve, no fim, o que foi aprovado e provado. Daí em diante, toda mudança mantém as rules que alcança: `implement` e `hotfix` as procuram antes e depois do código, `quick` e `prompt-pack` as levam no pack, e o `audit` diz de cada uma se foi mantida ou quebrada. Quem muda uma promessa é você: o comando que não consegue manter uma rule pergunta ou para, e não mexe na frase nem no teste para o código passar. Para ligar, crie o `.vibeflow/rules.md` da raiz do repositório, com o título `# Rules` e a linha da marca, ou rode [`analyze --rules <área>`](#vibeflow-analyze), que o cria com o que uma área do projeto já faz. Quem não tem o arquivo não percebe diferença.

**Numa worktree do git:** a base de conhecimento é o que o `analyze` escreve (`index.md`, `conventions.md`, `decisions.md` e `patterns/`), e o sinal dela é o `.vibeflow/index.md`, que só o `analyze` escreve; uma `.vibeflow/` só com `specs/` ou `prds/` não é base. Com a pasta fora do git, uma worktree nova (`git worktree add`) nasce sem a base, que continua no checkout principal. Desde a 1.20, `gen-spec`, `implement`, `quick`, `prompt-pack` e `audit` decidem, antes de escrever qualquer coisa, um de três estados: `present` (o `index.md` está na raiz deste checkout), `missing here` (não está, este checkout é uma worktree ligada e o checkout principal, o caminho da primeira linha `worktree` de `git worktree list --porcelain`, tem o `index.md`; numa worktree de submódulo essa linha é a pasta git do submódulo, `<super>/.git/modules/<x>`, e o checkout principal é o `core.worktree` dela) e `none` (nem aqui nem no checkout principal, o que inclui o próprio checkout principal sem `index.md` e uma pasta fora do git; base deixada em outra worktree ligada também cai aqui). No `missing here` o comando para, e a primeira linha da resposta é `Knowledge base missing in this worktree: <main>/.vibeflow/index.md exists in the main checkout.`, seguida do comando que copia a base, para rodar da raiz da worktree:

```
mkdir -p .vibeflow && cp -RL '<main>/.vibeflow/index.md' '<main>/.vibeflow/conventions.md' '<main>/.vibeflow/decisions.md' '<main>/.vibeflow/patterns' .vibeflow/
```

O comando lista só os itens que o checkout principal tem, nessa ordem, cada caminho entre aspas simples. O `-L` copia o arquivo para onde aponta um link simbólico, então um `index.md` que é link chega inteiro. O `cp -RL` grava por cima de um `conventions.md` ou `decisions.md` que já esteja na worktree: sem o `index.md`, a cópia que vale é a do checkout principal, então uma edição feita só na worktree num desses arquivos se perde. Copiada a base, rode o comando de novo. Um catálogo de rules ligado (`rules.md`) que o git não leva entra por último nesse comando, quando a worktree não tem um; se a base já está aqui e só ele falta, os comandos que o leem o copiam sozinhos. O que a obra escrever numa cópia que o git ignora some com a worktree, e o `rule-book.mjs check` lembra de levar para o checkout principal. Já um catálogo versionado que a branch não tem está desligado nela, e ninguém o traz. Para seguir sem ela, diga isso na conversa: o comando roda então como no `none`, e não há flag para isso. No `none`, o comportamento é o de antes: o aviso de que o resultado melhora depois do `analyze`, e o trabalho segue. Desde a 1.25, o caso do submódulo, o do host sem shell e o comando de cópia moram no `knowledge-base.md` do kit do loop, que esses comandos leem quando a base não está `present`: sem o kit instalado, o `missing here` ainda para com a mesma primeira linha, e a resposta diz que o kit não está instalado e como instalá-lo, no lugar do comando de cópia; numa worktree de submódulo ou num host sem shell, o comando não acha o checkout principal e segue sem a base, dizendo que o kit não está instalado. Até a 1.19, os comandos olhavam só se a pasta `.vibeflow/` existia, e a worktree sem base rodava como projeto sem `analyze`. No loop, a palavra da pessoa não basta: ver [O loop de execução](#o-loop-de-execução).

## Guardrails

Regras que estão sempre ativas, independente do comando:

| Regra | Detalhe |
|-------|---------|
| No DoD, no work | Toda task precisa de 3-7 checks binários |
| Minimum change | Fecha o DoD. Nada além. |
| Sem refactoring fora do escopo | Sem cleanup "porque sim" |
| Budget | ≤ 6 arquivos por task (default). ≤ 4 para quick. |
| Nova dependência | Justifique em 1 linha |
| Abstração | Só com 2+ usos reais |
| Anti-escopo | Explícito. O que você *não* faz importa. |
| Testes obrigatórios | Se os testes falham, a task não está feita |

## Dicas

- **Rode `analyze` antes de tudo.** Sem a base de conhecimento, os outros comandos funcionam mas produzem resultados piores. Numa worktree do git, copie a base do checkout principal antes: sem ela, `gen-spec`, `implement`, `quick`, `prompt-pack` e `audit` param e dão o comando de cópia (ver [A pasta `.vibeflow/`](#a-pasta-vibeflow)).
- **`discover` não é obrigatório.** Se a ideia já está clara, pule direto para `gen-spec`.
- **`quick` é o atalho do dia a dia.** Para tasks que cabem em 4 arquivos, não precisa do pipeline completo.
- **O prompt pack é agent-agnostic.** Copie e cole em qualquer agente de IA — Codex, Copilot, Cursor, Claude Code, OpenCode, ChatGPT, etc.
- **`teach` mantém o conhecimento vivo.** Depois de aprender algo novo sobre o projeto, ensine o `.vibeflow/`.
- **`audit` é o quality gate.** Rode sempre depois de implementar. Se falhar, use o prompt pack incremental que ele gera.
- **Tudo responde no idioma do input.** Escreva em português, receba em português. Termos técnicos em inglês são ok.

## Baseline dos prompts

Os prompts do vibeflow são escritos para a geração frontier de 2026: enunciam a
regra uma vez, sem CAPS de ênfase e sem repetir conhecimento que o modelo já
tem, e deixam julgamento onde um roteiro só chutaria. Eles funcionam melhor nos
modelos atuais. Se um comando se comportar mal num modelo antigo, isso é
regressão e merece uma issue — não um workaround local. Guia normativo de
estilo: `proposals/unhobbling-style.md`.

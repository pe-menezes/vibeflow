# Manual do Vibeflow

O Vibeflow é um conjunto de dez comandos para o agente de código que você já usa. Você diz como o produto tem de se comportar. O agente constrói tudo e confere uma vez, usando o que fez.

Para instalar, copie o comando do seu programa em [vibeflow.run](https://vibeflow.run/pt-br). Atualizar e remover estão em [docs/install.md](docs/install.md), e o mesmo pedido feito com e sem o Vibeflow, em [docs/example/](docs/example/), os dois em inglês.

O jeito de chamar muda com o programa. No Claude Code, `implement` é `/vibeflow:implement`. No Cursor, no Copilot e no OpenCode, é `/vibeflow-implement`. No Codex e no Hermes, peça com as suas palavras, como "usa o Vibeflow para implementar tal coisa". Os comandos não têm opções. O que você quer de diferente, você escreve no pedido.

## Uma vez por projeto, `analyze`

Se o projeto já tem código, comece por aqui. O agente lê o código e escreve uma página, `.vibeflow/index.md`, sobre como mexer ali do jeito que já se faz. Ela diz por onde passa uma mudança comum, de qual arquivo copiar, qual jeito antigo não copiar mais, como provar que funcionou e onde costuma dar errado. Se nada no projeto manda ler a página antes de mexer, ele põe uma linha no `CLAUDE.md` ou no `AGENTS.md` para isso.

No fim ele pergunta o que o código não conta, como o motivo de uma decisão. Responda, porque é assim que a página ganha o que só você sabe. Depois leia a página, que é curta, e corrija com `teach` o que estiver errado.

Rode de novo quando muito código mudar de lugar. Num projeto vazio, pule.

## A cada coisa nova, `implement`

Escreva o que você quer. O resto acontece nesta ordem:

1. Ele olha o projeto e pergunta o que falta para entender.
2. Ele mostra o plano em frases curtas. Ali está como vai funcionar, o que fica de fora, o que ele decidiu por você e o que vai contra uma regra do produto. A spec inteira, com um exemplo real para cada comportamento, fica em `.vibeflow/specs/`.
3. Ele espera o seu ok. Antes disso, nada é construído.
4. Ele constrói tudo de uma vez e usa o que fez, como você usaria.
5. Ele audita uma vez. Experimenta cada regra da spec no produto e dá a mudança a um agente novo, que não viu a conversa. O que prejudicaria quem usa é consertado ali mesmo.
6. Ele conta o que você já pode fazer, como experimentar, o que decidiu e o que ficou de fora.

Se a mudança é pequena, o plano são três linhas. Ele espera o seu ok do mesmo jeito.

Você entra em três momentos.

**No pedido, conte o problema.** Diga quem sofre com ele, o que acontece hoje, um caso real com hora e valor, e o que não pode acontecer nunca. O jeito de fazer fica com o agente. Um pedido bom é assim:

> Uma vez por mês, num sábado, o servidor do estoque fica desligado das dez da noite às duas da manhã. As tarefas dele param, e é para parar, mas sai aviso para vinte pessoas e ninguém mais abre. Quero marcar a parada antes, e nesse tempo ninguém recebe nada. No mês passado uma tarefa não voltou, e a gente só viu na segunda.

**No plano, procure o que você não pediu.** O mal-entendido costuma estar no que ele decidiu por você e no que fica de fora. Ali, corrigir custa uma frase.

**Na entrega, experimente e leia até o fim.** A última mensagem diz o que ele decidiu por você e o que ficou em aberto. Se algo ali incomoda, peça.

A spec fica guardada. Se você parar depois do ok, abra outra conversa quando quiser e peça `implement` com o caminho dela.

## Os outros comandos

| Comando | Use quando |
|---|---|
| `quick` | a mudança é pequena. Ele combina em três linhas, espera o ok e faz |
| `hotfix` | algo quebrou e alguém viu. Cole o erro ou diga como acontece. Ele acha a causa, conserta e deixa um teste |
| `discover` | você quer só pensar a ideia. Sai um PRD, em `.vibeflow/prds/` |
| `gen-spec` | você quer só a spec, para ler com calma ou mostrar a alguém |
| `audit` | você quer saber se um trabalho pronto pode ir ao ar. Ele conserta o que achar de sério. Se quer só a opinião, diga |
| `prompt-pack` | quem vai construir é outro agente ou outra ferramenta |
| `teach` | você quer que o projeto guarde uma coisa |
| `stats` | você quer saber o que as auditorias vêm mostrando |

Na dúvida entre `quick` e `implement`, veja se dá para contar a mudança em duas frases. Se der, use `quick`. Se no caminho ela se mostrar maior, ele avisa e passa para a spec.

## O que o produto promete, `rules.md`

O arquivo `.vibeflow/rules.md` guarda as decisões que toda mudança futura tem de respeitar. Cada uma é uma frase, com as suas palavras, a data e o motivo:

> Pausar uma tarefa nunca esconde que ela já estava quebrada: a tela continua dizendo desde quando. (14/11/2026, pausaram para parar o barulho, e o backup ficou uma semana parado sem ninguém ver.)

Uma regra entra quando você decide algo assim no meio de um `implement`, ou quando você ensina com `teach`. Conte sempre o motivo, porque é ele que ajuda a aplicar a regra num caso que ninguém previu.

Dali em diante, quando um pedido vai contra a regra, o agente tem de parar antes do código, citar a regra e perguntar. Só você pode mudá-la. Nenhum programa obriga: como o resto do Vibeflow, isso é um texto que o agente segue.

Regra é o que o produto promete a quem usa. O jeito de escrever o código fica no `index.md`. O `teach` põe cada coisa no lugar certo.

Num projeto que já existe, dá para começar por uma área, com um pedido como `analyze as regras da cobrança`. Ele escreve o que a cobrança faz hoje, uma frase por comportamento, e você diz quais são promessa.

## A pasta `.vibeflow/`

```
.vibeflow/
├── index.md        como mexer neste código
├── rules.md        o que o produto promete
├── prds/           ideias pensadas com o discover
├── specs/          o que foi combinado em cada entrega
├── audits/         o que cada auditoria respondeu, consertou e deixou aberto
└── prompt-packs/   trabalho escrito para outro agente
```

São arquivos de texto, e você pode editar qualquer um. Leve o `index.md` e o `rules.md` para o git se o repositório é seu ou se o time usa o Vibeflow. O resto é de cada entrega, e você decide. No Cursor, no Copilot e no OpenCode, o instalador deixa a pasta fora do git, a não ser que você instale com `--team`. Os detalhes estão em [What goes into git](docs/install.md#what-goes-into-git).

## Quando não usar

Mudança que cabe em duas frases não precisa de spec. Peça direto ao agente ou use `quick`.

O Vibeflow leva mais tempo e custa mais do que o agente sozinho, porque pergunta antes, confere usando e passa por uma segunda leitura. Na nossa avaliação, que foi pequena, foi cerca de um sexto a mais de tempo e um quarto a mais de dinheiro. Vale quando construir a coisa errada sai caro.

## Quem vem do 1.x

Atualize, rode `analyze` uma vez e siga. As specs antigas e o `rules.md` continuam servindo. O que saiu, o que ficou no lugar e como limpar as pastas antigas está em [Coming from 1.x](docs/install.md#coming-from-1x).

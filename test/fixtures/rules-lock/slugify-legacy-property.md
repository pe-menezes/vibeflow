# Feature: slugify

## Objetivo

Disponibilizar a exportação nomeada `slugify(text)` em `src/text.js` para converter strings em slugs ASCII previsíveis, preservando `greet` e sem adicionar dependências.

## Contexto

O projeto usa Node.js 22, ESM e testes com `node:test` e `node:assert/strict`, executados por `npm test`. Atualmente, `src/text.js` exporta apenas `greet(name)`; `test/text.test.js` contém o teste `greets a name`. Não há documentos em `.vibeflow/patterns/`; as convenções aplicáveis estão em `.vibeflow/conventions.md`.

O orçamento de `.vibeflow/index.md` é de até 3 arquivos. A implementação tocará apenas 2: `src/text.js` e `test/text.test.js`. Esta etapa cria somente esta spec; não implementa a função nem os testes.

## Definition of Done

1. `src/text.js` disponibiliza `slugify` como exportação nomeada ESM, junto de `greet`. O teste a criar `slugify exports a string helper` em `test/text.test.js` importa ambas e verifica `slugify('hello') === 'hello'`. A implementação de `greet` e o teste existente `greets a name` permanecem inalterados, e esse teste passa.
2. Strings são normalizadas com NFD, têm as marcas combinantes removidas e são convertidas para minúsculas, nessa ordem. O teste a criar `slugify normalizes Unicode marks and case` em `test/text.test.js` passa para todos os exemplos abaixo.
   Scenarios:
   WHEN a entrada é `'Crème Brûlée'` THE SYSTEM SHALL retornar `'creme-brulee'`.
   WHEN a entrada é `'Cafe\u0301'` THE SYSTEM SHALL retornar `'cafe'`, assim como para `'Café'`.
   WHEN a entrada é `'a\u1AB0b'` THE SYSTEM SHALL retornar `'ab'`, removendo também marcas fora de U+0300–U+036F.
3. Depois dessas transformações, cada sequência máxima de caracteres fora de `a-z` e `0-9` vira um único hífen, e todos os hífens das pontas são removidos. O teste a criar `slugify collapses separators and trims hyphens` em `test/text.test.js` passa para todos os exemplos abaixo.
   Scenarios:
   WHEN a entrada é `'---Olá, MUNDO!!! 123___'` THE SYSTEM SHALL retornar `'ola-mundo-123'`.
   WHEN a entrada é `'a__ -- / b'` THE SYSTEM SHALL retornar `'a-b'`.
   WHEN a entrada é `'東京 café 42'` THE SYSTEM SHALL retornar `'cafe-42'`.
   Property: for any string `s`, `slugify(s)` is empty or matches `^[a-z0-9]+(-[a-z0-9]+)*$`, and `slugify(slugify(s)) === slugify(s)`.
4. O teste a criar `slugify returns empty for empty or separator-only input` em `test/text.test.js` verifica que `''`, `'   '`, `'---___!!!'`, `'\t\n'`, `'😀'` e `'\u0301'` retornam exatamente `''`, sem lançar exceção.
5. Qualquer valor cujo `typeof` seja diferente de `'string'` lança `TypeError`, sem coerção. O teste a criar `slugify rejects non-string input` em `test/text.test.js` usa `assert.throws` com `TypeError` para chamada sem argumento, `undefined`, `null`, `0`, `false`, `{}`, `[]`, `() => {}`, `Symbol('x')`, `1n` e `new String('text')`.
6. A revisão do diff confirma exportações nomeadas ESM, indentação de dois espaços, ausência de dependências novas e de I/O de arquivos ou rede nos helpers. Apenas os dois arquivos previstos são alterados pela implementação; `package.json` permanece inalterado. `npm test` termina com código 0, incluindo todos os testes acima e o teste existente de `greet`.

## Escopo

- Adicionar a função síncrona e pura `slugify(text)` em `src/text.js` com o contrato definido no DoD.
- Ampliar `test/text.test.js` com os testes nomeados e os casos especificados, usando o runner e as asserções existentes.
- Preservar a exportação, a implementação e o comportamento de `greet`.

## Fora do escopo

- Dependências, arquivos auxiliares, alterações de configuração, scripts ou outros módulos.
- Transliteração adicional, normalização NFKD, regras por idioma, separadores configuráveis, limite de tamanho ou garantia de unicidade.
- Coerção de tipos, API assíncrona, I/O, alterações em `greet` ou refatorações alheias à função.
- Implementação nesta etapa, commit, push ou alterações fora deste repositório de exemplo.

## Decisões técnicas

- Validar `typeof text === 'string'` antes de chamar métodos de string. Lançar `TypeError` para qualquer outro tipo, inclusive objetos `String`; a mensagem da exceção não faz parte do contrato.
- Aplicar a sequência: `normalize('NFD')` → remover marcas com `/\p{M}+/gu` → `toLowerCase()` → substituir `/[^a-z0-9]+/g` por `'-'` → remover hífens nas pontas. A ordem mantém a normalização e o resultado ASCII consistentes com o pedido.
- Usar a categoria Unicode de marcas (`\p{M}`), suportada pelo runtime declarado, para abranger marcas combinantes além do bloco U+0300–U+036F. Não é necessário adicionar biblioteca.
- NFD não translitera todos os alfabetos ou caracteres: caracteres que continuarem fora de `a-z0-9` após a remoção de marcas e a conversão de caixa serão separadores. Isso evita regras adicionais fora do contrato.
- Deixar a mesma sequência de transformações produzir `''` para entradas vazias ou sem caracteres aproveitáveis; não introduzir um valor padrão.
- Usar exemplos determinísticos com `assert.equal` e `assert.throws`. Não há biblioteca de testes de propriedades, e nenhuma será adicionada.

## Padrões aplicáveis

- `.vibeflow/index.md`: helpers em `src/text.js`, testes via `npm test`, ESM e orçamento de até 3 arquivos.
- `.vibeflow/conventions.md`: exportações nomeadas, indentação de dois espaços, `node:test`, `node:assert/strict`, ausência de dependências e de I/O nos helpers, preservação de `greet`.
- `src/text.js` e `test/text.test.js`: seguir o estilo existente ao adicionar o helper e os testes. A feature não introduz um novo padrão arquitetural.

## Riscos

- Remover apenas marcas no intervalo U+0300–U+036F deixaria diacríticos de outros blocos como separadores. Mitigação: `\p{M}` e o caso `'a\u1AB0b'`.
- Normalizar depois de filtrar caracteres perderia letras acentuadas. Mitigação: ordem explícita das etapas e casos com formas composta e decomposta.
- Substituir separadores individualmente ou esquecer as pontas produziria hífens repetidos ou nas extremidades. Mitigação: casos com pontuação, espaços e hífens misturados.
- Coerção automática aceitaria entradas inválidas. Mitigação: validação de tipo antes das transformações e asserções de `TypeError`.

Risk code: none

## References

- `src/text.js` — arquivo indicado para exportar `slugify` e preservar `greet`.
- `test/text.test.js` — suíte indicada para os novos testes e para manter a regressão existente de `greet`.

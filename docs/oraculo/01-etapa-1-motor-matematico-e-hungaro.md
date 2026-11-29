# Etapa 1 — Motor Matemático (`0.0001`), Algoritmo Húngaro `BigInt` e Sanitização

**Arquivo alvo principal:** `backend/functions/oracleEngine.js` (e testes em `backend/functions/test/oracle.test.js`).
**Pré-requisito:** Nenhum (pode ser executada imediatamente).

---

## Problemas a Resolver Nesta Etapa

### 1.1 `[CRÍTICO]` Estouro da escala normalizada (`> 100.0000%`) e distorção por palavras de peso `<= 0`
- **Onde:** `calculateAffinity` em `backend/functions/oracleEngine.js` (linhas 556–628) e `round4` / `toMicro` (linhas 11–21).
- **Problema:**
  - `round4(-0.00001)` e `toMicro(-0.00001)` retornam `-0` (`Object.is(v, -0) === true`).
  - Palavras com peso `<= 0` (penalidade ou peso zero) incrementam `wordHits[sid]` e `wordPositions[sid]`, concedendo `wordPairSyncBonus` positivo e vantagem no desempate de palavras; enquanto isso, `maxWRaw` filtra `.filter(v => v > 0)`. Isso permite que `rawTotal` supere `maxPossible`, gerando notas normalizadas de `5.090%` ou `100.000.000%`.
  - Quando `maxPossible === 0` e `rawTotal < 0` com `normalizeScores: true`, o código cai no fallback `round4(rawTotal)` bruto, misturando pontos brutos com percentuais no mesmo ranking.
  - Notas normalizadas negativas não têm piso (`-100.0000`), podendo chegar a `-10.000.000.000%` quando `maxPossible = 0.0001`.
- **Correção exata:**
  1. Em `round4` e `toMicro`: normalizar `-0` com `return r === 0 ? 0 : r;`.
  2. Em `calculateAffinity`:
     - Só incrementar `wordHits[sid]` e adicionar a `wordPositions[sid]` quando a palavra escolhida tiver contribuição **estritamente positiva** (`basePts > 0`). Palavras com `basePts <= 0` afetam `wRaw[sid]` (penalidade/neutro), mas **não** contam como acerto a favor da ficha nem ativam `wordPairSyncBonus`.
     - Quando `rules.normalizeScores === true`:
       - Se `maxPossible > 0`: calcular `pct = (rawTotal / maxPossible) * 100` e aplicar clamp `Math.min(100, Math.max(-100, pct))` antes de `round4`.
       - Se `maxPossible <= 0`: se `rawTotal === 0`, score é `0`; se `rawTotal < 0`, normalizar na escala `[-100, 0]` proporcional à maior penalidade possível da ficha (`minPossible < 0 ? Math.max(-100, (rawTotal / Math.abs(minPossible)) * 100) : -100`), mantendo todas as fichas na mesma escala `[-100.0000, +100.0000]`.
  3. Validar `requiredWordCount` dentro de `calculateAffinity`: se `!Number.isInteger(rules.requiredWordCount) || rules.requiredWordCount < 0`, lançar `Error('requiredWordCount inválido.')`.
  4. Limitar o tamanho bruto do array `selectedWordIds` recebido em `calculateAffinity` (ex.: se `Array.isArray(selectedWordIds) && selectedWordIds.length > MAX_WORDS * 2`, lançar erro) e rejeitar se contiver duplicatas ou itens não-string (`if (seenWords.has(wid)) throw new Error('Palavras duplicadas não são permitidas.')`).

### 1.2 `[CRÍTICO]` Loop infinito em `solveHungarianMaxBigInt` com pesos negativos diretos ou $N > K$
- **Onde:** `solveHungarianMaxBigInt` em `backend/functions/oracleEngine.js` (linhas 649–724).
- **Problema:**
  - A função não valida `1 <= n <= k`. Se chamada com `n === 0` ou `n > k`, entra em loop infinito.
  - `INF` é calculado como `(maxW + 1n) * BigInt(n + 2) + 1000000n`. Se a matriz contiver valores negativos grandes (`minW < 0n`), `cost[i][j] = maxW - weights[i][j]` chega a `maxW - minW`, que supera `INF` (ou `INF` fica negativo), corrompendo o algoritmo e travando o `do..while`.
- **Correção exata:**
  1. Validar no início de `solveHungarianMaxBigInt`: `if (!Array.isArray(weights) || weights.length === 0 || !Array.isArray(weights[0]) || weights.length > weights[0].length) throw new Error('Dimensões inválidas para matriz Húngara.');`.
  2. Calcular tanto `maxW` quanto `minW` na matriz (convertendo cada célula com `BigInt(weights[i][j])`).
  3. Definir `span = maxW - minW` (`>= 0n`) e `INF = (span + 1n) * BigInt(n + 2) + 1000000n`. Assim `cost[i][j] = maxW - BigInt(weights[i][j])` está sempre em `[0n, span]` e `INF` é garantidamente estritamente maior que qualquer caminho.

### 1.3 `[ALTO]` Falhas em `resolveBatchAssignments` (`maxSelectedWords`, `slotCode` duplicado e `tieBreakAudit`)
- **Onde:** `resolveBatchAssignments` e `resolveInstantAssignment` em `backend/functions/oracleEngine.js` (linhas 736–982).
- **Problema:**
  1. `maxSelectedWords` olha apenas `sub.selectedWordIds.length` (default `1`). Se `selectedWordIds` for omitido num teste unitário mas `wordPositions` ou `wordHits` estiverem preenchidos, `posBucket` e `wordBucket` ficam subdimensionados e vazam para `scoreMicro`.
  2. `submissions` com `slotCode` duplicado sobrescrevem `assignments[sub.slotCode]` silenciosamente.
  3. `hadAbsoluteCryptoTie` inverte `revRows` E `revCols` ao mesmo tempo. Em matrizes constantes $N \times N$, inverter linhas e colunas simultaneamente preserva a diagonal, gerando 100% de falso negativo para `crypto_random`.
  4. `hadWordOrderTieBreak` dispara falso positivo quando dois jogadores têm a mesma nota numa ficha, mesmo quando a alocação ótima por nota pura (`scoreOnly`) é única.
  5. `contenders` em `resolveBatchAssignments` só lista `won: true` na ficha atribuída (sem mostrar quem perdeu a disputa na ficha empatada), e em `resolveInstantAssignment` (`crypto_random`) `contenders` é omitido.
- **Correção exata:**
  1. Verificar unicidade de `sub.slotCode` no início de `resolveBatchAssignments` (lançar erro se houver duplicata).
  2. Calcular `maxSelectedWords` considerando o máximo entre `sub.selectedWordIds?.length`, `Number(template.scoringRules?.requiredWordCount || 0)`, qualquer posição `pos` dentro de `sub.wordPositions?.[sid]` e qualquer `Number(sub.wordHits?.[sid] || 0)` (sanitizando `wordHits` com `Math.max(0, Math.floor(Number(sub.wordHits?.[sid]) || 0))`).
  3. **Detecção exata de empate em `resolveBatchAssignments`:**
     - Para testar se existe outra alocação ótima com o **mesmo peso composto (`composite`)** (empate absoluto `crypto_random`): penalizar em `-1n` apenas as arestas `(r, chosenColInShuffled[r])` da solução escolhida (multiplicando a matriz composta por `2n` e subtraindo `1n` nas células escolhidas!). Se a soma composta original das células da nova solução empatar com a soma composta original da primeira solução, então **existe mais de uma bijeção ótima idêntica em nota + palavras + ordem** (`hadAbsoluteCryptoTie = true`)! Essa técnica algorítmica (penalização de $-1$ na solução ótima em pesos $\times 2$) é **100% exata em 1 única chamada extra ao Húngaro**, sem depender de `revRows`/`revCols`!
     - Da mesma forma, para testar se o desempate por palavras foi decisivo (`hadWordOrderTieBreak`): multiplicar a matriz `scoreOnly` por `2n` e subtrair `1n` nas células da solução vencedora `finalMap`. Se a nova solução tiver exatamente a **mesma soma de `scoreOnly`** que `finalMap` (ou seja, existia outra bijeção ótima empatada em nota pura, e as palavras decidiram entre elas!), então `hadWordOrderTieBreak = true`! Zero falsos positivos e zero falsos negativos!
  4. **Construção clara de `contenders`:**
     - No modo `batch`, quando houver desempate (`hadWordOrderTieBreak` ou `hadAbsoluteCryptoTie`), comparar `finalMap` com a solução alternativa empatada (`altMap`): para cada ficha/vaga onde `finalMap` e `altMap` divergem, incluir em `contenders` tanto o vencedor (`won: true` naquela ficha) quanto o concorrente que disputava aquela mesma ficha na solução alternativa (`won: false`), com seus respectivos `score`, `wordHits` e `wordPositions` naquela ficha!
     - No modo `instant` com `crypto_random`, popular também `contenders` para todos os `stillTied` (marcando `won: sid === chosenSheetId`).

### 1.4 `[ALTO]` Hardening de `cleanSlug`, `stripUndefined`, `cleanAttachment`, teto de 1 MiB, `generateSlotCode` e `buildPublicSlotPayload`
- **Onde:** `backend/functions/oracleEngine.js` (linhas 29–78, 127–385, 984–1055).
- **Correções exatas:**
  1. `RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty'])`:
     - Em `cleanSlug(value, fallback)`: rejeitar se `!s || s === '.' || s === '..' || /^__.*__$/.test(s) || RESERVED_KEYS.has(s) || !/^[A-Za-z0-9_-]{1,64}$/.test(s)`, retornando `fallback`.
     - Em `stripUndefined`: ignorar chaves em `RESERVED_KEYS` e usar `Object.prototype.hasOwnProperty.call(value, k)`.
  2. Em `validateAndNormalizeTemplate`:
     - Tratar string vazia `""` como ausente (` fallback`) em `clampDecimal`, `requiredWordCount` (rejeitar `typeof sr.requiredWordCount === 'boolean'` ou string vazia `""` ou decimal não-inteiro `Number(sr.requiredWordCount) % 1 !== 0`).
     - Garantir unicidade de IDs dentro de `sheet.attributes`, `sheet.derivedStats`, `sheet.abilities` e `sheet.flavorFields` (usando `Set` e sufixo numérico se repetir).
     - Validar `sheet.themeColor` contra `/^#[0-9A-Fa-f]{3,8}$/` (fallback `'#FF8C00'`).
     - Em `option.weights`: se o objeto enviado contiver alguma chave que não existe em `sheetIds`, lançar erro explícito (`Alternativa ${optId} aponta peso para ficha inexistente: ${k}`).
     - **Teto agregado de tamanho para o Firestore (1 MiB):** ao final de `validateAndNormalizeTemplate`, medir `Buffer.byteLength(JSON.stringify(result), 'utf8')`. Se exceder `600 * 1024` (600 KB), lançar `Error('O tamanho total do modelo excede o limite de 600 KB do Firestore. Reduza textos extensos ou use PDF anexado.')`.
  3. Em `cleanAttachment(raw)`:
     - Se `typeof raw.url !== 'string'` ou `raw.url.trim().length > 2048`, retornar `null` (não truncar URL!).
     - Validar com `new URL(url)`: exigir `parsed.protocol === 'https:'` (ou `http:` apenas quando `parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'`), sem `parsed.username`/`parsed.password`, sem espaços ou caracteres de controle/`"`/`<`/`>` na URL.
     - Validar `mimeType` em whitelist (`application/pdf`, `text/markdown`, `text/x-markdown`, `text/plain`), caindo para `'application/pdf'` se fora da lista.
  4. Em `sanitizePrefix` e `generateSlotCode`:
     - Em `sanitizePrefix`: aplicar `.normalize('NFD').replace(/[\u0300-\u036f]/g, '')` antes de `.toUpperCase().replace(/[^A-Z0-9]/g, '')` (assim `"ÓRÁCULO"` vira `"ORACULO"`).
     - Em `generateSlotCode(prefix, randomBytesFn)`: quando `randomBytesFn === crypto.randomBytes` (padrão), usar `crypto.randomInt(0, CODE_ALPHABET.length)` para eliminar 100% do viés de módulo (`256 % 31`); quando `randomBytesFn` customizado for injetado em testes, usar rejection sampling sobre os bytes (`b < 248`) com fallback.
     - Em `normalizeSlotCode(raw)`: se `typeof raw !== 'string'` ou `raw.trim().length > 64` ou `/[^A-Za-z0-9\s-]/.test(raw.trim())`, retornar `''` (rejeitando `../ORC-1234` ou payloads com lixo especial).
  5. Em `buildPublicSlotPayload(session, slotCode)`:
     - Verificar `if (!session?.slots || !Object.prototype.hasOwnProperty.call(session.slots, slotCode)) return { found: false };` (bloqueando `toString`/`constructor`).
     - No estado `revealed`, sanitizar o objeto `sheet` retornado para remover `attachment.storagePath`, remover `sharedDocument.storagePath`, omitir `unexpectedNarrative` quando `!slot.isUnexpectedAssignment`, e filtrar `matchedPairs` apenas para `[slot.assignedSheetId]` se estiver presente.

---

## Verificação da Etapa 1

```bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
node /Users/marcelopessoa/.gemini/antigravity/brain/998d2db8-b92b-4dc1-9005-a91d8ced5fc2/scratch/qa01_math.cjs
node /Users/marcelopessoa/.gemini/antigravity/brain/998d2db8-b92b-4dc1-9005-a91d8ced5fc2/scratch/qa02_word_order.cjs
node /Users/marcelopessoa/.gemini/antigravity/brain/998d2db8-b92b-4dc1-9005-a91d8ced5fc2/scratch/qa03_hungarian_scale.cjs
node /Users/marcelopessoa/.gemini/antigravity/brain/998d2db8-b92b-4dc1-9005-a91d8ced5fc2/scratch/qa04_blind_crypto.cjs
node /Users/marcelopessoa/.gemini/antigravity/brain/998d2db8-b92b-4dc1-9005-a91d8ced5fc2/scratch/qa05_template_validation.cjs
```

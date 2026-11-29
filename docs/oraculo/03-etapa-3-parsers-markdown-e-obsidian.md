# Etapa 3 — Renderizador Markdown, Importador de Documento Único e Exportador Obsidian

**Arquivos alvo:**
- `src/modules/oracle/renderMarkdown.tsx`
- `src/modules/oracle/markdownSheetParser.ts`
- `src/modules/oracle/obsidianExporter.ts`

**Pré-requisito:** Nenhum (independente do backend).

---

## Problemas a Resolver Nesta Etapa

### 3.1 `[CRÍTICO]` Loop infinito (OOM) com `\r`/`\u2028`/`\u2029` e `[ALTO]` ReDoS $O(N^2)$ em `renderMarkdown.tsx`
- **Onde:** `src/modules/oracle/renderMarkdown.tsx` (linhas 3–65, 102–115, 140–236).
- **Problemas:**
  1. `content.replace(/\r\n/g, '\n')` não converte `\r` isolado, `\u2028` ou `\u2029`. Quando uma linha começa com `# ` e contém `\r`, `trimmed.match(/^(#{1,4})\s+(.+)$/)` falha (pois `.` não casa com `\r`), e o loop de parágrafo na linha 228 recusa avançar `i` porque a linha começa com `# `, gerando loop infinito até esgotar a memória.
  2. `tokenRe` usa `\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)`, que sofre backtracking quadrático $O(N^2)$ em sequências longas de `[` sem `]`, e corta URLs que contêm parênteses equilibrados (como links da Wikipédia `_(disambiguation)`).
  3. O detector de tabela `/^\s*\|?[\s:-]+\|[\s|:-]*$/` sofre backtracking quadrático $O(N^2)$ em linhas com milhares de espaços e aceita linhas só com espaços e `|` (sem hífen `-`).
  4. Fórmulas de dados de RPG com asteriscos espaçados (`1d6 * 2 + 1d4 * 3`) viram `<em> 2 + 1d4 </em>`.
  5. Títulos `#####` (H5) e `######` (H6) não casam com `#{1,4}` e saem como texto literal `#####`.
  6. Tabelas com `\|` escapado perdem colunas; parágrafo seguido de tabela sem linha em branco engole a tabela.
- **Correções exatas em `src/modules/oracle/renderMarkdown.tsx`:**
  1. Normalizar quebras de linha no topo de `OracleMarkdownBody`: `const safeContent = String(content ?? '').replace(/\r\n?|\u2028|\u2029/g, '\n');`.
  2. Suportar cabeçalhos `#{1,6}` (`/^(\#{1,6})\s+([\s\S]+)$/`) e usar tags semânticas `<h1>`–`<h6>` (ou `<h3>`–`<h6>`) mantendo as classes visuais.
  3. Substituir o regex de separador de tabela por uma função linear `isTableSeparator(line: string): boolean` que exige `line.includes('|') && line.includes('-') && /^[\s|:-]+$/.test(line)`.
  4. Fazer split de linha de tabela respeitando pipes escapados `\|` (`line.replace(/\\\|/g, '\u0000')`, split por `|`, e restaurar `\u0000` para `|`), e no loop de parágrafo parar também se a linha atual e a seguinte formarem um cabeçalho de tabela (`isTableHeaderAt(lines, i)`).
  5. Garantir no final do loop de parágrafo: `if (paraLines.length === 0) { paraLines.push(lines[i].trim()); i += 1; }` — tornando **matematicamente impossível** qualquer loop infinito em `while (i < lines.length)`.
  6. Em `renderInline`:
     - Evitar backtracking usando `\[([^\]\[]+)\]` para o rótulo do link, suportar parênteses equilibrados de 1 nível na URL (`https?:\/\/(?:[^\s()<>]+|\([^\s()<>]+\))+`) e rejeitar aspas/tags (`"`, `'`, `<`, `>`).
     - Exigir que o itálico `*texto*` não tenha espaço logo após o `*` de abertura nem logo antes do `*` de fechamento (`\*(?!\s)([^*]+?)(?<!\s)\*`), preservando fórmulas de RPG como `1d6 * 2 + 1d4 * 3` intactas! Suportar também `***negrito e itálico***` e `~~tachado~~`.

### 3.2 `[ALTO]` YAML frontmatter vira ficha falsa e bugs de fence/number em `markdownSheetParser.ts`
- **Onde:** `src/modules/oracle/markdownSheetParser.ts`.
- **Problemas:**
  1. `formatScore4(-0.00001)` retorna `"-0.0000"`.
  2. `resolveSlotDisplayName` quebra com `TypeError: .trim is not a function` se `data[field.id]` for número bruto, e quando `intakeFields` existe mas todos estão vazios, varre `Object.values(data)` expondo chaves órfãs antigas.
  3. `parseSheetsFromSingleDocument` não remove YAML frontmatter inicial (`^---\n[\s\S]*?\n---\n`), transformando os metadados do Obsidian em uma ficha falsa.
  4. Linhas com ```` ```inline``` ```` travam `inFence = true` até o fim do arquivo, e fences `~~~` são ignorados.
  5. Quando o formato é `plain` (sem `#` na primeira linha), a primeira linha vira `name` mas também fica duplicada na primeira linha de `body`.
- **Correções exatas em `src/modules/oracle/markdownSheetParser.ts`:**
  1. Em `formatScore4`: `const clean = Math.abs(n) < 0.00005 ? 0 : n; return clean.toFixed(4);`.
  2. Em `resolveSlotDisplayName`: converter sempre com `String(data[field.id] ?? '').trim()`, e só usar o fallback `Object.values(data)` quando `!Array.isArray(intakeFields) || intakeFields.length === 0`.
  3. Criar helper `stripYamlFrontmatter(text: string): string`: se o texto começar na linha 1 com `---` e tiver um fechamento `---` (ou `...`) dentro das primeiras 40 linhas onde o bloco intermediário contém linhas no formato `chave: valor`, remover esse frontmatter inicial antes de dividir as fichas.
  4. Nos divisores (`splitByHorizontalRule` e `splitByHeadingLevel`): reconhecer fences tanto de crase (```` ``` ````) quanto de til (`~~~`), mas **ignorar** linhas que abrem e fecham crases na mesma linha (ex.: ```` ```inline``` ````).
  5. Quando a primeira linha não vazia da seção é usada como `name` (mesmo sem `#`), removê-la de `bodyLines` se houver mais linhas de conteúdo abaixo dela, evitando título duplicado no corpo.

### 3.3 `[ALTO]` Escape YAML, frontmatter duplicado e pipes de tabela em `obsidianExporter.ts`
- **Onde:** `src/modules/oracle/obsidianExporter.ts`.
- **Problemas:**
  1. `yamlSafe` não escapa `\` antes de `"`, gerando YAML inválido quando um título termina em `\` ou contém `\U` / `\"`.
  2. `tags: [rpg, limbo-os, oraculo, ${sheet.id}]` não sanitiza `sheet.id`.
  3. `exportSessionToMarkdown` insere o resultado completo de `exportSlotToMarkdown` (incluindo o bloco `---\n...\n---` de frontmatter) no meio do arquivo, o que vira um `<h2>` Setext gigante no Obsidian.
  4. Nomes de jogadores/fichas/atributos contendo `|` ou `\n` quebram as tabelas Markdown, e `unexpectedNarrative` com múltiplas linhas escapa do callout `> [!warning]`.
  5. `sheet.attachment?.pageRange || sheet.sharedPageRange` mistura `sharedPageRange` no anexo individual.
- **Correções exatas em `src/modules/oracle/obsidianExporter.ts`:**
  1. Em `yamlSafe`: escapar `\` primeiro (`.replace(/\\/g, '\\\\').replace(/\r?\n|\r/g, ' ').replace(/"/g, '\\"')`).
  2. Sanitizar a tag de `sheet.id` com `slugifyOracleId(sheet.id, 'ficha')`.
  3. Criar helper `tableCellSafe(val: string)`: `.replace(/\r?\n|\r/g, ' ').replace(/\|/g, '\\|').trim()` e aplicá-lo nas células de todas as tabelas Markdown (atributos e matriz de afinidade).
  4. Prefixar todas as linhas de `unexpectedNarrative` no callout com `> ` (`sheet.unexpectedNarrative.replace(/\r\n?/g, '\n').split('\n').map(l => \`> \${l}\`).join('\n')`).
  5. Adicionar opção `includeFrontmatter = true` em `exportSlotToMarkdown(input, options?: { includeFrontmatter?: boolean })`: quando chamado dentro de `exportSessionToMarkdown`, passar `{ includeFrontmatter: false }` para que cada ficha revelada entre como seção Markdown limpa sem frontmatter YAML duplicado no meio do documento.
  6. Separar documento individual e documento compartilhado: se `sheet.attachment` existir, usar `sheet.attachment.pageRange`; se `sheet.useSharedDocument && sharedDocument` existir, listar também o `sharedDocument` com `sheet.sharedPageRange || sharedDocument.pageRange`.

---

## Verificação da Etapa 3

```bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
npx tsx /Users/marcelopessoa/.gemini/antigravity/brain/998d2db8-b92b-4dc1-9005-a91d8ced5fc2/scratch/qa06_parser_exporter.ts
npx tsx /Users/marcelopessoa/.gemini/antigravity/brain/998d2db8-b92b-4dc1-9005-a91d8ced5fc2/scratch/qa07_markdown_render.tsx
```

# Etapa 4 — Superfície Pública do Jogador (`/oraculo`), Estado React e Rotas

**Arquivos alvo:**
- `src/oracle/OracleApp.tsx`
- `src/oracle/components/SlotAccessStep.tsx`
- `src/oracle/components/OracleQuestionnaireFlow.tsx`
- `src/oracle/components/OracleWaitStep.tsx`
- `src/oracle/components/OracleDossierStep.tsx`
- `src/App.tsx`
- `src/components/LoginScreen.tsx`
- `src/components/CharacterSelectionScreen.tsx`
- `public/robots.txt`

**Pré-requisito:** Etapa 3 concluída (`src/modules/oracle/*`).

---

## Problemas a Resolver Nesta Etapa

### 4.1 `[ALTO]` Soft-lock por IDs obsoletos no `localStorage` e estado React retido ao trocar de código em `OracleApp.tsx`
- **Onde:** `src/oracle/OracleApp.tsx` (linhas 52–207).
- **Problemas:**
  1. Ao carregar o rascunho de `localStorage` (`readDraft(code)`), `selectedWordIds` e `answers` não são filtrados contra as palavras (`res.syncWords`) e perguntas (`res.questions`) atuais da vaga. IDs obsoletos ficam invisíveis na lista mas contam em `selectedWordIds.length`, travando a seleção ou falhando no envio.
  2. Ao navegar de `/oraculo/COD1` para `/oraculo/COD2` (ou `/oraculo`), `submitError` não é limpo, estados internos dos subcomponentes (`OracleQuestionnaireFlow`, `OracleWaitStep`, `OracleDossierStep`, `SlotAccessStep`) não resetam porque faltam `key={slot.slotCode}` e `key={paramCode}`, e respostas fora de ordem de chamadas `loadSlot` concorrentes podem sobrescrever a vaga atual.
  3. Digitar novamente o mesmo código com erro em `SlotAccessStep` chama `navigate('/oraculo/COD1')` para a mesma rota; como `paramCode` não muda, o `useEffect` não roda `loadSlot` novamente.
- **Correções exatas em `src/oracle/OracleApp.tsx`:**
  1. Usar um contador `requestSeqRef = useRef(0)` em `loadSlot`: incrementar antes do `await oracleService.getSlot(code)` e ignorar o retorno se `seq !== requestSeqRef.current`.
  2. Em `loadSlot`: limpar `setSubmitError(null)` no início; se `!code`, limpar também `setAccessError(null)`, `setIntakeData({})`, `setAnswers({})`, `setSelectedWordIds([])`.
  3. Quando `res.status === 'pending'`, sanitizar o rascunho lido de `readDraft(code)`:
     - Filtrar `draft.selectedWordIds` mantendo apenas strings presentes em `new Set((res.syncWords || []).map(w => w.id))` e truncando em `res.requiredWordCount ?? 0`.
     - Filtrar `draft.answers` mantendo apenas `q.id` onde a alternativa escolhida existe em `q.options`.
     - Filtrar `draft.intakeData` mantendo apenas strings nos campos de `res.intakeFields`.
  4. Em `handleOpenCode(code)`: se `normalizeOracleCode(code) === paramCode`, chamar `void loadSlot(paramCode)` diretamente para permitir retentativa imediata do mesmo código!
  5. Ao alterar `intakeData`, `answers` ou `selectedWordIds`, limpar `submitError` (`if (submitError) setSubmitError(null)`).
  6. Passar `key={paramCode || 'empty'}` para `SlotAccessStep` e `key={slot.slotCode}` para `OracleQuestionnaireFlow`, `OracleWaitStep` e `OracleDossierStep`, garantindo reset completo de estados locais ao trocar de código.

### 4.2 `[MÉDIO]` Acessibilidade, tecla Escape e sincronização em `SlotAccessStep.tsx`, `OracleQuestionnaireFlow.tsx` e `OracleWaitStep.tsx`
- **Onde:** `src/oracle/components/SlotAccessStep.tsx`, `OracleQuestionnaireFlow.tsx`, `OracleWaitStep.tsx`.
- **Correções exatas:**
  1. Em `SlotAccessStep.tsx`: sincronizar `useEffect(() => { setCode(initialCode); }, [initialCode]);` e trocar `<a href="/">` por `<Link to="/">` do `react-router-dom`.
  2. Em `OracleQuestionnaireFlow.tsx`:
     - Adicionar listener de tecla `Escape` quando `confirmOpen && !submitting` para fechar o modal de confirmação.
     - Adicionar `role="radiogroup"` no container das alternativas de cada pergunta.
     - Exibir `submitError` também na etapa `intake` quando ela for a única/última etapa antes do envio.
  3. Em `OracleWaitStep.tsx`: adicionar listener `visibilitychange` para disparar `onRefresh()` imediatamente quando o jogador voltar para a aba, mantendo o polling de 8s com `useRef` estável para `onRefresh`.

### 4.3 `[MÉDIO]` Separação de `attachment` individual vs `sharedDocument` e `pageRange` em `OracleDossierStep.tsx`
- **Onde:** `src/oracle/components/OracleDossierStep.tsx` (linhas 80–90 e 230–275).
- **Problema:** Quando uma ficha possui `attachment` próprio sem `pageRange`, a expressão `sheet.attachment?.pageRange || sheet.sharedPageRange` exibe indevidamente o `sharedPageRange` no arquivo individual; e quando a ficha tem `attachment` próprio **e** `useSharedDocument: true`, o documento compartilhado da mesa fica oculto. Além disso, `ab.category.toLowerCase()` pode falhar se `ab.category` vier `undefined` em JSON customizado.
- **Correções exatas em `src/oracle/components/OracleDossierStep.tsx`:**
  1. Construir uma lista `documentsToRender` contendo:
     - Se `sheet.attachment` existir: `{ doc: sheet.attachment, pageRange: sheet.attachment.pageRange || '' }`.
     - Se `sheet.useSharedDocument && slot.sharedDocument` existir (e sua URL for diferente de `sheet.attachment?.url`): `{ doc: slot.sharedDocument, pageRange: sheet.sharedPageRange || slot.sharedDocument.pageRange || '' }`.
  2. Renderizar cada documento de `documentsToRender` com seu próprio botão de visualizar/abrir e seu próprio `pageRange` isolado.
  3. Proteger `(ab.category || '').toLowerCase()` no filtro de busca de habilidades.

### 4.4 `[BAIXO]` Navegação SPA (`<Link>`), rota `/oraculo/*` e `robots.txt`
- **Onde:** `src/App.tsx`, `src/components/LoginScreen.tsx`, `src/components/CharacterSelectionScreen.tsx`, `public/robots.txt`.
- **Correções exatas:**
  1. Em `src/App.tsx`: adicionar `<Route path="/oraculo/*" element={<OracleApp />} />` para que subcaminhos inesperados sob `/oraculo/` permaneçam no `OracleApp` em vez de cair no fallback `/*` do `Player`.
  2. Em `src/components/LoginScreen.tsx` e `src/components/CharacterSelectionScreen.tsx`: trocar `<a href="/oraculo">` por `<Link to="/oraculo">` do `react-router-dom`.
  3. Em `public/robots.txt`: adicionar `Disallow: /oraculo` e `Disallow: /terminal`.

---

## Verificação da Etapa 4

```bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
npm run lint
```

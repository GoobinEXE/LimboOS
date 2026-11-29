# Etapa 2 — Cloud Functions, Concorrência Transacional, Segurança Multi-Tenant e CSP

**Arquivos alvo:**
- `backend/functions/oracle.js`
- `backend/functions/index.js`
- `backend/firebase.json`

**Pré-requisito:** Etapa 1 concluída (`backend/functions/oracleEngine.js`).

---

## Problemas a Resolver Nesta Etapa

### 2.1 `[CRÍTICO]` Bloqueio do `<iframe src={pdf}>` pela Content-Security-Policy (`frame-src`) em produção
- **Onde:** `backend/firebase.json` (linha 20).
- **Problema:** `OracleDossierStep.tsx` exibe o PDF da ficha em um `<iframe src={effectiveDoc.url}>` cuja URL vem do Firebase Storage (`https://firebasestorage.googleapis.com/...` ou `https://*.firebasestorage.app`), mas o cabeçalho `Content-Security-Policy` em `backend/firebase.json` define `frame-src 'self' https://open.spotify.com https://www.youtube.com https://youtube.com https://accounts.google.com https://apis.google.com https://*.firebaseapp.com`.
- **Correção exata:** Adicionar `https://firebasestorage.googleapis.com https://*.firebasestorage.app` à diretiva `frame-src` em `backend/firebase.json`.

### 2.2 `[MÉDIO]` Qualquer jogador autenticado sem workspace provisionado consegue chamar `oracleCreateSession` com `wsId = próprio uid`
- **Onde:** `backend/functions/oracle.js` (`oracleCreateSession`, linhas 125–140).
- **Problema:** `assertGm(request, wsId)` em `backend/functions/index.js` retorna `{ role: 'owner' }` sempre que `request.auth.uid === wsId`, sem verificar se `workspaces/{wsId}` existe ou se o usuário possui `campaignId` válido na pasta. Assim, um jogador comum pode chamar `oracleCreateSession({ wsId: ownUid, templateData })` e alocar códigos na coleção global `oracleCodes/`.
- **Correção exata:**
  - Em `oracleCreateSession` (quando `access.role === 'owner'`): verificar se `workspaces/{wsId}` existe (`const wsSnap = await db.doc(\`workspaces/\${wsId}\`).get()`), OU se a campanha `normalizedCampaign` existe em `workspaces/${wsId}/campaigns/${normalizedCampaign}`, ou se o usuário tem `request.auth.token?.admin === true`. Caso nenhum exista, lançar `new HttpsError('permission-denied', 'Pasta do mestre não encontrada ou não inicializada.')`.
  - Além disso, se `resolvedTemplateId` for enviado junto com `templateData`, validar `if (!isId(resolvedTemplateId))` e ignorar/limpar `resolvedTemplateId` quando `templateData` inline for usado (`templateId: normalizedTemplate.id`), impedindo spoofing de `templateId` de outra campanha.

### 2.3 `[MÉDIO]` `oracleAddSlot` permite criar vaga em sessão `batch` já resolvida + TOCTOU com `oracleDeleteSession`
- **Onde:** `oracleAddSlot` e `oracleDeleteSession` em `backend/functions/oracle.js` (linhas 676–775).
- **Problema:**
  1. `oracleAddSlot` não verifica `if (session.mode === 'batch' && session.resolved)`, permitindo adicionar novas vagas via API mesmo depois de o lote já ter sido fechado e designado.
  2. `oracleDeleteSession` lê `sessionRef.get()` fora de transação e executa `batch.delete(...)`. Se `oracleAddSlot` rodar concorrentemente com `oracleDeleteSession`, a transação de `addSlot` pode recriar ou deixar 1 documento órfão em `oracleCodes/{codeHash}` após a deleção da sessão.
- **Correção exata:**
  1. Em `oracleAddSlot` (na pré-checagem e dentro da transação): se `session.mode === 'batch' && session.resolved`, lançar `new HttpsError('failed-precondition', 'Não é possível adicionar vagas a uma sessão em lote já designada.')`.
  2. Em `oracleDeleteSession`: executar a leitura e a deleção da sessão e de todos os `oracleCodes/{hash}` **dentro de `db.runTransaction`**, garantindo serialização atômica contra `oracleAddSlot` (zero códigos órfãos em corridas TOCTOU!).

### 2.4 `[MÉDIO]` `oracleSubmitSlot` ignora `field.maxLength` de `template.intakeFields` e não atualiza `resolutionMetrics` em envios tardios
- **Onde:** `oracleSubmitSlot` e `oracleResolveSession` em `backend/functions/oracle.js` (linhas 328–425 e 578–615).
- **Problema:**
  1. `oracleSubmitSlot` sanitiza `intakeData` com limite fixo `2000`, ignorando `field.maxLength` configurado no template (ex.: `80` ou `100`).
  2. Quando uma sessão `batch` é resolvida parcialmente (3 de 5 vagas) e a 4ª ou 5ª vaga envia depois (`resolved === true`), a vaga tardia recebe ficha do `availablePool`, mas `session.resolutionMetrics` continua congelado com a soma/mínimo/palavras das 3 primeiras vagas.
  3. Chamar `oracleResolveSession` em sessão `mode === 'instant'` retorna `"Nenhuma vaga foi preenchida ainda."` em vez de informar que a sessão é instantânea.
- **Correção exata:**
  1. Em `oracleSubmitSlot`: para cada `field` de `intakeFields`, truncar `intakeData[field.id]` em `Math.min(Math.max(Number(field.maxLength) || 400, 1), 2000)`.
  2. Em `oracleSubmitSlot`, quando `session.mode === 'batch' && resolved` (submissão tardia após resolução parcial): recalcular `resolutionMetrics` agregando todas as vagas agora `revealed` (`totalScore`, `minScore`, `firstChoicesHit`, `totalWordHits`).
  3. Em `oracleResolveSession`: verificar `if (session.mode !== 'batch') throw new HttpsError('failed-precondition', 'Apenas sessões em lote utilizam designação manual.');` antes de checar `submittedSlots`.

### 2.5 `[BAIXO]` Verificação de `linkedUid` opcional em `oracleSaveFlavor`
- **Onde:** `oracleSaveFlavor` em `backend/functions/oracle.js` (linhas 540–558).
- **Correção exata:** Se `slot.linkedUid` estiver preenchido e `request.auth?.uid` estiver presente mas for **diferente** de `slot.linkedUid` (outro usuário logado tentando sobrescrever a ficha de um colega), lançar `new HttpsError('permission-denied', 'Esta vaga está vinculada a outro participante.')`.

---

## Verificação da Etapa 2

```bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd /Users/marcelopessoa/CODES/LimboOS/backend/rules-tests
npm test
npm run test:functions
```

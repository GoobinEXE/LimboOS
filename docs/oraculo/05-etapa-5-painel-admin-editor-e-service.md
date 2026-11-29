# Etapa 5 — `OracleService.ts`, Painel Admin, Editor de Modelos e i18n

**Arquivos alvo:**
- `src/services/OracleService.ts`
- `src/admin/components/oracle/OraclePanel.tsx`
- `src/admin/components/oracle/OracleTemplateList.tsx`
- `src/admin/components/oracle/OracleTemplateEditorModal.tsx`
- `src/admin/components/oracle/OracleSessionCreatorModal.tsx`
- `src/admin/components/oracle/OracleSessionConsole.tsx`
- `src/i18n/locales/pt-BR/admin.json` e `src/i18n/locales/en/admin.json`

**Pré-requisito:** Etapas 1 a 4 concluídas.

---

## Problemas a Resolver Nesta Etapa

### 5.1 `[CRÍTICO]` `stripUndefined` em `OracleService.ts` destrói `serverTimestamp()` / `Timestamp` e URL do QR Code no Capacitor
- **Onde:** `src/services/OracleService.ts` (linhas 30–39, 114–116, 150–170).
- **Problemas:**
  1. `stripUndefined` faz `Object.entries(value)` em qualquer objeto não-array. Como `serverTimestamp()` (`FieldValue`) e `Timestamp` do Firestore são instâncias de classe, `stripUndefined` os transforma em `{}` vazios!
  2. Em `oracleSlotUrl(slotCode)`: no app nativo Capacitor (`capacitor://localhost` ou `http://localhost` nativo), `window.location.origin` gera links que os celulares dos jogadores não conseguem abrir.
  3. Em `saveTemplate`: `id.trim()` não sanitiza `/` nem caracteres inválidos de document ID.
- **Correções exatas em `src/services/OracleService.ts`:**
  1. Em `stripUndefined`: preservar intacto qualquer objeto cujo construtor não seja `Object` puro (`if (Object.getPrototypeOf(value) !== Object.prototype) return value;`). Assim `serverTimestamp()`, `Timestamp` e `Date` passam intactos!
  2. Em `oracleSlotUrl`: verificar se `window.location.origin` começa com `capacitor://` ou `ionic://`; nesses casos, usar `(import.meta.env.VITE_APP_URL as string | undefined)?.replace(/\/$/, '') || 'https://limboos.web.app'`.
  3. Em `saveTemplate`: sanitizar `docId = slugifyOracleId(id, \`oraculo-\${Date.now()}\`)` e substituir `setDoc(..., { merge: true })` por `setDoc(wsDoc(TEMPLATES_COL, docId), payload)` (documento completo normalizado, evitando que chaves antigas removidas de `sharedDocument` ou `weights` fiquem presas pelo `merge: true`).

### 5.2 `[ALTO]` Perda de foco no ID de `intakeFields`, reset de modais por snapshot do Firestore e paridade de validação no Editor
- **Onde:** `src/admin/components/oracle/OracleTemplateEditorModal.tsx`.
- **Problemas:**
  1. Na aba `Identificação` (linha 859), o container usa `key={`${field.id}-${idx}`}`. Digitar 1 caractere no input `ID` muda `field.id`, desmonta o componente e perde o foco do teclado.
  2. O `useEffect` de inicialização (linhas 79–91) tem `campaigns` e `template` nas dependências; qualquer atualização do Firestore reseta o formulário aberto e apaga as edições do mestre.
  3. `renameSheetId` no `onChange` impede apagar caracteres intermediários quando há colisão temporária ou `_` final.
  4. `validateAndSave` não valida limites superiores (`100` perguntas, `30` alternativas, `200` palavras, `20` `intakeFields`, teto de `600 KB`), nomes vazios de fichas (`s.name`), rótulos vazios de palavras (`w.label`), nem IDs duplicados.
  5. Trocar `opt.primary` para a mesma ficha que estava em `opt.secondary` mantém `opt.secondary === opt.primary`; e no modo avançado `0.0001`, zerar todos os pesos mantém `opt.primary` antigo ativo por baixo.
  6. `handleUploadSharedDoc` e `handleUploadSheetDoc` não validam tamanho (`< 25 MB`) nem extensão/MIME antes do upload e usam `draft` da closure em vez de `setDraft(prev => ...)`.
- **Correções exatas em `src/admin/components/oracle/OracleTemplateEditorModal.tsx`:**
  1. No `useEffect` de abertura: depender apenas de `[open, templateId]` (usando `useRef` para ler `template`, `isCoGm` e `campaigns` apenas no momento em que o modal abre ou troca de `templateId`).
  2. Na aba `Identificação`: usar `key={idx}` estável na linha da lista e aplicar `slugifyOracleId` com unicidade no `onBlur` (permitindo digitação livre no `onChange`). Fazer o mesmo para o input de `ID` da ficha (editar livremente e aplicar `renameSheetId` com slug + unicidade no `onBlur` ou ao trocar de ficha/salvar).
  3. Ao alterar `opt.primary` no modo simples: se `opt.secondary === nextPrimary`, limpar `secondary: null`. Quando o modo avançado `0.0001` (`opt.weights`) estiver ativo, definir `primary: null, secondary: null`.
  4. Em `handleUploadSharedDoc` e `handleUploadSheetDoc`: validar `file.size <= 25 * 1024 * 1024` e tipo permitido (`.pdf`, `.md`, `.txt`) antes de enviar; atualizar o estado com `setDraft((prev) => ...)` funcional.
  5. Completar `validateAndSave` para validar todos os limites do backend (`questions <= 100`, `options <= 30`, `syncWords <= 200`, `intakeFields <= 20`, `s.name.trim()`, `w.label.trim()`, unicidade de IDs e tamanho serializado `<= 600 KB`).

### 5.3 `[MÉDIO]` Correções em `OraclePanel.tsx`, `OracleTemplateList.tsx`, `OracleSessionCreatorModal.tsx` e `OracleSessionConsole.tsx`
- **Onde:** `src/admin/components/oracle/*`.
- **Correções exatas:**
  1. Em `OraclePanel.tsx`:
     - Em `handleImportJson`: sanitizar cada ficha importada garantindo arrays padrão (`attributes: []`, `derivedStats: []`, `traits: []`, `abilities: []`, `flavorFields: []`) para nunca quebrar a renderização se o JSON parcial omitir arrays internos.
     - Passar `scopedTemplates` (ou `templates` com fallback seguro) para `OracleSessionCreatorModal`.
  2. Em `OracleTemplateList.tsx`:
     - Para co-mestres (`isCoGm`), ocultar os botões de Editar e Apagar em modelos globais (`tpl.campaignIds === 'global'`), deixando apenas Duplicar, Exportar JSON e Criar Sessão (respeitando as regras do Firestore).
  3. Em `OracleSessionCreatorModal.tsx`:
     - Se `!open || !selectedTemplate`, não montar `OverlayPortal` com `open={true}` (passar `open={open && Boolean(selectedTemplate)}`), evitando scroll lock em página vazia.
     - No `useEffect` de abertura: depender apenas de `[open, initialTemplate?.id]` para que snapshots do Firestore não apaguem o formulário enquanto o mestre digita.
  4. Em `OracleSessionConsole.tsx`:
     - Trocar `const [detailSlot, setDetailSlot] = useState<OracleSlot | null>(null)` por `const [detailSlotCode, setDetailSlotCode] = useState<string | null>(null)` e derivar `const detailSlot = detailSlotCode ? session.slots?.[detailSlotCode] || null : null;`, mantendo o modal sempre sincronizado em tempo real e limpando-o ao trocar de sessão.
     - Substituir strings PT-BR hardcoded (`'Geral'`, `'pal.'`, `toLocaleString('pt-BR')`) pelas chaves de i18n e idioma ativo (`i18n.language`).

---

## Verificação Final (Todas as Etapas + 14 Scripts de QA)

```bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
npm run lint
npm run build
cd backend/rules-tests && npm test && npm run test:functions
node /Users/marcelopessoa/.gemini/antigravity/brain/998d2db8-b92b-4dc1-9005-a91d8ced5fc2/scratch/qa14_i18n_routes_audit.cjs
```

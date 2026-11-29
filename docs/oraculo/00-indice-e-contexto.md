# Plano Mestre de Correção e Hardening do Sistema Oráculo

Este diretório contém o plano de execução dividido em **5 etapas independentes e autocontidas** para corrigir os 30 apontamentos levantados pelos 14 subagentes de QA locais (`QA-01` a `QA-14`).

Se a execução for interrompida em qualquer ponto, basta entregar o arquivo da etapa pendente (junto deste índice) para o Claude, Cursor ou outra IA continuar exatamente de onde parou.

---

## Status das Etapas

- [x] **Etapa 1:** [01-etapa-1-motor-matematico-e-hungaro.md](file:///Users/marcelopessoa/CODES/LimboOS/docs/oraculo/01-etapa-1-motor-matematico-e-hungaro.md) — Motor matemático (`0.0001`), normalização, algoritmo Húngaro `BigInt`, auditoria de desempate e sanitização (`backend/functions/oracleEngine.js`).
- [x] **Etapa 2:** [02-etapa-2-cloud-functions-e-seguranca.md](file:///Users/marcelopessoa/CODES/LimboOS/docs/oraculo/02-etapa-2-cloud-functions-e-seguranca.md) — Cloud Functions transacionais, segurança multi-tenant e CSP de PDF (`backend/functions/oracle.js`, `backend/functions/index.js`, `backend/firebase.json`).
- [x] **Etapa 3:** [03-etapa-3-parsers-markdown-e-obsidian.md](file:///Users/marcelopessoa/CODES/LimboOS/docs/oraculo/03-etapa-3-parsers-markdown-e-obsidian.md) — Renderizador Markdown (loop `\r` e ReDoS), importador de documento único e exportador Obsidian (`src/modules/oracle/*`).
- [x] **Etapa 4:** [04-etapa-4-superficie-jogador-e-rotas.md](file:///Users/marcelopessoa/CODES/LimboOS/docs/oraculo/04-etapa-4-superficie-jogador-e-rotas.md) — Superfície pública `/oraculo`, estado React, rascunho `localStorage`, anexos híbridos e rotas (`src/oracle/*`, `src/App.tsx`, `public/robots.txt`).
- [x] **Etapa 5:** [05-etapa-5-painel-admin-editor-e-service.md](file:///Users/marcelopessoa/CODES/LimboOS/docs/oraculo/05-etapa-5-painel-admin-editor-e-service.md) — `OracleService.ts` (`serverTimestamp`), painel Admin, editor de modelos, console de sessão e i18n (`src/services/OracleService.ts`, `src/admin/components/oracle/*`, `src/i18n/locales/*`).

---

## Contexto Arquitetural Rápido (para qualquer IA)

- **Nome do módulo:** **Oráculo** (rota pública `/oraculo` e `/oraculo/:slotCode`; admin `/admin/content/oraculo` e `/admin/content/oraculo/modelos`).
- **Regra de domínio:** Questionário cego modular que designa **1 ficha única por jogador (`vagas <= fichas`)**. Não há referências a *Marvel*, *Convergência*, *Despertar* nem sistema de dados (`d616`/`d6`/`d20`).
- **Pontuação e desempate:**
  - Precisão de **4 casas decimais (`0.0001`, escala interna `SCORE_SCALE = 10000`)**.
  - Em caso de empate na nota até `0.0001`, vence quem selecionou **mais palavras-chave positivas referentes à ficha**; persistindo o empate, vence quem selecionou essas palavras **mais cedo na ordem de clique** (`#1 > #2 > #3 > #4...`).
  - Apenas em empate absoluto (mesma nota até `0.0001` e mesma ordem exata de palavras) o servidor usa sorteio criptográfico (`crypto.randomInt`).
- **Fichas híbridas:** Cada ficha (`OracleSheet`) aceita texto simples (`plain`), Markdown (`markdown`), PDF individual (`attachment`), vínculo ao PDF único compartilhado do modelo (`useSharedDocument` + `sharedPageRange`) e/ou blocos estruturados opcionais (`attributes`, `derivedStats`, `traits`, `abilities`, `flavorFields`).
- **Comandos de validação local (macOS):**
  ```bash
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
  npm run lint                                      # TypeScript (tsc --noEmit)
  npm run build                                     # Build Vite -> backend/dist
  cd backend/rules-tests && npm test                # Regras Firestore + Storage no emulador
  cd backend/rules-tests && npm run test:functions  # Cloud Functions + oracle.test.js no emulador
  ```

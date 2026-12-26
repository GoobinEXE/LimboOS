# AGENTS.md

> Guia de orientação para agentes de IA (Cursor, Copilot, Claude Code, etc.) trabalhando neste repositório.
> Leia este arquivo antes de editar código.

## O que é este projeto

**LimboOS** é um companion app web para campanhas de RPG de mesa. Jogadores interagem como **agentes** através de interfaces retro (walkman, Nokia, BIOS, Windows 95, Mac OS) para consumir **Intel** — conteúdo narrativo em áudio, texto, imagem, conquistas e, nos planos, vídeos e mapas interativos.

Não é um OS real: é uma **SPA fictícia** com imersão ARG, lore temporal (Limbo, fenda, bug do milênio) e painel administrativo para o mestre de jogo.

## Stack

| Camada | Tecnologia |
|--------|------------|
| UI | React 19, TypeScript, Tailwind CSS 4, Motion |
| Build | Vite 6 |
| Roteamento | React Router 7 |
| Backend | Firebase (Auth, Firestore, Storage, Analytics, Hosting) |
| Deploy | `npm run build` → `backend/dist` → Firebase Hosting |

## Repositórios relacionados (submódulos Git)

| Path | Conteúdo |
|------|----------|
| `backend/` | Firebase Hosting, rules, deploy (`LimboOS-backend`) |
| `mobile/` | App Flutter legado (`LimboOS-mobile`), substituído pelo shell Capacitor em `ios/` e `android/` |

Se `backend/` estiver vazio, inicialize submódulos: `git submodule update --init --recursive`.

## Estrutura do código

```
src/
├── App.tsx                 # Router: Player, Admin, Terminal
├── Player.tsx              # Entry fino do jogador (providers + shell)
├── main.tsx                # Entry point React
├── player/                 # Orquestração do app jogador
│   ├── context/            # PlayerSessionProvider + usePlayerSession/Playback
│   ├── hooks/              # auth, intel, sync, walkman playback, AppScreen history
│   ├── standard/           # Layout padrão (Ficha, Arquivo e módulos opcionais)
│   ├── components/         # ScreenRouter, WalkmanShell, NokiaLayout...
│   └── types.ts            # Contratos de context
├── admin/                  # Painel administrativo (/admin)
│   ├── AdminApp.tsx
│   └── components/         # Dashboard, campanhas, intel, mídia, users...
├── terminal/               # Terminal fictício ARG (/terminal)
├── components/             # UI compartilhada e mini-apps
│   ├── player/             # Walkman, Nokia, controles, fitas
│   └── campaign/           # Seleção de campanha, dossiê, segurança
├── services/               # Lógica de negócio (singletons)
├── store/                  # Firestore CRUD + auth/profile
├── types/                  # Modelos TypeScript
├── data/                   # Registros estáticos (campanhas, intel, achievements)
├── lib/firebase.ts         # Inicialização Firebase (Auth sem popup no app nativo)
└── lib/native/             # Ponte Capacitor: isNative, haptics, login nativo, status bar/splash

ios/, android/              # Shell Capacitor (webDir: backend/dist), config em capacitor.config.ts

sms/                        # Diálogos de NPCs (conteúdo narrativo em Markdown)
```

## Três superfícies da aplicação

| Rota | Entry | Público |
|------|-------|---------|
| `/*` | `Player.tsx` | Jogadores |
| `/admin/*` | `admin/AdminApp.tsx` | Mestre / admin |
| `/terminal/*` | `terminal/TerminalApp.tsx` | ARG / easter egg |
| `/oraculo/*` | `oracle/OracleApp.tsx` | Jogadores (questionário cego de designação de fichas por `slotCode`) |
| `/termos`, `/privacidade`, `/suporte` | `legal/LegalPage.tsx` | Público (Termos de Uso, Política de Privacidade e Suporte) |
| `/conta/acao` | `account/AuthActionApp.tsx` | Links de e-mail do Firebase Auth (redefinir senha, confirmar e-mail) |

Todas são lazy-loaded em `App.tsx` com `Suspense` + `RetroLoading`.

### Navegação interna (History API)

- **Admin:** rotas por caminho sob `/admin/*`: `/admin/live`, `/admin/missions[/new|/:id/:seção]`, `/admin/content/:seção?mission=`, `/admin/mesa/:seção[/:uid[/:charId]]`, `/admin/system/:seção`. A fonte única é `src/admin/lib/adminNavigation.ts` (destinos, seções, rótulos i18n, ícones, atalhos ⌘1–5, grupos da barra lateral, construtores `adminPath.*`, `parseAdminLocation` e o redirecionamento das URLs antigas `?tab=&sub=`). `Dashboard` lê `useLocation`, mantém destinos e seções montados (keep-alive) e lembra a última rota de cada destino. Navegue sempre com `useAdminNavigate()` (`src/admin/hooks/useAdminRoute.ts`); não chame `window.history` no admin. Trocar destino ou seção empilha no histórico; o filtro `?mission=` substitui.
- **Destinos do admin:** Ao Vivo (sessão e entregas), Missões (lista e página da missão), Conteúdo (Intel & Mídia, Conquistas, NPCs & SMS, QR & Links, Oráculo, com um filtro de missão único), Mesa (Esquadrões, Agentes & Contas, Acesso de hardware) e Sistema (Relatórios, Log e, só para quem tem o claim `platformAdmin`, Contas da plataforma em `PlatformAccountsPanel`). Abaixo de `lg` os cinco destinos ficam na barra inferior `AdminTabBar` (some com o teclado aberto) e o menu do cabeçalho abre `AdminNavDrawer`, com pasta, conta, idioma e sair; o conteúdo respeita as áreas seguras. Trocas de rota animam com direção (`adminMotionHint`): aprofundar ou ir para a seção à direita entra pela direita, o inverso pela esquerda, troca de destino só faz fade.
- **Página da mesa:** clicar num esquadrão abre `/admin/mesa/esquadroes/:groupId/:aba`, com as abas `agentes` (padrão), `documentos`, `trocas`, `sessao` e `ajustes` (`TABLE_TABS`, `adminPath.squad(groupId, aba)`; `?squad=` antigo redireciona). Tudo ali vale só para os agentes em `characterSlots`. O código fica em `src/admin/components/table/` (`TablePage` monta o `TableView` que as abas recebem). `Group.playerType` e `Group.features` são exceções da mesa por cima da missão (`null` ou chave ausente segue a missão); resolva sempre com `resolveDevice` e `resolveFeatures` de `src/lib/tableSettings.ts`, no admin e no jogador. Trocar o aparelho vale na hora para quem está jogando.
- **Entrega entre jogadores:** o jogador manda uma cópia de um documento a outro agente da mesma mesa e missão, online ou não (`src/components/transfer/TransferDialog.tsx`). As Functions `requestIntelTransfer`, `decideIntelTransfer` e `cancelIntelTransfer` (`backend/functions/transfers.js`) conferem mesa, missão e posse. Quem está fora do app recebe do mesmo jeito e encontra a cópia ao voltar; `listTableMates` dá os nomes da mesa, inclusive de quem nunca deu sinal. `Group.transferPolicy` vale `approval` (padrão, o mestre decide), `free` ou `off`. A cópia entra no inventário com `source: 'transfer'` e o original continua com quem enviou.
- **Envio para várias pessoas:** o `TransferDialog` marca e desmarca destinatários e chama `requestIntelTransfer` uma vez por pessoa, em sequência; quem falhou continua marcado e o aviso traz o resultado de cada um.
- **Situação do agente:** `presenceStateOf` (`src/lib/tableSettings.ts`) é a regra única, no admin e no jogador: `session` (app aberto na missão ativa da mesa), `table` (app aberto em outra missão ou em nenhuma) e `away`. O jogador vê os colegas por `useTableRoster`, que busca em `listTableMates` o nome de quem nunca deu sinal; o admin usa `TableMember.state` e `presenceSummary`.
- **Conversa e notas dos jogadores:** só no layout padrão, sem chave de missão, pelo `TableTalkService`. A conversa (`groups/{g}/chat`) vai para a mesa toda ou direto a um colega, conforme `audience`, e é separada do SMS da história. As notas ficam em `characters/{c}/notes` (pessoais) e `groups/{g}/notes` (da mesa); as regras só aceitam `rev` igual ao anterior mais um, e o editor de `NotesPanel` pergunta com qual versão ficar quando duas pessoas escrevem juntas. O mestre não lê nenhum dos dois. A denúncia usa `reportContent` com `channel: 'chat'`. A consulta da conversa precisa do índice `chat` de `firestore.indexes.json`, publicado antes do site.
- **Prévia de arquivos no admin:** toda lista de arquivo usa o kit `src/admin/components/assets/`: `previewFromIntel`/`previewFromMediaAsset` geram o `AssetPreview`, `AssetRow` e `AssetCover` mostram lista e capa (a de PDF é a primeira página, desenhada por `pdfCover.ts` em arquivos de até 20 MB), `AssetViewToggle` guarda a escolha por tela e `useAssetLightbox` amplia com zoom (`ZoomableImage`, também usado no leitor do jogador). Tela nova com arquivos entra por esse kit.
- **Formatos de envio:** `src/lib/uploadPrep.ts` é a fonte única do que o mestre pode enviar (`UPLOAD_ACCEPT`, `validateUploadFile`, `prepareUpload`) e converte no aparelho, antes do Storage. HEIC, AVIF, BMP e SVG viram JPG ou PNG; `.docx` (`src/lib/docxText.ts`), `.txt` e `.md` viram `mediaAssets` `type: 'text'` com `textContent`, sem arquivo e com limite de 500 KB. Do `.docx` entra só o texto visível. O HEIC usa `heic-to/csp`, porque a variante padrão exige `unsafe-eval`. Campo de imagem avulsa no admin usa `useImagePick`.
- **PDF no jogador:** um PDF da biblioteca vira intel `TEXT` com `mediaUrl`; `isPdfUrl` (`src/lib/pdfUrl.ts`) reconhece o arquivo pelo caminho, também nos cadastrados antes. `PdfDocument` (`src/components/media/`) desenha as páginas em canvas com pdf.js (`src/lib/pdfjs.ts`, carregado só ao abrir), porque o WebView do Android não mostra PDF embutido. PDF escaneado usa WebAssembly e depende de `'wasm-unsafe-eval'` na CSP de `backend/firebase.json`. O download por `fetch` depende do CORS do bucket, em `backend/storage.cors.json`; o deploy do Firebase não aplica esse arquivo, só `gcloud storage buckets update gs://<bucket> --cors-file=backend/storage.cors.json`.
- **Zoom no leitor:** a WebView do Capacitor não tem zoom próprio, então pinça nova passa por `src/components/media/usePinch.ts`. Abrir os dedos sobre a imagem ou a página do PDF abre `ImageZoomOverlay` no ponto tocado (`usePinchOpen`); no texto, muda `--text-zoom` (`TextZoom.tsx`, 100% a 300%, guardado no aparelho), e texto novo do leitor multiplica a fonte por essa variável.
- **Aparelho do jogador:** `PlayerDeviceType` vale `standard`, `walkman` ou `nokia` (`src/data/campaigns.ts`). Missão nova nasce `standard`; missão sem o campo continua Runman, valor desconhecido abre o Padrão e agente sem missão também fica no Padrão. Componente que muda por aparelho lê `device` da sessão ou, fora da árvore do jogador, `useOptionalPlayerDevice()`.
- **Layout padrão:** `src/player/standard/` serve a qualquer sistema e história. `StandardShell` tem duas áreas fixas (`sections/`), folhas (`panels/`) e mini-player. A Ficha (`SheetArea`) é também o perfil do agente: identidade, missão e mesa, contagens, conquistas, telefone e playlist (`RecordView`); a tela `profile` cai nela. A Mesa (`TableView`) abre em folha no celular; em tela larga fica aberta na Ficha, com os colegas na coluna do agente. Dossiê, trocas de missão e de agente, conta, idioma e saída ficam no `MenuPanel`, uma gaveta lateral. `StandardDossier` edita foto e codinome e mostra notificações e a `AchievementList`; `AgentDossierOverlay` e `AchievementCatalog` servem só ao Runman e ao Nokaute. Itens, conversa, notas, mensagens, aparelhos e a leitura de QR ficam só no Arquivo. Módulo opcional novo entra em `STANDARD_MODULES` (`modules.ts`) com `isAvailable` e `open`, ao lado de Conversa e Notas. SMS é a chave `CampaignFeatures.sms` (desligada por padrão) e se resolve com `hasSms(device, features)`: o Nokaute sempre tem, o Runman nunca. A caixa de SMS é uma só para os aparelhos (`useSmsInbox`). Textos em `src/i18n/locales/*/standard.json`, sem vocabulário de fita, terminal ou protocolo.
- **Página da missão:** seções `recursos` (padrão), `dados`, `vinculos`, `inventario`, `apps` (mini-apps liberados na missão, `Campaign.features`) e `equipe` (convites, co-mestres e jogadores, `MissionTeamTab`); uma seção nova entra em `MISSION_SECTIONS` e no `render` de `MissionWorkspace`. Intel, conquistas e NPCs da missão são criados ali com os editores reutilizáveis (`useAchievementEditor`, `useNpcContactEditor`, `IntelEditorHost`). O vínculo esquadrão↔missão só é editado em Vínculos. Rascunhos de Dados sobrevivem à navegação; recarregar, sair ou abrir o modo jogador pedem confirmação (`src/admin/lib/unsavedChanges.ts`).
- **Player:** `useAppScreenHistory` espelha o histórico do navegador com o modelo puro `src/player/lib/screenHistoryModel.ts`. Voltar a uma tela já empilhada usa `history.go(-n)` e nunca duplica entradas; trocar de agente ou sair colapsa o histórico; mini-apps fecham para a tela de origem (`exitMiniApp`); o leitor de evidência ocupa uma entrada própria. Conta admin joga com `/?mode=play` (o parâmetro some no logout) e volta pelo "Voltar ao console" (seleção de agentes e perfil); o admin abre o modo jogo pelo atalho "Jogar como agente".
- Lazy de telas do jogador fica inline em `PlayerScreenRouter.tsx` / `MiniAppsOverlay.tsx` (não há `lazyScreens.ts`).

## Conceitos de domínio

| Termo | Significado |
|-------|-------------|
| **Intel** | Item colecionável unificado: `AUDIO`, `TEXT`, `VISUAL`, `META` (vídeo e mapas interativos planejados) |
| **AccessLevel** | Sigilo RPG: 1 RESTRITO → 4 TOP SECRET |
| **MasterAccount** | Conta Firebase (`users/{uid}`) |
| **CharacterData** | Agente/personagem do jogador |
| **Campaign** | Campanha de RPG com tema, sistema e `playerType` (`standard` \| `walkman` \| `nokia`) |
| **AppScreen** | Estado de navegação interna do Player (`login`, `player`, `bios`, `limbo`, etc.) |

### Fontes de Intel

1. **Local** — `src/data/intel_registry.ts` (hardcoded, lore fixa)
2. **Remota** — Firestore + admin (`MediaLibraryPanel`, `useIntelCatalog`, `IntelEditorHost`)
3. **Runtime** — `IntelService` mescla local + remoto; `IntelEngine` aplica Strategy/Factory por tipo

## Conta e autenticação

- **Entrada:** `LoginScreen` tem três telas (`src/components/auth/`): Entrar, Criar conta e Recuperar acesso. O login nunca cria conta; o cadastro (`signUpWithEmail` em `src/store/profile.ts`) exige nome, e-mail, senha, leitura dos dois documentos legais até o fim (`LegalReaderDialog`) e declaração de idade mínima. Contas antigas (`@limboos.local`, criadas pelo ID de agente ou pelo e-mail digitado no campo de ID do login antigo) ainda entram, mas no mesmo acesso o `AccountGate` exige a atualização de credenciais (`CredentialUpgradeDialog`): senha atual, e-mail real (confirmado por `verifyBeforeUpdateEmail`) e senha nova, no mesmo uid. A Function `upgradeLegacyCredentials` (`backend/functions/credentials.js`) registra o pendente e, com o e-mail novo verificado, grava `email`, `legacyEmail` e `legacyMigratedAt` no perfil.
- **Cadastro com código:** `SignUpView` pede o reCAPTCHA v2 (`RecaptchaBox`, chave `VITE_RECAPTCHA_SITE_KEY`) e chama a Function `requestSignupCode` (`backend/functions/signup.js`), que confere o reCAPTCHA (`RECAPTCHA_SECRET`), limita por e-mail e IP e manda um código de 6 dígitos pelo Gmail do projeto (`GMAIL_USER`, `GMAIL_APP_PASSWORD` em `backend/functions/.env`, com prioridade) ou pelo Resend (`RESEND_API_KEY`, `MAIL_FROM`, que exige domínio verificado). `completeSignup` confere o código e cria a conta já com o e-mail confirmado; e-mail que já tem conta recebe um aviso no lugar do código. No emulador, sem chaves, o reCAPTCHA usa a chave de teste do Google e o código sai no log das Functions.
- **E-mail confirmado:** toda mudança ligada ao e-mail passa por link ou código enviado a ele (`backend/functions/emailVerification.js`). Conta de e-mail e senha sem confirmação fica bloqueada no `AccountGate`; juntar contas (`mergeAccounts`) e aceitar convite exigem e-mail confirmado. Modelos dos e-mails do Firebase Auth em `backend/email-templates/` (texto e URL de ação são colados no console, a API não deixa gravar).
- **Senha:** `passwordPolicy.ts` segue NIST SP 800-63B rev. 4: 12+ caracteres, até 128, sem regra de composição, bloqueio de senhas comuns, de nome/e-mail na senha e de senhas vazadas (Pwned Passwords por k-anonimato, com `api.pwnedpasswords.com` liberado na CSP do Hosting e do `vite.config.ts`). Erros de login e de recuperação não revelam se o e-mail tem conta.
- **Idade:** o cadastro e a porteira de aceite pedem dia, mês e ano de nascimento (`AgeFields`); quem já tem `legal.ageBracket` `adult` não informa de novo ao aceitar versão nova; `acceptLegalTerms` calcula a faixa com `backend/functions/legalAge.js` (espelho em `src/legal/age.ts`), recusa menores de 13, exige a autorização do responsável de 13 a 17 e grava só `legal.ageBracket`.
- **Privacidade:** o Google Analytics só carrega com o aceite do aviso `AnalyticsConsentBanner` (`src/lib/analyticsConsent.ts`, por aparelho), nunca em conta `teen`, sem Google Signals e sem nome ou codinome nos eventos. Em Conta e segurança há "Baixar meus dados" (Function `exportMyData`, `backend/functions/dataExport.js`) e a chave de métricas. A exclusão (`account.js`) revoga o login Apple no cliente antes de chamar a Function (`src/lib/appleRevoke.ts`), anonimiza `playEvents`, `activityLog` e vagas do Oráculo nas pastas de outros mestres e pede ao GA4 a exclusão do uid (`analyticsDeletion.js`, só com `GA4_PROPERTY_ID` em `backend/functions/.env`).
- **Denunciar, bloquear e sair da mesa:** `SafetyDialog` (`src/components/safety/`, `SafetyService`) abre no leitor de evidência, na conversa do SMS e em Conta e segurança → Mesas e bloqueios, que também aparece na seleção de agentes para contas sem agente. As Functions `reportContent`, `leaveTable` e `maintainReports` ficam em `backend/functions/safety.js`; a denúncia vai para `reports/{id}` (fechada ao cliente, 1 ano) e por e-mail para `REPORTS_TO`. Bloqueios em `users/{uid}/blocks`: `contact_*` o cliente cria, `table_*` só a Function, e `acceptInvite` recusa mesa bloqueada.
- **Loja:** textos, respostas e capturas da App Store em `docs/app-store/`.
- **Termos:** textos em `src/legal/*.md`, versões em `src/legal/legal.ts` e em `LEGAL_VERSIONS` de `backend/functions/index.js` (mudar uma versão obriga todos a aceitar de novo; a anterior fica em `PREVIOUS_PRIVACY_VERSIONS` até o app antigo das lojas sair de uso). O aceite só é gravado pela Function `acceptLegalTerms` em `users/{uid}.legal` e no histórico `users/{uid}/legalAcceptances`. `AccountGate` (montado em `App.tsx`) bloqueia quem está logado sem a versão atual (Google/Apple na primeira vez, conta antiga, termos novos) e mostra o aviso de e-mail não confirmado.

## Modelo Firestore (resumo)

O app é multi-tenant: cada mestre tem uma **pasta** (`workspaces/{uidDoDono}`) com todo o conteúdo das mesas dele. Coleções globais antigas (`campaigns`, `mediaAssets`, `groups`, `system/*` etc.) ficam só leitura para quem tem o claim legado `admin` e servem de origem para a migração.

```
users/{uid}                              → MasterAccount (conta pessoal, só a própria pessoa lê)
  ├── blocks/{contact_*|table_*}         → contatos e mesas bloqueados pela pessoa
  ├── memberships/{wsId}                 → índice das pastas onde joga ou é co-mestre (escrito por Functions)
  └── characters/{characterId}           → CharacterData, com workspaceId da mesa
        ├── notes/{noteId}               → notas pessoais (só o próprio jogador lê)
        ├── intel/{intelId}              → itens desbloqueados (só via Function unlockIntel)
        └── achievements/{achievementId} → conquistas (só via Function grantAchievements)

workspaces/{wsId}                        → pasta (ownerUid, name); wsId = uid do dono
  ├── campaigns/{c}                      → missões; features liga mini-apps por missão
  │     └── state/live                   → estado ao vivo (seized, readThreadIds, diskRepairAllowed)
  ├── members/{uid}                      → co-mestres e campanhas a que têm acesso (Functions)
  ├── players/{uid}                      → roster: campaignIds/characterIds derivados por trigger;
  │                                        o dono só edita notes e gmLabel
  ├── groups/{g}                         → mesas (esquadrões); campaignIds e memberUids derivados (syncGroup);
  │     │                                  playerType, features e transferPolicy são escolhas do mestre para a mesa
  │     ├── presence/{characterId}       → batimento de 60 s do jogador em todas as mesas dele (campaignId pode ser null); online se o último tem menos de 150 s no relógio do servidor (`src/lib/serverClock.ts`)
  │     ├── transfers/{id}               → entregas entre jogadores (só Functions escrevem; destinatário não vê pendente)
  │     ├── chat/{id}                    → conversa entre jogadores (audience ['table'] ou [autor, destinatário]; o mestre não lê)
  │     ├── notes/{id}                   → notas da mesa, editadas por qualquer jogador dela (o mestre não lê)
  │     └── gm/notes                     → anotações do mestre (jogador não lê)
  ├── mediaAssets, mediaFolders, qrRedirects, playEvents, activityLog → escopo por campaignId (null = só dono)
  ├── achievementDefs, npcContacts, npcDialogues, jukeboxTracks       → escopo por lista (campaignIds[] + global)
  ├── oracleTemplates, oracleSessions                                 → modelos e sessões do Oráculo (4 casas decimais + desempate por palavras em ordem)
  ├── config/settings                    → preferências do dono (persistentItemIds)
  └── stats/*                            → agregados escritos por Functions
invites/{hashDoToken}                    → convites de jogador ou co-mestre (só Functions leem)
reports/{id}                             → denúncias (só Functions leem/escrevem)
oracleCodes/{hashDoCodigo}               → índice global de códigos de vaga do Oráculo (só Functions leem/escrevem)
```

Papéis: **dono** (tudo na própria pasta), **co-mestre** (só as campanhas listadas em `members/{uid}`; listas precisam filtrar por campanha), **jogador** (lê a própria linha do roster e as campanhas do agente; nunca lista mídia, que chega pelas Functions `resolveIntelCode`/`getMediaAssetsByIds`) e **admin da plataforma** (claim `platformAdmin`: gerencia contas pelas Functions `listAccounts`/`setAccountSuspended`/`adminResetPassword`/`adminCreateUser`, sem acesso ao conteúdo das pastas). Ninguém entra numa mesa sem convite (`/convite/:token`, `src/invite/InviteApp.tsx`).

No cliente, todo acesso à pasta passa por `src/lib/tenantScope.ts` (`wsCollection`/`wsDoc`, `subscribeScoped`/`getScopedDocs`, conversão do escopo `'global'` do cliente para `{ campaignIds: [], global: true }`). No admin, `useAdminScope()` (`src/admin/context/AdminScopeContext.tsx`) expõe papel e troca de pasta; a pasta ativa fica em `localStorage` (`limboos.admin.workspace`) e o `Dashboard` remonta com `key=wsId`. As rotas do admin não levam o id da pasta. Sync do jogador: `src/services/PlayerSyncService.ts` (`establishPlayerScope`). Persistência: `src/store/firestore.ts`.

**Conteúdo inicial:** cada pasta nasce vazia. O bundle só traz a intel embutida dos mini-apps (`src/data/intel_registry.ts`) e as conquistas globais dos mini-apps (`src/data/achievements.ts`). A lore das campanhas originais está em `backend/scripts/legacy-seed/*.json` e entra só pela migração. `CatalogStateService` virou stub (todo catálogo conta como inicializado) porque `system/*` é global.

**Regras e Functions:** `backend/firestore.rules`, `backend/storage.rules` e `backend/functions/index.js`. Mudou regra ou Function? Atualize os testes em `backend/rules-tests/firestore.rules.test.js`, `storage.rules.test.js` e `backend/functions/test/`.

## Serviços principais

| Serviço | Responsabilidade |
|---------|------------------|
| `IntelService` / `IntelEngine` | Catálogo, unlock, comportamento por tipo |
| `AudioEngine` | Reprodução de fitas |
| `CampaignService` | Campanhas do player, lidas da pasta do agente |
| `TableService` | Presença, entregas entre jogadores e anotações do mestre por mesa |
| `TableTalkService` | Conversa e blocos de notas dos jogadores |
| `InviteService` | Convites, co-mestres e roster (via Functions) |
| `OracleService` | Modelos, sessões e vagas do Oráculo (via Firestore + Functions `oracle*`) |
| `AchievementManager` | Regras e desbloqueio de conquistas |
| `PlayerSyncService` | Snapshot listeners do estado do jogador |
| `UserService` | CRUD de contas e personagens (admin) |
| `ActivityLogger` / `AnalyticsTracker` | Telemetria e logs |

Padrão predominante: **classes singleton** exportadas como instância (`export const foo = Foo.getInstance()`).

## Comandos

```bash
npm run dev          # Dev server (Vite)
npm run build        # Build de produção → backend/dist
npm run preview      # Preview do build
npm run lint         # Type-check (tsc --noEmit) — não há ESLint separado
npm run deploy       # Build + Firebase Hosting (alvo main)
npm run native:sync  # Build + cap sync (copia o web para ios/ e android/)
npm run native:ios   # native:sync + abre o Xcode
npm run native:android # native:sync + abre o Android Studio (Gradle exige JDK 21)
scripts/release-ios.sh # .ipa assinado em release/ios; com --upload envia ao App Store Connect
scripts/release-android.sh # .aab assinado em release/android

# Backend (Java e firebase-tools instalados)
cd backend/rules-tests && npm test                # regras Firestore + Storage no emulador
cd backend/rules-tests && npm run test:functions  # Functions + script de migração no emulador
cd backend && firebase emulators:start --only auth,firestore,functions,storage --project demo-limboos
```

Teste ponta a ponta local: suba os emuladores (portas em `backend/firebase.json`) e rode o app com `VITE_USE_EMULATORS=true` e `VITE_FIREBASE_PROJECT_ID=demo-limboos` (configuração `limboos-web-emulators` em `.claude/launch.json`, porta 5190).

Migração das coleções globais para a pasta do mestre original: `backend/scripts/migrate-to-workspaces.cjs` (simula por padrão; grava só com `--apply`; idempotente; não move agente que já tem `workspaceId` de outra pasta). Contra produção, só o usuário roda, depois de exportar o Firestore.

Após alterações de código, rode `npm run lint` no escopo alterado (ou no projeto inteiro).

**Uma branch só:** app, backend e `mobile` trabalham e publicam só da `main`. `scripts/require-main.sh` cancela `npm run deploy`, `npm run deploy:full` e os dois `scripts/release-*.sh` fora da `main`, com mudança sem commit, com a `main` diferente da do GitHub ou com o ponteiro do backend fora do commit atual dele; `backend/scripts/require-main.sh` faz o mesmo antes de `firebase deploy` de Functions e Hosting (predeploy em `backend/firebase.json`).

## App nativo (Capacitor)

- `capacitor.config.ts` usa o appId `com.darkroom.limboos`, registrado no Firebase como "LimboOS iOS" e "LimboOS Android". `GoogleService-Info.plist` (`ios/App/App/`) e `google-services.json` (`android/app/`) ficam fora do git; baixe com `firebase apps:sdkconfig` ou do console (os de `mobile/` são do app antigo).
- Código que depende de plataforma passa por `src/lib/native/` e carrega plugins com `import()` atrás de `isNative()`, para o bundle web não mudar. Feedback tátil usa `haptic()`, nunca `navigator.vibrate`.
- Login Google/Apple no app usa `@capacitor-firebase/authentication` com `skipNativeAuth` e `signInWithCredential`; `onAuthStateChanged` do SDK web continua sendo a fonte da sessão.
- **Voltar:** o botão do Android e o gesto da borda esquerda no iOS (`edgeSwipeBack.ts`) passam por `goBackInApp` (`src/lib/native/goBack.ts`), que fecha o overlay do topo ou volta no histórico. Diálogo, gaveta ou leitor novo precisa de `useOverlay` (`src/lib/overlayStack.ts`) ou, no admin, de `OverlayPortal`; sem isso o voltar navega por baixo dele. `data-edge-swipe="off"` desliga o gesto numa área.
- Depois de alterar `src/`, rode `npm run native:sync` antes de testar no Xcode ou Android Studio.
- **Loja:** o iOS publica só para iPhone (`TARGETED_DEVICE_FAMILY = 1`). `ios/App/App/PrivacyInfo.xcprivacy` declara os dados coletados; mudou o que o app coleta, atualize o manifesto, a política e os Privacy Nutrition Labels juntos. O release Android assina com `android/keystore.properties` (fora do git, modelo em `keystore.properties.example`); sem o arquivo, o `.aab` sai sem assinatura.
- **Push:** `src/services/PushService.ts` guarda o aparelho em `users/{uid}/devices/{deviceId}` e as preferências em `users/{uid}.notificationPrefs`. O envio fica em `backend/functions/push.js` e nas Functions `pushOn*`, `adminSendPush`, `schedulePush`, `cancelScheduledPush`, `listPushActivity` e `dispatchScheduledPushes`. Notificam toda entrega de intel e conquista (o payload leva `source`; a do próprio jogador não vira toast com o app aberto), mensagens com `notifyUid` (a primeira fala do NPC), vídeo transmitido com `pendingVideoPlay.notify` e a designação de ficha do Oráculo (categoria `oracle`, o toque abre `/oraculo/{código}`). Com o app em primeiro plano o sistema não mostra banner: a tela aberta trata o aviso (`pushService.onForeground`, que devolve `false` quando o aviso não é com ela) e, se nenhuma tratar, `PushService` mostra uma notificação local (`@capacitor/local-notifications`). `workspaces/{ws}/pushLog` e `scheduledPushes` só são acessados por Functions. Não há emulador de FCM: os testes injetam o envio com `setMessagingForTests`.
- **Links universais:** só `/convite/*`. `public/well-known/` traz os arquivos, servidos em `/.well-known/` por rewrite no alvo `main` do Hosting; `assetlinks.json` tem só a chave de debug, adicione a de release antes da Play Store.

## Variáveis de ambiente

Copie `.env.example` → `.env`. Prefixo `VITE_` é obrigatório para variáveis consumidas no frontend.

| Variável | Uso |
|----------|-----|
| `VITE_FIREBASE_*` | Config Firebase (obrigatório) |
| `VITE_USE_EMULATORS` | `true` liga Auth, Firestore, Storage e Functions nos emuladores locais (`VITE_EMULATOR_HOST`, `VITE_EMULATOR_<AUTH\|FIRESTORE\|STORAGE\|FUNCTIONS>_PORT` opcionais) |
| `VITE_NATIVE_APP_CHECK` | `true` liga o App Check no app nativo, depois de registrar App Attest e Play Integrity no console |
| `APP_URL` | URL de hospedagem |

Nunca commite `.env` com credenciais reais.

## Convenções de código

- **TypeScript estrito** — tipos em `src/types/`; evite `any` sem necessidade.
- **Lazy loading** — telas pesadas e mini-apps via `React.lazy`.
- **Estilo visual** — bancada escura de 1999 (`DESIGN.md`): sem contorno de quatro lados em botões e blocos (separação por tom, relevo e `shadow-hairline`), sem slogans, subtítulos ou numeração de itens; fontes Archivo e Spline Sans Mono (VT323 só no LCD do Nokia); accent `#FF8C00`. O walkman, a tela LCD do Nokia e os mini-apps de época mantêm seus contornos e texturas.
- **Idioma** — UI, lore e comentários em **português (BR)**; identificadores de código em inglês. Todo texto fixo da interface fica em `src/i18n/locales/{pt-BR,en}` e passa por `t()`; no admin, constantes e código fora de componente usam `adminT` (`src/admin/lib/adminText.ts`).
- **Marcas de paródia** — nenhum texto ou arte do app usa marca real de aparelho ou sistema (a App Store recusa). Walkman é Runman, Nokia é Nokaute, Sony é Soneca, Microsoft é Macrohard, Windows 95 é Doors 95, Macintosh é Docintosh (Doce OS; em inglês, Sweetosh e Sweet OS). Os identificadores de código (`walkman`, `nokia`, `win95`, `macos`) ficam como estão.
- **Escopo mínimo** — altere só o necessário; não refatore áreas não relacionadas à tarefa.
- **Testes** — o front não tem suíte; valide com `npm run lint`. Regras e Functions têm testes no emulador (`backend/rules-tests`).

## Onde mexer para tarefas comuns

| Tarefa | Onde olhar |
|--------|------------|
| Layout padrão do jogador | `src/player/standard/` (módulo novo em `modules.ts`) |
| Fluxo do jogador / walkman | `src/Player.tsx`, `src/player/`, `src/components/player/` |
| Nova tela do jogador (`AppScreen`) | `src/player/components/PlayerScreenRouter.tsx` (+ lazy inline) e `useAppScreenHistory` |
| Nova campanha | Admin (Missões → Nova missão), gravada em `workspaces/{ws}/campaigns` |
| Novo intel hardcoded | `src/data/intel_registry.ts` |
| Lógica de unlock / intel | `src/services/IntelService.ts`, `IntelEngine.ts` |
| Auth e perfil | `src/store/profile.ts`, `LoginScreen.tsx` |
| CRUD Firestore | `src/store/firestore.ts` |
| Painel admin | `src/admin/components/`; destinos, seções e caminhos em `src/admin/lib/adminNavigation.ts` |
| Nova seção do admin | `adminNavigation.ts` (config + `adminPath`) e o painel do destino (`ContentPanel`, `MesaPanel`, `OperationsPanel` ou `MissionWorkspace`) |
| Conteúdo narrativo SMS | `sms/*.md` |
| Deploy / hosting | submódulo `backend/` |

## Guardrails

- **Não** modifique `vite.config.ts` (HMR/disabled) sem motivo explícito — comentário indica uso em AI Studio.
- **Não** commite secrets, `.env` ou `firebase-applet-config.json` com chaves reais.
- **Não** crie commits ou PRs sem o usuário pedir explicitamente.
- **Não** adicione README/docs extras sem solicitação — este `AGENTS.md` é o índice para IAs.
- Respeite o modelo **conta → personagem → intel**; progresso fica em `users/{uid}/characters/{charId}/intel`, e o agente pertence a uma pasta (`workspaceId`).
- **Não** leia nem grave coleções globais de conteúdo no cliente: use `wsCollection`/`wsDoc` de `src/lib/tenantScope.ts`. Escritas de roster, co-mestres, convites, intel e conquistas do jogador passam pelas Functions.
- **Não** rode `migrate-to-workspaces.cjs --apply` contra produção sem o usuário pedir.
- Mini-apps (`BiosTerminal`, `LimboBoard`, `DiskRepairApp`, etc.) são experiências narrativas — preserve tom e imersão ao editar textos.

## Fluxo mental do jogador

```
Convite (/convite/:token) → Criar conta ou Entrar → Aceite dos termos → Seleção de personagem (com a mesa de cada agente) → Seleção de campanha → Dispositivo (padrão/walkman/nokia)
  → Consumo de Intel → Mini-apps desbloqueáveis (bios, limbo, terminal, win95...)
```

## Arquivos de entrada recomendados para contexto rápido

1. `AGENTS.md` (este arquivo)
2. `src/App.tsx` — rotas
3. `src/Player.tsx` — entry do jogador
4. `src/player/context/PlayerProviders.tsx` — estado de sessão e playback
5. `src/types/player.ts` + `src/types/intel.ts` — modelos
6. `src/services/IntelEngine.ts` — arquitetura do sistema Intel
7. `src/store/firestore.ts` — persistência

---

*Última revisão: nov/2026 (multi-tenant: pastas por mestre, convites, co-mestres). Atualize este arquivo quando a arquitetura ou comandos mudarem.*

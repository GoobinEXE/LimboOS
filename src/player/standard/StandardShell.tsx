import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { FolderOpen, IdCard, type LucideIcon } from 'lucide-react';
import { useOverlay } from '../../lib/overlayStack';
import { AudioIntel, type IntelBase } from '../../services/IntelEngine';
import type { TalkAuthor } from '../../services/TableTalkService';
import { usePlayerPlayback, usePlayerSession } from '../context/PlayerProviders';
import { useSmsInbox } from '../hooks/useSmsInbox';
import { useTableChat } from '../hooks/useTableChat';
import { useTableRoster } from '../hooks/useTableRoster';
import { AGENT_KEYS, readAgentValue, writeAgentValue, type AgentRef } from '../lib/agentPersistence';
import { STANDARD_MODULES } from './modules';
import BottomSheet from './BottomSheet';
import AudioPanel, { MiniPlayer } from './panels/AudioPanel';
import ChatPanel from './panels/ChatPanel';
import MenuPanel from './panels/MenuPanel';
import MessagesPanel from './panels/MessagesPanel';
import NotesPanel from './panels/NotesPanel';
import AchievementList from './sections/AchievementList';
import ArchiveArea from './sections/ArchiveArea';
import SheetArea, { Identity } from './sections/SheetArea';
import TableView, { Colleagues } from './sections/TableView';
import type { ReceivedIntel, StandardAreaProps, StandardModuleContext, StandardPanel, StandardTab } from './types';
import './standard.css';

const QrScanner = React.lazy(() => import('../../components/QrScanner'));

const TABS: readonly { id: StandardTab; icon: LucideIcon }[] = [
  { id: 'sheet', icon: IdCard },
  { id: 'archive', icon: FolderOpen },
];

function isTab(value: unknown): value is StandardTab {
  return TABS.some(({ id }) => id === value);
}

interface StandardShellProps {
  /** Abre a entrega de uma cópia a outro agente; ausente quando a mesa não permite. */
  onTransfer?: (intel: IntelBase) => void;
}

/** Primeiro toque carrega e toca; na faixa já carregada, alterna tocar e pausar. */
function useOpenIntel() {
  const { currentIntel, walkmanStatus, isPlaying, handleIntelSelect, handleSetIsPlaying, setActiveEvidence } =
    usePlayerPlayback();
  const pendingId = useRef<string | null>(null);

  useEffect(() => {
    if (!pendingId.current || walkmanStatus === 'LOADING') return;
    const ready = walkmanStatus === 'LOADED' && currentIntel?.id === pendingId.current;
    pendingId.current = null;
    if (ready) handleSetIsPlaying(true);
  }, [currentIntel, walkmanStatus, handleSetIsPlaying]);

  // O código lido por QR entra como item carregado; o que não é áudio só aparece no leitor.
  const seen = useRef(currentIntel);
  useEffect(() => {
    if (seen.current === currentIntel) return;
    seen.current = currentIntel;
    if (currentIntel && !(currentIntel instanceof AudioIntel)) setActiveEvidence(currentIntel);
  }, [currentIntel, setActiveEvidence]);

  return useCallback(
    (intel: IntelBase) => {
      if (!(intel instanceof AudioIntel)) {
        handleIntelSelect(intel);
        return;
      }
      if (intel.id === currentIntel?.id) {
        // Outra faixa a caminho: o toque chegaria antes da troca e tocaria a errada.
        if (walkmanStatus !== 'LOADING') handleSetIsPlaying(!isPlaying);
        return;
      }
      pendingId.current = intel.id;
      handleIntelSelect(intel);
    },
    [currentIntel, walkmanStatus, isPlaying, handleIntelSelect, handleSetIsPlaying],
  );
}

/** `true` depois que chega item fora da primeira carga, até o Arquivo ser aberto. */
function useNewItemMark(items: IntelBase[] | null, archiveOpen: boolean): boolean {
  const known = useRef<Set<string> | null>(null);
  const [marked, setMarked] = useState(false);
  useEffect(() => {
    if (!items) return;
    const before = known.current;
    known.current = new Set(items.map((item) => item.id));
    if (before && items.some((item) => !before.has(item.id))) setMarked(true);
  }, [items]);
  useEffect(() => {
    if (archiveOpen) setMarked(false);
  }, [archiveOpen, marked]);
  return marked && !archiveOpen;
}

function ScanScreen({ onDetected, onCancel }: { onDetected: (code: string) => void; onCancel: () => void }) {
  const { t } = useTranslation('standard');
  const ref = useRef<HTMLDivElement>(null);
  useOverlay(true, onCancel, { id: 'std-scan' });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, []);
  return (
    <motion.div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={t('scan')}
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="absolute inset-0 z-40 bg-black pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] outline-none [&_button]:min-h-12 [&_button]:min-w-12"
    >
      <Suspense fallback={null}>
        <QrScanner plain onDetected={onDetected} onCancel={onCancel} />
      </Suspense>
    </motion.div>
  );
}

export default function StandardShell({ onTransfer }: StandardShellProps) {
  const { t } = useTranslation('standard');
  const { playerData, setScreen, features, agentGroups, tables, intelManager } = usePlayerSession();
  const {
    currentIntel,
    walkmanStatus,
    handleScanClick,
    handleCancelScan,
    handleQrDetected,
    handleSetIsPlaying,
  } = usePlayerPlayback();

  const uid = playerData?.uid;
  const characterId = playerData?.activeCharacterId;
  const agent = useMemo<AgentRef | null>(
    () => (uid && characterId ? { uid, characterId } : null),
    [uid, characterId],
  );
  const [tab, setTab] = useState<StandardTab>(() => {
    const saved = readAgentValue<unknown>(agent, AGENT_KEYS.standardTab, 'sheet', 'session');
    return isTab(saved) ? saved : 'sheet';
  });
  const [switched, setSwitched] = useState(false);
  const goTab = useCallback(
    (next: StandardTab) => {
      setTab(next);
      setSwitched(true);
      writeAgentValue(agent, AGENT_KEYS.standardTab, next, 'session');
    },
    [agent],
  );
  // Registrado antes das folhas, que ficam por cima dele na pilha.
  useOverlay(tab !== 'sheet', () => goTab('sheet'), { id: 'std-tab' });

  const sms = useSmsInbox({
    character: playerData?.character,
    characterId,
    uid,
    groups: agentGroups,
    enabled: features.sms,
  });

  const roster = useTableRoster(tables, {
    wsId: playerData?.character?.workspaceId,
    characterId,
  });
  const codinome = playerData?.character?.codinome;
  const author = useMemo<TalkAuthor | null>(
    () => (uid && characterId ? { uid, characterId, codinome: codinome ?? '' } : null),
    [uid, characterId, codinome],
  );
  const chat = useTableChat({ wsId: playerData?.character?.workspaceId, author, roster });

  const openDossier = useCallback(() => setScreen('agentDossier'), [setScreen]);
  const [panel, setPanel] = useState<StandardPanel | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  const { open: openConversation } = chat;
  const openChat = useCallback(
    (conversationId: string) => {
      openConversation(conversationId);
      setPanel('chat');
    },
    [openConversation],
  );

  const allItems = useMemo(() => intelManager?.getAll() ?? null, [intelManager]);
  const receivedAt = playerData?.unlockedIntelAt;
  const items = useMemo<ReceivedIntel[]>(
    () =>
      (allItems ?? [])
        .map((intel) => ({ intel, receivedAt: receivedAt?.[intel.id] ?? null }))
        .sort(
          (a, b) =>
            (b.receivedAt ?? -Infinity) - (a.receivedAt ?? -Infinity) || a.intel.title.localeCompare(b.intel.title),
        ),
    [allItems, receivedAt],
  );
  const hasNew = useNewItemMark(allItems, tab === 'archive');
  const openIntel = useOpenIntel();

  const track = currentIntel instanceof AudioIntel ? currentIntel : null;
  const scanning = walkmanStatus === 'SCANNING';
  // Cancelar com faixa carregada volta a ela parada, e não ao estado sem faixa.
  const cancelScan = useCallback(() => {
    if (track) handleSetIsPlaying(false);
    else handleCancelScan();
  }, [track, handleSetIsPlaying, handleCancelScan]);

  const modules = useMemo<StandardModuleContext | null>(
    () => playerData && { features, playerData, sms, chat, openPanel: setPanel, openScreen: setScreen },
    [features, playerData, sms, chat, setScreen],
  );

  // Faixa removida ou módulo desligado pelo mestre: a folha perde o assunto.
  const panelAvailable =
    panel === null ||
    panel === 'table' ||
    panel === 'achievements' ||
    panel === 'menu' ||
    (panel === 'audio'
      ? Boolean(track)
      : Boolean(modules && STANDARD_MODULES.find((mod) => mod.id === panel)?.isAvailable(modules)));
  useEffect(() => {
    if (!panelAvailable) setPanel(null);
  }, [panelAvailable]);
  const openPanel = panelAvailable ? panel : null;

  if (!playerData || !modules || !author) return null;

  const { character } = playerData;

  const area: StandardAreaProps = {
    items,
    onOpenIntel: openIntel,
    onTransfer,
    onPanel: setPanel,
    onDossier: openDossier,
    onScan: handleScanClick,
    modules,
    roster,
    onChat: openChat,
  };
  const unread = STANDARD_MODULES.some((mod) => mod.isAvailable(modules) && (mod.badge?.(modules) ?? 0) > 0);
  const news = [hasNew ? t('tabs.newItem') : '', unread ? t('tabs.newMessage') : ''].filter(Boolean).join(', ');

  return (
    <motion.div
      className="absolute inset-0 z-10"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
    >
      <div className="std">
        <div className={`app${track ? '' : ' noaudio'}`} data-tab={tab} inert={scanning || openPanel !== null}>
          <aside className="idcol" aria-label={t('field.agent')}>
            <Identity character={character} onDossier={openDossier} onMenu={() => setPanel('menu')} />
            {roster.map((table) => <Colleagues key={table.id} table={table} onChat={openChat} />)}
          </aside>

          {TABS.map(({ id }) => (
            <main
              key={id}
              className={`main${switched && tab === id ? ' fade' : ''}`}
              data-area={id}
              inert={tab !== id}
              aria-label={t(`tabs.${id}`)}
            >
              {id === 'sheet' ? <SheetArea {...area} /> : <ArchiveArea {...area} />}
            </main>
          ))}

          <div className="mini">{track ? <MiniPlayer onExpand={() => setPanel('audio')} /> : null}</div>

          <nav className="tabs" aria-label={t('tabs.label')}>
            {TABS.map(({ id, icon: Icon }) => (
              <button key={id} type="button" onClick={() => goTab(id)} aria-current={tab === id ? 'page' : undefined}>
                <Icon className="ic" aria-hidden />
                {t(`tabs.${id}`)}
                {id === 'archive' && news ? (
                  <>
                    <span className="dot" aria-hidden />
                    <span className="sr">, {news}</span>
                  </>
                ) : null}
              </button>
            ))}
          </nav>
        </div>

        <AnimatePresence>
          {openPanel === 'audio' ? <AudioPanel key="audio" onClose={closePanel} /> : null}
          {openPanel === 'menu' ? <MenuPanel key="menu" onClose={closePanel} /> : null}
          {openPanel === 'table' ? (
            <BottomSheet key="table" id="std-table" title={t('tableArea.title')} onClose={closePanel}>
              <TableView roster={roster} onChat={openChat} />
            </BottomSheet>
          ) : null}
          {openPanel === 'achievements' ? (
            <BottomSheet key="achievements" id="std-achievements" title={t('record.achievements')} onClose={closePanel}>
              <AchievementList profile={playerData} />
            </BottomSheet>
          ) : null}
          {openPanel === 'chat' ? (
            <ChatPanel key="chat" chat={chat} wsId={character.workspaceId} characterId={author.characterId} onClose={closePanel} />
          ) : null}
          {openPanel === 'notes' ? (
            <NotesPanel key="notes" author={author} wsId={character.workspaceId} roster={roster} onClose={closePanel} />
          ) : null}
          {openPanel === 'messages' ? <MessagesPanel key="messages" sms={sms} onClose={closePanel} /> : null}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {scanning ? <ScanScreen key="scan" onDetected={(code) => void handleQrDetected(code)} onCancel={cancelScan} /> : null}
      </AnimatePresence>
    </motion.div>
  );
}

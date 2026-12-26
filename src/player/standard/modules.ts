import { MessageSquare, MessagesSquare, Monitor, NotebookPen, SquareTerminal } from 'lucide-react';
import type { StandardModule } from './types';

/** Conversa, notas e módulos opcionais do layout padrão, na ordem em que aparecem no topo do Arquivo. */
export const STANDARD_MODULES: readonly StandardModule[] = [
  {
    id: 'chat',
    icon: MessagesSquare,
    labelKey: 'module.chat',
    isAvailable: ({ chat }) => chat.conversations.length > 0,
    open: ({ openPanel }) => openPanel('chat'),
    badge: ({ chat }) => chat.unreadCount,
  },
  {
    id: 'notes',
    icon: NotebookPen,
    labelKey: 'module.notes',
    isAvailable: () => true,
    open: ({ openPanel }) => openPanel('notes'),
  },
  {
    id: 'messages',
    icon: MessageSquare,
    labelKey: 'module.messages',
    isAvailable: ({ features }) => features.sms,
    open: ({ openPanel }) => openPanel('messages'),
    badge: ({ sms }) => sms.unreadCount,
  },
  {
    // Porta dos sistemas de época: BIOS, Limbo, Doors 95 e reparo de disco abrem por dentro dela.
    id: 'terminal',
    icon: SquareTerminal,
    labelKey: 'module.terminal',
    isAvailable: ({ features, playerData }) => features.bios && !!playerData.hasTerminalAccess,
    open: ({ openScreen }) => openScreen('bios'),
  },
  {
    id: 'mac',
    icon: Monitor,
    labelKey: 'module.mac',
    isAvailable: ({ playerData }) => !!playerData.hasMacAccess,
    open: ({ openScreen }) => openScreen('macos'),
  },
];

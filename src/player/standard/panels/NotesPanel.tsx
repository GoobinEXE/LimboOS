import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { useDateLocale } from '../../../i18n/dateLocale';
import { NOTE_MAX_LENGTH, tableTalkService, type NotePad, type TalkAuthor } from '../../../services/TableTalkService';
import type { PlayerNote } from '../../../types/table';
import { useNotes, type NoteShelf } from '../../hooks/useNotes';
import type { TableRoster } from '../../hooks/useTableRoster';
import BottomSheet from '../BottomSheet';

const AUTOSAVE_MS = 800;

type Scope = 'own' | 'table';

interface NotesPanelProps {
  author: TalkAuthor;
  wsId: string | undefined;
  roster: TableRoster[];
  onClose: () => void;
}

const titleOf = (text: string) => text.trim().split('\n')[0];
const restOf = (text: string) => text.trim().split('\n').slice(1).join(' ').trim();

/** Bloco de notas: um só do jogador e um que a mesa inteira lê e edita. */
export default function NotesPanel({ author, wsId, roster, onClose }: NotesPanelProps) {
  const { t } = useTranslation('standard');
  const { own, tables } = useNotes(author, wsId, roster.map((table) => table.id));
  const [scope, setScope] = useState<Scope>('own');
  const [open, setOpen] = useState<{ pad: NotePad; id: string } | null>(null);

  const shelves = scope === 'own' ? [own] : tables;
  const editing = open && [own, ...tables].find(({ pad }) => pad === open.pad || samePad(pad, open.pad));

  return (
    <BottomSheet
      id="std-notes"
      title={open ? t(open.pad.kind === 'own' ? 'notes.own' : 'notes.table') : t('notes.title')}
      onClose={onClose}
      onBack={open ? () => setOpen(null) : undefined}
    >
      {open && editing ? (
        <Editor
          key={open.id}
          pad={editing.pad}
          id={open.id}
          note={editing.notes?.find((note) => note.id === open.id)}
          onDone={() => setOpen(null)}
        />
      ) : (
        <div className="stack">
          {tables.length > 0 ? (
            <div className="slab two" role="group" aria-label={t('notes.scope')}>
              {(['own', 'table'] as const).map((value) => (
                <button key={value} type="button" className="cell opt pickscope" aria-pressed={scope === value} onClick={() => setScope(value)}>
                  {t(`notes.${value}`)}
                </button>
              ))}
            </div>
          ) : null}
          {shelves.map((shelf) => (
            <Shelf
              key={shelf.pad.kind === 'table' ? shelf.pad.groupId : 'own'}
              shelf={shelf}
              name={shelf.pad.kind === 'table' && tables.length > 1 ? roster.find(({ id }) => id === (shelf.pad as { groupId: string }).groupId)?.name : undefined}
              onOpen={(id) => setOpen({ pad: shelf.pad, id: id ?? tableTalkService.newNoteId(shelf.pad) })}
            />
          ))}
        </div>
      )}
    </BottomSheet>
  );
}

const samePad = (a: NotePad, b: NotePad) =>
  a.kind === 'own' ? b.kind === 'own' : b.kind === 'table' && a.groupId === b.groupId;

function Shelf({ shelf: { pad, notes }, name, onOpen }: { shelf: NoteShelf; name?: string; onOpen: (id?: string) => void }) {
  const { t } = useTranslation('standard');
  const locale = useDateLocale();
  const shared = pad.kind === 'table';
  return (
    <section className="slab" aria-label={name ?? t(shared ? 'notes.table' : 'notes.own')}>
      <p className="cell note">{name ? `${name}. ` : ''}{t(shared ? 'notes.tableHint' : 'notes.ownHint')}</p>
      {notes === undefined ? <p className="cell note" role="status">{t('notes.loading')}</p> : null}
      {notes === null ? <p className="cell alert" role="alert">{t('notes.loadFailed')}</p> : null}
      {notes?.map((note) => (
        <button key={note.id} type="button" className="cell won" onClick={() => onOpen(note.id)}>
          <b className="truncate">{titleOf(note.text)}</b>
          {restOf(note.text) ? <span className="truncate">{restOf(note.text)}</span> : null}
          <span>
            {[
              shared ? note.codinome && t('notes.by', { name: note.characterId === pad.author.characterId ? t('notes.you') : note.codinome }) : '',
              note.updatedAt ? formatDistanceToNow(note.updatedAt.toMillis(), { addSuffix: true, locale }) : t('notes.saving'),
            ].filter(Boolean).join(' · ')}
          </span>
        </button>
      ))}
      {notes ? (
        <button type="button" className="cell sw" onClick={() => onOpen()}>
          <Plus className="ic" aria-hidden />
          {t('notes.new')}
        </button>
      ) : null}
    </section>
  );
}

type Status = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * Salva sozinho. `base` é a última versão que este editor conhece: se a nota do servidor
 * passar dela com texto ainda não salvo aqui, a pessoa escolhe com qual ficar.
 */
function Editor({ pad, id, note, onDone }: { pad: NotePad; id: string; note: PlayerNote | undefined; onDone: () => void }) {
  const { t } = useTranslation('standard');
  const [text, setText] = useState(note?.text ?? '');
  const [status, setStatus] = useState<Status>('idle');
  const [conflict, setConflict] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const base = useRef({ rev: note?.rev ?? 0, text: note?.text ?? '' });
  const pending = useRef(0);
  const removed = useRef(false);
  const latest = useRef(text);
  latest.current = text;
  const conflictRef = useRef(conflict);
  conflictRef.current = conflict;

  const save = useCallback(async () => {
    const body = latest.current;
    if (removed.current || conflictRef.current || !body.trim() || body === base.current.text) return;
    base.current = { rev: base.current.rev + 1, text: body };
    pending.current += 1;
    setStatus('saving');
    try {
      await tableTalkService.saveNote(pad, id, body, base.current.rev);
      if (pending.current === 1) setStatus('saved');
    } catch (err) {
      console.warn('[NotesPanel] salvar:', err);
      setStatus('failed');
      // Na mesa, a recusa quer dizer que outra pessoa salvou antes.
      if (pad.kind === 'table' && (err as { code?: string }).code === 'permission-denied') setConflict(true);
      else base.current = { rev: base.current.rev - 1, text: '' };
    } finally {
      pending.current -= 1;
    }
  }, [pad, id]);

  // Versão nova do servidor: entra direto, a não ser que haja texto daqui em jogo.
  useEffect(() => {
    if (!note || (note.rev === base.current.rev && note.text === base.current.text) || note.rev < base.current.rev) return;
    if (pending.current > 0 || latest.current !== base.current.text) {
      setConflict(true);
      return;
    }
    base.current = { rev: note.rev, text: note.text };
    setText(note.text);
  }, [note]);

  useEffect(() => {
    if (text === base.current.text || conflict) return;
    const timer = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [text, conflict, save]);

  // Fechar a folha ou mandar o app para trás não pode perder o que acabou de ser escrito.
  useEffect(() => {
    const flush = () => document.visibilityState === 'hidden' && void save();
    document.addEventListener('visibilitychange', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      void save();
    };
  }, [save]);

  const keepMine = () => {
    base.current = { rev: note?.rev ?? 0, text: note?.text ?? '' };
    conflictRef.current = false;
    setConflict(false);
    void save();
  };
  const takeTheirs = () => {
    base.current = { rev: note?.rev ?? 0, text: note?.text ?? '' };
    setText(note?.text ?? '');
    setConflict(false);
    setStatus('idle');
  };
  const remove = async () => {
    removed.current = true;
    try {
      if (note) await tableTalkService.deleteNote(pad, id);
      onDone();
    } catch (err) {
      console.warn('[NotesPanel] apagar:', err);
      removed.current = false;
      setConfirming(false);
      setStatus('failed');
    }
  };

  const shared = pad.kind === 'table';
  const label = !text.trim() ? t('notes.blank') : status === 'idle' ? '' : t(`notes.${status}`);
  return (
    <div className="slab pen">
      <label className="sr" htmlFor="std-note">{t(shared ? 'notes.table' : 'notes.own')}</label>
      <textarea
        id="std-note"
        className="cell"
        value={text}
        maxLength={NOTE_MAX_LENGTH}
        autoFocus={!note}
        readOnly={conflict}
        placeholder={t('notes.placeholder')}
        onChange={(e) => setText(e.target.value)}
      />
      {conflict ? (
        <div className="cell clash" role="alert">
          <p>{t('notes.conflict', { name: note?.codinome ?? t('notes.someone') })}</p>
          {note ? <blockquote>{note.text}</blockquote> : null}
          <div className="acts">
            <button type="button" className="btn" onClick={takeTheirs}>{t('notes.takeTheirs')}</button>
            <button type="button" className="btn solid" onClick={keepMine}>{t('notes.keepMine')}</button>
          </div>
        </div>
      ) : confirming ? (
        <div className="cell clash" role="alertdialog" aria-label={t('notes.delete')}>
          <p>{t(shared ? 'notes.deleteTable' : 'notes.deleteOwn')}</p>
          <div className="acts">
            <button type="button" className="btn" autoFocus onClick={() => setConfirming(false)}>{t('cancel', { ns: 'common' })}</button>
            <button type="button" className="btn solid" onClick={() => void remove()}>{t('notes.delete')}</button>
          </div>
        </div>
      ) : (
        <div className="cell bar">
          <span role="status" className={status === 'failed' ? 'bad' : ''}>{label}</span>
          {status === 'failed' ? (
            <button type="button" className="link" onClick={() => void save()}>{t('notes.retry')}</button>
          ) : note ? (
            <button type="button" className="link" onClick={() => setConfirming(true)}>
              <Trash2 size={18} strokeWidth={1.75} aria-hidden />
              {t('notes.delete')}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

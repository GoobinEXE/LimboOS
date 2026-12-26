import { useState } from 'react';
import { format, isToday, isYesterday } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { ArrowUpDown, ScanLine } from 'lucide-react';
import IntelThumb from '../../../components/player/IntelThumb';
import { useDateLocale } from '../../../i18n/dateLocale';
import { haptic } from '../../../lib/native/haptics';
import { VisualIntel, type IntelBase } from '../../../services/IntelEngine';
import type { IntelType, VisualCategory } from '../../../types/intel';
import { usePlayerPlayback } from '../../context/PlayerProviders';
import { STANDARD_MODULES } from '../modules';
import type { ReceivedIntel, StandardAreaProps, StandardModuleContext } from '../types';
import { IntelRow, LevelMark, Slab, TYPE_ICON } from '../ui';

type TypeFilter = 'ALL' | IntelType;
type SortMode = 'recent' | 'title' | 'type' | 'chapter' | 'level';

const TYPES: readonly IntelType[] = ['AUDIO', 'VISUAL', 'TEXT', 'VIDEO', 'META'];
const CATEGORIES: readonly VisualCategory[] = ['locais', 'pistas', 'pessoas', 'itens'];
const SORTS: readonly SortMode[] = ['recent', 'title', 'type', 'chapter', 'level'];

const chapterOf = (intel: IntelBase) => intel.metadata?.chapter?.trim() ?? '';
const categoryOf = (intel: IntelBase) => (intel instanceof VisualIntel ? intel.category : null);

function sortItems(items: ReceivedIntel[], mode: SortMode): ReceivedIntel[] {
  // `items` já chega do mais novo ao mais antigo.
  if (mode === 'recent') return items;
  return [...items].sort(({ intel: a }, { intel: b }) => {
    if (mode === 'type') return a.getTypeOrder() - b.getTypeOrder() || a.title.localeCompare(b.title);
    if (mode === 'level') return a.level - b.level || a.title.localeCompare(b.title);
    if (mode === 'chapter') {
      const [x, y] = [chapterOf(a), chapterOf(b)];
      // Sem capítulo vai para o fim, num grupo próprio.
      return Number(!x) - Number(!y) || x.localeCompare(y, undefined, { numeric: true });
    }
    return a.title.localeCompare(b.title);
  });
}

/** Mensagens e aparelhos liberados pelo mestre, numa faixa só. */
function Modules({ context }: { context: StandardModuleContext }) {
  const { t } = useTranslation('standard');
  const available = STANDARD_MODULES.filter((mod) => mod.isAvailable(context));
  if (available.length === 0) return null;
  return (
    <Slab aria-label={t('archiveArea.modules')}>
      <div className="mods">
        {available.map((mod) => {
          const Icon = mod.icon;
          const badge = mod.badge?.(context) ?? 0;
          return (
            <button key={mod.id} type="button" className="cell mod" onClick={() => mod.open(context)}>
              <Icon className="ic" aria-hidden />
              <span>{t(mod.labelKey)}</span>
              {badge > 0 ? (
                <span className="badge">
                  <span aria-hidden>{badge}</span>
                  <span className="sr">{t('archiveArea.unread', { count: badge })}</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </Slab>
  );
}

export default function ArchiveArea({ items, onOpenIntel, onTransfer, onScan, modules }: StandardAreaProps) {
  const { t } = useTranslation('standard');
  const locale = useDateLocale();
  const { currentIntel } = usePlayerPlayback();
  const [filter, setFilter] = useState<TypeFilter>('ALL');
  const [category, setCategory] = useState<VisualCategory | null>(null);
  const [sort, setSort] = useState<SortMode>('recent');

  const count = (type: IntelType) => items.filter(({ intel }) => intel.type === type).length;
  // Tipo sem item some; o que está escolhido fica, para o jogador ver onde está.
  const types = TYPES.filter((type) => count(type) > 0 || filter === type);
  const categories = CATEGORIES.filter(
    (name) => category === name || items.some(({ intel }) => categoryOf(intel) === name),
  );
  const visible = sortItems(
    items.filter(
      ({ intel }) =>
        (filter === 'ALL' || intel.type === filter) && (!category || categoryOf(intel) === category),
    ),
    sort,
  );
  const mosaic = filter === 'VISUAL';

  const choose = (next: TypeFilter) => {
    setFilter(next);
    setCategory(null);
  };
  // A lista rola: a vibração fica no toque confirmado, não no início do gesto.
  const open = (intel: IntelBase) => {
    haptic('light');
    onOpenIntel(intel);
  };

  const groupOf = ({ intel, receivedAt }: ReceivedIntel): string => {
    if (sort === 'type') return t(`type.${intel.type}`);
    if (sort === 'chapter') return chapterOf(intel) || t('archiveArea.noChapter');
    if (sort === 'level') return t(`level.${intel.level}`);
    if (sort === 'title') return '';
    if (receivedAt === null) return t('archiveArea.undated');
    if (isToday(receivedAt)) return t('archiveArea.today');
    if (isYesterday(receivedAt)) return t('archiveArea.yesterday');
    return format(receivedAt, 'PPP', { locale });
  };

  const groups: [string, IntelBase[]][] = [];
  for (const item of visible) {
    const group = groupOf(item);
    const last = groups[groups.length - 1];
    if (last && last[0] === group) last[1].push(item.intel);
    else groups.push([group, [item.intel]]);
  }

  if (items.length === 0) {
    return (
      <div className="stack arc">
        <Modules context={modules} />
        <Slab aria-label={t('tabs.archive')}>
          <div className="cell empty">
            <p>{t('archiveArea.empty')}</p>
            <button type="button" className="btn solid" onClick={onScan}>
              <ScanLine size={22} strokeWidth={1.75} aria-hidden />
              {t('scan')}
            </button>
          </div>
        </Slab>
      </div>
    );
  }

  return (
    <div className="stack arc">
      <Modules context={modules} />
      <Slab aria-label={t('archiveArea.filterLabel')}>
        <div className="score">
          {(['ALL', ...types] as TypeFilter[]).map((type) => (
            <button key={type} type="button" className="cell" aria-pressed={filter === type} onClick={() => choose(type)}>
              <b>{type === 'ALL' ? items.length : count(type)}</b>
              <span>{t(`type.${type}`)}</span>
            </button>
          ))}
        </div>
        {mosaic && categories.length > 0 ? (
          <div className="cats" role="group" aria-label={t('archiveArea.categories')}>
            {categories.map((name) => (
              <button
                key={name}
                type="button"
                className="cell"
                aria-pressed={category === name}
                onClick={() => setCategory(category === name ? null : name)}
              >
                {t(`category.${name}`)}
              </button>
            ))}
          </div>
        ) : null}
      </Slab>

      <Slab aria-label={t('archiveArea.listLabel')} data-haptic="off">
        <div className="cell bar">
          <h2>{t('tabs.archive')}</h2>
          <button type="button" className="link scan" onClick={onScan}>
            <ScanLine size={18} strokeWidth={1.75} aria-hidden />
            {t('scan')}
          </button>
          <label className="sort">
            <ArrowUpDown size={18} strokeWidth={1.75} aria-hidden />
            <span aria-hidden>{t(`archiveArea.sort.${sort}`)}</span>
            <span className="sr">{t('archiveArea.sortLabel')}</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as SortMode)}>
              {SORTS.map((mode) => (
                <option key={mode} value={mode}>{t(`archiveArea.sort.${mode}`)}</option>
              ))}
            </select>
          </label>
        </div>

        {visible.length === 0 ? (
          <div className="cell empty">
            <p>{t('archiveArea.noMatch')}</p>
            <button type="button" className="btn" onClick={() => choose('ALL')}>{t('archiveArea.showAll')}</button>
          </div>
        ) : mosaic ? (
          <div className="mosaic">
            {visible.map(({ intel }) => {
              const Icon = TYPE_ICON[intel.type];
              return (
                <button key={intel.id} type="button" className="cell" onClick={() => open(intel)}>
                  <span className="pic" aria-hidden>
                    <IntelThumb intel={intel} fallback={<Icon size={32} strokeWidth={1.5} />} className="h-full w-full" />
                  </span>
                  <span className="tx">
                    <b>{intel.title}</b>
                    <span className="meta"><LevelMark level={intel.level} /></span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          groups.map(([group, rows]) => (
            <div key={group} className="rows">
              {group ? <h3 className="cell day">{group}</h3> : null}
              {rows.map((intel) => (
                <IntelRow
                  key={intel.id}
                  intel={intel}
                  onOpen={open}
                  onTransfer={onTransfer}
                  current={currentIntel?.id === intel.id}
                />
              ))}
            </div>
          ))
        )}
      </Slab>
    </div>
  );
}

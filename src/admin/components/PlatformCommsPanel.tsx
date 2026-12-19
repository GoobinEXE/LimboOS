import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { callFunction } from '../../lib/functions';
import { useToast } from './ToastProvider';
import RetroSpinner from '../../components/player/RetroSpinner';

type Audience = 'all' | 'account' | 'outdated';
type Category = 'updates' | 'service' | 'news';

interface Release {
  version: string;
  build: number;
  minSupportedBuild: number;
  releasedAt: string | null;
  sizeBytes: number;
  pageUrl: string;
  syncedAt: string | null;
}

interface LogEntry {
  id: string;
  audienceKind: Audience;
  category: Category;
  title: string;
  body: string;
  push: boolean;
  accounts: number;
  inbox: number;
  sent: number;
  failed: number;
  createdAt: string | null;
}

interface AccountOption {
  uid: string;
  email: string | null;
  masterName: string | null;
  displayName: string | null;
}

interface Preview {
  accounts: number;
  inbox: number;
  push: number;
  excluded: number;
}

const FIELD =
  'bg-black/40 text-[11px] font-mono text-bone px-3 py-2 outline-none rounded-sm transition focus:bg-accent-10';
const LABEL = 'block text-[10px] font-display font-bold uppercase tracking-wider text-ash-500';
const TITLE_MAX = 65;
const BODY_MAX = 240;

const errorReason = (err: unknown) => (err as { details?: { reason?: string } })?.details?.reason;

/**
 * Sistema → Comunicação (só com o claim platformAdmin). Publica a versão do app
 * Android lida do latest.json do site e envia avisos da plataforma. Os limites de
 * privacidade valem na Function; aqui a interface só evita pedidos que ela recusaria.
 * Mensagens para uma mesa saem do painel do mestre (Ao Vivo → entregar aviso).
 */
export default function PlatformCommsPanel() {
  const { t, i18n } = useTranslation('admin');
  const toast = useToast();
  const [release, setRelease] = useState<Release | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [audience, setAudience] = useState<Audience>('all');
  const [category, setCategory] = useState<Category>('service');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [push, setPush] = useState(true);
  const [accountUid, setAccountUid] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountSearch, setAccountSearch] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callFunction<Record<string, never>, { release: Release | null; log: LogEntry[] }>('listPlatformNotices', {});
      setRelease(res.release);
      setLog(res.log);
    } catch (err) {
      console.error('[PlatformCommsPanel] listPlatformNotices:', err);
      toast.error(t('comms.toast.fail'));
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  // A lista de contas só é buscada quando o público é uma conta.
  useEffect(() => {
    if (audience !== 'account' || accounts.length > 0) return;
    void callFunction<{ limit: number }, { accounts: AccountOption[] }>('listAccounts', { limit: 1000 })
      .then((res) => setAccounts(res.accounts))
      .catch((err) => console.error('[PlatformCommsPanel] listAccounts:', err));
  }, [audience, accounts.length]);

  // Regras da Function refletidas na interface.
  useEffect(() => {
    if (audience === 'outdated') setCategory('updates');
    if (audience === 'account' && category === 'news') setCategory('service');
  }, [audience, category]);

  // Qualquer mudança no pedido invalida a prévia.
  useEffect(() => {
    setPreview(null);
  }, [audience, category, title, body, link, push, accountUid]);

  const matches = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    return accounts
      .filter((a) => [a.email, a.masterName, a.displayName, a.uid].some((v) => (v || '').toLowerCase().includes(q)))
      .slice(0, 8);
  }, [accounts, accountSearch]);
  const selectedAccount = accounts.find((a) => a.uid === accountUid) ?? null;

  const syncRelease = async () => {
    setSyncing(true);
    try {
      const res = await callFunction<Record<string, never>, { changed: boolean }>('syncAppRelease', {});
      toast.success(res.changed ? t('comms.toast.releaseNew') : t('comms.toast.releaseSame'));
      await load();
    } catch (err) {
      const reason = errorReason(err);
      toast.error(t(`comms.error.${reason}`, { defaultValue: t('comms.toast.fail') }));
    } finally {
      setSyncing(false);
    }
  };

  const fillUpdateNotice = () => {
    if (!release) return;
    setAudience('outdated');
    setCategory('updates');
    setTitle(t('comms.updateTemplate.title', { version: release.version }));
    setBody(t('comms.updateTemplate.body'));
    setLink(release.pageUrl);
    setPush(true);
  };

  const payload = () => ({
    audience: audience === 'account' ? { kind: 'account', uid: accountUid } : { kind: audience },
    category,
    title: title.trim(),
    body: body.trim(),
    link: link.trim() || null,
    push,
  });

  const ready = title.trim().length > 0 && body.trim().length > 0 && (audience !== 'account' || accountUid);

  const run = async (dryRun: boolean) => {
    if (!ready || busy) return;
    if (!dryRun && !window.confirm(t('comms.confirm', { count: preview?.inbox ?? 0 }))) return;
    setBusy(true);
    try {
      const res = await callFunction<object, Preview & { sent?: number }>('sendPlatformNotice', { ...payload(), dryRun });
      if (dryRun) {
        setPreview(res);
      } else {
        toast.success(t('comms.toast.sent', { inbox: res.inbox, sent: res.sent ?? 0 }));
        setTitle('');
        setBody('');
        setLink('');
        setPreview(null);
        await load();
      }
    } catch (err) {
      const reason = errorReason(err);
      toast.error(t(`comms.error.${reason}`, { defaultValue: t('comms.toast.fail') }));
    } finally {
      setBusy(false);
    }
  };

  const fmtDate = (iso: string | null) =>
    (iso ? new Date(iso).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' }) : '—');
  const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

  return (
    <div className="space-y-8">
      <section className="space-y-3" aria-labelledby="comms-release">
        <div className="space-y-1">
          <h3 id="comms-release" className="font-display font-bold uppercase tracking-[0.18em] text-sm text-bone">{t('comms.release.title')}</h3>
          <p className="text-xs leading-relaxed text-ash-500">{t('comms.release.body')}</p>
        </div>
        <div className="bg-white/5 rounded-sm p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="min-w-0 flex-1 font-mono text-[11px] text-bone space-y-0.5">
            {loading ? (
              <RetroSpinner />
            ) : release ? (
              <>
                <p>{t('comms.release.current', { version: release.version, build: release.build, size: mb(release.sizeBytes) })}</p>
                <p className="text-ash-500">
                  {t('comms.release.min', { build: release.minSupportedBuild })} · {t('comms.release.synced', { date: fmtDate(release.syncedAt) })}
                </p>
              </>
            ) : (
              <p className="text-ash-500">{t('comms.release.none')}</p>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void syncRelease()} disabled={syncing} className="lmb-btn">
              {syncing ? <RetroSpinner /> : t('comms.release.sync')}
            </button>
            <button type="button" onClick={fillUpdateNotice} disabled={!release} className="lmb-btn lmb-btn-primary">
              {t('comms.release.notify')}
            </button>
          </div>
        </div>
      </section>

      <section className="space-y-4" aria-labelledby="comms-compose">
        <div className="space-y-1">
          <h3 id="comms-compose" className="font-display font-bold uppercase tracking-[0.18em] text-sm text-bone">{t('comms.compose.title')}</h3>
          <p className="text-xs leading-relaxed text-ash-500">{t('comms.compose.body')}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="space-y-2">
            <legend className={LABEL}>{t('comms.audience.label')}</legend>
            {(['all', 'account', 'outdated'] as Audience[]).map((value) => (
              <label key={value} className="flex items-start gap-2 text-[12px] text-bone">
                <input type="radio" name="comms-audience" checked={audience === value} onChange={() => setAudience(value)} className="mt-0.5 accent-[#FF8C00]" />
                <span>
                  {t(`comms.audience.${value}`)}
                  <span className="block text-[11px] text-ash-500">{t(`comms.audience.${value}Hint`)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className={LABEL}>{t('comms.category.label')}</legend>
            {(['updates', 'service', 'news'] as Category[]).map((value) => {
              const disabled = (audience === 'outdated' && value !== 'updates') || (audience === 'account' && value === 'news');
              return (
                <label key={value} className={`flex items-start gap-2 text-[12px] ${disabled ? 'text-ash-600' : 'text-bone'}`}>
                  <input type="radio" name="comms-category" disabled={disabled} checked={category === value} onChange={() => setCategory(value)} className="mt-0.5 accent-[#FF8C00]" />
                  <span>
                    {t(`comms.category.${value}`)}
                    <span className="block text-[11px] text-ash-500">{t(`comms.category.${value}Hint`)}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        </div>

        {audience === 'account' && (
          <div className="space-y-2">
            <label className="space-y-1 block">
              <span className={LABEL}>{t('comms.account.label')}</span>
              <input
                type="search"
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                placeholder={t('comms.account.search')}
                className={`${FIELD} w-full`}
              />
            </label>
            {selectedAccount && (
              <p className="text-[11px] font-mono text-accent">
                {t('comms.account.selected', { name: selectedAccount.masterName || selectedAccount.displayName || selectedAccount.email || selectedAccount.uid })}
              </p>
            )}
            {matches.length > 0 && (
              <ul className="space-y-1">
                {matches.map((a) => (
                  <li key={a.uid}>
                    <button
                      type="button"
                      onClick={() => { setAccountUid(a.uid); setAccountSearch(''); }}
                      className="w-full text-left bg-white/5 hover:bg-accent-10 rounded-sm px-3 py-2 text-[11px] font-mono text-bone"
                    >
                      {a.masterName || a.displayName || a.uid} · <span className="text-ash-500">{a.email || a.uid}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <label className="space-y-1 block">
          <span className={LABEL}>{t('comms.field.title')} · {title.trim().length}/{TITLE_MAX}</span>
          <input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} className={`${FIELD} w-full`} />
        </label>
        <label className="space-y-1 block">
          <span className={LABEL}>{t('comms.field.body')} · {body.trim().length}/{BODY_MAX}</span>
          <textarea value={body} maxLength={BODY_MAX} rows={3} onChange={(e) => setBody(e.target.value)} className={`${FIELD} w-full resize-y`} />
        </label>
        <label className="space-y-1 block">
          <span className={LABEL}>{t('comms.field.link')}</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="/suporte" className={`${FIELD} w-full`} />
          <span className="block text-[11px] text-ash-500">{t('comms.field.linkHint')}</span>
        </label>
        <label className="flex items-center gap-2 text-[12px] text-bone">
          <input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} className="accent-[#FF8C00]" />
          {t('comms.field.push')}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void run(true)} disabled={!ready || busy} className="lmb-btn">
            {busy && !preview ? <RetroSpinner /> : t('comms.preview')}
          </button>
          <button type="button" onClick={() => void run(false)} disabled={!ready || busy || !preview} className="lmb-btn lmb-btn-primary">
            {t('comms.send')}
          </button>
          {preview && (
            <p className="text-[11px] font-mono text-ash-400">
              {t('comms.previewResult', { ...preview })}
            </p>
          )}
        </div>

        <div className="bg-white/5 rounded-sm p-4 space-y-1.5">
          <h4 className={LABEL}>{t('comms.rules.title')}</h4>
          <ul className="space-y-1 text-[11px] leading-relaxed text-ash-400">
            {(['news', 'teen', 'suspended', 'link', 'limit', 'retention', 'tables'] as const).map((key) => (
              <li key={key}>· {t(`comms.rules.${key}`)}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="comms-log">
        <h3 id="comms-log" className="font-display font-bold uppercase tracking-[0.18em] text-sm text-bone">{t('comms.log.title')}</h3>
        {log.length === 0 ? (
          <p className="text-xs text-ash-500">{t('comms.log.empty')}</p>
        ) : (
          <ul className="space-y-2">
            {log.map((entry) => (
              <li key={entry.id} className="bg-white/5 rounded-sm p-3 space-y-0.5">
                <p className="text-[10px] font-mono text-ash-500">
                  {fmtDate(entry.createdAt)} · {t(`comms.audience.${entry.audienceKind}`)} · {t(`comms.category.${entry.category}`)}
                </p>
                <p className="text-[12px] font-bold text-bone">{entry.title}</p>
                <p className="text-[11px] text-ash-400">{entry.body}</p>
                <p className="text-[10px] font-mono text-ash-500">
                  {t('comms.log.counts', { inbox: entry.inbox, sent: entry.sent, failed: entry.failed })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

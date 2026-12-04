import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { OracleMarkdownBody } from '../modules/oracle/renderMarkdown';
import { getLegalDocument, getSupportMarkdown, LEGAL_PATHS, type LegalDocKind } from './legal';

/** Página pública (/termos, /privacidade, /suporte), legível sem login. */
export default function LegalPage({ kind }: { kind: LegalDocKind | 'support' }) {
  const { t } = useTranslation('common');
  const { markdown, version } = useMemo(
    () => (kind === 'support' ? { markdown: getSupportMarkdown(), version: null } : getLegalDocument(kind)),
    [kind],
  );
  const other: LegalDocKind = kind === 'terms' ? 'privacy' : 'terms';

  useEffect(() => {
    const previous = document.title;
    document.title = `${t(`legal.${kind}.title`)} · LimboOS`;
    window.scrollTo(0, 0);
    return () => {
      document.title = previous;
    };
  }, [kind, t]);

  return (
    <div className="min-h-dvh w-full overflow-y-auto bg-surface text-ash-200">
      <header className="sticky top-0 z-10 bg-surface/95 backdrop-blur border-b border-border-subtle pt-[env(safe-area-inset-top)]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <Link to="/" className="tap-target inline-flex items-center gap-2 text-sm text-ash-400 hover:text-bone transition-colors">
            <ArrowLeft size={16} aria-hidden />
            {t('legal.page.back')}
          </Link>
          <Link to={LEGAL_PATHS[other]} className="tap-target text-sm text-accent hover:text-primary">
            {t(`legal.${other}.title`)}
          </Link>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 pb-[max(3rem,env(safe-area-inset-bottom))]">
        {version && <p className="text-mono-ui text-[11px] text-ash-500 mb-6 tabular-nums">{t('legal.versionLabel', { version })}</p>}
        <article className="space-y-4 text-[15px] leading-relaxed text-ash-200">
          <OracleMarkdownBody content={markdown} />
        </article>
      </main>
    </div>
  );
}

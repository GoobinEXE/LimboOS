import { useTranslation } from 'react-i18next';
import type { PublicOracleSlotResponse } from '../../types/oracle';

/** O que o próprio jogador escolheu no questionário e nas palavras, na ordem enviada. */
export default function OracleOwnAnswersCard({ slot }: { slot: PublicOracleSlotResponse }) {
  const { t } = useTranslation('common');
  const answers = slot.myAnswers || [];
  const words = slot.mySelectedWords || [];
  if (answers.length === 0 && words.length === 0) return null;

  return (
    <section className="bg-surface-raised rounded-panel shadow-panel p-5 sm:p-6 space-y-4">
      <h2 className="text-display text-sm text-bone uppercase tracking-[0.14em]">
        {t('oracle.answers.title')}
      </h2>
      {answers.length > 0 && (
        <ol className="divide-y divide-border-subtle">
          {answers.map((a, idx) => (
            <li key={a.questionId} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
              <div className="text-xs text-ash-400 leading-relaxed">
                <span className="font-mono text-accent mr-1.5">{idx + 1}.</span>
                {a.prompt}
              </div>
              <div className="text-sm text-bone">{a.answer || t('oracle.answers.none')}</div>
            </li>
          ))}
        </ol>
      )}
      {words.length > 0 && (
        <div className="space-y-2">
          <span className="lmb-eyebrow block">{t('oracle.answers.words')}</span>
          <div className="flex flex-wrap gap-1.5">
            {words.map((w, idx) => (
              <span
                key={`${w}-${idx}`}
                className="px-2.5 py-1 rounded-inset bg-surface-sunken font-mono text-xs text-bone inline-flex items-center gap-1.5"
              >
                <span className="text-accent font-bold">#{idx + 1}</span>
                <span>{w}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

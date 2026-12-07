import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatScore4 } from '../../../modules/oracle';
import type { OracleSlotAttempt, OracleTemplate } from '../../../types/oracle';

interface OracleSlotAnswersProps {
  attempt: OracleSlotAttempt;
  template: OracleTemplate;
}

/**
 * Tudo o que o jogador enviou numa vaga: identificação, múltipla escolha, palavras,
 * personalização da ficha e ranking. Serve para a vaga atual e para tentativas guardadas.
 */
export default function OracleSlotAnswers({ attempt, template }: OracleSlotAnswersProps) {
  const { t, i18n } = useTranslation('admin');

  const sheetById = useMemo(
    () => new Map((template.sheets || []).map((s) => [s.id, s])),
    [template.sheets],
  );
  const wordById = useMemo(
    () => new Map((template.syncWords || []).map((w) => [w.id, w])),
    [template.syncWords],
  );

  const intakeFields = template.intakeFields || [];
  const intakeData = attempt.intakeData || {};
  const knownIntake = new Set(intakeFields.map((f) => f.id));
  // Campos que existiam na resposta mas não estão mais no modelo também aparecem.
  const extraIntake = Object.entries(intakeData).filter(([k, v]) => !knownIntake.has(k) && v);
  const hasIntake = Object.values(intakeData).some(Boolean);

  const answers = attempt.answers || {};
  const questions = template.questions || [];
  const hasChoices = questions.length > 0 && Object.keys(answers).length > 0;

  const flavorEntries = Object.entries(attempt.customFlavor || {}).filter(([, v]) => v);
  const assignedSheet = attempt.assignedSheetId ? sheetById.get(attempt.assignedSheetId) : undefined;
  const flavorLabel = (id: string) =>
    assignedSheet?.flavorFields?.find((f) => f.id === id)?.label ||
    (template.sheets || []).flatMap((s) => s.flavorFields || []).find((f) => f.id === id)?.label ||
    id;

  const selectedWords = attempt.selectedWordIds || [];
  const hasAnything = hasIntake || hasChoices || selectedWords.length > 0 || flavorEntries.length > 0;

  if (!hasAnything) {
    return <p className="text-xs text-ash-400">{t('oracle.console.noAnswersYet')}</p>;
  }

  return (
    <div className="space-y-5">
      {(attempt.submittedAt || attempt.createdCharacterName) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-ash-400">
          {attempt.submittedAt && (
            <span>
              {t('oracle.console.submittedAt', {
                date: new Date(attempt.submittedAt).toLocaleString(i18n.language),
              })}
            </span>
          )}
          {attempt.createdCharacterName && (
            <span>{t('oracle.console.createdCharacter', { name: attempt.createdCharacterName })}</span>
          )}
        </div>
      )}

      {hasIntake && (
        <div className="space-y-2">
          <span className="lmb-eyebrow block">{t('oracle.console.intakeDataTitle')}</span>
          <dl className="divide-y divide-border-subtle bg-surface-sunken rounded-card p-3.5 text-xs">
            {intakeFields.map((f) => {
              const val = intakeData[f.id];
              if (!val) return null;
              return (
                <div key={f.id} className="py-1.5 first:pt-0 last:pb-0">
                  <dt className="text-[10px] uppercase text-ash-500 font-display font-bold">{f.label}</dt>
                  <dd className="text-ash-200 whitespace-pre-wrap break-words">{val}</dd>
                </div>
              );
            })}
            {extraIntake.map(([k, v]) => (
              <div key={k} className="py-1.5 first:pt-0 last:pb-0">
                <dt className="text-[10px] uppercase text-ash-500 font-display font-bold">{k}</dt>
                <dd className="text-ash-200 whitespace-pre-wrap break-words">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {hasChoices && (
        <div className="space-y-2">
          <span className="lmb-eyebrow block">{t('oracle.console.choicesTitle')}</span>
          <ol className="space-y-1.5">
            {questions.map((q, idx) => {
              const optionId = answers[q.id];
              const option = optionId ? q.options.find((o) => o.id === optionId) : undefined;
              const primary = option?.primary ? sheetById.get(option.primary)?.name : undefined;
              return (
                <li key={q.id} className="bg-surface-sunken rounded-card px-3.5 py-2.5 text-xs space-y-1">
                  <div className="text-ash-400">
                    <span className="font-mono text-accent mr-1.5">{idx + 1}.</span>
                    {q.prompt}
                  </div>
                  <div className={option || optionId ? 'text-bone' : 'text-ash-500 italic'}>
                    {option ? option.text : optionId || t('oracle.console.noAnswer')}
                    {primary && <span className="ml-2 text-[10px] text-ash-500">({primary})</span>}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {selectedWords.length > 0 && (
        <div className="space-y-2">
          <span className="lmb-eyebrow block">{t('oracle.console.selectedWordsOrder')}</span>
          <div className="flex flex-wrap gap-1.5">
            {selectedWords.map((wid, idx) => {
              const w = wordById.get(wid);
              const s = w ? sheetById.get(w.sheetId) : undefined;
              return (
                <span
                  key={`${wid}-${idx}`}
                  className="px-2.5 py-1 rounded-inset bg-surface-sunken font-mono text-xs text-bone inline-flex items-center gap-1.5"
                >
                  <span className="text-accent font-bold">#{idx + 1}</span>
                  <span>{w?.label || wid}</span>
                  {s && <span className="text-[10px] text-ash-400">({s.name})</span>}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {flavorEntries.length > 0 && (
        <div className="space-y-2">
          <span className="lmb-eyebrow block">{t('oracle.console.flavorTitle')}</span>
          <dl className="divide-y divide-border-subtle bg-surface-sunken rounded-card p-3.5 text-xs">
            {flavorEntries.map(([k, v]) => (
              <div key={k} className="py-1.5 first:pt-0 last:pb-0">
                <dt className="text-[10px] uppercase text-ash-500 font-display font-bold">{flavorLabel(k)}</dt>
                <dd className="text-ash-200 whitespace-pre-wrap break-words">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {attempt.scores && (
        <div className="space-y-2">
          <span className="lmb-eyebrow block">{t('oracle.console.scoresRanking')}</span>
          <div className="space-y-1.5">
            {(attempt.ranking || Object.keys(attempt.scores)).map((sid, idx) => {
              const s = sheetById.get(sid);
              const pos = attempt.wordPositions?.[sid] || [];
              const isAssigned = attempt.assignedSheetId === sid;
              return (
                <div
                  key={sid}
                  className={`rounded-card px-3.5 py-2 flex items-center justify-between gap-3 text-xs font-mono ${
                    isAssigned ? 'bg-phosphor-500/15 text-bone' : 'bg-surface-sunken text-ash-300'
                  }`}
                >
                  <span className="truncate">
                    {idx + 1}. {s?.name || sid}
                    {pos.length > 0 ? ` · #${pos.join(',#')}` : ''}
                  </span>
                  <span className={isAssigned ? 'text-phosphor-300 font-bold' : ''}>
                    {formatScore4(attempt.scores?.[sid])}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

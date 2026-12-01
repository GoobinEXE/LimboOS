import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MINIMUM_AGE } from '../../legal/legal';
import { ageBracket, birthYearOptions, daysInMonth, type AgeBracket, type BirthInput } from '../../legal/age';
import { ConsentCheckbox } from './authUi';

export interface AgeValue extends BirthInput {
  guardianConsent: boolean;
}

export const EMPTY_AGE: AgeValue = { day: null, month: null, year: null, guardianConsent: false };

/** Erro do bloco de idade, ou null quando o aceite pode seguir. */
export function ageError(value: AgeValue): 'birth' | 'underage' | 'guardian' | null {
  const bracket = ageBracket(value);
  if (!bracket) return 'birth';
  if (bracket === 'child') return 'underage';
  if (bracket === 'teen' && !value.guardianConsent) return 'guardian';
  return null;
}

const SELECT_CLASS =
  'focus-bare w-full appearance-none bg-surface-sunken rounded-control py-3.5 px-4 text-bone shadow-pressed font-sans text-base outline-none transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-accent';

/** Campo de data que falta preencher, na ordem dia, mês, ano (para o foco). */
export function firstMissingBirthField(value: AgeValue): 'day' | 'month' | 'year' {
  if (!value.day) return 'day';
  if (!value.month) return 'month';
  return 'year';
}

/**
 * Dia, mês e ano de nascimento (Termos, seção 2). Menor de 13 não segue; de 13 a 17 confirma
 * a autorização de um responsável. Só a faixa etária é gravada no aceite.
 */
export default function AgeFields({
  idPrefix,
  value,
  onChange,
  showErrors,
}: {
  idPrefix: string;
  value: AgeValue;
  onChange: (value: AgeValue) => void;
  /** Mostra o erro de data ou de autorização (depois de tentar enviar). */
  showErrors: boolean;
}) {
  const { t, i18n } = useTranslation('common');
  const years = useMemo(() => birthYearOptions(), []);
  const months = useMemo(() => {
    const format = new Intl.DateTimeFormat(i18n.resolvedLanguage ?? 'pt-BR', { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => format.format(new Date(Date.UTC(2000, i, 1))));
  }, [i18n.resolvedLanguage]);
  const maxDay = daysInMonth(value.month, value.year);
  const days = useMemo(() => Array.from({ length: maxDay }, (_, i) => i + 1), [maxDay]);
  // Trocar mês ou ano pode tornar o dia inexistente (31 de abril): limpa o dia.
  const withDate = (patch: Partial<AgeValue>) => {
    const next = { ...value, ...patch };
    if (next.day && next.day > daysInMonth(next.month, next.year)) next.day = null;
    onChange(next);
  };
  const bracket: AgeBracket | null = ageBracket(value);
  const error = ageError(value);
  const messageId = `${idPrefix}-age-msg`;

  return (
    <fieldset className="space-y-3">
      <legend className="text-protocol text-ash-400 mb-2 block">{t('ageGate.legend')}</legend>
      <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-3">
        <label className="block">
          <span className="sr-only">{t('ageGate.day')}</span>
          <select
            id={`${idPrefix}-birth-day`}
            value={value.day ?? ''}
            onChange={(e) => withDate({ day: e.target.value ? Number(e.target.value) : null })}
            aria-invalid={(showErrors && error === 'birth' && !value.day) || undefined}
            aria-describedby={messageId}
            className={SELECT_CLASS}
          >
            <option value="">{t('ageGate.day')}</option>
            {days.map((day) => (
              <option key={day} value={day}>{day}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="sr-only">{t('ageGate.month')}</span>
          <select
            id={`${idPrefix}-birth-month`}
            value={value.month ?? ''}
            onChange={(e) => withDate({ month: e.target.value ? Number(e.target.value) : null })}
            aria-invalid={(showErrors && error === 'birth' && !value.month) || undefined}
            aria-describedby={messageId}
            className={SELECT_CLASS}
          >
            <option value="">{t('ageGate.month')}</option>
            {months.map((label, i) => (
              <option key={label} value={i + 1}>{label}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="sr-only">{t('ageGate.year')}</span>
          <select
            id={`${idPrefix}-birth-year`}
            value={value.year ?? ''}
            onChange={(e) => withDate({ year: e.target.value ? Number(e.target.value) : null })}
            aria-invalid={(showErrors && error === 'birth' && !value.year) || undefined}
            aria-describedby={messageId}
            className={SELECT_CLASS}
          >
            <option value="">{t('ageGate.year')}</option>
            {years.map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
        </label>
      </div>
      <p id={messageId} className={`text-xs leading-relaxed ${bracket === 'child' || (showErrors && error === 'birth') ? 'text-error' : 'text-ash-500'}`}>
        {bracket === 'child'
          ? t('ageGate.underage', { age: MINIMUM_AGE })
          : showErrors && error === 'birth'
            ? t('ageGate.birthRequired')
            : t('ageGate.hint')}
      </p>
      {bracket === 'teen' && (
        <div className="space-y-2">
          <ConsentCheckbox
            id={`${idPrefix}-guardian`}
            checked={value.guardianConsent}
            onChange={(checked) => onChange({ ...value, guardianConsent: checked })}
            invalid={showErrors && error === 'guardian'}
          >
            {t('ageGate.guardianLabel')}
          </ConsentCheckbox>
          {showErrors && error === 'guardian' && (
            <p className="text-xs text-error pl-8">{t('ageGate.guardianRequired')}</p>
          )}
        </div>
      )}
    </fieldset>
  );
}

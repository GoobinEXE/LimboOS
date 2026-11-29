import { MINIMUM_AGE } from './legal';

/** Idade a partir da qual a conta deixa de ser de adolescente. */
export const ADULT_AGE = 18;

/** Faixa etária guardada no aceite. Mês e ano de nascimento não vão para o banco. */
export type AgeBracket = 'child' | 'teen' | 'adult';

export interface BirthInput {
  month: number | null;
  year: number | null;
}

/**
 * Mesma conta de backend/functions/legalAge.js: no mês do aniversário a idade conta
 * como ainda não completada, para não liberar quem pode ter um ano a menos.
 */
export function ageFrom({ month, year }: BirthInput, now = new Date()): number | null {
  if (!month || !year) return null;
  const nowYear = now.getUTCFullYear();
  if (month < 1 || month > 12 || year < nowYear - 120 || year > nowYear) return null;
  const nowMonth = now.getUTCMonth() + 1;
  return nowYear - year - (nowMonth > month ? 0 : 1);
}

export function ageBracket(birth: BirthInput, now = new Date()): AgeBracket | null {
  const age = ageFrom(birth, now);
  if (age === null || age < 0) return null;
  if (age < MINIMUM_AGE) return 'child';
  if (age < ADULT_AGE) return 'teen';
  return 'adult';
}

/** Anos oferecidos no seletor, do mais recente ao mais antigo. */
export function birthYearOptions(now = new Date()): number[] {
  const current = now.getUTCFullYear();
  return Array.from({ length: 101 }, (_, i) => current - i);
}

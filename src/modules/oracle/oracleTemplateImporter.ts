import type {
  OracleIntakeField,
  OracleQuestion,
  OracleQuestionOption,
  OracleScoringRules,
  OracleSheet,
  OracleSyncWord,
  OracleTemplate,
} from '../../types/oracle';
import { createBlankOracleTemplate } from './blankTemplate';

function slugifySheetId(raw: string, used: Set<string>, fallback: string): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const candidate = base && !/^__.*__$/.test(base) ? base : fallback;
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  let n = 2;
  while (used.has(`${candidate}_${n}`)) n += 1;
  const unique = `${candidate}_${n}`.slice(0, 64);
  used.add(unique);
  return unique;
}

export interface OracleTemplateImportResult {
  template: OracleTemplate;
  warnings: string[];
  sourceFormat: 'json' | 'markdown' | 'plain' | 'pdf';
}

const SHEET_COLORS = ['#E62429', '#3B82F6', '#A855F7', '#06B6D4', '#10B981', '#F59E0B', '#EC4899', '#84CC16'];

function round4(val: number): number {
  const r = Math.round(val * 10000) / 10000;
  return r === 0 ? 0 : r;
}

function parseNumberSafe(raw: unknown, fallback: number): number {
  const n = Number(String(raw ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? round4(n) : fallback;
}

function parseBoolSafe(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  const s = String(raw ?? '').trim().toLowerCase();
  if (['true', 'sim', 'yes', '1', 'on'].includes(s)) return true;
  if (['false', 'nao', 'não', 'no', '0', 'off'].includes(s)) return false;
  return fallback;
}

function normalizeTextInput(raw: string): string {
  return raw.replace(/\r\n?|\u2028|\u2029/g, '\n').replace(/^\uFEFF/, '');
}

/**
 * Normaliza qualquer objeto JSON compatível (formato nativo LimboOS OU formato GitHub Action
 * com `archetypes`/`questions`/`syncWords`/`words`).
 */
export function normalizeImportedTemplateObject(
  raw: unknown,
  campaignIds: string[] | 'global' = 'global',
): OracleTemplateImportResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Estrutura JSON inválida para um modelo do Oráculo.');
  }

  const obj = raw as Record<string, unknown>;
  const warnings: string[] = [];
  const base = createBlankOracleTemplate(campaignIds);

  // Suporta `sheets` (array) ou `archetypes` (mapa objeto estilo GitHub Action)
  let rawSheets: Record<string, unknown>[] = [];
  if (Array.isArray(obj.sheets)) {
    rawSheets = obj.sheets.filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'));
  } else if (obj.archetypes && typeof obj.archetypes === 'object' && !Array.isArray(obj.archetypes)) {
    rawSheets = Object.entries(obj.archetypes as Record<string, unknown>)
      .filter(([, v]) => Boolean(v && typeof v === 'object'))
      .map(([k, v]) => ({ id: k, ...(v as Record<string, unknown>) }));
  }

  if (rawSheets.length < 2) {
    throw new Error('O arquivo precisa definir pelo menos 2 fichas (sheets ou archetypes).');
  }

  const usedSheetIds = new Set<string>();
  const sheets: OracleSheet[] = rawSheets.map((s, idx) => {
    const rawName = String(s.name || s.title || s.slotLabel || `Ficha ${idx + 1}`).trim();
    const id = slugifySheetId(String(s.id || rawName), usedSheetIds, `ficha_${idx + 1}`);

    // Suporta `attributes` como array (LimboOS) ou objeto `{ melee: 7, ... }` (GitHub Action)
    let attributes: OracleSheet['attributes'] = [];
    if (Array.isArray(s.attributes)) {
      attributes = s.attributes
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .map((a, i) => ({
          id: String(a.id || `attr_${i + 1}`),
          label: String(a.label || `Atributo ${i + 1}`),
          value: String(a.value ?? ''),
          note: typeof a.note === 'string' ? a.note : '',
        }));
    } else if (s.attributes && typeof s.attributes === 'object') {
      attributes = Object.entries(s.attributes as Record<string, unknown>).map(([k, v]) => ({
        id: k,
        label: k.charAt(0).toUpperCase() + k.slice(1),
        value: String(v ?? ''),
        note: '',
      }));
    }

    const derivedStats: OracleSheet['derivedStats'] = Array.isArray(s.derivedStats)
      ? s.derivedStats
          .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
          .map((d, i) => ({
            id: String(d.id || `stat_${i + 1}`),
            label: String(d.label || `Status ${i + 1}`),
            value: String(d.value ?? ''),
          }))
      : [];

    // Se vier no formato GitHub Action (`health`, `focus`, `karma`, `rank`, `initiative`)
    if (derivedStats.length === 0) {
      if (s.rank !== undefined) derivedStats.push({ id: 'rank', label: 'Rank', value: String(s.rank) });
      if (s.health !== undefined) derivedStats.push({ id: 'health', label: 'Health', value: String(s.health) });
      if (s.focus !== undefined) derivedStats.push({ id: 'focus', label: 'Focus', value: String(s.focus) });
      if (s.karma !== undefined) derivedStats.push({ id: 'karma', label: 'Karma', value: String(s.karma) });
      if (s.initiative !== undefined) derivedStats.push({ id: 'initiative', label: 'Iniciativa', value: `+${s.initiative}` });
    }

    const traits: OracleSheet['traits'] = Array.isArray(s.traits)
      ? s.traits.map((tr) =>
          typeof tr === 'string'
            ? { name: tr, description: '' }
            : {
                name: String((tr as Record<string, unknown>)?.name || 'Traço'),
                description: String((tr as Record<string, unknown>)?.description || ''),
              },
        )
      : [];

    const abilities: OracleSheet['abilities'] = Array.isArray(s.abilities)
      ? s.abilities
          .filter((ab): ab is Record<string, unknown> => Boolean(ab && typeof ab === 'object'))
          .map((ab, i) => ({
            id: String(ab.id || `${id}_ab_${i + 1}`),
            name: String(ab.name || `Habilidade ${i + 1}`),
            category: String(ab.category || 'Geral'),
            cost: String(ab.cost || ''),
            description: String(ab.description || ''),
          }))
      : Array.isArray(s.powerSets)
        ? s.powerSets.map((ps, i) => ({
            id: `${id}_ps_${i + 1}`,
            name: String(ps),
            category: 'Power Set',
            cost: '',
            description: '',
          }))
        : [];

    const flavorFields: OracleSheet['flavorFields'] = Array.isArray(s.flavorFields)
      ? s.flavorFields
          .filter((ff): ff is Record<string, unknown> => Boolean(ff && typeof ff === 'object'))
          .map((ff, i) => ({
            id: String(ff.id || `campo_${i + 1}`),
            label: String(ff.label || `Detalhe ${i + 1}`),
            placeholder: String(ff.placeholder || ''),
            hint: typeof ff.hint === 'string' ? ff.hint : '',
          }))
      : Array.isArray(s.customizableFields)
        ? s.customizableFields.map((cf, i) => ({
            id: `custom_${i + 1}`,
            label: String(cf),
            placeholder: 'Descreva sua escolha...',
          }))
        : [];

    return {
      id,
      name: rawName,
      origin: String(s.originLabel || s.origin || ''),
      subtitle: String(s.subtitle || s.slotLabel || ''),
      summary: String(s.summary || ''),
      revealNarrative: String(s.revealNarrative || ''),
      unexpectedNarrative: String(s.unexpectedNarrative || ''),
      themeColor: typeof s.themeColor === 'string' && s.themeColor.trim() ? s.themeColor.trim() : SHEET_COLORS[idx % SHEET_COLORS.length],
      contentFormat: s.contentFormat === 'plain' ? 'plain' : 'markdown',
      body: typeof s.body === 'string' ? s.body : '',
      attachment: (s.attachment as OracleSheet['attachment']) || null,
      useSharedDocument: Boolean(s.useSharedDocument),
      sharedPageRange: typeof s.sharedPageRange === 'string' ? s.sharedPageRange : '',
      attributes,
      derivedStats,
      traits,
      abilities,
      flavorFields,
    };
  });

  const validSheetIds = new Set(sheets.map((s) => s.id));

  // Perguntas (suporta formato LimboOS e formato GitHub Action com `q.weights.{primary,secondary,tertiary}`)
  const rawQuestions = Array.isArray(obj.questions) ? obj.questions : [];
  const questions: OracleQuestion[] = rawQuestions
    .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
    .map((q, qIdx) => {
      const qId = String(q.id || `q${qIdx + 1}`).trim();
      const qWeights =
        q.weights && typeof q.weights === 'object' && !Array.isArray(q.weights)
          ? (q.weights as Record<string, unknown>)
          : null;
      const rawOpts = Array.isArray(q.options) ? q.options : [];
      const options: OracleQuestionOption[] = rawOpts
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
        .map((o, oIdx) => {
          const optId = String(o.id || `${qId}_opt_${oIdx + 1}`).trim();
          const text = String(o.text || '').trim();
          const primary = typeof o.primary === 'string' && validSheetIds.has(o.primary) ? o.primary : null;
          const secondary = typeof o.secondary === 'string' && validSheetIds.has(o.secondary) ? o.secondary : null;
          const tertiary = typeof o.tertiary === 'string' && validSheetIds.has(o.tertiary) ? o.tertiary : null;

          let weights: Record<string, number> | null = null;
          if (o.weights && typeof o.weights === 'object' && !Array.isArray(o.weights)) {
            const wMap: Record<string, number> = {};
            for (const [k, v] of Object.entries(o.weights as Record<string, unknown>)) {
              if (validSheetIds.has(k)) {
                const n = parseNumberSafe(v, 0);
                if (n !== 0) wMap[k] = n;
              }
            }
            if (Object.keys(wMap).length > 0) weights = wMap;
          } else if (qWeights && (primary || secondary || tertiary)) {
            const wMap: Record<string, number> = {};
            if (primary && qWeights.primary !== undefined) wMap[primary] = parseNumberSafe(qWeights.primary, 2);
            if (secondary && qWeights.secondary !== undefined) wMap[secondary] = parseNumberSafe(qWeights.secondary, 0.75);
            if (tertiary && qWeights.tertiary !== undefined) wMap[tertiary] = parseNumberSafe(qWeights.tertiary, 0.25);
            if (Object.keys(wMap).length > 0) weights = wMap;
          }

          return { id: optId, text, primary, secondary, weights };
        })
        .filter((o) => o.text.length > 0 && (o.primary || (o.weights && Object.keys(o.weights).length > 0)));

      return {
        id: qId,
        prompt: String(q.prompt || `Pergunta ${qIdx + 1}`).trim(),
        weight: parseNumberSafe(q.weight, 1),
        options,
      };
    })
    .filter((q) => q.options.length >= 2);

  // Palavras (suporta `syncWords` ou `words`, e `sheetId` ou `archetype`)
  const rawWordsList = Array.isArray(obj.syncWords)
    ? obj.syncWords
    : Array.isArray(obj.words)
      ? obj.words
      : [];
  const syncWords: OracleSyncWord[] = rawWordsList
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
    .map((w, idx): OracleSyncWord | null => {
      const sid = String(w.sheetId || w.archetype || '').trim();
      const label = String(w.label || w.text || '').trim();
      if (!label || !validSheetIds.has(sid)) {
        warnings.push(`Palavra ignorada (ficha inválida "${sid}"): ${label || `#${idx + 1}`}`);
        return null;
      }
      return {
        id: String(w.id || `w_${idx + 1}`).trim(),
        label,
        sheetId: sid,
        weight: w.weight !== undefined && w.weight !== null && w.weight !== '' ? parseNumberSafe(w.weight, 1) : null,
      };
    })
    .filter((w): w is OracleSyncWord => w !== null);

  // Scoring rules
  const rawSr = (obj.scoringRules && typeof obj.scoringRules === 'object' ? obj.scoringRules : {}) as Record<string, unknown>;
  const wordPositionWeights = Array.isArray(rawSr.wordPositionWeights)
    ? rawSr.wordPositionWeights.map((v) => parseNumberSafe(v, 1)).filter((v) => Number.isFinite(v))
    : undefined;
  let wordCountBonuses: Record<string, number> | undefined;
  if (rawSr.wordCountBonuses && typeof rawSr.wordCountBonuses === 'object' && !Array.isArray(rawSr.wordCountBonuses)) {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawSr.wordCountBonuses as Record<string, unknown>)) {
      const n = parseNumberSafe(v, 0);
      if (n !== 0) out[String(k)] = n;
    }
    if (Object.keys(out).length > 0) wordCountBonuses = out;
  }

  const reqWordsDefault = Math.min(5, syncWords.length);
  const scoringRules: OracleScoringRules = {
    questionPrimaryPoints: parseNumberSafe(rawSr.questionPrimaryPoints, base.scoringRules.questionPrimaryPoints),
    questionSecondaryPoints: parseNumberSafe(rawSr.questionSecondaryPoints, base.scoringRules.questionSecondaryPoints),
    wordMatchPoints: parseNumberSafe(rawSr.wordMatchPoints, base.scoringRules.wordMatchPoints),
    wordPairSyncBonus: parseNumberSafe(rawSr.wordPairSyncBonus, base.scoringRules.wordPairSyncBonus),
    requiredWordCount: Math.min(
      syncWords.length,
      Math.max(0, Math.floor(parseNumberSafe(rawSr.requiredWordCount, reqWordsDefault))),
    ),
    specificityBonus: parseNumberSafe(rawSr.specificityBonus, wordPositionWeights ? 0 : base.scoringRules.specificityBonus),
    coherenceBonus: parseNumberSafe(rawSr.coherenceBonus, wordPositionWeights ? 0 : base.scoringRules.coherenceBonus),
    normalizeScores: parseBoolSafe(rawSr.normalizeScores, !wordPositionWeights),
    unexpectedThreshold: parseNumberSafe(rawSr.unexpectedThreshold, 0),
    ...(wordPositionWeights && wordPositionWeights.length > 0 ? { wordPositionWeights } : {}),
    ...(wordCountBonuses ? { wordCountBonuses } : {}),
  };

  // Intake fields
  const intakeFields: OracleIntakeField[] = Array.isArray(obj.intakeFields)
    ? obj.intakeFields
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f, i) => ({
          id: String(f.id || `campo_${i + 1}`).trim(),
          label: String(f.label || `Campo ${i + 1}`).trim(),
          type: (f.type === 'textarea' || f.type === 'number' ? f.type : 'text') as OracleIntakeField['type'],
          required: Boolean(f.required),
          placeholder: String(f.placeholder || ''),
          maxLength: f.maxLength !== undefined ? Math.max(10, Math.floor(Number(f.maxLength) || 120)) : 120,
        }))
    : base.intakeFields;

  if (questions.length === 0 && scoringRules.requiredWordCount === 0) {
    warnings.push('Nenhuma pergunta ou palavra-chave configurada; adicione ao menos 1 pergunta ou palavra antes de salvar.');
  }

  const template: OracleTemplate = {
    ...base,
    id: `oraculo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Modelo Importado',
    rpgSystem: typeof obj.rpgSystem === 'string' && obj.rpgSystem.trim() ? obj.rpgSystem.trim() : 'Sistema Livre',
    description: typeof obj.description === 'string' ? obj.description.trim() : '',
    codePrefix: typeof obj.codePrefix === 'string' && obj.codePrefix.trim() ? obj.codePrefix.trim().toUpperCase().slice(0, 8) : 'ORC',
    campaignIds,
    sharedDocument: (obj.sharedDocument as OracleTemplate['sharedDocument']) || null,
    scoringRules,
    intakeFields,
    sheets,
    questions,
    syncWords,
    copy: {
      ...base.copy,
      ...(obj.copy && typeof obj.copy === 'object' ? (obj.copy as Partial<OracleTemplate['copy']>) : {}),
    },
  };

  return { template, warnings, sourceFormat: 'json' };
}

/**
 * Parser do Formato Canônico em Markdown / Texto Simples para importação completa
 * (inclusive textos gerados por IA ou extraídos de PDF).
 */
export function parseOracleTemplateFromMarkdown(
  rawText: string,
  campaignIds: string[] | 'global' = 'global',
  sourceFormat: 'markdown' | 'plain' | 'pdf' = 'markdown',
): OracleTemplateImportResult {
  const text = normalizeTextInput(rawText).trim();
  if (!text) {
    throw new Error('O documento está vazio.');
  }

  // Se o usuário colou/salvou JSON dentro de .txt ou .md (ou bloco ```json ... ```)
  const jsonFence = text.match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/);
  const maybeJson = jsonFence ? jsonFence[1].trim() : text;
  if (maybeJson.startsWith('{') && maybeJson.endsWith('}')) {
    try {
      const parsed = JSON.parse(maybeJson);
      const res = normalizeImportedTemplateObject(parsed, campaignIds);
      return { ...res, sourceFormat };
    } catch {
      // Continua como Markdown/texto
    }
  }

  const warnings: string[] = [];
  const meta: Record<string, string> = {};
  let body = text;

  // 1. Extrai frontmatter YAML opcional
  const fmMatch = body.match(/^---\n([\s\S]*?)\n---\n*/);
  if (fmMatch) {
    for (const line of fmMatch[1].split('\n')) {
      const kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.+)$/);
      if (kv) {
        meta[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, '');
      }
    }
    body = body.slice(fmMatch[0].length);
  }

  // 2. Separa seções de nível 1 (`# Seção`), respeitando cercas de código
  const lines = body.split('\n');
  type SectionKey = 'preamble' | 'config' | 'intake' | 'sheets' | 'questions' | 'words';
  const sections: Record<SectionKey, string[]> = {
    preamble: [],
    config: [],
    intake: [],
    sheets: [],
    questions: [],
    words: [],
  };

  let currentSection: SectionKey = 'preamble';
  let inFence = false;
  let fenceChar = '';

  const classifyH1 = (heading: string): SectionKey | null => {
    const norm = heading
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (/^(config|configuracao|regras|pontuacao|scoring)/.test(norm)) return 'config';
    if (/^(identificacao|intake|campos|jogador|fase\s*1)/.test(norm)) return 'intake';
    if (/^(fichas|arquetipos|sheets|personagens)/.test(norm)) return 'sheets';
    if (/^(perguntas|questoes|questionario|questions|teste)/.test(norm)) return 'questions';
    if (/^(palavras|palavras-chave|sincronizacao|words|sync)/.test(norm)) return 'words';
    return null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inFence && /^(`{3,}|~{3,})/.test(trimmed)) {
      const m = trimmed.match(/^(`{3,}|~{3,})/)!;
      const rest = trimmed.slice(m[1].length);
      if (!rest.includes(m[1])) {
        inFence = true;
        fenceChar = m[1][0];
      }
      sections[currentSection].push(line);
      continue;
    }
    if (inFence && ((fenceChar === '`' && /^`{3,}\s*$/.test(trimmed)) || (fenceChar === '~' && /^~{3,}\s*$/.test(trimmed)))) {
      inFence = false;
      fenceChar = '';
      sections[currentSection].push(line);
      continue;
    }
    if (!inFence) {
      const h1 = line.match(/^#\s+(.+)$/);
      if (h1) {
        const cls = classifyH1(h1[1].trim());
        if (cls) {
          currentSection = cls;
          continue;
        }
        if (currentSection === 'preamble' && !meta.name) {
          meta.name = h1[1].trim();
          continue;
        }
      }
    }
    sections[currentSection].push(line);
  }

  // Config linhas chave: valor em preamble ou # Configuração
  for (const line of [...sections.preamble, ...sections.config]) {
    const kv = line.match(/^(?:[-*]\s*)?([A-Za-zÀ-ÿ0-9_\s]+?)\s*:\s*(.+)$/);
    if (!kv) continue;
    const keyNorm = kv[1]
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '');
    const val = kv[2].trim();
    if (keyNorm === 'nome' || keyNorm === 'name') meta.name = val;
    else if (keyNorm === 'sistema' || keyNorm === 'rpgsystem') meta.rpgSystem = val;
    else if (keyNorm === 'prefixo' || keyNorm === 'codeprefix') meta.codePrefix = val;
    else if (keyNorm === 'descricao' || keyNorm === 'description') meta.description = val;
    else if (keyNorm === 'normalizar' || keyNorm === 'normalizescores') meta.normalizeScores = val;
    else if (keyNorm === 'palavrasobrigatorias' || keyNorm === 'requiredwordcount') meta.requiredWordCount = val;
    else if (keyNorm === 'pesosposicionais' || keyNorm === 'wordpositionweights') meta.wordPositionWeights = val;
    else if (keyNorm === 'bonuscontagem' || keyNorm === 'wordcountbonuses') meta.wordCountBonuses = val;
    else if (keyNorm === 'limiarinesperado' || keyNorm === 'unexpectedthreshold') meta.unexpectedThreshold = val;
  }

  // 3. Parse Identificação (`# Identificação`)
  const intakeFields: OracleIntakeField[] = [];
  for (const line of sections.intake) {
    const m = line.trim().match(/^[-*]\s+(.+)$/);
    if (!m) continue;
    const parts = m[1].split('|').map((p) => p.trim());
    if (parts.length >= 2) {
      const id = slugifySheetId(parts[0], new Set(intakeFields.map((f) => f.id)), `campo_${intakeFields.length + 1}`);
      const label = parts[1];
      const rawType = (parts[2] || 'text').toLowerCase();
      const type: OracleIntakeField['type'] =
        rawType === 'textarea' || rawType === 'longo' ? 'textarea' : rawType === 'number' || rawType === 'numero' ? 'number' : 'text';
      const reqStr = (parts[3] || '').toLowerCase();
      const required = reqStr ? ['obrigatorio', 'obrigatório', 'required', 'sim', 'true', '*'].includes(reqStr) : false;
      const placeholder = parts[4] || '';
      intakeFields.push({ id, label, type, required, placeholder, maxLength: type === 'textarea' ? 600 : 120 });
    } else if (parts[0]) {
      const required = parts[0].endsWith('*');
      const label = parts[0].replace(/\*$/, '').trim();
      const id = slugifySheetId(label, new Set(intakeFields.map((f) => f.id)), `campo_${intakeFields.length + 1}`);
      intakeFields.push({ id, label, type: 'text', required, placeholder: '', maxLength: 120 });
    }
  }

  // 4. Parse Fichas (`# Fichas` com blocos `## [id] Nome`)
  const usedSheetIds = new Set<string>();
  const sheets: OracleSheet[] = [];
  const sheetBlocks: { header: string; lines: string[] }[] = [];
  let curSheet: { header: string; lines: string[] } | null = null;
  let sheetFence = false;

  for (const line of sections.sheets) {
    const trimmed = line.trim();
    if (/^(`{3,}|~{3,})/.test(trimmed)) sheetFence = !sheetFence;
    if (!sheetFence) {
      const h2 = line.match(/^##\s+(.+)$/);
      if (h2) {
        if (curSheet) sheetBlocks.push(curSheet);
        curSheet = { header: h2[1].trim(), lines: [] };
        continue;
      }
    }
    if (curSheet) curSheet.lines.push(line);
  }
  if (curSheet) sheetBlocks.push(curSheet);

  sheetBlocks.forEach((blk, idx) => {
    const bracketMatch = blk.header.match(/^\[([A-Za-z0-9_-]+)\]\s*(.+)$/);
    const rawId = bracketMatch ? bracketMatch[1] : blk.header;
    const name = (bracketMatch ? bracketMatch[2] : blk.header).trim();
    const id = slugifySheetId(rawId, usedSheetIds, `ficha_${idx + 1}`);

    let origin = '';
    let subtitle = '';
    let summary = '';
    let themeColor = SHEET_COLORS[idx % SHEET_COLORS.length];
    let sharedPageRange = '';
    const attributes: OracleSheet['attributes'] = [];
    const derivedStats: OracleSheet['derivedStats'] = [];
    const traits: OracleSheet['traits'] = [];
    const flavorFields: OracleSheet['flavorFields'] = [];
    const bodyLines: string[] = [];

    for (const line of blk.lines) {
      const metaLine = line.match(/^[-*]\s*([A-Za-zÀ-ÿ0-9_\s]+?)\s*:\s*(.+)$/);
      if (metaLine && bodyLines.length === 0) {
        const k = metaLine[1]
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const v = metaLine[2].trim();
        if (k === 'origem' || k === 'origin') { origin = v; continue; }
        if (k === 'subtitulo' || k === 'subtitle') { subtitle = v; continue; }
        if (k === 'resumo' || k === 'summary') { summary = v; continue; }
        if (k === 'cor' || k === 'color' || k === 'themecolor') { themeColor = v; continue; }
        if (k === 'paginas pdf' || k === 'pagerange') { sharedPageRange = v; continue; }
        if (k === 'atributos' || k === 'attributes') {
          v.split(',').forEach((pair, pi) => {
            const [ak, av] = pair.split(/[=:]/).map((x) => x.trim());
            if (ak && av !== undefined) {
              attributes.push({ id: slugifySheetId(ak, new Set(), `attr_${pi + 1}`), label: ak, value: av, note: '' });
            }
          });
          continue;
        }
        if (k === 'status' || k === 'stats' || k === 'derivados') {
          v.split(',').forEach((pair, pi) => {
            const [sk, sv] = pair.split(/[=:]/).map((x) => x.trim());
            if (sk && sv !== undefined) {
              derivedStats.push({ id: slugifySheetId(sk, new Set(), `stat_${pi + 1}`), label: sk, value: sv });
            }
          });
          continue;
        }
        if (k === 'tracos' || k === 'traits') {
          v.split(',').map((t) => t.trim()).filter(Boolean).forEach((t) => traits.push({ name: t, description: '' }));
          continue;
        }
        if (k === 'personalizacoes' || k === 'flavor' || k === 'customizacoes') {
          v.split('|').map((f) => f.trim()).filter(Boolean).forEach((f, fi) => {
            flavorFields.push({ id: `flavor_${fi + 1}`, label: f, placeholder: 'Descreva sua escolha...' });
          });
          continue;
        }
      }
      bodyLines.push(line);
    }

    sheets.push({
      id,
      name,
      origin,
      subtitle,
      summary,
      revealNarrative: '',
      unexpectedNarrative: '',
      themeColor,
      contentFormat: sourceFormat === 'plain' ? 'plain' : 'markdown',
      body: bodyLines.join('\n').trim(),
      attachment: null,
      useSharedDocument: Boolean(sharedPageRange),
      sharedPageRange,
      attributes,
      derivedStats,
      traits,
      abilities: [],
      flavorFields,
    });
  });

  if (sheets.length < 2) {
    throw new Error(
      'Não foi possível identificar pelo menos 2 fichas. Use a seção "# Fichas" com títulos "## [id] Nome da Ficha".',
    );
  }

  const validSheetIds = new Set(sheets.map((s) => s.id));
  const resolveSheetRef = (ref: string): string | null => {
    const clean = ref.trim();
    if (validSheetIds.has(clean)) return clean;
    const norm = clean
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_-]+/g, '_');
    if (validSheetIds.has(norm)) return norm;
    const byName = sheets.find(
      (s) =>
        s.name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '') ===
        clean
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, ''),
    );
    return byName ? byName.id : null;
  };

  // 5. Parse Perguntas (`# Perguntas` com blocos `## Pergunta N` ou `## [q1] Enunciado`)
  const questions: OracleQuestion[] = [];
  const qBlocks: { header: string; lines: string[] }[] = [];
  let curQ: { header: string; lines: string[] } | null = null;

  for (const line of sections.questions) {
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      if (curQ) qBlocks.push(curQ);
      curQ = { header: h2[1].trim(), lines: [] };
      continue;
    }
    if (curQ) curQ.lines.push(line);
  }
  if (curQ) qBlocks.push(curQ);

  qBlocks.forEach((blk, qIdx) => {
    const bracketMatch = blk.header.match(/^\[([A-Za-z0-9_-]+)\]\s*(.*)$/);
    const qId = bracketMatch ? bracketMatch[1] : `q${qIdx + 1}`;
    let prompt = bracketMatch ? bracketMatch[2].trim() : blk.header;
    // Se header for apenas "Pergunta 1" / "Questão 1", usa a primeira linha não-bullet como enunciado
    const isGenericTitle = /^(pergunta|questao|questão|q)\s*\d*$/i.test(prompt);
    const promptLines: string[] = isGenericTitle ? [] : [prompt];
    const options: OracleQuestionOption[] = [];

    for (const line of blk.lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const optMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (optMatch) {
        const rawOpt = optMatch[1];
        // Separa texto da alternativa e mapeamento de pesos via `|` ou `->`
        const splitIdx = rawOpt.lastIndexOf('|') !== -1 ? rawOpt.lastIndexOf('|') : rawOpt.lastIndexOf('->');
        if (splitIdx === -1) {
          warnings.push(`Alternativa sem peso/ficha ignorada em ${qId}: "${rawOpt.slice(0, 40)}..."`);
          continue;
        }
        const sepLen = rawOpt.lastIndexOf('|') !== -1 ? 1 : 2;
        const optText = rawOpt
          .slice(0, splitIdx)
          .trim()
          .replace(/^\[[A-Za-z0-9]+\]\s*/, '');
        const mappingStr = rawOpt.slice(splitIdx + sepLen).trim();

        const weights: Record<string, number> = {};
        let primary: string | null = null;
        let secondary: string | null = null;

        const tokens = mappingStr.split(',').map((t) => t.trim()).filter(Boolean);
        for (const tok of tokens) {
          const kv = tok.match(/^(.+?)\s*[:=]\s*([-+]?\d+(?:[.,]\d+)?)$/);
          if (kv) {
            const sid = resolveSheetRef(kv[1]);
            const pts = parseNumberSafe(kv[2], 0);
            if (sid && pts !== 0) {
              weights[sid] = pts;
              if (!primary) primary = sid;
              else if (!secondary && sid !== primary) secondary = sid;
            } else if (!sid) {
              warnings.push(`Ficha desconhecida "${kv[1].trim()}" na pergunta ${qId}.`);
            }
          } else {
            const sid = resolveSheetRef(tok);
            if (sid) {
              if (!primary) primary = sid;
              else if (!secondary && sid !== primary) secondary = sid;
            } else {
              warnings.push(`Ficha desconhecida "${tok}" na pergunta ${qId}.`);
            }
          }
        }

        if (optText && (Object.keys(weights).length > 0 || primary)) {
          options.push({
            id: `${qId}_opt_${options.length + 1}`,
            text: optText,
            primary,
            secondary,
            weights: Object.keys(weights).length > 0 ? weights : null,
          });
        }
      } else if (options.length === 0) {
        promptLines.push(trimmed);
      }
    }

    prompt = promptLines.join(' ').trim();
    if (prompt && options.length >= 2) {
      questions.push({ id: qId, prompt, weight: 1, options });
    } else if (options.length > 0) {
      warnings.push(`Pergunta "${blk.header}" ignorada: precisa de enunciado e ao menos 2 alternativas válidas.`);
    }
  });

  // 6. Parse Palavras (`# Palavras`: `- Palavra -> ficha_id` ou `- Palavra | ficha_id | peso`)
  const syncWords: OracleSyncWord[] = [];
  const usedWordIds = new Set<string>();
  for (const line of sections.words) {
    const trimmed = line.trim();
    const m = trimmed.match(/^[-*]\s+(.+)$/);
    if (!m) continue;
    const raw = m[1];
    let label = '';
    let rawSheet = '';
    let rawWeight: string | undefined;

    if (raw.includes('->')) {
      const [l, r] = raw.split('->').map((x) => x.trim());
      label = l;
      const [s, w] = (r || '').split('|').map((x) => x.trim());
      rawSheet = s || '';
      rawWeight = w;
    } else if (raw.includes('|')) {
      const [l, s, w] = raw.split('|').map((x) => x.trim());
      label = l || '';
      rawSheet = s || '';
      rawWeight = w;
    } else if (raw.includes(':')) {
      const idx = raw.lastIndexOf(':');
      label = raw.slice(0, idx).trim();
      rawSheet = raw.slice(idx + 1).trim();
    }

    const sid = resolveSheetRef(rawSheet);
    if (!label || !sid) {
      warnings.push(`Palavra ignorada (ficha inválida "${rawSheet}"): "${label || raw}"`);
      continue;
    }
    const wid = slugifySheetId(`w_${label}`, usedWordIds, `w_${syncWords.length + 1}`);
    syncWords.push({
      id: wid,
      label,
      sheetId: sid,
      weight: rawWeight !== undefined && rawWeight !== '' ? parseNumberSafe(rawWeight, 1) : null,
    });
  }

  // 7. Monta scoringRules a partir dos metadados
  let wordPositionWeights: number[] | undefined;
  if (meta.wordPositionWeights) {
    const cleaned = meta.wordPositionWeights.replace(/^\[|\]$/g, '');
    const nums = cleaned
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => parseNumberSafe(s, NaN))
      .filter((n) => Number.isFinite(n));
    if (nums.length > 0) wordPositionWeights = nums;
  }

  let wordCountBonuses: Record<string, number> | undefined;
  if (meta.wordCountBonuses) {
    try {
      const parsed = JSON.parse(meta.wordCountBonuses);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
          const n = parseNumberSafe(v, 0);
          if (n !== 0) out[String(k)] = n;
        }
        if (Object.keys(out).length > 0) wordCountBonuses = out;
      }
    } catch {
      // Suporta formato simples "2:0.25, 3:0.75"
      const out: Record<string, number> = {};
      for (const pair of meta.wordCountBonuses.split(',')) {
        const [k, v] = pair.split(/[:=]/).map((x) => x.trim());
        const n = parseNumberSafe(v, 0);
        if (k && n !== 0) out[k] = n;
      }
      if (Object.keys(out).length > 0) wordCountBonuses = out;
    }
  }

  const base = createBlankOracleTemplate(campaignIds);
  const reqWordsDefault = Math.min(5, syncWords.length);
  const scoringRules: OracleScoringRules = {
    questionPrimaryPoints: parseNumberSafe(meta.questionPrimaryPoints, base.scoringRules.questionPrimaryPoints),
    questionSecondaryPoints: parseNumberSafe(meta.questionSecondaryPoints, base.scoringRules.questionSecondaryPoints),
    wordMatchPoints: parseNumberSafe(meta.wordMatchPoints, base.scoringRules.wordMatchPoints),
    wordPairSyncBonus: parseNumberSafe(meta.wordPairSyncBonus, wordCountBonuses ? 0 : base.scoringRules.wordPairSyncBonus),
    requiredWordCount: Math.min(
      syncWords.length,
      Math.max(0, Math.floor(parseNumberSafe(meta.requiredWordCount, reqWordsDefault))),
    ),
    specificityBonus: parseNumberSafe(meta.specificityBonus, wordPositionWeights ? 0 : base.scoringRules.specificityBonus),
    coherenceBonus: parseNumberSafe(meta.coherenceBonus, wordPositionWeights ? 0 : base.scoringRules.coherenceBonus),
    normalizeScores: parseBoolSafe(meta.normalizeScores, !wordPositionWeights),
    unexpectedThreshold: parseNumberSafe(meta.unexpectedThreshold, 0),
    ...(wordPositionWeights ? { wordPositionWeights } : {}),
    ...(wordCountBonuses ? { wordCountBonuses } : {}),
  };

  if (questions.length === 0 && scoringRules.requiredWordCount === 0) {
    warnings.push('Nenhuma pergunta ou palavra-chave foi detectada; revise as seções "# Perguntas" e "# Palavras".');
  }

  const template: OracleTemplate = {
    ...base,
    id: `oraculo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: meta.name || 'Modelo Importado',
    rpgSystem: meta.rpgSystem || 'Sistema Livre',
    description: meta.description || '',
    codePrefix: (meta.codePrefix || 'ORC').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ORC',
    campaignIds,
    scoringRules,
    intakeFields: intakeFields.length > 0 ? intakeFields : base.intakeFields,
    sheets,
    questions,
    syncWords,
  };

  return { template, warnings, sourceFormat };
}

/**
 * Extrai texto de um PDF com camada de texto diretamente no navegador
 * (suporta streams sem compressão e streams FlateDecode via DecompressionStream).
 */
export async function extractTextFromPdfBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const latin1 = new TextDecoder('latin1').decode(bytes);
  const chunks: string[] = [];

  const decodePdfString = (raw: string): string => {
    let out = '';
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === '\\' && i + 1 < raw.length) {
        const next = raw[i + 1];
        if (next === 'n') { out += '\n'; i++; }
        else if (next === 'r') { out += '\r'; i++; }
        else if (next === 't') { out += '\t'; i++; }
        else if (next === '(' || next === ')' || next === '\\') { out += next; i++; }
        else if (/[0-7]/.test(next)) {
          const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || '';
          out += String.fromCharCode(parseInt(oct, 8));
          i += oct.length;
        } else {
          out += next;
          i++;
        }
      } else {
        out += raw[i];
      }
    }
    return out;
  };

  const extractOperators = (content: string) => {
    const btBlocks = content.match(/BT[\s\S]*?ET/g) || [];
    for (const block of btBlocks) {
      const lineParts: string[] = [];
      // Match (...) Tj or [...] TJ
      const opRe = /\(((?:\\.|[^\\)])*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
      let m: RegExpExecArray | null;
      while ((m = opRe.exec(block)) !== null) {
        if (m[1] !== undefined) {
          lineParts.push(decodePdfString(m[1]));
        } else if (m[2] !== undefined) {
          const innerRe = /\(((?:\\.|[^\\)])*)\)/g;
          let im: RegExpExecArray | null;
          let joined = '';
          while ((im = innerRe.exec(m[2])) !== null) {
            joined += decodePdfString(im[1]);
          }
          if (joined) lineParts.push(joined);
        }
      }
      if (lineParts.length > 0) {
        chunks.push(lineParts.join(''));
      }
    }
  };

  // Busca todos os blocos `stream ... endstream`
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(latin1)) !== null) {
    const startOffset = match.index + match[0].indexOf('\n') + 1;
    const rawStreamStr = match[1];
    const headerSlice = latin1.slice(Math.max(0, match.index - 240), match.index);
    const isFlate = /\/FlateDecode\b/.test(headerSlice);

    if (isFlate && typeof DecompressionStream !== 'undefined') {
      try {
        const slice = bytes.subarray(startOffset, startOffset + rawStreamStr.length);
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter();
        writer.write(slice).catch(() => {});
        writer.close().catch(() => {});
        const decompressed = await new Response(ds.readable).arrayBuffer();
        const decoded = new TextDecoder('utf-8', { fatal: false }).decode(decompressed);
        extractOperators(decoded);
      } catch {
        // Ignora streams de imagem/fonte não-texto
      }
    } else if (!isFlate) {
      extractOperators(rawStreamStr);
    }
  }

  return chunks.join('\n').trim();
}

/**
 * Ponto único de importação de arquivo completo de modelo (`.json`, `.md`, `.txt`, `.pdf`).
 */
export async function importOracleTemplateFromFile(
  file: File,
  campaignIds: string[] | 'global' = 'global',
): Promise<OracleTemplateImportResult> {
  const lowerName = file.name.toLowerCase();
  const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';
  const isJson = lowerName.endsWith('.json') || file.type === 'application/json';

  if (isPdf) {
    const buf = await file.arrayBuffer();
    const extracted = await extractTextFromPdfBuffer(buf);
    if (!extracted || extracted.length < 30) {
      throw new Error(
        'Este PDF não possui camada de texto extraível (pode ser um PDF escaneado ou com fontes em curvas). Exporte em .md, .txt ou .json — ou anexe o PDF como Documento Compartilhado na aba Fichas.',
      );
    }
    return parseOracleTemplateFromMarkdown(extracted, campaignIds, 'pdf');
  }

  const text = await file.text();
  if (isJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Arquivo JSON malformado. Verifique vírgulas e aspas.');
    }
    return normalizeImportedTemplateObject(parsed, campaignIds);
  }

  const format = lowerName.endsWith('.txt') ? 'plain' : 'markdown';
  return parseOracleTemplateFromMarkdown(text, campaignIds, format);
}

/**
 * Exporta qualquer modelo do Oráculo no Formato Canônico em Markdown (round-trip).
 */
export function exportTemplateToMarkdown(tpl: OracleTemplate): string {
  const sr = tpl.scoringRules;
  const lines: string[] = [
    '---',
    `name: ${tpl.name}`,
    `rpgSystem: ${tpl.rpgSystem}`,
    `codePrefix: ${tpl.codePrefix}`,
    `normalizeScores: ${sr.normalizeScores ? 'true' : 'false'}`,
    `requiredWordCount: ${sr.requiredWordCount}`,
    `unexpectedThreshold: ${sr.unexpectedThreshold}`,
  ];
  if (sr.wordPositionWeights && sr.wordPositionWeights.length > 0) {
    lines.push(`wordPositionWeights: [${sr.wordPositionWeights.map((n) => n.toFixed(4)).join(', ')}]`);
  }
  if (sr.wordCountBonuses && Object.keys(sr.wordCountBonuses).length > 0) {
    lines.push(`wordCountBonuses: ${JSON.stringify(sr.wordCountBonuses)}`);
  }
  lines.push('---', '');

  if (tpl.description) {
    lines.push(`Descrição: ${tpl.description}`, '');
  }

  lines.push('# Identificação');
  for (const f of tpl.intakeFields) {
    lines.push(
      `- ${f.id} | ${f.label} | ${f.type} | ${f.required ? 'obrigatorio' : 'opcional'} | ${f.placeholder || ''}`,
    );
  }
  lines.push('');

  lines.push('# Fichas');
  for (const s of tpl.sheets) {
    lines.push(`## [${s.id}] ${s.name}`);
    if (s.origin) lines.push(`- Origem: ${s.origin}`);
    if (s.subtitle) lines.push(`- Subtítulo: ${s.subtitle}`);
    if (s.summary) lines.push(`- Resumo: ${s.summary}`);
    if (s.themeColor) lines.push(`- Cor: ${s.themeColor}`);
    if (s.attributes.length > 0) {
      lines.push(`- Atributos: ${s.attributes.map((a) => `${a.label}=${a.value}`).join(', ')}`);
    }
    if (s.derivedStats.length > 0) {
      lines.push(`- Status: ${s.derivedStats.map((d) => `${d.label}=${d.value}`).join(', ')}`);
    }
    if (s.traits.length > 0) {
      lines.push(`- Traços: ${s.traits.map((t) => t.name).join(', ')}`);
    }
    if (s.flavorFields.length > 0) {
      lines.push(`- Personalizações: ${s.flavorFields.map((f) => f.label).join(' | ')}`);
    }
    if (s.body) {
      lines.push('', s.body.trim());
    }
    lines.push('');
  }

  lines.push('# Perguntas');
  tpl.questions.forEach((q, idx) => {
    lines.push(`## [${q.id}] Pergunta ${idx + 1}`);
    lines.push(q.prompt);
    for (const opt of q.options) {
      let mapping = '';
      if (opt.weights && Object.keys(opt.weights).length > 0) {
        mapping = Object.entries(opt.weights)
          .map(([k, v]) => `${k}:${Number(v).toFixed(4)}`)
          .join(', ');
      } else {
        mapping = [opt.primary, opt.secondary].filter(Boolean).join(', ');
      }
      lines.push(`- ${opt.text} | ${mapping}`);
    }
    lines.push('');
  });

  lines.push('# Palavras');
  for (const w of tpl.syncWords) {
    const suffix = w.weight !== null && w.weight !== undefined ? ` | ${Number(w.weight).toFixed(4)}` : '';
    lines.push(`- ${w.label} -> ${w.sheetId}${suffix}`);
  }
  lines.push('');

  return lines.join('\n');
}

export const ORACLE_AI_IMPORT_PROMPT = `Gere um modelo completo para o Oráculo do LimboOS usando EXATAMENTE o formato Markdown abaixo (pronto para importação direta em .md ou .txt).
Use pesos de 4 casas decimais (ex.: 2.3500, 0.8500, 0.3125) para reduzir empates, e 3 palavras-chave por ficha com pesos posicionais por ordem de clique.

---
name: Nome da Campanha ou Modelo
rpgSystem: Nome do Sistema de RPG
codePrefix: ORC
normalizeScores: false
requiredWordCount: 5
wordPositionWeights: [1.1600, 1.0800, 1.0400, 1.0200, 1.0100]
wordCountBonuses: {"2": 0.2500, "3": 0.7500}
unexpectedThreshold: 2.0000
---

# Identificação
- playerName | Seu Nome (Jogador) | text | obrigatorio | Seu nome
- civilName | Nome do Personagem | text | obrigatorio | Nome civil ou codinome
- background | Resumo do Passado | textarea | opcional | Descreva a origem do personagem

# Fichas
## [ficha_1] Título da Ficha 1
- Origem: Origem / Classe
- Subtítulo: Papel na equipe
- Cor: #E62429
- Atributos: Força=7, Agilidade=2, Vigor=5
- Status: Vida=150, Foco=120, Iniciativa=+3
- Traços: Traço A, Traço B
- Personalizações: Detalhe visual | Estilo de combate

Corpo livre da ficha em **Markdown** (poderes, equipamento, notas).

## [ficha_2] Título da Ficha 2
- Origem: Origem / Classe
- Subtítulo: Papel na equipe
- Cor: #3B82F6
- Atributos: Força=2, Agilidade=7, Vigor=3
- Status: Vida=90, Foco=150, Iniciativa=+4
- Traços: Traço C, Traço D
- Personalizações: Arma assinatura | Efeito visual

Corpo livre da ficha 2 em **Markdown**.

# Perguntas
## [q1] Pergunta 1
Enunciado da primeira situação cega (sem entregar qual ficha cada resposta favorece).
- Alternativa A descrevendo uma reação | ficha_1:2.3500, ficha_2:0.8500
- Alternativa B descrevendo outra reação | ficha_2:2.3500, ficha_1:0.8500

## [q2] Pergunta 2
Enunciado da segunda situação cega.
- Alternativa A | ficha_1:2.1500, ficha_2:0.6500
- Alternativa B | ficha_2:2.1500, ficha_1:0.6500

# Palavras
- Impacto -> ficha_1
- Firmeza -> ficha_1
- Resistência -> ficha_1
- Precisão -> ficha_2
- Reflexo -> ficha_2
- Fuga -> ficha_2`;

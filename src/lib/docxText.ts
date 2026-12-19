import { strFromU8, unzipSync } from 'fflate';

/**
 * Texto de um `.docx`, que é um zip com XML dentro. Sai o que o autor vê na página: parágrafos,
 * listas com o marcador ou número, tabelas e caixas de texto. Ficam de fora o que foi excluído
 * em revisão, os comentários e o texto oculto, porque o mestre pode ter deixado anotações ali.
 */

const PARTS = ['word/document.xml', 'word/numbering.xml', 'word/styles.xml'];
/** Um zip pequeno pode abrir em gigabytes. */
const MAX_XML_BYTES = 40 * 1024 * 1024;

const childrenOf = (el: Element, name?: string) =>
  Array.from(el.children).filter((c) => !name || c.localName === name);
const child = (el: Element | undefined, name: string): Element | undefined =>
  el && Array.from(el.children).find((c) => c.localName === name);

/** Atributo sem depender do prefixo, que muda entre os programas que geram o arquivo. */
function attr(el: Element | undefined, name: string): string | undefined {
  return el && Array.from(el.attributes).find((a) => a.localName === name)?.value;
}

function parseXml(source: Uint8Array | undefined): Document | null {
  if (!source) return null;
  const doc = new DOMParser().parseFromString(strFromU8(source), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) throw new Error('XML inválido no .docx.');
  return doc;
}

function toLetters(n: number): string {
  // O editor repete a letra depois do Z: AA, BB, CC
  return String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
}

function toRoman(n: number): string {
  const steps: [number, string][] = [
    [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
    [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
  ];
  let rest = n;
  return steps.reduce((out, [value, glyph]) => {
    const times = Math.floor(rest / value);
    rest -= times * value;
    return out + glyph.repeat(times);
  }, '');
}

function formatNumber(n: number, format: string | undefined): string {
  if (n < 1) return String(n);
  switch (format) {
    case 'lowerLetter': return toLetters(n);
    case 'upperLetter': return toLetters(n).toUpperCase();
    case 'lowerRoman': return toRoman(n);
    case 'upperRoman': return toRoman(n).toUpperCase();
    case 'decimalZero': return String(n).padStart(2, '0');
    default: return String(n);
  }
}

interface ListLevel {
  format: string | undefined;
  template: string;
  start: number;
}

/** Marcador de cada item de lista. A numeração não está no texto: precisa ser contada. */
class ListMarkers {
  private levels = new Map<string, ListLevel[]>();
  private abstractOf = new Map<string, string>();
  private styleNum = new Map<string, { numId?: string; level: number }>();
  private counters = new Map<string, number[]>();

  constructor(numbering: Document | null, styles: Document | null) {
    if (numbering) {
      for (const el of childrenOf(numbering.documentElement, 'abstractNum')) {
        this.levels.set(
          attr(el, 'abstractNumId') ?? '',
          childrenOf(el, 'lvl').map((lvl) => ({
            format: attr(child(lvl, 'numFmt'), 'val'),
            template: attr(child(lvl, 'lvlText'), 'val') ?? '',
            start: Number(attr(child(lvl, 'start'), 'val') ?? 1),
          })),
        );
      }
      for (const el of childrenOf(numbering.documentElement, 'num')) {
        this.abstractOf.set(attr(el, 'numId') ?? '', attr(child(el, 'abstractNumId'), 'val') ?? '');
      }
    }
    if (styles) {
      for (const el of childrenOf(styles.documentElement, 'style')) {
        const numPr = child(child(el, 'pPr'), 'numPr');
        if (!numPr) continue;
        this.styleNum.set(attr(el, 'styleId') ?? '', {
          numId: attr(child(numPr, 'numId'), 'val'),
          level: Number(attr(child(numPr, 'ilvl'), 'val') ?? 0),
        });
      }
    }
  }

  markerFor(paragraph: Element): string {
    const pPr = child(paragraph, 'pPr');
    const numPr = child(pPr, 'numPr');
    const fromStyle = this.styleNum.get(attr(child(pPr, 'pStyle'), 'val') ?? '');
    const numId = attr(child(numPr, 'numId'), 'val') ?? fromStyle?.numId;
    // `numId` 0 desliga a lista que viria do estilo
    if (!numId || numId === '0') return '';
    const level = Number(attr(child(numPr, 'ilvl'), 'val') ?? fromStyle?.level ?? 0);
    const levels = this.levels.get(this.abstractOf.get(numId) ?? '');
    const current = levels?.[level];
    if (!levels || !current || current.format === 'none') return '';

    const indent = '  '.repeat(level);
    if (current.format === 'bullet') return `${indent}• `;

    const counts = this.counters.get(numId) ?? [];
    counts[level] = (counts[level] ?? current.start - 1) + 1;
    counts.length = level + 1;
    this.counters.set(numId, counts);
    const label = current.template.replace(/%(\d)/g, (_, digit: string) => {
      const i = Number(digit) - 1;
      return formatNumber(counts[i] ?? levels[i]?.start ?? 1, levels[i]?.format);
    });
    return label ? `${indent}${label} ` : '';
  }
}

/** Marcação do autor que não aparece na página. */
const SKIPPED = new Set(['pPr', 'rPr', 'del', 'moveFrom', 'instrText', 'delText', 'sdtPr', 'sdtEndPr', 'object']);

const isOn = (el: Element | undefined) => Boolean(el) && !['0', 'false', 'off'].includes(attr(el, 'val') ?? '');

class DocxReader {
  constructor(private readonly lists: ListMarkers) {}

  /** Parágrafos e tabelas, uma linha por item. */
  blocks(container: Element): string[] {
    const lines: string[] = [];
    for (const el of childrenOf(container)) {
      if (el.localName === 'p') {
        lines.push(...this.paragraph(el));
      } else if (el.localName === 'tbl') {
        for (const row of childrenOf(el, 'tr')) {
          const cells = childrenOf(row, 'tc').map((cell) => this.blocks(cell).join(' ').trim());
          lines.push(cells.join(' | '));
        }
        lines.push('');
      } else if (!SKIPPED.has(el.localName)) {
        // Controles de conteúdo e trechos inseridos em revisão embrulham os parágrafos
        lines.push(...this.blocks(el));
      }
    }
    return lines;
  }

  private paragraph(el: Element): string[] {
    const boxes: string[] = [];
    const text = this.inline(el, boxes);
    const marker = text.trim() ? this.lists.markerFor(el) : '';
    return [marker + text, ...boxes];
  }

  /** Texto corrido; as caixas de texto ancoradas aqui vão para `boxes`. */
  private inline(el: Element, boxes: string[]): string {
    let out = '';
    for (const node of childrenOf(el)) {
      const name = node.localName;
      if (SKIPPED.has(name)) continue;
      if (name === 'r' && isOn(child(child(node, 'rPr'), 'vanish'))) continue;
      if (name === 't') out += node.textContent ?? '';
      else if (name === 'tab') out += '\t';
      else if (name === 'br' || name === 'cr') out += '\n';
      else if (name === 'noBreakHyphen') out += '-';
      else if (name === 'txbxContent') boxes.push(...this.blocks(node));
      else if (name === 'AlternateContent') {
        // As duas versões repetem o mesmo texto; a segunda é para programas antigos
        const version = child(node, 'Choice') ?? child(node, 'Fallback');
        if (version) out += this.inline(version, boxes);
      } else out += this.inline(node, boxes);
    }
    return out;
  }
}

export function extractDocx(bytes: Uint8Array): { text: string; partial: boolean } {
  let hasMedia = false;
  const files = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      if (name.startsWith('word/media/')) hasMedia = true;
      if (!PARTS.includes(name)) return false;
      if (originalSize > MAX_XML_BYTES) throw new Error('Documento grande demais.');
      return true;
    },
  });
  const doc = parseXml(files['word/document.xml']);
  const body = doc && child(doc.documentElement, 'body');
  if (!doc || !body) throw new Error('O arquivo não é um .docx.');

  const lists = new ListMarkers(parseXml(files['word/numbering.xml']), parseXml(files['word/styles.xml']));
  const hasNotes = ['footnoteReference', 'endnoteReference'].some(
    (name) => doc.getElementsByTagNameNS('*', name).length > 0,
  );
  return { text: new DocxReader(lists).blocks(body).join('\n'), partial: hasMedia || hasNotes };
}

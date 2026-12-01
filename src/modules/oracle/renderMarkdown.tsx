import React from 'react';

/** Só links http(s), mailto e caminhos internos; o resto (javascript:, data:...) vira texto. */
function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (url.startsWith('/') || url.startsWith('#')) return url;
  return /^(https?:|mailto:)/i.test(url) ? url : null;
}

function renderInline(text: string, depth = 0): React.ReactNode[] {
  if (!text) return [];
  if (depth > 4) return [text];

  // Protege escapes de barra invertida (\* \_ \` \~ \[ \] \\)
  const escapedChars: string[] = [];
  const protectedText = text.replace(/\\([\\`*_~[\]()])/g, (_, ch: string) => {
    const idx = escapedChars.length;
    escapedChars.push(ch);
    return `\u0001ESC${idx}\u0002`;
  });

  const restoreEscapes = (str: string): string =>
    str.replace(/\u0001ESC(\d+)\u0002/g, (_, idxStr: string) => escapedChars[Number(idxStr)] ?? '');

  const nodes: React.ReactNode[] = [];
  const tokenRe =
    /(`[^`]+`|\*\*\*(?!\s)(.+?)(?<!\s)\*\*\*|\*\*(?!\s)(.+?)(?<!\s)\*\*|__(?!\s)(.+?)(?<!\s)__|~~(?!\s)(.+?)(?<!\s)~~|\*(?!\s)([^*]+?)(?<!\s)\*|(?<![A-Za-z0-9_])_(?!\s)([^_]+?)(?<!\s)_(?![A-Za-z0-9_])|(!?)\[([^\]\[]+)\]\((https?:\/\/(?:[^\s()<>"]+|\([^\s()<>"]+\))+)\))/gi;

  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(protectedText)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(restoreEscapes(protectedText.slice(lastIdx, match.index)));
    }
    const token = match[0];

    if (token.startsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded-inset bg-surface-sunken font-mono text-[0.9em] text-accent"
        >
          {restoreEscapes(token.slice(1, -1))}
        </code>,
      );
    } else if (match[2] !== undefined) {
      // ***bold+italic***
      nodes.push(
        <strong key={key++} className="font-semibold text-bone">
          <em className="italic text-ash-200">{renderInline(restoreEscapes(match[2]), depth + 1)}</em>
        </strong>,
      );
    } else if (match[3] !== undefined || match[4] !== undefined) {
      // **bold** ou __bold__
      const inner = restoreEscapes(match[3] ?? match[4] ?? '');
      nodes.push(
        <strong key={key++} className="font-semibold text-bone">
          {renderInline(inner, depth + 1)}
        </strong>,
      );
    } else if (match[5] !== undefined) {
      // ~~strike~~
      nodes.push(
        <del key={key++} className="line-through text-ash-400">
          {renderInline(restoreEscapes(match[5]), depth + 1)}
        </del>,
      );
    } else if (match[6] !== undefined || match[7] !== undefined) {
      // *italic* ou _italic_
      const inner = restoreEscapes(match[6] ?? match[7] ?? '');
      nodes.push(
        <em key={key++} className="italic text-ash-200">
          {renderInline(inner, depth + 1)}
        </em>,
      );
    } else if (match[9] !== undefined && match[10] !== undefined) {
      const isImage = match[8] === '!';
      const label = restoreEscapes(match[9]);
      const url = safeHref(restoreEscapes(match[10]));
      if (!url) {
        nodes.push(isImage ? `[Imagem: ${label}]` : <React.Fragment key={key++}>{renderInline(label, depth + 1)}</React.Fragment>);
      } else if (isImage) {
        nodes.push(
          <a
            key={key++}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2 hover:text-bone transition-colors"
          >
            [Imagem: {label}]
          </a>,
        );
      } else {
        nodes.push(
          <a
            key={key++}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2 hover:text-bone transition-colors"
          >
            {renderInline(label, depth + 1)}
          </a>,
        );
      }
    }

    lastIdx = match.index + token.length;
  }

  if (lastIdx < protectedText.length) {
    nodes.push(restoreEscapes(protectedText.slice(lastIdx)));
  }
  return nodes;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed.charCodeAt(i);
    // Allowed: space (32), tab (9), '-' (45), ':' (58), '|' (124)
    if (ch !== 32 && ch !== 9 && ch !== 45 && ch !== 58 && ch !== 124) {
      return false;
    }
  }
  return true;
}

function splitTableRow(rawLine: string): string[] {
  const protectedLine = rawLine.trim().replace(/\\\|/g, '\u0000');
  const stripped = protectedLine.replace(/^\|/, '').replace(/\|$/, '');
  return stripped.split('|').map((cell) => cell.replace(/\u0000/g, '|').trim());
}

function isTableHeaderAt(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  const headerLine = lines[idx].trim();
  if (!headerLine.includes('|')) return false;
  return isTableSeparatorLine(lines[idx + 1]);
}

function isTableDataRow(rawLine: string, expectedCols: number, hasLeadingPipe: boolean): boolean {
  const trimmed = rawLine.trim();
  if (!trimmed || !trimmed.includes('|')) return false;
  if (hasLeadingPipe) {
    return trimmed.startsWith('|');
  }
  return splitTableRow(trimmed).length === expectedCols;
}

interface ListEntry {
  indent: number;
  ordered: boolean;
  markerNum: number;
  text: string;
}

function parseListLine(rawLine: string): ListEntry | null {
  const ulMatch = rawLine.match(/^(\s*)[-*+]\s+(.+)$/);
  if (ulMatch) {
    return {
      indent: ulMatch[1].replace(/\t/g, '  ').length,
      ordered: false,
      markerNum: 1,
      text: ulMatch[2].trim(),
    };
  }
  const olMatch = rawLine.match(/^(\s*)(\d+)\.\s+(.+)$/);
  if (olMatch) {
    return {
      indent: olMatch[1].replace(/\t/g, '  ').length,
      ordered: true,
      markerNum: Number(olMatch[2]) || 1,
      text: olMatch[3].trim(),
    };
  }
  return null;
}

function buildListTree(
  entries: ListEntry[],
  startIdx: number,
  baseIndent: number,
  ordered: boolean,
): { node: React.ReactNode; nextIdx: number } {
  const items: React.ReactNode[] = [];
  let idx = startIdx;
  const startNum = entries[startIdx]?.markerNum ?? 1;

  while (idx < entries.length) {
    const entry = entries[idx];
    if (entry.indent < baseIndent) break;
    if (entry.indent === baseIndent && entry.ordered !== ordered && items.length > 0) {
      break;
    }

    if (entry.indent > baseIndent) {
      const sub = buildListTree(entries, idx, entry.indent, entry.ordered);
      items.push(<li key={`sub-${idx}`}>{sub.node}</li>);
      idx = sub.nextIdx;
      continue;
    }

    let childNode: React.ReactNode = null;
    let next = idx + 1;
    if (next < entries.length && entries[next].indent > baseIndent) {
      const sub = buildListTree(entries, next, entries[next].indent, entries[next].ordered);
      childNode = sub.node;
      next = sub.nextIdx;
    }

    items.push(
      <li key={`li-${idx}`}>
        {renderInline(entry.text)}
        {childNode}
      </li>,
    );
    idx = next;
  }

  const Tag = ordered ? 'ol' : 'ul';
  const cls = ordered
    ? 'list-decimal pl-5 space-y-1 text-xs sm:text-sm text-ash-200 leading-relaxed'
    : 'list-disc pl-5 space-y-1 text-xs sm:text-sm text-ash-200 leading-relaxed';

  return {
    node: (
      <Tag className={cls} {...(ordered && startNum > 1 ? { start: startNum } : {})}>
        {items}
      </Tag>
    ),
    nextIdx: idx,
  };
}

/**
 * Renderizador seguro e leve de Markdown sem `dangerouslySetInnerHTML`.
 * Suporta cabeçalhos H1..H6, parágrafos, listas aninhadas, citações, blocos de código, tabelas e divisores.
 */
export function OracleMarkdownBody({ content }: { content: string }) {
  const safeContent = String(content ?? '').replace(/\r\n?|\u2028|\u2029/g, '\n');
  const lines = safeContent.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Bloco de código cercado (``` ou ~~~)
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const fence = trimmed.startsWith('~~~') ? '~~~' : '```';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre
          key={k++}
          className="bg-surface-sunken rounded-card p-3.5 overflow-x-auto font-mono text-xs text-ash-200 shadow-pressed"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // Divisor horizontal
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push(<hr key={k++} className="border-border-subtle my-4" />);
      i += 1;
      continue;
    }

    // Cabeçalhos H1..H6
    const heading = trimmed.match(/^(#{1,6})\s+([\s\S]+)$/);
    if (heading) {
      const level = heading[1].length;
      const cls =
        level === 1
          ? 'text-display text-lg sm:text-xl text-bone uppercase tracking-wide pt-2'
          : level === 2
            ? 'text-display text-sm sm:text-base text-bone uppercase tracking-[0.12em] pt-2 border-b border-border-subtle pb-1'
            : 'text-xs font-display font-bold text-accent uppercase tracking-[0.12em] pt-1';
      const HeadingTag = (
        level === 1
          ? 'h1'
          : level === 2
            ? 'h2'
            : level === 3
              ? 'h3'
              : level === 4
                ? 'h4'
                : level === 5
                  ? 'h5'
                  : 'h6'
      ) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      blocks.push(
        <HeadingTag key={k++} className={cls}>
          {renderInline(heading[2])}
        </HeadingTag>,
      );
      i += 1;
      continue;
    }

    // Citação
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={k++}
          className="border-l-2 border-accent pl-3.5 py-1 text-xs sm:text-sm text-ash-300 space-y-1 bg-surface-sunken/40 rounded-r-sm"
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx}>{renderInline(ql)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Tabela Markdown
    if (isTableHeaderAt(lines, i)) {
      const hasLeadingPipe = trimmed.startsWith('|');
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableDataRow(lines[i], headers.length, hasLeadingPipe)) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={k++} className="overflow-x-auto rounded-card bg-surface-sunken shadow-pressed">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border-subtle text-ash-400 font-display uppercase tracking-wider text-[10px]">
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3 py-2">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/50 text-ash-200">
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-2">
                      {renderInline(r[ci] || '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Listas (não ordenada e ordenada, com suporte a aninhamento e continuação multilinha)
    const firstListEntry = parseListLine(line);
    if (firstListEntry) {
      const entries: ListEntry[] = [];
      while (i < lines.length) {
        const curRaw = lines[i];
        const curTrim = curRaw.trim();
        if (!curTrim) break;
        const parsed = parseListLine(curRaw);
        if (parsed) {
          entries.push(parsed);
          i += 1;
          continue;
        }
        // Linha de continuação indentada pertencente ao item anterior
        if (
          entries.length > 0 &&
          /^\s{2,}\S/.test(curRaw) &&
          !/^(#{1,6}\s|```|~~~|>|(?:---+|\*\*\*+|___+)$)/.test(curTrim) &&
          !isTableHeaderAt(lines, i)
        ) {
          entries[entries.length - 1].text += ` ${curTrim}`;
          i += 1;
          continue;
        }
        break;
      }

      let eIdx = 0;
      while (eIdx < entries.length) {
        const tree = buildListTree(entries, eIdx, entries[eIdx].indent, entries[eIdx].ordered);
        blocks.push(<React.Fragment key={k++}>{tree.node}</React.Fragment>);
        eIdx = tree.nextIdx > eIdx ? tree.nextIdx : eIdx + 1;
      }
      continue;
    }

    // Parágrafo contínuo
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim().length > 0 &&
      !/^(#{1,6}\s|```|~~~|>|[-*+]\s|\d+\.\s|(?:---+|\*\*\*+|___+)$)/.test(lines[i].trim()) &&
      !isTableHeaderAt(lines, i)
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    if (paraLines.length === 0) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={k++} className="text-xs sm:text-sm text-ash-200 leading-relaxed">
        {renderInline(paraLines.join(' '))}
      </p>,
    );
  }

  return <div className="space-y-3">{blocks}</div>;
}

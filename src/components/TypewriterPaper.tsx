import React, { useState, useEffect, useRef } from 'react';
import { Copy, Check, FileDown, Eye, Code2, Search, X, ChevronUp, ChevronDown } from 'lucide-react';
import { DiligenceRecord, LaudoOfficialMetadata } from '../types';
import { typewriterAudio } from '../utils/typewriterAudio';

interface TypewriterPaperProps {
  record: DiligenceRecord;
  laudoMeta: LaudoOfficialMetadata;
  onExportDocx: (record: DiligenceRecord) => void;
  isExportingDocx: boolean;
  onQuickFollowUp: (prompt: string) => void;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const TypewriterPaper: React.FC<TypewriterPaperProps> = ({
  record,
  laudoMeta,
  onExportDocx,
  isExportingDocx,
  onQuickFollowUp,
}) => {
  const [copiedBlock, setCopiedBlock] = useState(false);
  const [viewMode, setViewMode] = useState<'markdown_raw' | 'forensic_preview'>('forensic_preview');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);

  const paperContentRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const activeProtocol = record.laudoMeta?.protocolNumber || laudoMeta.protocolNumber || record.caseRef;
  const activeExpert = record.laudoMeta?.expertName || laudoMeta.expertName;
  const activeRole = record.laudoMeta?.expertRole || laudoMeta.expertRole;
  const activeDate = record.laudoMeta?.issueDate || laudoMeta.issueDate || record.timestamp;
  const activeSignature = record.laudoMeta?.signatureLine || laudoMeta.signatureLine;

  const trimmedQuery = searchQuery.trim();
  const searchRegex = trimmedQuery ? new RegExp(`(${escapeRegExp(trimmedQuery)})`, 'gi') : null;

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [searchQuery, record.id, viewMode]);

  const handleCopyMarkdown = async () => {
    if (!record.markdownBlock) return;
    typewriterAudio.playKeyClack();
    try {
      await navigator.clipboard.writeText(record.markdownBlock);
      setCopiedBlock(true);
      setTimeout(() => setCopiedBlock(false), 2000);
    } catch {
      // Fallback copy
    }
  };

  // Highlight all occurrences of searchRegex inside a plain text string and track deterministic match indices
  const highlightPlainText = (
    text: string,
    counter: { current: number },
    keyPrefix: string,
    focusedIndex: number
  ): React.ReactNode => {
    if (!searchRegex || !text) return text;
    const parts = text.split(searchRegex);
    if (parts.length === 1) return text;

    return parts.map((segment, idx) => {
      if (idx % 2 === 1) {
        const matchIdx = counter.current++;
        const isFocused = matchIdx === focusedIndex;
        return (
          <mark
            key={`${keyPrefix}-m-${idx}`}
            data-search-match="true"
            data-search-active={isFocused ? 'true' : 'false'}
            className={
              isFocused
                ? 'bg-amber-600 text-white dark:bg-amber-400 dark:text-stone-950 font-bold rounded-[2px] px-0.5 ring-1 ring-amber-800 dark:ring-amber-200'
                : 'bg-amber-300/90 text-stone-950 dark:bg-amber-500/45 dark:text-amber-50 rounded-[2px] px-0.5'
            }
          >
            {segment}
          </mark>
        );
      }
      return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{segment}</React.Fragment>;
    });
  };

  // Render structured preview in Courier New while keeping exact fidelity to #, ##, ###, **, ---, and Markdown tables
  const buildFormattedTypewriterLines = (
    markdown: string,
    counter: { current: number },
    focusedIndex: number
  ) => {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const elements: React.ReactNode[] = [];
    let i = 0;

    const renderBoldSegments = (text: string, lineKey: string) => {
      const parts = text.split(/(\*\*.*?\*\*)/g);
      return parts.map((p, idx) => {
        if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
          return (
            <strong key={idx} className="font-bold text-stone-950 dark:text-amber-100">
              {highlightPlainText(p.slice(2, -2), counter, `${lineKey}-b-${idx}`, focusedIndex)}
            </strong>
          );
        }
        return (
          <span key={idx}>
            {highlightPlainText(p, counter, `${lineKey}-s-${idx}`, focusedIndex)}
          </span>
        );
      });
    };

    while (i < lines.length) {
      const line = lines[i].trim();

      if (!line) {
        elements.push(<div key={`sp-${i}`} className="h-3" />);
        i++;
        continue;
      }

      // Markdown Table
      if (line.startsWith('|') && line.endsWith('|')) {
        const tableLines: string[] = [];
        const startIdx = i;
        while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
          tableLines.push(lines[i].trim());
          i++;
        }
        const rows = tableLines.filter((r) => !/^\|[\s:|-]+\|$/.test(r));
        if (rows.length > 0) {
          const headerCells = rows[0]
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim());
          const bodyRows = rows.slice(1);

          elements.push(
            <div key={`tbl-${startIdx}`} className="my-3 overflow-x-auto -mx-2 sm:mx-0">
              <table className="w-full min-w-[440px] border-collapse border border-stone-400 dark:border-stone-600 font-typewriter text-xs sm:text-sm">
                <thead>
                  <tr className="bg-stone-200/80 dark:bg-stone-800/90 border-b border-stone-400 dark:border-stone-600">
                    {headerCells.map((cell, cIdx) => (
                      <th
                        key={cIdx}
                        className="px-2.5 py-2 text-left font-bold text-stone-900 dark:text-stone-100 border-r border-stone-400 dark:border-stone-600 last:border-r-0"
                      >
                        {highlightPlainText(cell.replace(/\*\*/g, ''), counter, `th-${startIdx}-${cIdx}`, focusedIndex)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bodyRows.map((rStr, rIdx) => {
                    const cells = rStr
                      .slice(1, -1)
                      .split('|')
                      .map((c) => c.trim());
                    return (
                      <tr
                        key={rIdx}
                        className="border-b border-stone-300 dark:border-stone-700 hover:bg-amber-900/5 dark:hover:bg-amber-100/5 transition-colors"
                      >
                        {cells.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-2.5 py-2 align-top border-r border-stone-300 dark:border-stone-700 last:border-r-0 ${
                              cIdx === 0 ? 'tabular-nums font-semibold whitespace-nowrap text-amber-900 dark:text-amber-300' : ''
                            }`}
                          >
                            {renderBoldSegments(cell, `td-${startIdx}-${rIdx}-${cIdx}`)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        }
        continue;
      }

      if (/^-{3,}$/.test(line)) {
        elements.push(
          <hr
            key={`hr-${i}`}
            className="my-3.5 border-t border-dashed border-stone-400 dark:border-stone-600"
          />
        );
        i++;
        continue;
      }

      if (line.startsWith('# ')) {
        elements.push(
          <h1
            key={`h1-${i}`}
            className="text-base sm:text-lg font-bold tracking-tight text-stone-950 dark:text-stone-50 mt-3 mb-1.5 underline decoration-stone-400 underline-offset-4"
          >
            {highlightPlainText(line.slice(2), counter, `h1-${i}`, focusedIndex)}
          </h1>
        );
        i++;
        continue;
      }

      if (line.startsWith('## ')) {
        elements.push(
          <h2
            key={`h2-${i}`}
            className="text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100 mt-3 mb-1.5 uppercase tracking-wide"
          >
            {highlightPlainText(line.slice(3), counter, `h2-${i}`, focusedIndex)}
          </h2>
        );
        i++;
        continue;
      }

      if (line.startsWith('### ')) {
        elements.push(
          <h3
            key={`h3-${i}`}
            className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100 mt-3 mb-1 uppercase tracking-wider"
          >
            {highlightPlainText(line.slice(4), counter, `h3-${i}`, focusedIndex)}
          </h3>
        );
        i++;
        continue;
      }

      if (line.startsWith('- ') || line.startsWith('* ')) {
        elements.push(
          <div key={`li-${i}`} className="flex items-start gap-2 pl-1 my-1 leading-6 sm:leading-7">
            <span className="text-stone-600 dark:text-stone-400 select-none">*</span>
            <p className="text-xs sm:text-sm leading-6 sm:leading-7 text-stone-900 dark:text-stone-100">
              {renderBoldSegments(line.slice(2), `li-${i}`)}
            </p>
          </div>
        );
        i++;
        continue;
      }

      elements.push(
        <p key={`p-${i}`} className="text-xs sm:text-sm leading-6 sm:leading-7 text-stone-900 dark:text-stone-100 my-1">
          {renderBoldSegments(line, `p-${i}`)}
        </p>
      );
      i++;
    }

    return elements;
  };

  // Compute rendered content & exact match count for the current view
  const matchCounter = { current: 0 };
  const rawBlockText = `\`\`\`markdown\n${record.markdownBlock}\n\`\`\``;
  const renderedBody =
    record.markdownBlock
      ? viewMode === 'markdown_raw'
        ? highlightPlainText(rawBlockText, matchCounter, 'raw', activeMatchIndex)
        : buildFormattedTypewriterLines(record.markdownBlock, matchCounter, activeMatchIndex)
      : null;
  const totalMatches = matchCounter.current;
  const clampedActiveIndex = totalMatches > 0 ? Math.min(activeMatchIndex, totalMatches - 1) : 0;

  useEffect(() => {
    if (!trimmedQuery || totalMatches === 0) return;
    const activeMark = paperContentRef.current?.querySelector('mark[data-search-active="true"]');
    if (activeMark) {
      activeMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [trimmedQuery, clampedActiveIndex, totalMatches, viewMode, record.id]);

  const handlePrevMatch = () => {
    if (totalMatches === 0) return;
    typewriterAudio.playKeyClack();
    setActiveMatchIndex((prev) => (prev - 1 + totalMatches) % totalMatches);
  };

  const handleNextMatch = () => {
    if (totalMatches === 0) return;
    typewriterAudio.playKeyClack();
    setActiveMatchIndex((prev) => (prev + 1) % totalMatches);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && totalMatches > 0) {
      e.preventDefault();
      if (e.shiftKey) {
        handlePrevMatch();
      } else {
        handleNextMatch();
      }
    } else if (e.key === 'Escape' && searchQuery) {
      setSearchQuery('');
    }
  };

  return (
    <article className="space-y-3">
      {/* 1. FORA DO BLOCO (Texto Normal Operacional Curto + Botão de Download DOCX) */}
      {record.operationalIntro && (
        <div className="bg-[#EBE4D6] dark:bg-[#1E1B18] border border-stone-300 dark:border-stone-800 rounded-lg p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-stone-300/80 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-400 font-typewriter">
            <div className="flex items-center gap-2 truncate">
              <span className="font-bold text-stone-900 dark:text-stone-200">GREGÓRIO</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{activeProtocol}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="tabular-nums hidden sm:inline">{activeDate}</span>
            </div>
            {record.markdownBlock && (
              <button
                type="button"
                onClick={() => onExportDocx(record)}
                disabled={isExportingDocx}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-amber-950 bg-amber-200/90 hover:bg-amber-300 dark:bg-amber-900/60 dark:text-amber-100 border border-amber-700/30 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>{isExportingDocx ? 'Gerando...' : 'Laudo .DOCX'}</span>
              </button>
            )}
          </div>

          <div className="font-typewriter text-xs sm:text-sm leading-relaxed text-stone-900 dark:text-stone-100 whitespace-pre-line">
            {record.operationalIntro}
          </div>

          {record.groundingUrls && record.groundingUrls.length > 0 && (
            <div className="mt-3 pt-2 border-t border-stone-300/70 dark:border-stone-800 flex flex-wrap gap-2 text-xs font-typewriter">
              {record.groundingUrls.map((g, idx) => (
                <a
                  key={idx}
                  href={g.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-900 dark:text-amber-300 underline hover:text-amber-700 truncate max-w-xs"
                >
                  [{idx + 1}] {g.title}
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. DENTRO DO BLOCO DE CÓDIGO (```markdown ... ```) EM PAPEL DE MÁQUINA DE ESCREVER ANTIGA */}
      {record.markdownBlock && (
        <div className="relative">
          {/* Compact Mechanical Typewriter Platen Roller Header */}
          <div className="bg-stone-900 dark:bg-stone-950 text-stone-200 px-3 sm:px-4 py-2 rounded-t-lg border-b-2 border-amber-800/70 flex flex-wrap items-center justify-between gap-2">
            <span className="font-typewriter text-xs font-bold tracking-wider text-amber-200 truncate">
              LAUDO · {activeProtocol}
            </span>

            <div className="flex items-center gap-1.5">
              <div className="flex items-center bg-stone-800 p-0.5 rounded border border-stone-700">
                <button
                  type="button"
                  onClick={() => {
                    typewriterAudio.playKeyClack();
                    setViewMode('markdown_raw');
                  }}
                  className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-typewriter rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    viewMode === 'markdown_raw'
                      ? 'bg-amber-800 text-amber-50 font-bold'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    typewriterAudio.playKeyClack();
                    setViewMode('forensic_preview');
                  }}
                  className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-typewriter rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    viewMode === 'forensic_preview'
                      ? 'bg-amber-800 text-amber-50 font-bold'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Folha</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-typewriter font-bold bg-stone-100 text-stone-900 hover:bg-amber-100 rounded border border-stone-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedBlock ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="text-emerald-800">Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Typewriter Graduated Margin Scale Ruler */}
          <div className="bg-stone-800 text-stone-400 px-4 py-0.5 font-typewriter text-[10px] tracking-[0.22em] overflow-hidden whitespace-nowrap select-none border-b border-stone-700">
            10····|····20····|····30····|····40····|····50····|····60····|····70
          </div>

          {/* Keyword Search Bar inside Folha Datilografada */}
          <div className="bg-[#EFE9DC] dark:bg-[#231F1B] border-x border-b border-stone-300 dark:border-stone-700 px-3 sm:px-4 py-2 flex flex-wrap items-center gap-2 font-typewriter">
            <div className="relative flex-1 min-w-[180px] flex items-center">
              <Search className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400 absolute left-2.5 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                aria-label="Buscar palavra-chave na transcrição"
                placeholder="Buscar palavra-chave na transcrição..."
                className="w-full min-h-[36px] pl-8 pr-8 py-1 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400/80 dark:border-stone-700 rounded text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:placeholder:text-stone-500 focus:outline-none focus:border-amber-800 dark:focus:border-amber-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    typewriterAudio.playKeyClack();
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Limpar busca"
                  className="absolute right-1.5 min-w-[28px] min-h-[28px] inline-flex items-center justify-center text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {trimmedQuery && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs tabular-nums text-stone-700 dark:text-stone-300 whitespace-nowrap">
                  {totalMatches > 0
                    ? `${clampedActiveIndex + 1} / ${totalMatches} ${totalMatches === 1 ? 'ocorrência' : 'ocorrências'}`
                    : '0 ocorrências'}
                </span>
                <button
                  type="button"
                  onClick={handlePrevMatch}
                  disabled={totalMatches === 0}
                  aria-label="Ocorrência anterior"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center bg-[#FBF8F1] dark:bg-stone-800 border border-stone-400/80 dark:border-stone-700 rounded text-stone-800 dark:text-stone-200 hover:bg-amber-100 dark:hover:bg-stone-700 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMatch}
                  disabled={totalMatches === 0}
                  aria-label="Próxima ocorrência"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center bg-[#FBF8F1] dark:bg-stone-800 border border-stone-400/80 dark:border-stone-700 rounded text-stone-800 dark:text-stone-200 hover:bg-amber-100 dark:hover:bg-stone-700 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Vintage Typewriter Paper Sheet with Punch Holes & Double Red Margin Rule */}
          <div className="typewriter-paper relative border-x border-b border-stone-300 dark:border-stone-700 rounded-b-lg overflow-hidden">
            <div className="paper-perforation-top h-2 w-full" />

            <div className="relative flex">
              {/* Left Tractor-Feed / Binder Margin Strip */}
              <div className="w-8 sm:w-12 shrink-0 select-none flex flex-col items-center justify-around py-4 border-r-[3px] border-double border-rose-800/35 dark:border-rose-500/30 bg-stone-200/25 dark:bg-stone-900/30">
                {Array.from({ length: 7 }).map((_, idx) => (
                  <span
                    key={idx}
                    className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#EAE3D5] dark:bg-[#141210] border border-stone-400/70 dark:border-stone-700 my-3 shadow-inner"
                  />
                ))}
              </div>

              {/* Main Typewriter Ink Area */}
              <div ref={paperContentRef} className="flex-1 p-3.5 sm:p-6 overflow-x-auto">
                {/* Compact Official 'Laudo de Análise Investigativa' Header Box */}
                <div className="mb-4 pb-3 border-b-2 border-double border-stone-400 dark:border-stone-600 font-typewriter">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-bold text-stone-950 dark:text-stone-100 mb-2">
                    <span>LAUDO DE ANÁLISE INVESTIGATIVA</span>
                    <span className="tabular-nums text-amber-900 dark:text-amber-300">PROTOCOLO: {activeProtocol}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] sm:text-xs text-stone-700 dark:text-stone-300 bg-stone-200/30 dark:bg-stone-900/40 p-2.5 border border-stone-300 dark:border-stone-700">
                    <div className="truncate">
                      <strong>PERITO:</strong> {activeExpert}
                    </div>
                    <div className="tabular-nums truncate">
                      <strong>DATA:</strong> {activeDate}
                    </div>
                  </div>
                </div>

                {viewMode === 'markdown_raw' ? (
                  <pre className="font-typewriter text-xs sm:text-sm leading-6 sm:leading-7 text-stone-900 dark:text-stone-100 whitespace-pre-wrap break-words m-0 select-all">
                    {renderedBody}
                  </pre>
                ) : (
                  <div className="font-typewriter">
                    {renderedBody}
                  </div>
                )}

                {/* Compact Official Signature Footer Block */}
                <div className="mt-6 pt-4 border-t border-dashed border-stone-400 dark:border-stone-600 font-typewriter text-[11px] sm:text-xs text-stone-700 dark:text-stone-300 text-center space-y-1">
                  <div className="max-w-xs mx-auto border-b border-stone-500 dark:border-stone-500 pb-0.5 font-bold text-stone-950 dark:text-amber-100 truncate">
                    {activeSignature}
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                    {activeExpert} · {activeRole} · {activeProtocol}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. FORA DO BLOCO AO FINAL (Uma única pergunta de continuidade em texto normal) */}
      {record.closingQuestion && (
        <div className="bg-[#EBE4D6] dark:bg-[#1E1B18] border border-stone-300 dark:border-stone-800 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="font-typewriter text-xs sm:text-sm text-stone-900 dark:text-stone-100">
            {record.closingQuestion}
          </p>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onExportDocx(record)}
              disabled={isExportingDocx}
              className="min-h-[40px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-typewriter font-bold text-white bg-amber-900 hover:bg-amber-800 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>8) Baixar DOCX</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickFollowUp('5) Realizar Análise de Inconsistências e Contradições sobre o material acima.')}
              className="min-h-[40px] flex-1 sm:flex-initial px-3 py-2 text-xs font-typewriter font-semibold text-stone-800 dark:text-stone-200 bg-stone-200/80 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 border border-stone-400/60 dark:border-stone-700 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              5) Contradições
            </button>
          </div>
        </div>
      )}
    </article>
  );
};

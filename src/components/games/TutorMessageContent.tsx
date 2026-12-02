import { Fragment } from 'react';

interface TutorMessageContentProps {
  text: string;
}

function renderInlineFormatting(line: string) {
  // Tokenize inline code (`...`) and bold (**...**) safely using pure React nodes
  const segments = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return segments.map((seg, idx) => {
    if (seg.startsWith('`') && seg.endsWith('`') && seg.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#060A15] border border-white/[0.08] px-1.5 py-0.5 font-mono text-[0.85em] text-blue-200"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={idx}>{seg}</Fragment>;
  });
}

function renderTextBlock(block: string, blockKey: string) {
  const lines = block.split('\n');
  const elements: Array<{ type: 'p' | 'ul'; items: string[] }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const bulletMatch = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      const prev = elements[elements.length - 1];
      if (prev && prev.type === 'ul') {
        prev.items.push(bulletMatch[1]);
      } else {
        elements.push({ type: 'ul', items: [bulletMatch[1]] });
      }
    } else if (line.trim()) {
      const prev = elements[elements.length - 1];
      if (prev && prev.type === 'p') {
        prev.items.push(line.trim());
      } else {
        elements.push({ type: 'p', items: [line.trim()] });
      }
    }
  }

  return (
    <div key={blockKey} className="space-y-2">
      {elements.map((el, idx) =>
        el.type === 'ul' ? (
          <ul key={idx} className="space-y-1.5 pl-4 list-disc text-slate-200">
            {el.items.map((item, itemIdx) => (
              <li key={itemIdx} className="leading-relaxed">
                {renderInlineFormatting(item)}
              </li>
            ))}
          </ul>
        ) : (
          <p key={idx} className="leading-relaxed text-slate-200">
            {renderInlineFormatting(el.items.join(' '))}
          </p>
        )
      )}
    </div>
  );
}

export function TutorMessageContent({ text }: TutorMessageContentProps) {
  // Split fenced markdown code blocks cleanly without HTML injection
  const parts = text.split(/(```[\w-]*\n[\s\S]*?```)/g);

  return (
    <div className="space-y-2.5 text-xs sm:text-sm break-words">
      {parts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const inner = part.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : '';
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;

          return (
            <div
              key={idx}
              className="rounded-xl border border-white/[0.08] bg-[#060A15] overflow-hidden"
            >
              {lang && (
                <div className="border-b border-white/[0.06] px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  {lang}
                </div>
              )}
              <pre className="p-3 overflow-x-auto font-mono text-xs leading-relaxed text-indigo-100">
                {code.trimEnd()}
              </pre>
            </div>
          );
        }

        if (!part.trim()) return null;
        return renderTextBlock(part, `text-${idx}`);
      })}
    </div>
  );
}

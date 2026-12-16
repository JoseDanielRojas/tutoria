'use dom';

import 'katex/dist/katex.min.css';

import type { DOMProps } from 'expo/dom';
import { useMemo } from 'react';

import { colors, fontFamily } from '../../theme/tokens';
import { renderMessageText } from './board-html';

export interface MathTextProps {
  text: string;
  dom?: DOMProps;
}

/**
 * A tutor message that has math in it (design.md *InlineMath*): the text stays plain, each math
 * span is KaTeX with MathML (M05-R21). In the page on web, in a small web view on native; messages
 * without math stay native text (see `TutorText`).
 */
export default function MathText({ text }: MathTextProps) {
  const html = useMemo(() => renderMessageText(text), [text]);
  return (
    <div className="tutoria-math-text">
      <style>{CSS}</style>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

const CSS = `
.tutoria-math-text { margin: 0; color: ${colors.text};
  font-family: '${fontFamily.sans}', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  font-size: var(--text-body, 17px); line-height: var(--leading-body, 26px);
  overflow-wrap: break-word; }
.tutoria-math-text .katex { font-size: 1.1em; }
.tutoria-math-text .katex-display { margin: 8px 0; overflow-x: auto; overflow-y: hidden; }
.tutoria-math-text .source { font-family: ui-monospace, Menlo, Consolas, monospace; }
`;

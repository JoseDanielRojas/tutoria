'use dom';

import 'katex/dist/katex.min.css';

import type { WhiteboardBlock } from '@tutoria/contracts';
import type { DOMProps } from 'expo/dom';
import { useEffect, useMemo, useRef } from 'react';

import { colors, fontFamily, radius, spacing } from '../../theme/tokens';
import { renderBlock } from './board-html';

export interface WhiteboardProps {
  blocks: WhiteboardBlock[];
  /** UI text from packages/i18n: a DOM component has no i18n of its own. */
  labels: { page: string };
  dom?: DOMProps;
}

/**
 * The whiteboard's blocks (M05-R06, decision A): Markdown, KaTeX formulas, steps, Mermaid diagrams
 * and the image placeholder. As an Expo DOM component it renders in the page on web and inside one
 * web view on iOS/Android, so KaTeX, markdown-it and Mermaid never reach the native bundle.
 * No script, link or HTML from the model runs: see `board-html.ts`.
 */
export default function Whiteboard({ blocks, labels }: WhiteboardProps) {
  const rendered = useMemo(() => blocks.map(renderBlock), [blocks]);
  return (
    <div className="tutoria-board">
      <style>{CSS}</style>
      {rendered.map((block, i) => {
        switch (block.kind) {
          case 'html':
            return (
              <div key={i} className="block" dangerouslySetInnerHTML={{ __html: block.html }} />
            );
          case 'diagram':
            return <Diagram key={i} source={block.source} />;
          case 'image':
            // M05-R07: until the app can get a page's signed URL.
            return (
              <div key={i} className="block page">
                {labels.page}
              </div>
            );
        }
      })}
    </div>
  );
}

let diagramCount = 0;

/**
 * Mermaid is loaded on the first diagram only. Until it renders, and if it fails, the diagram's
 * source shows instead (M05-R06). `securityLevel: 'strict'` keeps scripts and links out of the SVG;
 * `logLevel: 'fatal'` keeps the source out of the console (M05-R22).
 */
function Diagram({ source }: { source: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    const id = `tutoria-diagram-${(diagramCount += 1)}`;
    void (async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          logLevel: 'fatal',
          theme: 'base',
          fontFamily: FONT,
          themeVariables: {
            darkMode: true,
            background: colors.ground,
            primaryColor: colors['surface-2'],
            primaryTextColor: colors.text,
            primaryBorderColor: colors.progress,
            lineColor: colors['text-2'],
            secondaryColor: colors['surface-3'],
            tertiaryColor: colors['surface-1'],
            edgeLabelBackground: colors['surface-1'],
            textColor: colors.text,
          },
        });
        const { svg } = await mermaid.render(id, source);
        if (alive && host.current) host.current.innerHTML = svg;
      } catch {
        // Mermaid leaves its error element behind; the source stays on the board instead.
        document.getElementById(id)?.remove();
        document.getElementById(`d${id}`)?.remove();
      }
    })();
    return () => {
      alive = false;
    };
  }, [source]);
  return (
    <div ref={host} className="block diagram">
      <pre className="source">{source}</pre>
    </div>
  );
}

const FONT = `'${fontFamily.sans}', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
const BOLD = `'${fontFamily['sans-bold']}', ${FONT}`;

// Our tokens as CSS (DESIGN.md): the board sits on surface-1, text and math in `text`.
const CSS = `
.tutoria-board { color: ${colors.text}; font-family: ${FONT}; /* The level's body size on web (LevelThemeProvider); grades 1-3 size in the native web view. */
  font-size: var(--text-body, 17px); line-height: var(--leading-body, 26px);
  display: flex; flex-direction: column; gap: ${spacing.s3}px; margin: 0; background: transparent; }
/* Only display math and diagrams scroll sideways; a block grows with its inline fractions. */
.tutoria-board .block { margin: 0; overflow-wrap: break-word; }
.tutoria-board .block > :first-child { margin-top: 0; }
.tutoria-board .block > :last-child { margin-bottom: 0; }
.tutoria-board p { margin: 0 0 ${spacing.s2}px; }
.tutoria-board strong { font-family: ${BOLD}; font-weight: 700; }
/* The page's CSS reset removes list markers; the steps keep their numbers. */
.tutoria-board ul { list-style: disc; }
.tutoria-board ol { list-style: decimal; }
.tutoria-board ul, .tutoria-board ol { margin: 0; padding-left: ${spacing.s5}px; }
.tutoria-board .steps li { color: ${colors['text-2']}; margin-bottom: ${spacing.s1}px; }
.tutoria-board .steps li::marker { color: ${colors.progress}; font-family: ${BOLD}; }
.tutoria-board .katex { font-size: 1.15em; }
.tutoria-board .katex-display { margin: 0; padding: ${spacing.s3}px; border-radius: ${radius.control}px;
  background: ${colors.ground}; overflow-x: auto; overflow-y: hidden; }
.tutoria-board .source { margin: 0; padding: ${spacing.s3}px; border-radius: ${radius.control}px; background: ${colors.ground};
  color: ${colors['text-2']}; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 14px;
  white-space: pre-wrap; word-break: break-word; }
.tutoria-board .diagram { overflow-x: auto; }
.tutoria-board .diagram svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
.tutoria-board .page { height: 120px; display: flex; align-items: center; justify-content: center;
  border-radius: ${radius.control}px; background: ${colors['surface-2']}; color: ${colors['text-2']}; font-size: 14px; }
`;

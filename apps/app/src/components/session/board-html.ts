import type { WhiteboardBlock } from '@tutoria/contracts';
import katex from 'katex';
import MarkdownIt from 'markdown-it';

import { splitMath } from './math-spans';

/**
 * Turns whiteboard blocks and tutor text into HTML (M05-R06, design.md *Whiteboard*). Used only
 * inside the DOM components, so KaTeX and markdown-it never reach the native bundle.
 *
 * Safety: the model's text is never trusted as HTML. markdown-it runs with HTML off and links
 * rendered as plain text; KaTeX runs with `trust: false`; anything that fails to render shows its
 * own source, escaped.
 */
export type RenderedBlock =
  | { kind: 'html'; html: string }
  /** Rendered later in the page by Mermaid; `source` is shown until then, or if it fails. */
  | { kind: 'diagram'; source: string }
  | { kind: 'image' };

const markdown = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: true });
// Links from the model are not clickable: keep their text only.
markdown.renderer.rules.link_open = () => '';
markdown.renderer.rules.link_close = () => '';
markdown.renderer.rules.image = (tokens, idx) => escapeHtml(tokens[idx]?.content ?? '');

const PLACEHOLDER = (n: number) => `KTXMATH${n}KTX`;
const PLACEHOLDER_RE = /KTXMATH(\d+)KTX/g;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * One formula. KaTeX outputs HTML plus MathML, which screen readers read (M05-R21). A formula that
 * does not parse shows its LaTeX text (M05-AC05). `strict: 'ignore'` keeps KaTeX from writing the
 * formula to the console (M05-R22).
 */
export function renderMath(latex: string, display: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode: display,
      output: 'htmlAndMathml',
      throwOnError: true,
      trust: false,
      strict: 'ignore',
    });
  } catch {
    const tag = display ? 'pre' : 'code';
    return `<${tag} class="source">${escapeHtml(latex)}</${tag}>`;
  }
}

/** Markdown with math inside: math is set aside, the Markdown rendered, then the math put back. */
export function renderRichText(text: string, { inline = false } = {}): string {
  const maths: string[] = [];
  const withPlaceholders = splitMath(text)
    .map((span) => {
      if (span.kind === 'text') return span.value;
      maths.push(renderMath(span.value, span.display));
      return PLACEHOLDER(maths.length - 1);
    })
    .join('');
  const html = inline ? markdown.renderInline(withPlaceholders) : markdown.render(withPlaceholders);
  return html.replace(PLACEHOLDER_RE, (_, n: string) => maths[Number(n)] ?? '');
}

/** Tutor message text: plain text (not Markdown) with its math rendered (design.md *InlineMath*). */
export function renderMessageText(text: string): string {
  return splitMath(text)
    .map((span) =>
      span.kind === 'text'
        ? escapeHtml(span.value).replace(/\n/g, '<br>')
        : renderMath(span.value, span.display),
    )
    .join('');
}

export function renderBlock(block: WhiteboardBlock): RenderedBlock {
  switch (block.kind) {
    case 'markdown':
      return { kind: 'html', html: renderRichText(block.text) };
    case 'formula':
      return { kind: 'html', html: renderMath(block.latex, true) };
    case 'steps':
      return {
        kind: 'html',
        html: `<ol class="steps">${block.steps
          .map((step) => `<li>${renderRichText(step, { inline: true })}</li>`)
          .join('')}</ol>`,
      };
    case 'diagram':
      return { kind: 'diagram', source: block.mermaid };
    case 'image':
      return { kind: 'image' };
  }
}

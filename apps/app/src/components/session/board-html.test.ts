import {
  escapeHtml,
  renderBlock,
  renderMath,
  renderMessageText,
  renderRichText,
} from './board-html';

const html = (block: Parameters<typeof renderBlock>[0]) => {
  const out = renderBlock(block);
  if (out.kind !== 'html') throw new Error(`expected html, got ${out.kind}`);
  return out.html;
};

describe('M05-AC05 formulas', () => {
  it('renders a formula with KaTeX and a MathML label for screen readers (M05-R21)', () => {
    const out = html({ kind: 'formula', latex: '\\frac{1}{2} = \\frac{2}{4}' });
    expect(out).toContain('class="katex-display"');
    expect(out).toContain('<math');
    expect(out).toContain('<annotation encoding="application/x-tex">');
  });

  it('shows the LaTeX text when the formula does not parse', () => {
    const out = html({ kind: 'formula', latex: '\\frac{1}{' });
    expect(out).toBe('<pre class="source">\\frac{1}{</pre>');
  });

  it('escapes the source it falls back to', () => {
    expect(renderMath('\\badcommand<script>', false)).toBe(
      '<code class="source">\\badcommand&lt;script&gt;</code>',
    );
  });

  it('does not write the formula to the console (M05-R22)', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    renderMath('é = 1', false);
    renderMath('\\frac{1}{', true);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    warn.mockRestore();
    error.mockRestore();
  });
});

describe('M05-R06 Markdown and steps', () => {
  it('renders Markdown with inline math', () => {
    const out = html({ kind: 'markdown', text: '**Ojo:** $\\frac{1}{2}$ es la *mitad*.' });
    expect(out).toContain('<strong>Ojo:</strong>');
    expect(out).toContain('<em>mitad</em>');
    expect(out).toContain('class="katex"');
    expect(out).not.toContain('KTXMATH');
  });

  it('never passes the model’s HTML through', () => {
    const out = html({ kind: 'markdown', text: '<img src=x onerror=alert(1)> <b>hola</b>' });
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<b>');
    expect(out).toContain('&lt;b&gt;hola&lt;/b&gt;');
  });

  it('keeps the text of links and images but nothing clickable or loaded', () => {
    const out = renderRichText(
      '[mira aquí](https://example.com) ![foto](https://example.com/a.png)',
    );
    expect(out).toContain('mira aquí');
    expect(out).toContain('foto');
    expect(out).not.toContain('<a');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('example.com');
  });

  it('renders steps as an ordered list with their math', () => {
    const out = html({ kind: 'steps', steps: ['Multiplica arriba por $2$.', 'Multiplica abajo.'] });
    expect(out.startsWith('<ol class="steps"><li>Multiplica arriba por <span class="katex">')).toBe(
      true,
    );
    expect(out).toContain('<li>Multiplica abajo.</li>');
  });

  it('leaves diagrams to Mermaid in the page and images to their placeholder', () => {
    expect(renderBlock({ kind: 'diagram', mermaid: 'graph TD; A-->B' })).toEqual({
      kind: 'diagram',
      source: 'graph TD; A-->B',
    });
    expect(
      renderBlock({ kind: 'image', materialPageId: 'b0a8f9e1-1c2d-4e3f-8a9b-0c1d2e3f4a5b' }),
    ).toEqual({ kind: 'image' });
  });
});

describe('M05-R06 tutor message text', () => {
  it('escapes the text, keeps line breaks and renders the math', () => {
    const out = renderMessageText('2 < 3\ny $x^2$');
    expect(out.startsWith('2 &lt; 3<br>y <span class="katex">')).toBe(true);
  });

  it('escapes every HTML character', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });
});

import { excerpt, renderMarkdown } from './markdown';

const env = { host: 'lemmy.world', knownHosts: new Set(['lemmy.world', 'lemmy.ml']) };
const html = (s: string) => renderMarkdown(s, env);

describe('markdown', () => {
  it('never passes HTML or script links through', () => {
    expect(html('<img src=x onerror=alert(1)>')).not.toContain('<img');
    expect(html('[x](javascript:alert(1))')).not.toContain('href');
    expect(html('![x](data:text/html,hi)')).not.toContain('src="data');
  });
  it('links communities and people inside the app', () => {
    expect(html('see !books@lemmy.ml, ok')).toContain('<a href="#/lemmy.world/c/books@lemmy.ml">!books@lemmy.ml</a>, ok');
    expect(html('@ann@lemmy.world')).toContain('href="#/lemmy.world/u/ann"');
  });
  it('leaves mentions in code alone', () => {
    expect(html('`!books@lemmy.ml`')).not.toContain('<a');
  });
  it('points Lemmy links back into the app, and others out', () => {
    expect(html('https://lemmy.ml/c/books')).toContain('#/lemmy.world/c/books@lemmy.ml');
    expect(html('https://lemmy.world/post/12')).toContain('#/lemmy.world/post/12');
    expect(html('[a](/post/12/34)')).toContain('#/lemmy.world/comment/34');
    expect(html('https://lemmy.ml/post/12')).toContain('href="https://lemmy.ml/post/12" target="_blank"');
    expect(html('https://youtube.com/c/books')).toContain('href="https://youtube.com/c/books"');
  });
  it('completes links written without https://', () => {
    expect(html('[a](arch-atomic.org)')).toContain('href="https://arch-atomic.org" target="_blank"');
    expect(html('[a](example.com:8080/x?y=1#z)')).toContain('href="https://example.com:8080/x?y=1#z"');
    expect(html('[a](//example.com/x)')).toContain('href="https://example.com/x"');
    expect(html('[a](lemmy.ml/c/books)')).toContain('href="#/lemmy.world/c/books@lemmy.ml"');
    expect(html('[a](/modlog)')).toContain('href="https://lemmy.world/modlog"');
    expect(html('[a](modlog)')).toContain('href="https://lemmy.world/modlog"');
    expect(html('[a](mailto:ann@example.com)')).toContain('href="mailto:ann@example.com"');
    expect(html('[a](#top)')).toContain('href="#top"');
  });
  it('sets spoilers, including nested and unclosed ones', () => {
    const out = html('::: spoiler The *end*\nHe **did** it\n\n::: spoiler Why\nMoney\n:::\n:::\nafter');
    expect(out).toContain('<summary>The <em>end</em></summary>');
    expect(out.match(/<details>/g)).toHaveLength(2);
    expect(out.match(/<\/details>/g)).toHaveLength(2);
    expect(out.indexOf('after')).toBeGreaterThan(out.lastIndexOf('</details>'));
    expect(html('::: spoiler x\ntext')).toContain('</details>');
  });
  it('writes a plain opening line', () => {
    expect(excerpt('>Quoted [link](https://a.org) and **bold**\n\n# Head')).toBe('Quoted link and bold Head');
    expect(excerpt('word '.repeat(100), 20)).toBe('word word word word…');
  });
});

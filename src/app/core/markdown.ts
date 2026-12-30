import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import sub from 'markdown-it-sub';
import sup from 'markdown-it-sup';
import { safeUrl, tidyUrl } from './util';

export type MarkdownEnv = {
  host: string;
  knownHosts: ReadonlySet<string>;
  /** Open outside links in the same tab. */
  sameTab?: boolean;
};

// Raw HTML stays off; Angular's sanitizer is a second line of defence when the result is shown.
const md = new MarkdownIt({ html: false, linkify: true, typographer: true });
md.linkify.set({ fuzzyEmail: false });
md.use(sub).use(sup).use(footnote);

/** ::: spoiler Title … ::: becomes a native disclosure. */
md.block.ruler.before('fence', 'spoiler', (state, start, end, silent) => {
  const line = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]).trim();
  const open = /^:{3,}\s*spoiler\b\s*(.*)$/i.exec(line(start));
  if (!open) return false;
  if (silent) return true;
  let depth = 1;
  let close = start + 1;
  for (; close < end; close++) {
    const text = line(close);
    if (/^:{3,}\s*spoiler\b/i.test(text)) depth++;
    else if (/^:{3,}$/.test(text) && --depth === 0) break;
  }
  state.push('spoiler_open', 'details', 1).block = true;
  state.push('summary_open', 'summary', 1).block = true;
  const title = state.push('inline', '', 0);
  title.content = open[1] || 'Spoiler';
  title.map = [start, start + 1];
  title.children = [];
  state.push('summary_close', 'summary', -1);
  const { parentType, lineMax } = state;
  state.lineMax = close;
  state.md.block.tokenize(state, start + 1, close);
  state.parentType = parentType;
  state.lineMax = lineMax;
  state.push('spoiler_close', 'details', -1).block = true;
  state.line = Math.min(close + 1, end);
  return true;
}, { alt: ['paragraph', 'blockquote', 'list'] });

/** !community@host and @user@host become links. Runs before linkify, which would see bare domains. */
const MENTION = /(^|[\s([{>"'“‘,/])([!@])([a-z0-9_.-]+)@((?:[a-z0-9-]+\.)+[a-z]{2,})/gi;
md.core.ruler.before('linkify', 'mentions', (state) => {
  for (const block of state.tokens) {
    if (block.type !== 'inline' || !block.children) continue;
    let inLink = 0;
    block.children = block.children.flatMap((token) => {
      if (token.type === 'link_open') inLink++;
      if (token.type === 'link_close') inLink--;
      if (token.type !== 'text' || inLink) return [token];
      const out = [];
      let last = 0;
      const text = (content: string) => {
        const t = new state.Token('text', '', 0);
        t.content = content;
        return t;
      };
      for (const m of token.content.matchAll(MENTION)) {
        const at = m.index + m[1].length;
        if (at > last) out.push(text(token.content.slice(last, at)));
        const open = new state.Token('link_open', 'a', 1);
        const host = m[4].toLowerCase();
        const env = state.env as unknown as MarkdownEnv;
        open.attrSet('href', inside(env.host, m[2] === '!' ? 'c' : 'u', host === env.host ? m[3] : `${m[3]}@${host}`));
        out.push(open, text(`${m[2]}${m[3]}@${m[4]}`), new state.Token('link_close', 'a', -1));
        last = m.index + m[0].length;
      }
      if (!last) return [token];
      if (last < token.content.length) out.push(text(token.content.slice(last)));
      return out;
    });
  }
});

const inside = (host: string, ...parts: string[]) => `#/${host}/${parts.join('/')}`;

/** Points links at Lemmy pages back into this app; returns null for everything else. */
export function internalLink(href: string, env: MarkdownEnv): string | null {
  let url: URL;
  try {
    url = new URL(href, `https://${env.host}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !env.knownHosts.has(url.host)) return null;
  const actor = /^\/([cu])\/([\w.-]+)(?:@([\w.-]+))?\/?$/.exec(url.pathname);
  if (actor) {
    const home = actor[3] ?? url.host;
    return inside(env.host, actor[1], home === env.host ? actor[2] : `${actor[2]}@${home}`);
  }
  if (url.host !== env.host) return null; // Post and comment numbers only mean something at home.
  const threadComment = /^\/post\/\d+\/(\d+)\/?$/.exec(url.pathname);
  if (threadComment) return inside(env.host, 'comment', threadComment[1]);
  const item = /^\/(post|comment)\/(\d+)\/?$/.exec(url.pathname);
  return item ? inside(env.host, item[1], item[2]) : null;
}

/** Completes links written without https:// or a host, which the browser would otherwise look for on this site. */
function absolute(href: string, host: string): string {
  const url = tidyUrl(href);
  if (url.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  return URL.canParse(url, `https://${host}`) ? new URL(url, `https://${host}`).href : url;
}

md.renderer.rules['link_open'] = (tokens, i, options, rawEnv, self) => {
  const env = rawEnv as unknown as MarkdownEnv;
  const token = tokens[i];
  const href = absolute(String(token.attrGet('href') ?? ''), env.host);
  if (!href.startsWith('#/')) {
    const local = internalLink(href, env);
    if (local) token.attrSet('href', local);
    else {
      token.attrSet('href', href);
      if (!env.sameTab) token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener noreferrer nofollow');
    }
  }
  return self.renderToken(tokens, i, options);
};
md.renderer.rules['image'] = (tokens, i, options, rawEnv, self) => {
  const env = rawEnv as unknown as MarkdownEnv;
  const token = tokens[i];
  const esc = md.utils.escapeHtml;
  const alt = self.renderInlineAsText(token.children ?? [], options, env);
  let src = String(token.attrGet('src') ?? '');
  if (src.startsWith('/')) src = `https://${env.host}${src}`;
  if (!safeUrl(src)) return esc(alt);
  const title = String(token.attrGet('title') ?? '');
  const emoji = title.startsWith('emoji');
  const label = title && !emoji ? ` title="${esc(title)}"` : '';
  return `<img class="${emoji ? 'emoji' : 'plate'}" src="${esc(src)}" alt="${esc(alt)}"${label}>`;
};
md.renderer.rules['table_open'] = () => '<div class="table-scroll" tabindex="0" role="region" aria-label="Table"><table>';
md.renderer.rules['table_close'] = () => '</table></div>';

export const renderMarkdown = (source: string, env: MarkdownEnv): string => md.render(source, { ...env });
export const renderInline = (source: string, env: MarkdownEnv): string => md.renderInline(source, { ...env });

/** A plain-text opening line for listings. */
export function excerpt(source: string | undefined, max = 220): string {
  if (!source) return '';
  const text = source
    .slice(0, 2000)
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/^:{3,}.*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(>\s*)+/gm, '')
    .replace(/^\s*(#{1,6}|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_~`]{1,3}(\S)/g, '$1')
    .replace(/(\S)[*_~`]{1,3}/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text;
}

import type { Comment, Community, CommentView, Counts, Person, Post } from './models';

export const HOST_RE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}(:\d{2,5})?$/i;

/** Accepts "https://lemmy.world/", "Lemmy.World" and so on; returns null if it is not a host. */
export function cleanHost(input: string): string | null {
  const host = input.trim().replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '').toLowerCase();
  return HOST_RE.test(host) ? host : null;
}

export function hostOf(url: string | undefined): string {
  try {
    return new URL(url ?? '').host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** "name" for local actors, "name@host" for federated ones: the form Lemmy looks up by. */
export function handle(actor: Pick<Person | Community, 'name' | 'local' | 'actor_id'>): string {
  return actor.local ? actor.name : `${actor.name}@${hostOf(actor.actor_id)}`;
}

/** Only http(s) links may leave the page. */
export function safeUrl(url: string | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/** Adds the https:// that people leave off; anything else is only trimmed. */
export function tidyUrl(input: string): string {
  const url = input.trim();
  return cleanHost(url) && !/^https?:/i.test(url) ? `https://${url}` : url;
}

/** Reads a whole community address ("!a@b.org", "https://b.org/c/a") as a handle; null for plain words. */
export function communityFrom(input: string, instance: string): string | null {
  const text = input.trim();
  const link = /^https?:\/\/([^/]+)\/c\/([\w.-]+)(?:@([\w.:-]+))?\/?(?:[?#].*)?$/i.exec(text);
  const [name, host] = link ? [link[2], link[3] ?? link[1]] : (/^!?([\w.-]+)@([\w.:-]+)$/.exec(text)?.slice(1) ?? []);
  const home = cleanHost(host ?? '');
  if (!home) return null;
  return home === instance ? name : `${name}@${home}`;
}

/** The first picture in something pasted or dropped. */
export const pictureIn = (data: DataTransfer | null): File | undefined =>
  [...(data?.files ?? [])].find((f) => f.type.startsWith('image/'));

export type Media = 'image' | 'video' | 'link' | 'text';
export function mediaOf(post: Pick<Post, 'url' | 'url_content_type'>): Media {
  if (!safeUrl(post.url)) return 'text';
  const type = post.url_content_type ?? '';
  const path = post.url!.split(/[?#]/)[0];
  if (type.startsWith('image/') || /\.(jpe?g|png|gif|webp|avif)$/i.test(path)) return 'image';
  if (type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(path)) return 'video';
  return 'link';
}

/** Ask pict-rs for a smaller copy; other hosts are left untouched. */
export function sized(url: string | undefined, px: number): string | null {
  const safe = safeUrl(url);
  if (!safe) return null;
  return /\/pictrs\/image\/[^?]+$/.test(safe) ? `${safe}?format=webp&thumbnail=${px}` : safe;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31557600],
  ['month', 2629800],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** Lemmy before 0.19 omitted the zone; those times are UTC. */
export function parseDate(iso: string): Date {
  return new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}Z`);
}
export function ago(iso: string, now = Date.now()): string {
  const seconds = (parseDate(iso).getTime() - now) / 1000;
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.trunc(seconds / size), unit);
  }
  return 'just now';
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const count = (n: number): string => (Math.abs(n) < 10000 ? n.toLocaleString('en') : compact.format(n));
export const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;

/** Returns the item as it looks after voting `next` (1, 0 or -1). */
export function withVote<T extends { counts: Counts; my_vote?: number }>(item: T, next: number): T {
  const prev = item.my_vote ?? 0;
  const upvotes = item.counts.upvotes + +(next === 1) - +(prev === 1);
  const downvotes = item.counts.downvotes + +(next === -1) - +(prev === -1);
  return { ...item, my_vote: next, counts: { ...item.counts, upvotes, downvotes, score: upvotes - downvotes } };
}

/** The comment this one answers, read from its path ("0.12.57"); 0 when it answers the post itself. */
export const parentIdOf = (comment: Pick<Comment, 'path'>): number => Number(comment.path.split('.').at(-2)) || 0;

export interface CommentNode {
  view: CommentView;
  children: CommentNode[];
  /** Replies the server has but did not send. */
  missing: number;
}
/** Builds the reply tree from Lemmy's materialised paths ("0.12.57"), keeping server order. */
export function buildTree(views: CommentView[]): CommentNode[] {
  const nodes = new Map<number, CommentNode>();
  for (const view of views) nodes.set(view.comment.id, { view, children: [], missing: 0 });
  const roots: CommentNode[] = [];
  for (const node of nodes.values()) {
    (nodes.get(parentIdOf(node.view.comment))?.children ?? roots).push(node);
  }
  for (const node of nodes.values()) {
    if (!node.children.length) node.missing = node.view.counts.child_count;
  }
  return roots;
}
export const countNodes = (nodes: CommentNode[]): number =>
  nodes.reduce((sum, n) => sum + 1 + countNodes(n.children), 0);

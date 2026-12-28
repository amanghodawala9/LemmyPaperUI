/** The subset of the Lemmy v3 API (0.19.x) that this client reads. */

export const SORTS = [
  ['Active', 'Active'],
  ['Hot', 'Hot'],
  ['Scaled', 'Scaled'],
  ['New', 'New'],
  ['Old', 'Old'],
  ['TopDay', 'Top today'],
  ['TopWeek', 'Top this week'],
  ['TopMonth', 'Top this month'],
  ['TopYear', 'Top this year'],
  ['TopAll', 'Top of all time'],
  ['MostComments', 'Most comments'],
  ['NewComments', 'New comments'],
  ['Controversial', 'Controversial'],
] as const;
export const COMMENT_SORTS = [
  ['Hot', 'Hot'],
  ['Top', 'Top'],
  ['New', 'New'],
  ['Old', 'Old'],
  ['Controversial', 'Controversial'],
] as const;

export type Listing = 'All' | 'Local' | 'Subscribed';
export type Subscribed = 'Subscribed' | 'NotSubscribed' | 'Pending';

export interface Person {
  id: number;
  name: string;
  display_name?: string;
  avatar?: string;
  banner?: string;
  bio?: string;
  actor_id: string;
  local: boolean;
  banned: boolean;
  deleted: boolean;
  bot_account: boolean;
  published: string;
}
export interface Community {
  id: number;
  name: string;
  title: string;
  description?: string;
  icon?: string;
  banner?: string;
  actor_id: string;
  local: boolean;
  nsfw: boolean;
  removed: boolean;
  deleted: boolean;
  posting_restricted_to_mods: boolean;
  published: string;
}
export interface Post {
  id: number;
  name: string;
  url?: string;
  body?: string;
  alt_text?: string;
  creator_id: number;
  community_id: number;
  removed: boolean;
  deleted: boolean;
  locked: boolean;
  nsfw: boolean;
  published: string;
  updated?: string;
  thumbnail_url?: string;
  embed_title?: string;
  embed_description?: string;
  url_content_type?: string;
  ap_id: string;
  language_id: number;
  featured_community: boolean;
  featured_local: boolean;
}
export interface Comment {
  id: number;
  creator_id: number;
  post_id: number;
  content: string;
  removed: boolean;
  deleted: boolean;
  distinguished: boolean;
  published: string;
  updated?: string;
  ap_id: string;
  path: string;
  language_id: number;
}
export interface Counts {
  score: number;
  upvotes: number;
  downvotes: number;
}
export interface PostView {
  post: Post;
  creator: Person;
  community: Community;
  counts: Counts & { comments: number; newest_comment_time: string };
  image_details?: { width: number; height: number };
  creator_is_moderator: boolean;
  creator_is_admin: boolean;
  subscribed: Subscribed;
  saved: boolean;
  read: boolean;
  my_vote?: number;
  unread_comments: number;
}
export interface CommentView {
  comment: Comment;
  creator: Person;
  post: Post;
  community: Community;
  counts: Counts & { child_count: number };
  creator_is_moderator: boolean;
  creator_is_admin: boolean;
  saved: boolean;
  my_vote?: number;
}
/** A reply or a mention: a comment view plus its read marker. */
export interface NoticeView extends CommentView {
  comment_reply?: { id: number; read: boolean };
  person_mention?: { id: number; read: boolean };
}
export interface CommunityView {
  community: Community;
  subscribed: Subscribed;
  blocked: boolean;
  counts: { subscribers: number; posts: number; comments: number; users_active_month: number };
}
export interface PersonView {
  person: Person;
  counts: { post_count: number; comment_count: number };
  is_admin: boolean;
}
export interface MessageView {
  private_message: {
    id: number;
    creator_id: number;
    recipient_id: number;
    content: string;
    read: boolean;
    deleted: boolean;
    published: string;
  };
  creator: Person;
  recipient: Person;
}
export interface ModeratorView {
  community: Community;
  moderator: Person;
}
export interface MyUser {
  local_user_view: {
    local_user: {
      show_nsfw: boolean;
      default_sort_type: string;
      default_listing_type: string;
    };
    person: Person;
  };
  follows: { community: Community }[];
  community_blocks: { community: Community }[];
  person_blocks: { target: Person }[];
}
export interface SiteResponse {
  site_view: {
    site: { name: string; description?: string; sidebar?: string; icon?: string };
    local_site: {
      enable_downvotes?: boolean;
      registration_mode: string;
      legal_information?: string;
    };
    counts: { users: number; posts: number; comments: number; communities: number; users_active_month: number };
  };
  admins: PersonView[];
  version: string;
  my_user?: MyUser;
}
export interface PostList {
  posts: PostView[];
  next_page?: string;
}
export interface PostDetail {
  post_view: PostView;
  community_view: CommunityView;
  moderators: ModeratorView[];
  cross_posts: PostView[];
}
export interface CommunityDetail {
  community_view: CommunityView;
  moderators: ModeratorView[];
}
export interface PersonDetail {
  person_view: PersonView;
  posts: PostView[];
  comments: CommentView[];
  moderates: ModeratorView[];
}
export interface SearchResult {
  posts: PostView[];
  comments: CommentView[];
  communities: CommunityView[];
  users: PersonView[];
}
export interface UnreadCount {
  replies: number;
  mentions: number;
  private_messages: number;
}

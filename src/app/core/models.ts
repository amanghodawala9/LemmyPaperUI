/** The subset of the Lemmy v3 API (0.19.x) that this client reads. */

export const SORTS = [
  ['Active', 'Active'],
  ['Hot', 'Hot'],
  ['Scaled', 'Scaled'],
  ['New', 'New'],
  ['Old', 'Old'],
  ['TopHour', 'Top this hour'],
  ['TopSixHour', 'Top in six hours'],
  ['TopTwelveHour', 'Top in twelve hours'],
  ['TopDay', 'Top today'],
  ['TopWeek', 'Top this week'],
  ['TopMonth', 'Top this month'],
  ['TopThreeMonths', 'Top in three months'],
  ['TopSixMonths', 'Top in six months'],
  ['TopNineMonths', 'Top in nine months'],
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

export type Subscribed = 'Subscribed' | 'NotSubscribed' | 'Pending';

export interface Person {
  id: number;
  name: string;
  display_name?: string;
  avatar?: string;
  banner?: string;
  bio?: string;
  matrix_user_id?: string;
  instance_id: number;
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
  instance_id: number;
  visibility?: 'Public' | 'LocalOnly';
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
  hidden?: boolean;
  creator_banned_from_community?: boolean;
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
  creator_banned_from_community?: boolean;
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
export interface LocalUser {
  email?: string;
  email_verified: boolean;
  show_nsfw: boolean;
  blur_nsfw: boolean;
  auto_expand: boolean;
  default_sort_type: string;
  default_listing_type: string;
  show_avatars: boolean;
  send_notifications_to_email: boolean;
  show_bot_accounts: boolean;
  show_read_posts: boolean;
  open_links_in_new_tab: boolean;
  infinite_scroll_enabled: boolean;
  post_listing_mode: string;
  enable_keyboard_navigation: boolean;
  enable_animated_images: boolean;
  collapse_bot_comments: boolean;
  totp_2fa_enabled: boolean;
  admin: boolean;
}
/** Which tallies the reader wants to see. Absent before Lemmy 0.19.4. */
export interface VoteDisplay {
  score: boolean;
  upvotes: boolean;
  downvotes: boolean;
  upvote_percentage: boolean;
}
export interface Instance {
  id: number;
  domain: string;
}
export interface MyUser {
  local_user_view: {
    local_user: LocalUser;
    local_user_vote_display_mode?: VoteDisplay;
    person: Person;
  };
  follows: { community: Community }[];
  moderates: ModeratorView[];
  community_blocks: { community: Community }[];
  instance_blocks: { instance: Instance }[];
  person_blocks: { target: Person }[];
  discussion_languages: number[];
}
/** What `user/save_user_settings` takes. Anything left out stays as it is; '' clears a text. */
export interface UserSettings
  extends Partial<Omit<LocalUser, 'email_verified' | 'totp_2fa_enabled' | 'admin'>> {
  avatar?: string;
  banner?: string;
  display_name?: string;
  bio?: string;
  matrix_user_id?: string;
  bot_account?: boolean;
  discussion_languages?: number[];
  show_scores?: boolean;
  show_upvotes?: boolean;
  show_downvotes?: boolean;
  show_upvote_percentage?: boolean;
}
export interface Language {
  id: number;
  code: string;
  name: string;
}
export interface LoginToken {
  published: string;
  ip?: string;
  user_agent?: string;
}
export interface UploadView {
  local_image: { pictrs_alias: string; pictrs_delete_token: string; published: string };
}
export interface LoginAnswer {
  jwt?: string;
  registration_created: boolean;
  verify_email_sent: boolean;
}
export interface Captcha {
  png: string;
  wav: string;
  uuid: string;
}
interface Report {
  id: number;
  reason: string;
  resolved: boolean;
  published: string;
}
export interface PostReportView {
  post_report: Report & { original_post_name: string; original_post_body?: string };
  post: Post;
  community: Community;
  creator: Person;
  post_creator: Person;
  resolver?: Person;
}
export interface CommentReportView {
  comment_report: Report & { original_comment_text: string };
  comment: Comment;
  post: Post;
  community: Community;
  creator: Person;
  comment_creator: Person;
  resolver?: Person;
}
export interface Resolved {
  comment?: CommentView;
  post?: PostView;
  community?: CommunityView;
  person?: PersonView;
}
export interface SiteResponse {
  site_view: {
    site: { name: string; description?: string; sidebar?: string; icon?: string };
    local_site: {
      enable_downvotes?: boolean;
      enable_nsfw?: boolean;
      community_creation_admin_only?: boolean;
      require_email_verification?: boolean;
      application_question?: string;
      captcha_enabled?: boolean;
      actor_name_max_length?: number;
      registration_mode: string;
      legal_information?: string;
    };
    counts: { users: number; posts: number; comments: number; communities: number; users_active_month: number };
  };
  admins: PersonView[];
  version: string;
  all_languages: Language[];
  discussion_languages: number[];
  taglines?: { content: string }[];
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
  discussion_languages?: number[];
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

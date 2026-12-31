export type Lang = 'ar' | 'fr';
export interface Mini { id: string; username: string; name: string; avatar: string; frame: string; level: number; staff: boolean; premium: boolean; verified?: boolean }
export interface Settings {
  dm?: 'everyone' | 'following' | 'none'; follow?: 'everyone' | 'none'; hide_online?: boolean; hide_read?: boolean;
  inbox?: boolean; inbox_filter?: boolean; suggest?: boolean; notif?: Record<string, boolean>; push?: Record<string, boolean>;
}
export interface Me extends Mini {
  bio: string; cover: string; accent: string; lang: Lang; role: 'user' | 'moderator' | 'admin'; interests: string[]; minor: boolean;
  settings: Settings; followers: number; following: number; posts: number; created_at: string; reputation: number; flags: Record<string, boolean>;
}
export interface Profile extends Mini {
  bio: string; cover: string; accent: string; interests: string[]; created_at: string; followers: number; following: number; posts: number;
  last_seen: string | null; suspended: boolean; inbox: boolean; is_me: boolean; followed: boolean; follows_me: boolean; blocked: boolean; can_follow: boolean; can_dm: boolean;
}
export interface Img { path: string; w: number; h: number }
export interface Poll { options: string[]; ends_at: string; closed: boolean; voted: number | null; total: number; counts: number[] | null }
export interface GroupRef { id: number; slug: string; name: string; name_fr: string | null; private?: boolean }
export type PostKind = 'post' | 'confession' | 'story' | 'question' | 'ask';
export interface Post {
  id: number; kind: PostKind; anon: boolean; author: Mini | null; mine: boolean; body: string; images: Img[]; tags: string[]; ask_body: string | null;
  group: GroupRef | null; question: { id: number; ar: string; fr: string } | null; poll: Poll | null; likes: number; comments: number; reposts: number;
  liked: boolean; reposted: boolean; saved: boolean; comment_policy: 'everyone' | 'followers' | 'none'; can_comment: boolean; pinned: boolean;
  expires_at: string | null; removed: boolean; can_moderate: boolean; created_at: string; edited_at: string | null; reposted_by?: Mini | null;
}
export interface Page { items: Post[]; next: Record<string, unknown> | null }
export interface Comment {
  id: number; post_id: number; parent_id: number | null; anon: boolean; gone: boolean; body: string; author: Mini | null; op: boolean; mine: boolean;
  likes: number; replies: number; helpful: boolean; liked: boolean; created_at: string; edited_at: string | null; post_body?: string; post_author?: string | null;
}
export type GroupRole = 'owner' | 'admin' | 'moderator' | 'member';
export interface Group extends GroupRef {
  description: string; description_fr: string | null; icon: string; hue: number; cover: string; category: string; private: boolean; official: boolean;
  members: number; posts: number; created_at: string; state: 'active' | 'pending' | 'banned' | null; role: GroupRole | null;
  rules?: string; rules_fr?: string | null; invite_code?: string | null; pending?: number; status?: string; owner?: string | null;
}
export interface Message {
  id: number; conv_id: string; sender: Mini | null; kind: 'text' | 'image' | 'voice'; body: string; media: { path: string; w?: number; h?: number; secs?: number } | null;
  deleted: boolean; created_at: string; edited: boolean; reply: { id: number; name: string | null; kind: string; body: string } | null; reactions: { emoji: string; user: string }[];
  pending?: 'sending' | 'failed'; key?: string; preview?: string;
}
export interface Conv {
  id: string; kind: 'dm' | 'group' | 'community'; title: string | null; title_fr: string | null; hue: number; icon: string | null; group_slug: string | null; state: 'active' | 'request';
  role: string; pinned: boolean; muted: boolean; archived: boolean; read_id: number; last_at: string; members: number; unread: number; last: Message | null;
  peer: (Mini & { last_seen: string | null; accepted: boolean; delivered_id: number; read_id: number; blocked: boolean }) | null; people?: (Mini & { role: string })[];
}
export interface Notif { id: number; type: string; actor: Mini | null; post_id: number | null; comment_id: number | null; data: Record<string, string>; read: boolean; created_at: string; group: GroupRef | null; excerpt: string | null }
export interface Badges { notifications: number; asks: number; messages: number; requests: number; reports: number }

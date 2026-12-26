export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'invisible';

export type ThemeMode = 'dark' | 'midnight' | 'ash' | 'light';

export type MessageDisplayMode = 'cozy' | 'compact';

export interface CustomStatus {
  emoji: string;
  text: string;
  expiresAt: number | null; // epoch ms or null for "Never"
}

export type ServerNotificationLevel = 'all' | 'mentions' | 'nothing';

export interface UserSettings {
  theme: ThemeMode;
  messageDisplay: MessageDisplayMode;
  fontSize: number; // 13 to 18 px base
  inputDevice: string;
  outputDevice: string;
  noiseSuppression: boolean;
  highBitrateAudio: boolean;
  screenShareQuality: '1080p60' | '1440p60' | '4k60';
  soundboardMuted: boolean;
}

export interface User {
  id: string;
  username: string; // lowercase unique handle
  displayName: string;
  discriminator: string; // 4-digit tag
  email: string;
  passwordHash: string;
  avatar: string; // data URL, asset path, or 'gen:<seed>:<color>'
  banner: string; // hex color, CSS gradient, or image URL/data URL
  bannerType: 'color' | 'gradient' | 'image';
  bio: string;
  customStatus: CustomStatus | null;
  presence: PresenceStatus;
  activity?: string;
  isBot?: boolean;
  createdAt: number;
  settings: UserSettings;
  privateNotes: Record<string, string>; // targetUserId -> note text
  serverNotifications?: Record<string, ServerNotificationLevel>; // serverId -> level
}

export type FriendshipStatus = 'pending' | 'accepted' | 'blocked';

export interface FriendRelationship {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: FriendshipStatus;
  createdAt: number;
}

export type RolePermission =
  | 'ADMINISTRATOR'
  | 'MANAGE_CHANNELS'
  | 'MANAGE_MESSAGES'
  | 'KICK_BAN'
  | 'MENTION_EVERYONE';

export interface Role {
  id: string;
  name: string;
  color: string;
  badge?: string;
  hoist: boolean; // display separately in member list
  position: number;
  permissions: RolePermission[];
}

export type ChannelType = 'text' | 'voice' | 'announcement' | 'forum';

export type ForumTag = 'Solved' | 'Help' | 'Showcase' | 'Meme';

export interface ChannelCategory {
  id: string;
  name: string;
  position: number;
}

export interface Channel {
  id: string;
  serverId: string;
  categoryId: string | null;
  name: string;
  type: ChannelType;
  topic: string;
  position: number;
}

export interface ServerMember {
  userId: string;
  serverId: string;
  roleIds: string[];
  joinedAt: number;
  nickname?: string;
}

export interface CustomEmoji {
  id: string;
  name: string; // e.g. 'vortex_hype'
  symbol: string; // unicode or SVG/image URL
  isCustomImage?: boolean;
}

export interface Server {
  id: string;
  name: string;
  icon: string;
  banner?: string;
  description: string;
  ownerId: string;
  inviteCode: string; // 6-character code (e.g. "482910")
  isPublic: boolean;
  discoverable?: boolean;
  template?: string;
  categories: ChannelCategory[];
  channels: Channel[];
  roles: Role[];
  members: ServerMember[];
  customEmojis: CustomEmoji[];
  bannedUserIds: string[];
  createdAt: number;
}

export interface DMThread {
  id: string;
  type: 'dm' | 'group';
  name?: string;
  icon?: string;
  participantIds: string[];
  ownerId?: string;
  createdAt: number;
  lastMessageAt: number;
}

export interface Attachment {
  id: string;
  name: string;
  type: 'image' | 'file' | 'gif' | 'audio' | 'video';
  url: string;
  size?: number;
  mimeType?: string;
}

export interface PollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface PollData {
  question: string;
  options: PollOption[];
}

export interface ServerInviteEmbed {
  inviteCode: string;
  serverId: string;
  serverName: string;
  serverIcon: string;
  memberCount: number;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface ForumPostMeta {
  title: string;
  tag: ForumTag;
  solved?: boolean;
}

export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  domain: string;
}

export interface Message {
  id: string;
  targetId: string; // channelId or dmThreadId
  targetType: 'channel' | 'dm';
  threadParentId?: string; // if inside a message thread or forum post
  authorId: string;
  content: string;
  createdAt: number;
  editedAt?: number;
  pinned?: boolean;
  replyToId?: string;
  attachments?: Attachment[];
  reactions: MessageReaction[];
  poll?: PollData;
  inviteEmbed?: ServerInviteEmbed;
  forumMeta?: ForumPostMeta;
  published?: boolean;
  linkPreview?: LinkPreview;
}

export interface VoiceSession {
  channelId: string;
  serverId: string;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  speaking: boolean;
}

export interface SimulatedVoicePeer {
  userId: string;
  channelId: string;
  serverId: string;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing?: boolean;
  speaking: boolean;
}

export type DMCallStatus = 'ringing' | 'active' | 'ended';

export interface DMCallParticipantState {
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
}

export interface DMCall {
  id: string;
  callSessionId: string;
  dmId: string;
  callerId: string;
  status: DMCallStatus;
  activeParticipantIds: string[];
  participantStates: Record<string, DMCallParticipantState>;
  offer?: string;
  answer?: string;
  callerCandidates?: string[];
  calleeCandidates?: string[];
  startedAt: number;
  answeredAt?: number;
}

export interface VoiceMeshSignal {
  id: string; // `${fromUid}__${toUid}`
  sessionId: string;
  fromUid: string;
  toUid: string;
  channelId?: string;
  offer?: string;
  answer?: string;
  candidates?: string[];
  updatedAt: number;
}

export interface VortexDatabase {
  version: number;
  users: User[];
  friendships: FriendRelationship[];
  servers: Server[];
  dmThreads: DMThread[];
  dmCalls?: DMCall[];
  messages: Message[];
  collapsedCategories: Record<string, string[]>; // userId -> categoryIds
  unreadTargets: Record<string, Record<string, number>>; // userId -> targetId -> count
  newDividerMessageId: Record<string, Record<string, string>>; // userId -> targetId -> messageId
}

export interface AuthSession {
  userId: string;
  rememberMe: boolean;
  createdAt: number;
}

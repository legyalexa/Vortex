import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  BarChart3,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  CornerUpLeft,
  Download,
  Edit3,
  FileText,
  Hash,
  Inbox,
  Link2,
  Megaphone,
  MessageSquarePlus,
  MessageSquareText,
  Paperclip,
  PhoneCall,
  Pin,
  Plus,
  Search,
  Send,
  SmilePlus,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  Attachment,
  Channel,
  DMCall,
  DMThread,
  ForumTag,
  Message,
  Server,
  ServerNotificationLevel,
  User,
} from '../types/vortex';
import { generateId } from '../services/vortexFirebase';
import { MarkdownRenderer } from '../utils/markdown';
import { Avatar } from './Avatar';
import { DMCallStageBanner } from './DMCallUI';
import {
  detectAttachmentType,
  formatFileSize,
  MediaAttachmentCard,
} from './MediaAttachment';
import { KlipyGifPicker } from './KlipyGifPicker';

interface ChatStageProps {
  mode: 'channel' | 'dm';
  currentUser: User;
  users: User[];
  server?: Server | null;
  channel?: Channel | null;
  dmThread?: DMThread | null;
  allServers: Server[];
  messages: Message[];
  allMessages: Message[];
  newDividerMessageId?: string | null;
  typingUserIds: string[];
  showMemberList: boolean;
  notificationLevel?: ServerNotificationLevel;
  onOpenServerNotifications?: () => void;
  onTypingChange?: (isTyping: boolean) => void;
  onToggleMemberList: () => void;
  onSendMessage: (params: {
    content: string;
    replyToId?: string;
    threadParentId?: string;
    attachments?: Attachment[];
    poll?: Message['poll'];
    forumMeta?: Message['forumMeta'];
  }) => void;
  onEditMessage: (messageId: string, newContent: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onTogglePin: (messageId: string) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onVotePoll: (messageId: string, optionId: string) => void;
  onJoinServerByInvite: (inviteCode: string) => void;
  onOpenProfile: (userId: string) => void;
  onSelectChannel: (channelId: string) => void;
  onOpenLightbox: (url: string, caption?: string, mediaType?: 'image' | 'video') => void;
  onClearChannelLocal?: () => void;
  onToggleForumSolved?: (messageId: string) => void;
  activeDMCall?: DMCall | null;
  isInActiveDMCall?: boolean;
  dmCallMuted?: boolean;
  dmCallDeafened?: boolean;
  dmCallHasMic?: boolean;
  dmCallMicError?: string | null;
  onRetryDMCallMic?: () => void;
  onStartDMCall?: () => void;
  onAcceptOrJoinDMCall?: (call: DMCall) => void;
  onDeclineOrLeaveDMCall?: (call: DMCall) => void;
  onToggleDMCallMute?: () => void;
  onToggleDMCallDeafen?: () => void;
}

const EMOJI_CATEGORIES = [
  { name: 'Popular', emojis: ['👍', '❤️', '😂', '🔥', '🚀', '✨', '🎉', '👀', '💯', '🙌', '🎧', '⚡'] },
  { name: 'Faces', emojis: ['😄', '😅', '😎', '🤔', '🥳', '🤯', '😴', '🫡', '🥹', '🤝', '👏', '💀'] },
  { name: 'Objects', emojis: ['💻', '🎮', '🎛️', '📣', '🥁', '🏆', '📌', '🛡️', '🔒', '🎯', '☕', '🌙'] },
];

const SLASH_COMMANDS = [
  { cmd: '/poll', syntax: '/poll Question | Option 1 | Option 2', desc: 'Create an interactive voting poll' },
  { cmd: '/shrug', syntax: '/shrug', desc: 'Appends ¯\\_(ツ)_/¯ to your message' },
  { cmd: '/tableflip', syntax: '/tableflip', desc: 'Appends (╯°□°)╯︵ ┻━┻' },
  { cmd: '/roll', syntax: '/roll [max]', desc: 'Rolls a random number (default 100)' },
  { cmd: '/gif', syntax: '/gif [query]', desc: 'Searches and sends a GIF from KLIPY' },
  { cmd: '/clear', syntax: '/clear', desc: 'Clears your local chat view or purges if admin' },
];

export const ChatStage: React.FC<ChatStageProps> = ({
  mode,
  currentUser,
  users,
  server,
  channel,
  dmThread,
  allServers,
  messages,
  allMessages,
  newDividerMessageId,
  typingUserIds,
  showMemberList,
  notificationLevel,
  onOpenServerNotifications,
  onTypingChange,
  onToggleMemberList,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onTogglePin,
  onToggleReaction,
  onVotePoll,
  onJoinServerByInvite,
  onOpenProfile,
  onSelectChannel,
  onOpenLightbox,
  onClearChannelLocal,
  onToggleForumSolved,
  activeDMCall,
  isInActiveDMCall,
  dmCallMuted,
  dmCallDeafened,
  dmCallHasMic,
  dmCallMicError,
  onRetryDMCallMic,
  onStartDMCall,
  onAcceptOrJoinDMCall,
  onDeclineOrLeaveDMCall,
  onToggleDMCallMute,
  onToggleDMCallDeafen,
}) => {
  const [composerText, setComposerText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Pickers & Drawers
  const [emojiPickerOpenFor, setEmojiPickerOpenFor] = useState<'composer' | string | null>(null);
  const [emojiSearch, setEmojiSearch] = useState('');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(['👍', '🔥', '🚀', '❤️']);
  const [gifPickerOpen, setGifPickerOpen] = useState(false);
  const [gifSearch, setGifSearch] = useState('');
  const [pollCreatorOpen, setPollCreatorOpen] = useState(false);
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState(['', '']);

  const [rightDrawer, setRightDrawer] = useState<'none' | 'pins' | 'threads' | 'inbox' | 'search'>('none');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [threadComposer, setThreadComposer] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Forum state
  const [forumTagFilter, setForumTagFilter] = useState<'All' | ForumTag>('All');
  const [newPostOpen, setNewPostOpen] = useState(false);
  const [newPostTitle, setNewPostTitle] = useState('');
  const [newPostTag, setNewPostTag] = useState<ForumTag>('Showcase');
  const [newPostBody, setNewPostBody] = useState('');

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const isForum = mode === 'channel' && channel?.type === 'forum';
  const topLevelMessages = useMemo(
    () => messages.filter((m) => !m.threadParentId).sort((a, b) => a.createdAt - b.createdAt),
    [messages]
  );

  // Scroll to bottom when switching channels or receiving new messages
  useEffect(() => {
    setActiveThreadId(null);
    setReplyTo(null);
    setEditingMsgId(null);
    setConfirmDeleteId(null);
    setTimeout(() => feedEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  }, [channel?.id, dmThread?.id]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [topLevelMessages.length]);

  // Autocomplete triggers (@mention, #channel, :emoji, /slash)
  const autocomplete = useMemo(() => {
    const trimmed = composerText;
    if (trimmed.startsWith('/')) {
      const cmdPart = trimmed.split(' ')[0].toLowerCase();
      if (!trimmed.includes(' ')) {
        const matches = SLASH_COMMANDS.filter((c) => c.cmd.startsWith(cmdPart));
        if (matches.length > 0) return { type: 'slash' as const, items: matches };
      }
    }
    const lastWord = trimmed.split(/\s/).pop() || '';
    if (lastWord.startsWith('@') && lastWord.length >= 1) {
      const q = lastWord.slice(1).toLowerCase();
      const memberUsers = server
        ? users.filter((u) => server.members.some((m) => m.userId === u.id))
        : dmThread
        ? users.filter((u) => dmThread.participantIds.includes(u.id))
        : [];
      const matchedUsers = memberUsers.filter(
        (u) => u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)
      );
      return { type: 'mention' as const, items: matchedUsers, showEveryone: 'everyone'.startsWith(q) };
    }
    if (lastWord.startsWith('#') && server) {
      const q = lastWord.slice(1).toLowerCase();
      const matched = server.channels.filter((c) => c.name.toLowerCase().includes(q));
      if (matched.length > 0) return { type: 'channel' as const, items: matched };
    }
    if (lastWord.startsWith(':') && lastWord.length >= 2 && !lastWord.endsWith(':')) {
      const q = lastWord.slice(1).toLowerCase();
      const custom = (server?.customEmojis || []).map((e) => ({ name: e.name, symbol: e.symbol }));
      const builtin = [
        { name: 'fire', symbol: '🔥' },
        { name: 'heart', symbol: '❤️' },
        { name: 'thumbsup', symbol: '👍' },
        { name: 'rocket', symbol: '🚀' },
        { name: 'sparkles', symbol: '✨' },
        { name: 'laughing', symbol: '😂' },
        { name: 'party', symbol: '🎉' },
        { name: 'eyes', symbol: '👀' },
      ];
      const matched = [...custom, ...builtin].filter((e) => e.name.includes(q));
      if (matched.length > 0) return { type: 'emoji' as const, items: matched };
    }
    return null;
  }, [composerText, server, users, dmThread]);

  const applyAutocomplete = (replacement: string) => {
    if (replacement.startsWith('/')) {
      if (replacement === '/poll') {
        setComposerText('/poll Question | Option A | Option B');
      } else {
        setComposerText(`${replacement} `);
      }
    } else {
      const words = composerText.split(/(\s+)/);
      words[words.length - 1] = `${replacement} `;
      setComposerText(words.join(''));
    }
    inputRef.current?.focus();
  };

  const handleFileDropOrSelect = (files: FileList | null) => {
    if (!files) return;
    const INLINE_LIMIT_BYTES = 550 * 1024; // Keep inline Firestore attachments safely under 1 MB doc cap
    Array.from(files).forEach((file) => {
      const attType = detectAttachmentType(file);
      if (file.size <= INLINE_LIMIT_BYTES) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result !== 'string') return;
          setPendingAttachments((prev) => [
            ...prev,
            {
              id: generateId('att'),
              name: file.name,
              type: attType,
              url: reader.result as string,
              size: file.size,
              mimeType: file.type,
            },
          ]);
        };
        reader.readAsDataURL(file);
        return;
      }

      // Larger files (e.g. full MP3 tracks or MP4 videos): upload via server media endpoint,
      // falling back to local blob URL preview when offline or inside standalone desktop app.
      const attId = generateId('att');
      const previewUrl = URL.createObjectURL(file);
      setPendingAttachments((prev) => [
        ...prev,
        {
          id: attId,
          name: file.name,
          type: attType,
          url: previewUrl,
          size: file.size,
          mimeType: file.type,
        },
      ]);

      void fetch(`/api/media/upload?name=${encodeURIComponent(file.name)}`, {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': file.name,
        },
        body: file,
      })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as { url?: string; mimeType?: string };
          if (!data?.url) return;
          setPendingAttachments((prev) =>
            prev.map((item) =>
              item.id === attId
                ? { ...item, url: data.url as string, mimeType: data.mimeType || item.mimeType }
                : item
            )
          );
        })
        .catch(() => {
          // Keep local previewUrl when running without server backend
        });
    });
  };

  const handleSubmitComposer = () => {
    const raw = composerText.trim();
    if (!raw && pendingAttachments.length === 0) return;

    // Slash command handlers
    if (raw.startsWith('/shrug')) {
      const rest = raw.replace('/shrug', '').trim();
      onSendMessage({ content: `${rest ? `${rest} ` : ''}¯\\_(ツ)_/¯`, replyToId: replyTo?.id });
      setComposerText('');
      setReplyTo(null);
      return;
    }
    if (raw.startsWith('/tableflip')) {
      const rest = raw.replace('/tableflip', '').trim();
      onSendMessage({ content: `${rest ? `${rest} ` : ''}(╯°□°)╯︵ ┻━┻`, replyToId: replyTo?.id });
      setComposerText('');
      setReplyTo(null);
      return;
    }
    if (raw.startsWith('/roll')) {
      const arg = parseInt(raw.replace('/roll', '').trim(), 10);
      const max = Number.isFinite(arg) && arg > 1 ? arg : 100;
      const rolled = Math.floor(Math.random() * max) + 1;
      onSendMessage({
        content: `🎲 **${currentUser.displayName}** rolled **${rolled}** (1–${max})`,
        replyToId: replyTo?.id,
      });
      setComposerText('');
      setReplyTo(null);
      return;
    }
    if (raw.startsWith('/clear')) {
      onClearChannelLocal?.();
      setComposerText('');
      return;
    }
    if (raw.startsWith('/gif')) {
      const q = raw.replace('/gif', '').trim();
      setComposerText('');
      if (!q) {
        setGifSearch('');
        setGifPickerOpen(true);
        return;
      }
      const params = new URLSearchParams({
        q,
        page: '1',
        per_page: '1',
        customer_id: currentUser.id,
      });
      void fetch(`/api/klipy/gifs?${params.toString()}`)
        .then(async (res) => {
          if (!res.ok) return null;
          const data = (await res.json()) as {
            items?: Array<{ title?: string; url?: string; slug?: string; size?: number }>;
          };
          return data?.items?.[0] || null;
        })
        .then((match) => {
          if (match?.url) {
            onSendMessage({
              content: '',
              attachments: [
                {
                  id: generateId('gif'),
                  name: match.title || q,
                  type: 'gif',
                  url: match.url,
                  size: match.size,
                },
              ],
            });
            if (match.slug) {
              void fetch(`/api/klipy/share/${encodeURIComponent(match.slug)}`, {
                method: 'POST',
              }).catch(() => {});
            }
          } else {
            setGifSearch(q);
            setGifPickerOpen(true);
          }
        })
        .catch(() => {
          setGifSearch(q);
          setGifPickerOpen(true);
        });
      return;
    }
    if (raw.startsWith('/poll')) {
      const payload = raw.replace(/^\/poll\s*/i, '');
      const segments = payload.split('|').map((s) => s.trim()).filter(Boolean);
      if (segments.length >= 3) {
        onSendMessage({
          content: '',
          poll: {
            question: segments[0],
            options: segments.slice(1).map((opt, idx) => ({
              id: `opt_${Date.now()}_${idx}`,
              text: opt,
              voterIds: [],
            })),
          },
        });
        setComposerText('');
        return;
      }
    }

    onSendMessage({
      content: raw,
      replyToId: replyTo?.id,
      attachments: pendingAttachments.length > 0 ? pendingAttachments : undefined,
    });
    setComposerText('');
    setPendingAttachments([]);
    setReplyTo(null);
  };

  const jumpToMessage = (messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(messageId);
      setTimeout(() => setHighlightedMsgId(null), 1600);
    }
  };

  // Search filter parsing: from:user, has:image, is:pinned
  const searchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    const tokens = q.split(/\s+/);
    let fromFilter: string | null = null;
    let hasImage = false;
    let isPinned = false;
    const textTerms: string[] = [];

    tokens.forEach((tok) => {
      if (tok.toLowerCase().startsWith('from:')) fromFilter = tok.slice(5).toLowerCase();
      else if (tok.toLowerCase() === 'has:image') hasImage = true;
      else if (tok.toLowerCase() === 'is:pinned') isPinned = true;
      else textTerms.push(tok.toLowerCase());
    });

    const pool = server
      ? allMessages.filter((m) => server.channels.some((c) => c.id === m.targetId))
      : messages;

    return pool.filter((m) => {
      const author = users.find((u) => u.id === m.authorId);
      if (
        fromFilter &&
        !author?.username.toLowerCase().includes(fromFilter) &&
        !author?.displayName.toLowerCase().includes(fromFilter)
      ) {
        return false;
      }
      if (hasImage && !m.attachments?.some((a) => a.type === 'image' || a.type === 'gif')) {
        return false;
      }
      if (isPinned && !m.pinned) return false;
      if (textTerms.length > 0) {
        const hay = `${m.content} ${m.forumMeta?.title || ''}`.toLowerCase();
        if (!textTerms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [searchQuery, server, allMessages, messages, users]);

  // Mentions Inbox across all messages
  const inboxMessages = useMemo(() => {
    const handle = `@${currentUser.username.toLowerCase()}`;
    return allMessages
      .filter(
        (m) =>
          m.authorId !== currentUser.id &&
          (m.content.toLowerCase().includes(handle) || m.content.toLowerCase().includes('@everyone'))
      )
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20);
  }, [allMessages, currentUser]);

  const pinnedMessages = topLevelMessages.filter((m) => m.pinned);
  const threadsInView = useMemo(() => {
    const parentIds = new Set(messages.filter((m) => m.threadParentId).map((m) => m.threadParentId!));
    return topLevelMessages.filter((m) => parentIds.has(m.id));
  }, [messages, topLevelMessages]);

  const activeThreadParent = activeThreadId ? messages.find((m) => m.id === activeThreadId) || null : null;
  const activeThreadReplies = activeThreadId
    ? messages.filter((m) => m.threadParentId === activeThreadId).sort((a, b) => a.createdAt - b.createdAt)
    : [];

  // Header metadata
  const dmOtherId = dmThread?.participantIds.find((id) => id !== currentUser.id);
  const dmOtherUser = dmOtherId ? users.find((u) => u.id === dmOtherId) : null;
  const headerTitle =
    mode === 'channel'
      ? channel?.name || 'channel'
      : dmThread?.type === 'group'
      ? dmThread.name || 'Group DM'
      : dmOtherUser?.displayName || 'Direct Message';

  const getAuthorRoleColor = (authorId: string): string | undefined => {
    if (!server) return undefined;
    const member = server.members.find((m) => m.userId === authorId);
    if (!member) return undefined;
    const topRole = server.roles
      .filter((r) => member.roleIds.includes(r.id))
      .sort((a, b) => b.position - a.position)[0];
    return topRole && topRole.color !== '#949BA4' ? topRole.color : undefined;
  };

  const canManageMessages = useMemo(() => {
    if (mode === 'dm') return true;
    if (!server) return false;
    if (server.ownerId === currentUser.id) return true;
    const m = server.members.find((x) => x.userId === currentUser.id);
    const roles = server.roles.filter((r) => m?.roleIds.includes(r.id));
    return roles.some((r) => r.permissions.includes('ADMINISTRATOR') || r.permissions.includes('MANAGE_MESSAGES'));
  }, [mode, server, currentUser.id]);

  const formatDateDivider = (ts: number) =>
    new Date(ts).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  const renderMessageItem = (msg: Message, prevMsg?: Message) => {
    const author = users.find((u) => u.id === msg.authorId);
    const isGrouped =
      prevMsg &&
      prevMsg.authorId === msg.authorId &&
      !msg.replyToId &&
      msg.createdAt - prevMsg.createdAt < 5 * 60 * 1000 &&
      new Date(prevMsg.createdAt).toDateString() === new Date(msg.createdAt).toDateString() &&
      msg.id !== newDividerMessageId;

    const isMentioned =
      msg.content.toLowerCase().includes(`@${currentUser.username.toLowerCase()}`) ||
      msg.content.toLowerCase().includes('@everyone');

    const replyTarget = msg.replyToId ? messages.find((m) => m.id === msg.replyToId) : null;
    const replyAuthor = replyTarget ? users.find((u) => u.id === replyTarget.authorId) : null;
    const threadReplyCount = messages.filter((m) => m.threadParentId === msg.id).length;
    const isCompact = currentUser.settings.messageDisplay === 'compact';

    return (
      <div
        key={msg.id}
        id={`msg-${msg.id}`}
        style={{
          backgroundColor: isMentioned ? 'var(--vx-mention-bg)' : undefined,
          borderLeft: isMentioned ? '2px solid var(--vx-mention-border)' : undefined,
        }}
        className={`group relative px-4 py-1 hover:bg-[var(--vx-hover)] transition-colors ${
          !isGrouped ? 'mt-3 pt-1.5' : ''
        } ${highlightedMsgId === msg.id ? 'animate-vx-flash' : ''}`}
      >
        {/* Reply Header */}
        {replyTarget && (
          <button
            type="button"
            onClick={() => jumpToMessage(replyTarget.id)}
            className="flex items-center gap-2 pl-9 mb-1 text-xs text-[var(--vx-text-muted)] hover:text-[var(--vx-text-primary)] cursor-pointer max-w-full"
          >
            <CornerUpLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="font-semibold shrink-0">{replyAuthor?.displayName || 'Unknown'}</span>
            <span className="truncate opacity-80">{replyTarget.content || 'Attachment'}</span>
          </button>
        )}

        {/* Hover Toolbar */}
        <div className="hidden group-hover:flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-[var(--vx-elevated)] border border-[var(--vx-border)] shadow-lg absolute -top-3.5 right-4 z-20">
          {['👍', '❤️', '😂'].map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => onToggleReaction(msg.id, em)}
              className="w-7 h-7 rounded hover:bg-[var(--vx-hover)] text-sm flex items-center justify-center cursor-pointer"
              title={`React with ${em}`}
            >
              {em}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setEmojiPickerOpenFor(emojiPickerOpenFor === msg.id ? null : msg.id)}
            title="Add Reaction"
            className="w-7 h-7 rounded hover:bg-[var(--vx-hover)] text-[var(--vx-text-secondary)] flex items-center justify-center cursor-pointer"
          >
            <SmilePlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setReplyTo(msg);
              inputRef.current?.focus();
            }}
            title="Reply"
            className="w-7 h-7 rounded hover:bg-[var(--vx-hover)] text-[var(--vx-text-secondary)] flex items-center justify-center cursor-pointer"
          >
            <CornerUpLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveThreadId(msg.id)}
            title="Create / Open Thread"
            className="w-7 h-7 rounded hover:bg-[var(--vx-hover)] text-[var(--vx-text-secondary)] flex items-center justify-center cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
          {canManageMessages && (
            <button
              type="button"
              onClick={() => onTogglePin(msg.id)}
              title={msg.pinned ? 'Unpin Message' : 'Pin Message'}
              className={`w-7 h-7 rounded hover:bg-[var(--vx-hover)] flex items-center justify-center cursor-pointer ${
                msg.pinned ? 'text-[var(--vx-yellow)]' : 'text-[var(--vx-text-secondary)]'
              }`}
            >
              <Pin className="w-4 h-4" />
            </button>
          )}
          {msg.authorId === currentUser.id && (
            <button
              type="button"
              onClick={() => {
                setEditingMsgId(msg.id);
                setEditingText(msg.content);
              }}
              title="Edit Message"
              className="w-7 h-7 rounded hover:bg-[var(--vx-hover)] text-[var(--vx-text-secondary)] flex items-center justify-center cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}
          {(msg.authorId === currentUser.id || canManageMessages) && (
            <button
              type="button"
              onClick={(e) => {
                if (e.shiftKey || confirmDeleteId === msg.id) {
                  onDeleteMessage(msg.id);
                  setConfirmDeleteId(null);
                } else {
                  setConfirmDeleteId(msg.id);
                }
              }}
              title="Delete (Shift+Click for instant)"
              className={`w-7 h-7 rounded hover:bg-[#f23f43]/15 flex items-center justify-center cursor-pointer ${
                confirmDeleteId === msg.id ? 'bg-[#f23f43] text-white' : 'text-[#f23f43]'
              }`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Quick Inline Reaction Picker Popover */}
        {emojiPickerOpenFor === msg.id && (
          <div className="absolute right-4 top-6 z-30 p-2 rounded-xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] shadow-2xl flex flex-wrap gap-1 w-56 animate-vx-pop">
            {EMOJI_CATEGORIES.flatMap((c) => c.emojis).map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  onToggleReaction(msg.id, em);
                  setEmojiPickerOpenFor(null);
                }}
                className="w-8 h-8 rounded hover:bg-[var(--vx-hover)] text-lg flex items-center justify-center cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-start gap-3.5">
          {!isCompact ? (
            !isGrouped ? (
              <button
                type="button"
                onClick={() => author && onOpenProfile(author.id)}
                className="mt-0.5 cursor-pointer shrink-0"
              >
                <Avatar src={author?.avatar || ''} name={author?.displayName || 'User'} size="md" />
              </button>
            ) : (
              <div className="w-10 shrink-0 text-[10px] font-mono tabular-nums text-[var(--vx-text-muted)] opacity-0 group-hover:opacity-100 text-right pr-1 pt-1 select-none">
                {formatTime(msg.createdAt)}
              </div>
            )
          ) : (
            <span className="w-14 shrink-0 text-[11px] font-mono tabular-nums text-[var(--vx-text-muted)] pt-0.5">
              {formatTime(msg.createdAt)}
            </span>
          )}

          <div className="flex-1 min-w-0">
            {(!isGrouped || isCompact) && (
              <div className="flex items-baseline gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => author && onOpenProfile(author.id)}
                  style={{ color: getAuthorRoleColor(msg.authorId) }}
                  className="font-semibold text-sm hover:underline cursor-pointer"
                >
                  {author?.displayName || 'Unknown User'}
                </button>
                {author?.isBot && (
                  <span className="px-1.5 py-0.2 rounded bg-[#5865f2] text-white text-[10px] font-semibold uppercase">
                    Guide
                  </span>
                )}
                {msg.published && (
                  <span className="px-1.5 py-0.2 rounded bg-[var(--vx-green)]/20 text-[var(--vx-green)] text-[10px] font-semibold uppercase flex items-center gap-1">
                    <Megaphone className="w-2.5 h-2.5" /> Published
                  </span>
                )}
                {!isCompact && (
                  <span className="text-[11px] font-mono tabular-nums text-[var(--vx-text-muted)]">
                    {formatTime(msg.createdAt)}
                  </span>
                )}
                {msg.pinned && (
                  <span className="text-[11px] text-[var(--vx-yellow)] flex items-center gap-0.5">
                    <Pin className="w-3 h-3" /> Pinned
                  </span>
                )}
              </div>
            )}

            {/* Content or Inline Edit Box */}
            {editingMsgId === msg.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (editingText.trim()) {
                    onEditMessage(msg.id, editingText.trim());
                  }
                  setEditingMsgId(null);
                }}
                className="mt-1 space-y-1.5"
              >
                <input
                  type="text"
                  autoFocus
                  value={editingText}
                  onChange={(e) => setEditingText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setEditingMsgId(null);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-accent)] text-sm focus:outline-none"
                />
                <div className="text-[11px] text-[var(--vx-text-muted)]">
                  Escape to{' '}
                  <button type="button" onClick={() => setEditingMsgId(null)} className="text-[#00a8fc] hover:underline cursor-pointer">
                    cancel
                  </button>{' '}
                  · Enter to save
                </div>
              </form>
            ) : (
              msg.content && (
                <div className="mt-0.5">
                  <MarkdownRenderer
                    content={msg.content}
                    users={users}
                    channels={server?.channels}
                    roles={server?.roles}
                    customEmojis={server?.customEmojis}
                    onMentionUserClick={(uid) => onOpenProfile(uid)}
                    onChannelClick={(cid) => onSelectChannel(cid)}
                  />
                  {msg.editedAt && (
                    <span className="text-[10px] text-[var(--vx-text-muted)] ml-1">(edited)</span>
                  )}
                </div>
              )
            )}

            {/* Attachments */}
            {msg.attachments && msg.attachments.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2.5">
                {msg.attachments.map((att) => (
                  <MediaAttachmentCard
                    key={att.id}
                    att={att}
                    onOpenLightbox={onOpenLightbox}
                  />
                ))}
              </div>
            )}

            {/* Interactive Poll Embed */}
            {msg.poll && (
              <div className="mt-2 p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] max-w-md space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--vx-accent)]">
                  <BarChart3 className="w-4 h-4" />
                  <span>Live Poll</span>
                </div>
                <div className="font-display font-bold text-sm">{msg.poll.question}</div>
                <div className="space-y-2">
                  {(() => {
                    const totalVotes = msg.poll.options.reduce((sum, o) => sum + o.voterIds.length, 0);
                    return msg.poll.options.map((opt) => {
                      const voted = opt.voterIds.includes(currentUser.id);
                      const pct = totalVotes > 0 ? Math.round((opt.voterIds.length / totalVotes) * 100) : 0;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onVotePoll(msg.id, opt.id)}
                          className={`w-full relative overflow-hidden rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                            voted
                              ? 'border-[var(--vx-accent)] bg-[var(--vx-accent)]/10'
                              : 'border-[var(--vx-border)] bg-[var(--vx-main)] hover:bg-[var(--vx-hover)]'
                          }`}
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-[var(--vx-accent)]/20 transition-all duration-300 pointer-events-none"
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative z-10 flex items-center justify-between text-xs font-medium">
                            <span className="flex items-center gap-2">
                              {voted && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--vx-accent)] shrink-0" />}
                              <span>{opt.text}</span>
                            </span>
                            <span className="font-mono tabular-nums text-[var(--vx-text-secondary)]">
                              {pct}% ({opt.voterIds.length})
                            </span>
                          </div>
                        </button>
                      );
                    });
                  })()}
                </div>
              </div>
            )}

            {/* Interactive Server Invite Embed */}
            {msg.inviteEmbed && (
              <div className="mt-2 p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] max-w-sm space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)]">
                  You’ve been invited to join a server
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[var(--vx-elevated)] overflow-hidden flex items-center justify-center shrink-0">
                      {msg.inviteEmbed.serverIcon ? (
                        <img src={msg.inviteEmbed.serverIcon} alt={msg.inviteEmbed.serverName} className="w-full h-full object-cover" />
                      ) : (
                        <span className="font-display font-bold text-sm">
                          {msg.inviteEmbed.serverName.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm truncate">{msg.inviteEmbed.serverName}</div>
                      <div className="text-xs text-[var(--vx-text-muted)] font-mono">
                        Code: {msg.inviteEmbed.inviteCode} · {msg.inviteEmbed.memberCount} members
                      </div>
                    </div>
                  </div>
                  {(() => {
                    const liveServer = allServers.find((s) => s.id === msg.inviteEmbed?.serverId);
                    const alreadyJoined = liveServer?.members.some((m) => m.userId === currentUser.id);
                    return (
                      <button
                        type="button"
                        onClick={() => onJoinServerByInvite(msg.inviteEmbed!.inviteCode)}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                          alreadyJoined
                            ? 'bg-[var(--vx-input)] text-[var(--vx-text-secondary)]'
                            : 'bg-[var(--vx-green)] hover:opacity-90 text-white'
                        }`}
                      >
                        {alreadyJoined ? 'Joined' : 'Join Server'}
                      </button>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Automatic Link Preview Card */}
            {msg.linkPreview && (
              <a
                href={msg.linkPreview.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 block p-3 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] max-w-md hover:bg-[var(--vx-hover)] transition-colors"
              >
                <div className="text-[11px] text-[var(--vx-text-muted)] flex items-center gap-1.5">
                  <Link2 className="w-3 h-3" />
                  <span>{msg.linkPreview.domain}</span>
                </div>
                <div className="text-sm font-semibold text-[#00a8fc] mt-0.5 truncate">{msg.linkPreview.title}</div>
                <div className="text-xs text-[var(--vx-text-secondary)] line-clamp-2 mt-0.5">{msg.linkPreview.description}</div>
              </a>
            )}

            {/* Reactions */}
            {msg.reactions.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {msg.reactions.map((rx) => {
                  const reacted = rx.userIds.includes(currentUser.id);
                  return (
                    <button
                      key={rx.emoji}
                      type="button"
                      onClick={() => onToggleReaction(msg.id, rx.emoji)}
                      className={`px-2 py-0.5 rounded-md text-xs flex items-center gap-1.5 border transition-colors cursor-pointer ${
                        reacted
                          ? 'bg-[var(--vx-accent)]/20 border-[var(--vx-accent)] text-[var(--vx-text-primary)]'
                          : 'bg-[var(--vx-surface)] border-[var(--vx-border)] text-[var(--vx-text-secondary)] hover:border-[var(--vx-text-muted)]'
                      }`}
                    >
                      <span>{rx.emoji}</span>
                      <span className="font-mono text-[11px] tabular-nums">{rx.userIds.length}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Thread Link Chip */}
            {threadReplyCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveThreadId(msg.id)}
                className="mt-1.5 px-2.5 py-1 rounded-lg bg-[var(--vx-surface)] hover:bg-[var(--vx-active)] border border-[var(--vx-border)] text-xs text-[var(--vx-accent)] font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {threadReplyCount} {threadReplyCount === 1 ? 'Reply' : 'Replies'} · View Thread
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 bg-[var(--vx-main)] text-[var(--vx-text-primary)] relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFileDropOrSelect(e.dataTransfer.files);
      }}
    >
      {/* Drag & Drop Overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-40 bg-[var(--vx-accent)]/20 backdrop-blur-xs border-2 border-dashed border-[var(--vx-accent)] flex items-center justify-center pointer-events-none">
          <div className="px-6 py-4 rounded-2xl bg-[var(--vx-elevated)] shadow-2xl font-display font-bold text-lg">
            Drop files or images to upload to #{headerTitle}
          </div>
        </div>
      )}

      {/* Channel / DM Top Header */}
      <header className="h-12 px-4 border-b border-[var(--vx-border)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {mode === 'channel' ? (
            channel?.type === 'announcement' ? (
              <Megaphone className="w-4 h-4 text-[var(--vx-text-muted)] shrink-0" />
            ) : channel?.type === 'forum' ? (
              <MessageSquareText className="w-4 h-4 text-[var(--vx-text-muted)] shrink-0" />
            ) : (
              <Hash className="w-4 h-4 text-[var(--vx-text-muted)] shrink-0" />
            )
          ) : (
            <Avatar
              src={dmThread?.icon || dmOtherUser?.avatar || ''}
              name={headerTitle}
              size="xs"
              status={dmThread?.type === 'dm' ? dmOtherUser?.presence : undefined}
              showStatus={dmThread?.type === 'dm'}
            />
          )}
          <h2 className="font-display font-bold text-sm truncate">{headerTitle}</h2>
          {mode === 'channel' && channel?.type === 'announcement' && (
            <span className="px-2 py-0.5 rounded bg-[var(--vx-green)]/15 text-[var(--vx-green)] text-[11px] font-semibold whitespace-nowrap shrink-0">
              Publish Enabled
            </span>
          )}
          {mode === 'channel' && channel?.topic && (
            <span className="hidden md:inline text-xs text-[var(--vx-text-muted)] truncate border-l border-[var(--vx-border)] pl-2.5">
              {channel.topic}
            </span>
          )}
        </div>

        {/* Header Action Toolbar */}
        <div className="flex items-center gap-1.5 shrink-0">
          {mode === 'dm' && dmThread && onStartDMCall && (
            <button
              type="button"
              onClick={onStartDMCall}
              title={
                activeDMCall && activeDMCall.status !== 'ended'
                  ? 'Voice Call Active'
                  : 'Start Voice Call'
              }
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                activeDMCall && activeDMCall.status !== 'ended'
                  ? 'bg-[#23a559]/20 text-[#23a559]'
                  : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)] hover:text-[#23a559]'
              }`}
            >
              <PhoneCall className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setRightDrawer(rightDrawer === 'threads' ? 'none' : 'threads')}
            title="Active Threads"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              rightDrawer === 'threads' ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]' : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)]'
            }`}
          >
            <MessageSquareText className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setRightDrawer(rightDrawer === 'pins' ? 'none' : 'pins')}
            title="Pinned Messages"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer relative ${
              rightDrawer === 'pins' ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]' : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)]'
            }`}
          >
            <Pin className="w-4 h-4" />
            {pinnedMessages.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--vx-yellow)]" />
            )}
          </button>

          {mode === 'channel' && onOpenServerNotifications && (
            <button
              type="button"
              onClick={onOpenServerNotifications}
              title={`Server Notifications: ${
                notificationLevel === 'nothing'
                  ? 'Nothing'
                  : notificationLevel === 'mentions'
                  ? 'Only @mentions'
                  : 'All Messages'
              }`}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                notificationLevel === 'nothing'
                  ? 'text-[#f23f43] hover:bg-[#f23f43]/15'
                  : notificationLevel === 'mentions'
                  ? 'text-[#f0b232] hover:bg-[#f0b232]/15'
                  : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)]'
              }`}
            >
              {notificationLevel === 'nothing' ? (
                <BellOff className="w-4 h-4" />
              ) : notificationLevel === 'mentions' ? (
                <AtSign className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
            </button>
          )}

          {mode === 'channel' && (
            <button
              type="button"
              onClick={onToggleMemberList}
              title="Toggle Member List"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer hidden lg:flex ${
                showMemberList ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]' : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)]'
              }`}
            >
              <Users className="w-4 h-4" />
            </button>
          )}

          <div className="relative hidden sm:block">
            <Search className="w-3.5 h-3.5 text-[var(--vx-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (e.target.value.trim()) setRightDrawer('search');
                else if (rightDrawer === 'search') setRightDrawer('none');
              }}
              placeholder="Search (from: has:image)"
              className="w-40 lg:w-48 pl-8 pr-2.5 py-1 rounded-md bg-[var(--vx-rail)] border border-[var(--vx-border)] text-xs focus:outline-none focus:w-56 transition-all"
            />
          </div>

          <button
            type="button"
            onClick={() => setRightDrawer(rightDrawer === 'inbox' ? 'none' : 'inbox')}
            title="Mentions Inbox"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer relative ${
              rightDrawer === 'inbox' ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]' : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)]'
            }`}
          >
            <Inbox className="w-4 h-4" />
          </button>
        </div>
      </header>

      {mode === 'dm' &&
        dmThread &&
        activeDMCall &&
        activeDMCall.status !== 'ended' &&
        onAcceptOrJoinDMCall &&
        onDeclineOrLeaveDMCall &&
        onToggleDMCallMute &&
        onToggleDMCallDeafen && (
          <DMCallStageBanner
            call={activeDMCall}
            currentUser={currentUser}
            users={users}
            dmThread={dmThread}
            isConnected={Boolean(isInActiveDMCall)}
            muted={Boolean(dmCallMuted)}
            deafened={Boolean(dmCallDeafened)}
            hasMic={dmCallHasMic !== false}
            micError={dmCallMicError}
            onRetryMic={onRetryDMCallMic}
            onAcceptOrJoin={onAcceptOrJoinDMCall}
            onDeclineOrLeave={onDeclineOrLeaveDMCall}
            onToggleMute={onToggleDMCallMute}
            onToggleDeafen={onToggleDMCallDeafen}
          />
        )}

      {/* Main Content Split Area */}
      <div className="flex-1 flex min-h-0">
        {/* Forum View OR Standard Message Feed + Composer */}
        {isForum ? (
          <div className="flex-1 flex flex-col min-w-0 p-5 overflow-y-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['All', 'Showcase', 'Help', 'Solved', 'Meme'] as const).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setForumTagFilter(tag)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      forumTagFilter === tag
                        ? 'bg-[var(--vx-accent)] text-white'
                        : 'bg-[var(--vx-surface)] text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)]'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setNewPostOpen((o) => !o)}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--vx-green)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Post</span>
              </button>
            </div>

            {newPostOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newPostTitle.trim() || !newPostBody.trim()) return;
                  onSendMessage({
                    content: newPostBody.trim(),
                    forumMeta: { title: newPostTitle.trim(), tag: newPostTag, solved: newPostTag === 'Solved' },
                  });
                  setNewPostTitle('');
                  setNewPostBody('');
                  setNewPostOpen(false);
                }}
                className="p-4 rounded-2xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3 animate-vx-pop"
              >
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newPostTitle}
                    onChange={(e) => setNewPostTitle(e.target.value)}
                    placeholder="Post title..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm font-semibold focus:outline-none"
                  />
                  <select
                    value={newPostTag}
                    onChange={(e) => setNewPostTag(e.target.value as ForumTag)}
                    className="px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-xs"
                  >
                    <option value="Showcase">Showcase</option>
                    <option value="Help">Help</option>
                    <option value="Solved">Solved</option>
                    <option value="Meme">Meme</option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  required
                  value={newPostBody}
                  onChange={(e) => setNewPostBody(e.target.value)}
                  placeholder="Write your forum post..."
                  className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNewPostOpen(false)}
                    className="px-3 py-1.5 text-xs text-[var(--vx-text-muted)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[var(--vx-accent)] text-white text-xs font-semibold cursor-pointer"
                  >
                    Publish Post
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {topLevelMessages
                .filter((m) => forumTagFilter === 'All' || m.forumMeta?.tag === forumTagFilter)
                .map((post) => {
                  const author = users.find((u) => u.id === post.authorId);
                  const replyCount = messages.filter((m) => m.threadParentId === post.id).length;
                  return (
                    <div
                      key={post.id}
                      onClick={() => setActiveThreadId(post.id)}
                      className="p-4 rounded-2xl bg-[var(--vx-surface)] hover:bg-[var(--vx-hover)] border border-[var(--vx-border)] cursor-pointer transition-colors space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-medium text-[var(--vx-accent)] mb-1">
                            {post.forumMeta?.tag || 'Discussion'}
                            {post.forumMeta?.solved ? ' · Solved' : ''}
                          </div>
                          <h3 className="font-display font-bold text-base">
                            {post.forumMeta?.title || 'Discussion Thread'}
                          </h3>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-[var(--vx-text-muted)] shrink-0">
                          {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--vx-text-secondary)] line-clamp-2">{post.content}</p>
                      <div className="flex items-center justify-between pt-1 text-xs text-[var(--vx-text-muted)]">
                        <div className="flex items-center gap-2">
                          <Avatar src={author?.avatar || ''} name={author?.displayName || 'User'} size="xs" />
                          <span>{author?.displayName}</span>
                          <span>·</span>
                          <span>{formatDateDivider(post.createdAt)}</span>
                        </div>
                        {onToggleForumSolved && post.authorId === currentUser.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleForumSolved(post.id);
                            }}
                            className="px-2 py-0.5 rounded bg-[var(--vx-input)] hover:bg-[var(--vx-green)] hover:text-white text-[11px] cursor-pointer"
                          >
                            {post.forumMeta?.solved ? 'Reopen' : 'Mark Solved'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-w-0">
            {/* Scrollable Message Feed */}
            <div className="flex-1 overflow-y-auto py-4">
              {/* Welcome Header at Top of Channel/DM */}
              <div className="px-4 pb-6 pt-4 border-b border-[var(--vx-border)] mb-3">
                <div className="w-14 h-14 rounded-2xl bg-[var(--vx-surface)] flex items-center justify-center mb-3">
                  {mode === 'channel' ? (
                    <Hash className="w-7 h-7 text-[var(--vx-text-primary)]" />
                  ) : (
                    <Avatar src={dmThread?.icon || dmOtherUser?.avatar || ''} name={headerTitle} size="lg" />
                  )}
                </div>
                <h3 className="font-display font-extrabold text-2xl">
                  {mode === 'channel' ? `Welcome to #${headerTitle}` : headerTitle}
                </h3>
                <p className="text-sm text-[var(--vx-text-secondary)] mt-1">
                  {mode === 'channel'
                    ? channel?.topic || `This is the start of the #${headerTitle} channel.`
                    : `This is the beginning of your direct message history with ${headerTitle}.`}
                </p>
              </div>

              {topLevelMessages.map((msg, idx) => {
                const prev = idx > 0 ? topLevelMessages[idx - 1] : undefined;
                const showDateDivider =
                  !prev ||
                  new Date(prev.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
                const showNewBar = newDividerMessageId === msg.id;

                return (
                  <React.Fragment key={msg.id}>
                    {showDateDivider && (
                      <div className="flex items-center gap-3 px-4 my-4">
                        <span className="flex-1 h-[1px] bg-[var(--vx-border)]" />
                        <span className="text-[11px] font-semibold text-[var(--vx-text-muted)]">
                          {formatDateDivider(msg.createdAt)}
                        </span>
                        <span className="flex-1 h-[1px] bg-[var(--vx-border)]" />
                      </div>
                    )}
                    {showNewBar && (
                      <div className="flex items-center gap-2 px-4 my-2">
                        <span className="flex-1 h-[1px] bg-[#f23f43]" />
                        <span className="px-2 py-0.5 rounded bg-[#f23f43] text-white text-[10px] font-bold uppercase tracking-wider">
                          New Messages
                        </span>
                      </div>
                    )}
                    {renderMessageItem(msg, prev)}
                  </React.Fragment>
                );
              })}
              <div ref={feedEndRef} />
            </div>

            {/* Typing Indicator Bar */}
            {typingUserIds.length > 0 && (
              <div className="px-5 py-1 text-xs text-[var(--vx-text-secondary)] flex items-center gap-2 shrink-0">
                <span className="flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--vx-text-secondary)] animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--vx-text-secondary)] animate-bounce [animation-delay:120ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--vx-text-secondary)] animate-bounce [animation-delay:240ms]" />
                </span>
                <span>
                  <strong className="font-semibold">
                    {typingUserIds
                      .map((id) => users.find((u) => u.id === id)?.displayName)
                      .filter(Boolean)
                      .join(', ')}
                  </strong>{' '}
                  {typingUserIds.length === 1 ? 'is' : 'are'} typing...
                </span>
              </div>
            )}

            {/* Composer Area */}
            <div className="px-4 pb-4 pt-1 shrink-0 relative">
              {/* Autocomplete Popups */}
              {autocomplete && (
                <div className="mb-2 rounded-xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] shadow-2xl p-2 max-h-52 overflow-y-auto animate-vx-pop">
                  {autocomplete.type === 'slash' &&
                    autocomplete.items.map((cmd) => (
                      <button
                        key={cmd.cmd}
                        type="button"
                        onClick={() => applyAutocomplete(cmd.cmd)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[var(--vx-accent)] hover:text-white text-left cursor-pointer"
                      >
                        <span className="font-mono text-xs font-bold">{cmd.syntax}</span>
                        <span className="text-xs opacity-75 ml-3">{cmd.desc}</span>
                      </button>
                    ))}
                  {autocomplete.type === 'mention' && (
                    <>
                      {autocomplete.showEveryone && (
                        <button
                          type="button"
                          onClick={() => applyAutocomplete('@everyone')}
                          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[var(--vx-accent)] hover:text-white text-left cursor-pointer"
                        >
                          <span className="font-semibold text-xs">@everyone</span>
                          <span className="text-xs opacity-75">Notify all members</span>
                        </button>
                      )}
                      {autocomplete.items.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => applyAutocomplete(`@${u.username}`)}
                          className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg hover:bg-[var(--vx-accent)] hover:text-white text-left cursor-pointer"
                        >
                          <Avatar src={u.avatar} name={u.displayName} size="xs" />
                          <span className="text-xs font-semibold">{u.displayName}</span>
                          <span className="text-xs opacity-70">@{u.username}</span>
                        </button>
                      ))}
                    </>
                  )}
                  {autocomplete.type === 'channel' &&
                    autocomplete.items.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => applyAutocomplete(`#${ch.name}`)}
                        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-[var(--vx-accent)] hover:text-white text-left cursor-pointer text-xs"
                      >
                        <Hash className="w-3.5 h-3.5" />
                        <span>{ch.name}</span>
                      </button>
                    ))}
                  {autocomplete.type === 'emoji' &&
                    autocomplete.items.map((em) => (
                      <button
                        key={em.name}
                        type="button"
                        onClick={() => applyAutocomplete(em.symbol)}
                        className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg hover:bg-[var(--vx-accent)] hover:text-white text-left cursor-pointer text-xs"
                      >
                        <span className="text-base">{em.symbol}</span>
                        <span className="font-mono">:{em.name}:</span>
                      </button>
                    ))}
                </div>
              )}

              {/* Poll Creator Popover */}
              {pollCreatorOpen && (
                <div className="mb-2 p-4 rounded-xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] shadow-2xl space-y-2.5 animate-vx-pop">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[var(--vx-accent)]">Create Interactive Poll</span>
                    <button type="button" onClick={() => setPollCreatorOpen(false)} className="cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={pollQ}
                    onChange={(e) => setPollQ(e.target.value)}
                    placeholder="Ask a question..."
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--vx-input)] text-sm"
                  />
                  {pollOpts.map((opt, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const copy = [...pollOpts];
                        copy[idx] = e.target.value;
                        setPollOpts(copy);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--vx-input)] text-xs"
                    />
                  ))}
                  <div className="flex items-center justify-between pt-1">
                    {pollOpts.length < 4 ? (
                      <button
                        type="button"
                        onClick={() => setPollOpts([...pollOpts, ''])}
                        className="text-xs text-[var(--vx-accent)] hover:underline cursor-pointer"
                      >
                        + Add Option
                      </button>
                    ) : <span />}
                    <button
                      type="button"
                      onClick={() => {
                        const cleanOpts = pollOpts.map((o) => o.trim()).filter(Boolean);
                        if (!pollQ.trim() || cleanOpts.length < 2) return;
                        onSendMessage({
                          content: '',
                          poll: {
                            question: pollQ.trim(),
                            options: cleanOpts.map((text, idx) => ({
                              id: `opt_${Date.now()}_${idx}`,
                              text,
                              voterIds: [],
                            })),
                          },
                        });
                        setPollQ('');
                        setPollOpts(['', '']);
                        setPollCreatorOpen(false);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[var(--vx-accent)] text-white text-xs font-semibold cursor-pointer"
                    >
                      Post Poll
                    </button>
                  </div>
                </div>
              )}

              {/* KLIPY GIF Picker */}
              {gifPickerOpen && (
                <KlipyGifPicker
                  customerId={currentUser.id}
                  initialQuery={gifSearch}
                  onSelect={(g) => {
                    onSendMessage({
                      content: '',
                      attachments: [
                        {
                          id: generateId('gif'),
                          name: g.title || 'KLIPY GIF',
                          type: 'gif',
                          url: g.url,
                          size: g.size,
                        },
                      ],
                    });
                    setGifPickerOpen(false);
                    setGifSearch('');
                  }}
                  onClose={() => {
                    setGifPickerOpen(false);
                    setGifSearch('');
                  }}
                />
              )}

              {/* Composer Emoji Picker */}
              {emojiPickerOpenFor === 'composer' && (
                <div className="mb-2 p-3 rounded-xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] shadow-2xl space-y-2.5 animate-vx-pop max-w-sm ml-auto">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={emojiSearch}
                      onChange={(e) => setEmojiSearch(e.target.value)}
                      placeholder="Search emojis..."
                      className="flex-1 px-2.5 py-1 rounded-lg bg-[var(--vx-input)] text-xs focus:outline-none"
                    />
                    <button type="button" onClick={() => setEmojiPickerOpenFor(null)} className="cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-2.5">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-[var(--vx-text-muted)] mb-1">Recently Used</div>
                      <div className="flex flex-wrap gap-1">
                        {recentEmojis.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setComposerText((t) => `${t}${em}`);
                              setEmojiPickerOpenFor(null);
                            }}
                            className="w-8 h-8 rounded hover:bg-[var(--vx-hover)] text-lg cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    </div>
                    {server && server.customEmojis.length > 0 && (
                      <div>
                        <div className="text-[10px] font-bold uppercase text-[var(--vx-text-muted)] mb-1">
                          {server.name} Custom Emojis (Free)
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {server.customEmojis.map((ce) => (
                            <button
                              key={ce.id}
                              type="button"
                              title={`:${ce.name}:`}
                              onClick={() => {
                                setComposerText((t) => `${t}:${ce.name}: `);
                                setEmojiPickerOpenFor(null);
                              }}
                              className="w-8 h-8 rounded hover:bg-[var(--vx-hover)] text-lg cursor-pointer"
                            >
                              {ce.symbol}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {EMOJI_CATEGORIES.map((cat) => (
                      <div key={cat.name}>
                        <div className="text-[10px] font-bold uppercase text-[var(--vx-text-muted)] mb-1">{cat.name}</div>
                        <div className="flex flex-wrap gap-1">
                          {cat.emojis.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                setComposerText((t) => `${t}${em}`);
                                setRecentEmojis((prev) => [em, ...prev.filter((x) => x !== em)].slice(0, 8));
                                setEmojiPickerOpenFor(null);
                              }}
                              className="w-8 h-8 rounded hover:bg-[var(--vx-hover)] text-lg cursor-pointer"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Reply Banner */}
              {replyTo && (
                <div className="px-3 py-1.5 rounded-t-xl bg-[var(--vx-surface)] border border-b-0 border-[var(--vx-border)] flex items-center justify-between text-xs">
                  <span className="truncate">
                    Replying to{' '}
                    <strong>{users.find((u) => u.id === replyTo.authorId)?.displayName || 'User'}</strong>
                  </span>
                  <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Pending Attachments Bar (with inline image/audio/video previews before sending) */}
              {pendingAttachments.length > 0 && (
                <div className="p-2.5 bg-[var(--vx-surface)] border border-b-0 border-[var(--vx-border)] rounded-t-xl flex flex-wrap gap-2.5">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="relative p-2 rounded-lg bg-[var(--vx-elevated)] border border-[var(--vx-border)] flex flex-col gap-1.5 max-w-[260px]"
                    >
                      <div className="flex items-center gap-2">
                        {att.type === 'image' || att.type === 'gif' ? (
                          <img src={att.url} alt={att.name} className="w-10 h-10 rounded object-cover shrink-0" />
                        ) : (
                          <Paperclip className="w-4 h-4 text-[var(--vx-accent)] shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium truncate">{att.name}</div>
                          <div className="text-[10px] text-[var(--vx-text-muted)] tabular-nums">
                            {att.type.toUpperCase()} · {formatFileSize(att.size)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                          className="text-[var(--vx-text-muted)] hover:text-[#f23f43] cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {att.type === 'audio' && (
                        <audio controls preload="metadata" src={att.url} className="w-56 h-8" />
                      )}
                      {att.type === 'video' && (
                        <video
                          controls
                          preload="metadata"
                          playsInline
                          src={att.url}
                          className="w-56 max-h-32 rounded bg-black"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Input Row */}
              <div
                className={`flex items-end gap-2 px-3 py-2 bg-[var(--vx-input)] border border-[var(--vx-border)] ${
                  replyTo || pendingAttachments.length > 0 ? 'rounded-b-xl' : 'rounded-xl'
                }`}
              >
                <label
                  title="Upload Image, Audio (MP3/WAV), Video (MP4/WebM), or File"
                  className="p-1.5 rounded-lg hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] cursor-pointer shrink-0"
                >
                  <Plus className="w-5 h-5" />
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleFileDropOrSelect(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>

                <textarea
                  ref={inputRef}
                  rows={1}
                  value={composerText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setComposerText(val);
                    onTypingChange?.(val.trim().length > 0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmitComposer();
                    } else if (e.key === 'ArrowUp' && !composerText.trim()) {
                      // Edit last sent message
                      const lastOwn = [...topLevelMessages].reverse().find((m) => m.authorId === currentUser.id);
                      if (lastOwn) {
                        e.preventDefault();
                        setEditingMsgId(lastOwn.id);
                        setEditingText(lastOwn.content);
                      }
                    }
                  }}
                  placeholder={`Message ${mode === 'channel' ? `#${headerTitle}` : headerTitle} (try /poll, @, #, :)`}
                  className="flex-1 bg-transparent py-1.5 text-sm resize-none focus:outline-none max-h-36"
                />

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPollCreatorOpen((o) => !o)}
                    title="Create Poll"
                    className="p-1.5 rounded-lg hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] cursor-pointer"
                  >
                    <BarChart3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setGifPickerOpen((o) => !o)}
                    title="Send Animated GIF"
                    className="px-1.5 py-1 rounded-lg hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] text-[11px] font-bold cursor-pointer"
                  >
                    GIF
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmojiPickerOpenFor(emojiPickerOpenFor === 'composer' ? null : 'composer')}
                    title="Emoji Picker"
                    className="p-1.5 rounded-lg hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitComposer}
                    title="Send Message"
                    className="p-1.5 rounded-lg bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Split-Screen Thread Panel */}
        {activeThreadParent && (
          <aside className="w-80 sm:w-96 shrink-0 border-l border-[var(--vx-border)] bg-[var(--vx-sidebar)] flex flex-col animate-vx-pop">
            <div className="h-12 px-4 border-b border-[var(--vx-border)] flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-bold text-sm truncate">
                <MessageSquareText className="w-4 h-4 text-[var(--vx-accent)] shrink-0" />
                <span className="truncate">{activeThreadParent.forumMeta?.title || 'Thread'}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveThreadId(null)}
                className="p-1 rounded hover:bg-[var(--vx-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="p-3 rounded-xl bg-[var(--vx-main)] border border-[var(--vx-border)] space-y-2">
                <div className="flex items-center gap-2">
                  <Avatar
                    src={users.find((u) => u.id === activeThreadParent.authorId)?.avatar || ''}
                    name={users.find((u) => u.id === activeThreadParent.authorId)?.displayName || 'User'}
                    size="xs"
                  />
                  <span className="text-xs font-semibold">
                    {users.find((u) => u.id === activeThreadParent.authorId)?.displayName}
                  </span>
                </div>
                <MarkdownRenderer content={activeThreadParent.content} users={users} />
              </div>

              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] tabular-nums">
                {activeThreadReplies.length} {activeThreadReplies.length === 1 ? 'Reply' : 'Replies'}
              </div>

              <div className="space-y-3">
                {activeThreadReplies.map((rep) => {
                  const rAuthor = users.find((u) => u.id === rep.authorId);
                  return (
                    <div key={rep.id} className="flex items-start gap-2.5">
                      <Avatar src={rAuthor?.avatar || ''} name={rAuthor?.displayName || 'User'} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-xs font-semibold">{rAuthor?.displayName}</span>
                          <span className="text-[10px] font-mono text-[var(--vx-text-muted)]">
                            {formatTime(rep.createdAt)}
                          </span>
                        </div>
                        <MarkdownRenderer content={rep.content} users={users} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!threadComposer.trim()) return;
                onSendMessage({ content: threadComposer.trim(), threadParentId: activeThreadParent.id });
                setThreadComposer('');
              }}
              className="p-3 border-t border-[var(--vx-border)] flex items-center gap-2"
            >
              <input
                type="text"
                value={threadComposer}
                onChange={(e) => setThreadComposer(e.target.value)}
                placeholder="Reply in thread..."
                className="flex-1 px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-xs focus:outline-none focus:border-[var(--vx-accent)]"
              />
              <button type="submit" className="p-2 rounded-lg bg-[var(--vx-accent)] text-white cursor-pointer">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </aside>
        )}

        {/* Right Side Drawers (Pinned / Threads List / Search / Inbox) */}
        {rightDrawer !== 'none' && !activeThreadParent && (
          <aside className="w-80 shrink-0 border-l border-[var(--vx-border)] bg-[var(--vx-sidebar)] flex flex-col animate-vx-pop">
            <div className="h-12 px-4 border-b border-[var(--vx-border)] flex items-center justify-between">
              <span className="font-display font-bold text-sm">
                {rightDrawer === 'pins' && `Pinned Messages (${pinnedMessages.length})`}
                {rightDrawer === 'threads' && `Threads (${threadsInView.length})`}
                {rightDrawer === 'inbox' && `Mentions Inbox (${inboxMessages.length})`}
                {rightDrawer === 'search' && `Search Results (${searchResults.length})`}
              </span>
              <button type="button" onClick={() => setRightDrawer('none')} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {rightDrawer === 'pins' &&
                (pinnedMessages.length === 0 ? (
                  <div className="text-xs text-[var(--vx-text-muted)] text-center py-8">No pinned messages in this channel yet.</div>
                ) : (
                  pinnedMessages.map((pm) => {
                    const pa = users.find((u) => u.id === pm.authorId);
                    return (
                      <div key={pm.id} className="p-3 rounded-xl bg-[var(--vx-main)] border border-[var(--vx-border)] space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold">{pa?.displayName}</span>
                          <button
                            type="button"
                            onClick={() => jumpToMessage(pm.id)}
                            className="text-[var(--vx-accent)] hover:underline cursor-pointer"
                          >
                            Jump
                          </button>
                        </div>
                        <div className="text-xs text-[var(--vx-text-secondary)] line-clamp-4">{pm.content}</div>
                      </div>
                    );
                  })
                ))}

              {rightDrawer === 'threads' &&
                (threadsInView.length === 0 ? (
                  <div className="text-xs text-[var(--vx-text-muted)] text-center py-8">No threads yet. Hover any message to start a thread.</div>
                ) : (
                  threadsInView.map((tm) => (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => setActiveThreadId(tm.id)}
                      className="w-full p-3 rounded-xl bg-[var(--vx-main)] hover:bg-[var(--vx-hover)] border border-[var(--vx-border)] text-left cursor-pointer"
                    >
                      <div className="text-xs font-bold truncate">{tm.forumMeta?.title || tm.content}</div>
                      <div className="text-[11px] text-[var(--vx-text-muted)] mt-1">
                        {messages.filter((m) => m.threadParentId === tm.id).length} replies
                      </div>
                    </button>
                  ))
                ))}

              {rightDrawer === 'search' &&
                (searchResults.length === 0 ? (
                  <div className="text-xs text-[var(--vx-text-muted)] text-center py-8">
                    No matches. Try <span className="font-mono">from:maya</span>, <span className="font-mono">is:pinned</span>, or <span className="font-mono">has:image</span>.
                  </div>
                ) : (
                  searchResults.map((sm) => {
                    const sa = users.find((u) => u.id === sm.authorId);
                    return (
                      <button
                        key={sm.id}
                        type="button"
                        onClick={() => {
                          if (sm.targetType === 'channel' && sm.targetId !== channel?.id) {
                            onSelectChannel(sm.targetId);
                          }
                          setTimeout(() => jumpToMessage(sm.id), 100);
                        }}
                        className="w-full p-3 rounded-xl bg-[var(--vx-main)] hover:bg-[var(--vx-hover)] border border-[var(--vx-border)] text-left cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold">{sa?.displayName}</span>
                          <span className="text-[10px] font-mono text-[var(--vx-text-muted)]">Jump</span>
                        </div>
                        <div className="text-xs text-[var(--vx-text-secondary)] line-clamp-3">{sm.content}</div>
                      </button>
                    );
                  })
                ))}

              {rightDrawer === 'inbox' &&
                (inboxMessages.length === 0 ? (
                  <div className="text-xs text-[var(--vx-text-muted)] text-center py-8">No recent mentions yet.</div>
                ) : (
                  inboxMessages.map((im) => {
                    const ia = users.find((u) => u.id === im.authorId);
                    return (
                      <div key={im.id} className="p-3 rounded-xl bg-[var(--vx-main)] border border-[var(--vx-border)] space-y-1">
                        <div className="text-xs font-semibold">{ia?.displayName} mentioned you</div>
                        <div className="text-xs text-[var(--vx-text-secondary)] line-clamp-3">{im.content}</div>
                      </div>
                    );
                  })
                ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

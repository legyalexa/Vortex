import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  AtSign,
  Bell,
  BellOff,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Hash,
  Headphones,
  LogOut,
  Megaphone,
  MessageSquareText,
  Mic,
  MicOff,
  Monitor,
  Pencil,
  PhoneOff,
  Plus,
  Radio,
  Search,
  Settings,
  Sparkles,
  UserPlus,
  Users,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  Channel,
  ChannelType,
  DMThread,
  Server,
  SimulatedVoicePeer,
  User,
  VoiceSession,
} from '../types/vortex';
import { Avatar } from './Avatar';

interface ChannelSidebarProps {
  mode: 'home' | 'server';
  currentUser: User;
  users: User[];
  server?: Server | null;
  activeChannelId?: string | null;
  activeDmId?: string | null;
  dmThreads: DMThread[];
  pendingIncomingCount: number;
  collapsedCategories: string[];
  unreadTargets: Record<string, number>;
  voiceSession: VoiceSession | null;
  simulatedVoicePeers: SimulatedVoicePeer[];
  onSelectFriends: () => void;
  onSelectDM: (dmId: string) => void;
  onOpenCreateGroupDM: () => void;
  onOpenQuickSwitcher: () => void;
  onSelectChannel: (channel: Channel) => void;
  onToggleCategory: (categoryId: string) => void;
  onCreateChannel: (categoryId: string | null, name: string, type: ChannelType) => void;
  onCreateCategory: (name: string) => void;
  onRenameCategory: (categoryId: string, newName: string) => void;
  onMoveCategory: (categoryId: string, dir: 'up' | 'down') => void;
  onOpenInviteModal: () => void;
  onOpenServerNotifications: () => void;
  onOpenServerSettings: () => void;
  onLeaveServer: (serverId: string) => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleSoundboardMute: () => void;
  onDisconnectVoice: () => void;
  onToggleVoiceCamera: () => void;
  onToggleVoiceScreenShare: () => void;
  onOpenUserSettings: () => void;
  onOpenUserProfile: (userId: string) => void;
  activeDMCallTitle?: string | null;
  dmCallMuted?: boolean;
  dmCallDeafened?: boolean;
  onDisconnectDMCall?: () => void;
}

export const ChannelSidebar: React.FC<ChannelSidebarProps> = ({
  mode,
  currentUser,
  users,
  server,
  activeChannelId,
  activeDmId,
  dmThreads,
  pendingIncomingCount,
  collapsedCategories,
  unreadTargets,
  voiceSession,
  simulatedVoicePeers,
  onSelectFriends,
  onSelectDM,
  onOpenCreateGroupDM,
  onOpenQuickSwitcher,
  onSelectChannel,
  onToggleCategory,
  onCreateChannel,
  onCreateCategory,
  onRenameCategory,
  onMoveCategory,
  onOpenInviteModal,
  onOpenServerNotifications,
  onOpenServerSettings,
  onLeaveServer,
  onToggleMute,
  onToggleDeafen,
  onToggleSoundboardMute,
  onDisconnectVoice,
  onToggleVoiceCamera,
  onToggleVoiceScreenShare,
  onOpenUserSettings,
  onOpenUserProfile,
  activeDMCallTitle,
  dmCallMuted,
  dmCallDeafened,
  onDisconnectDMCall,
}) => {
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [creatingChannelCat, setCreatingChannelCat] = useState<string | null | undefined>(undefined);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState<ChannelType>('text');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(null);
  const [renameCategoryText, setRenameCategoryText] = useState('');

  // Permission check
  const member = server?.members.find((m) => m.userId === currentUser.id);
  const memberRoles = server ? server.roles.filter((r) => member?.roleIds.includes(r.id)) : [];
  const isOwner = server?.ownerId === currentUser.id;
  const canManageChannels =
    isOwner ||
    memberRoles.some(
      (r) => r.permissions.includes('ADMINISTRATOR') || r.permissions.includes('MANAGE_CHANNELS')
    );

  const renderChannelIcon = (type: ChannelType) => {
    switch (type) {
      case 'voice':
        return <Volume2 className="w-4 h-4 shrink-0 text-[var(--vx-text-muted)]" />;
      case 'announcement':
        return <Megaphone className="w-4 h-4 shrink-0 text-[var(--vx-text-muted)]" />;
      case 'forum':
        return <MessageSquareText className="w-4 h-4 shrink-0 text-[var(--vx-text-muted)]" />;
      default:
        return <Hash className="w-4 h-4 shrink-0 text-[var(--vx-text-muted)]" />;
    }
  };

  const activeCustomStatus =
    currentUser.customStatus &&
    (!currentUser.customStatus.expiresAt || currentUser.customStatus.expiresAt > Date.now())
      ? currentUser.customStatus
      : null;

  const voiceChannelName =
    voiceSession &&
    (server?.channels.find((c) => c.id === voiceSession.channelId)?.name || 'Voice Channel');

  const effectiveMuted = activeDMCallTitle ? Boolean(dmCallMuted) : Boolean(voiceSession?.muted);
  const effectiveDeafened = activeDMCallTitle
    ? Boolean(dmCallDeafened)
    : Boolean(voiceSession?.deafened);

  return (
    <aside className="w-60 shrink-0 bg-[var(--vx-sidebar)] border-r border-[var(--vx-border)] flex flex-col justify-between select-none">
      {/* Top Header */}
      {mode === 'home' ? (
        <div className="h-12 px-3 border-b border-[var(--vx-border)] flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenQuickSwitcher}
            className="w-full px-2.5 py-1.5 rounded-md bg-[var(--vx-rail)] text-[var(--vx-text-muted)] hover:text-[var(--vx-text-secondary)] text-xs text-left flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="truncate">Find or start a conversation</span>
            <Search className="w-3.5 h-3.5 shrink-0 ml-1" />
          </button>
        </div>
      ) : (
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setServerMenuOpen((o) => !o)}
            className="w-full h-12 px-4 border-b border-[var(--vx-border)] flex items-center justify-between hover:bg-[var(--vx-hover)] transition-colors cursor-pointer"
          >
            <span className="font-display font-bold text-sm truncate">
              {server?.name || 'Loading server...'}
            </span>
            <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${serverMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {serverMenuOpen && server && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setServerMenuOpen(false)} />
              <div className="absolute left-2 right-2 top-13 z-40 rounded-xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] shadow-xl p-1.5 space-y-0.5 text-sm animate-vx-pop">
                <button
                  type="button"
                  onClick={() => {
                    setServerMenuOpen(false);
                    onOpenInviteModal();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--vx-accent)] hover:bg-[var(--vx-accent)] hover:text-white font-medium cursor-pointer"
                >
                  <span>Invite People</span>
                  <UserPlus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setServerMenuOpen(false);
                    onOpenServerNotifications();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--vx-text-secondary)] hover:bg-[var(--vx-accent)] hover:text-white cursor-pointer"
                >
                  <span>Notification Settings</span>
                  {(currentUser.serverNotifications?.[server.id] || 'all') === 'nothing' ? (
                    <BellOff className="w-4 h-4 text-[#f23f43]" />
                  ) : (currentUser.serverNotifications?.[server.id] || 'all') === 'mentions' ? (
                    <AtSign className="w-4 h-4 text-[#f0b232]" />
                  ) : (
                    <Bell className="w-4 h-4" />
                  )}
                </button>
                {canManageChannels && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setServerMenuOpen(false);
                        onOpenServerSettings();
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--vx-text-secondary)] hover:bg-[var(--vx-accent)] hover:text-white cursor-pointer"
                    >
                      <span>Server Settings</span>
                      <Settings className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setServerMenuOpen(false);
                        setCreatingChannelCat(server.categories[0]?.id || null);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--vx-text-secondary)] hover:bg-[var(--vx-accent)] hover:text-white cursor-pointer"
                    >
                      <span>Create Channel</span>
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setServerMenuOpen(false);
                        setCreatingCategory(true);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--vx-text-secondary)] hover:bg-[var(--vx-accent)] hover:text-white cursor-pointer"
                    >
                      <span>Create Category</span>
                      <FolderPlus className="w-4 h-4" />
                    </button>
                  </>
                )}
                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setServerMenuOpen(false);
                      onLeaveServer(server.id);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[#f23f43] hover:bg-[#f23f43] hover:text-white cursor-pointer"
                  >
                    <span>Leave Server</span>
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Scrollable Middle Navigation */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-3">
        {mode === 'home' ? (
          <>
            <button
              type="button"
              onClick={onSelectFriends}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                !activeDmId
                  ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]'
                  : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)] hover:text-[var(--vx-text-primary)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Users className="w-4 h-4" />
                <span>Friends</span>
              </span>
              {pendingIncomingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--vx-red)] text-white text-[11px] font-bold tabular-nums">
                  {pendingIncomingCount}
                </span>
              )}
            </button>

            <div className="pt-2">
              <div className="flex items-center justify-between px-2 mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)]">
                  Direct Messages
                </span>
                <button
                  type="button"
                  onClick={onOpenCreateGroupDM}
                  title="Create Group DM"
                  className="text-[var(--vx-text-muted)] hover:text-[var(--vx-text-primary)] cursor-pointer p-0.5"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-0.5">
                {dmThreads.length === 0 ? (
                  <div className="px-2 py-4 text-xs text-[var(--vx-text-muted)] text-center">
                    No direct messages yet. Add a friend to start chatting!
                  </div>
                ) : (
                  dmThreads
                    .slice()
                    .sort((a, b) => b.lastMessageAt - a.lastMessageAt)
                    .map((dm) => {
                      const otherId = dm.participantIds.find((id) => id !== currentUser.id) || dm.participantIds[0];
                      const otherUser = users.find((u) => u.id === otherId);
                      const isGroup = dm.type === 'group';
                      const label = isGroup ? dm.name || 'Group Chat' : otherUser?.displayName || 'Unknown';
                      const unread = unreadTargets[dm.id] || 0;
                      const isActive = activeDmId === dm.id;

                      return (
                        <button
                          key={dm.id}
                          type="button"
                          onClick={() => onSelectDM(dm.id)}
                          className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg transition-colors cursor-pointer group ${
                            isActive
                              ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]'
                              : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)] hover:text-[var(--vx-text-primary)]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar
                              src={dm.icon || otherUser?.avatar || ''}
                              name={label}
                              size="sm"
                              status={isGroup ? undefined : otherUser?.presence}
                              showStatus={!isGroup}
                              ringBg="var(--vx-sidebar)"
                            />
                            <div className="min-w-0 text-left">
                              <div className={`text-sm truncate ${unread > 0 ? 'font-bold text-[var(--vx-text-primary)]' : 'font-medium'}`}>
                                {label}
                              </div>
                              {isGroup ? (
                                <div className="text-[11px] text-[var(--vx-text-muted)] truncate tabular-nums">
                                  {dm.participantIds.length} Members
                                </div>
                              ) : (
                                otherUser?.activity && (
                                  <div className="text-[11px] text-[var(--vx-text-muted)] truncate">
                                    {otherUser.activity}
                                  </div>
                                )
                              )}
                            </div>
                          </div>
                          {unread > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[var(--vx-red)] text-white text-[10px] font-bold tabular-nums shrink-0">
                              {unread}
                            </span>
                          )}
                        </button>
                      );
                    })
                )}
              </div>
            </div>
          </>
        ) : (
          server && (
            <>
              {/* Quick Invite Banner inside Server */}
              {server.banner && (
                <div className="rounded-xl overflow-hidden border border-[var(--vx-border)] mb-2 relative h-20">
                  <img
                    src={server.banner}
                    alt={server.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end p-2">
                    <span className="text-[11px] font-mono text-white/90 bg-black/50 px-1.5 py-0.5 rounded">
                      Invite: {server.inviteCode}
                    </span>
                  </div>
                </div>
              )}

              {/* Create Category Inline Box */}
              {creatingCategory && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newCategoryName.trim()) {
                      onCreateCategory(newCategoryName.trim().toUpperCase());
                      setNewCategoryName('');
                      setCreatingCategory(false);
                    }
                  }}
                  className="p-2 rounded-lg bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-2 mb-2"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="CATEGORY NAME"
                    className="w-full px-2 py-1 rounded bg-[var(--vx-input)] text-xs focus:outline-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCreatingCategory(false)}
                      className="px-2 py-1 text-[11px] text-[var(--vx-text-muted)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-2 py-1 rounded bg-[var(--vx-accent)] text-white text-[11px] font-medium cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </form>
              )}

              {/* Categories & Channels */}
              {server.categories
                .slice()
                .sort((a, b) => a.position - b.position)
                .map((cat, idx, arr) => {
                  const isCollapsed = collapsedCategories.includes(cat.id);
                  const catChannels = server.channels
                    .filter((ch) => ch.categoryId === cat.id)
                    .sort((a, b) => a.position - b.position);

                  return (
                    <div key={cat.id} className="space-y-0.5">
                      <div className="flex items-center justify-between px-1 py-1 group">
                        {renamingCategoryId === cat.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (renameCategoryText.trim()) {
                                onRenameCategory(cat.id, renameCategoryText.trim().toUpperCase());
                              }
                              setRenamingCategoryId(null);
                            }}
                            className="flex-1 mr-1"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={renameCategoryText}
                              onChange={(e) => setRenameCategoryText(e.target.value)}
                              onBlur={() => setRenamingCategoryId(null)}
                              className="w-full px-1.5 py-0.5 rounded bg-[var(--vx-input)] text-[11px] font-bold uppercase"
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToggleCategory(cat.id)}
                            className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] hover:text-[var(--vx-text-secondary)] cursor-pointer min-w-0"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-3 h-3 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3 h-3 shrink-0" />
                            )}
                            <span className="truncate">{cat.name}</span>
                          </button>
                        )}

                        {canManageChannels && (
                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            {idx > 0 && (
                              <button
                                type="button"
                                onClick={() => onMoveCategory(cat.id, 'up')}
                                title="Move category up"
                                className="p-0.5 text-[var(--vx-text-muted)] hover:text-[var(--vx-text-primary)] cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                            )}
                            {idx < arr.length - 1 && (
                              <button
                                type="button"
                                onClick={() => onMoveCategory(cat.id, 'down')}
                                title="Move category down"
                                className="p-0.5 text-[var(--vx-text-muted)] hover:text-[var(--vx-text-primary)] cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingCategoryId(cat.id);
                                setRenameCategoryText(cat.name);
                              }}
                              title="Rename category"
                              className="p-0.5 text-[var(--vx-text-muted)] hover:text-[var(--vx-text-primary)] cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCreatingChannelCat(cat.id)}
                              title="Create channel in category"
                              className="p-0.5 text-[var(--vx-text-muted)] hover:text-[var(--vx-text-primary)] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {creatingChannelCat === cat.id && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (newChannelName.trim()) {
                              onCreateChannel(cat.id, newChannelName.trim(), newChannelType);
                              setNewChannelName('');
                              setCreatingChannelCat(undefined);
                            }
                          }}
                          className="p-2 rounded-lg bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-2 mb-1.5"
                        >
                          <select
                            value={newChannelType}
                            onChange={(e) => setNewChannelType(e.target.value as ChannelType)}
                            className="w-full px-2 py-1 rounded bg-[var(--vx-input)] text-xs"
                          >
                            <option value="text"># Text Channel</option>
                            <option value="voice">🔊 Voice Channel</option>
                            <option value="announcement">📢 Announcement</option>
                            <option value="forum">💬 Forum Channel</option>
                          </select>
                          <input
                            type="text"
                            autoFocus
                            value={newChannelName}
                            onChange={(e) => setNewChannelName(e.target.value)}
                            placeholder="channel-name"
                            className="w-full px-2 py-1 rounded bg-[var(--vx-input)] text-xs focus:outline-none"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCreatingChannelCat(undefined)}
                              className="px-2 py-1 text-[11px] text-[var(--vx-text-muted)] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="px-2 py-1 rounded bg-[var(--vx-accent)] text-white text-[11px] font-medium cursor-pointer"
                            >
                              Create
                            </button>
                          </div>
                        </form>
                      )}

                      {!isCollapsed &&
                        catChannels.map((ch) => {
                          const isActive = activeChannelId === ch.id;
                          const unread = unreadTargets[ch.id] || 0;
                          const peersHere = simulatedVoicePeers.filter((p) => p.channelId === ch.id);
                          const isSelfInVoice = voiceSession?.channelId === ch.id;

                          return (
                            <div key={ch.id}>
                              <button
                                type="button"
                                onClick={() => onSelectChannel(ch)}
                                className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-sm transition-colors cursor-pointer relative ${
                                  isActive
                                    ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)] font-medium'
                                    : unread > 0
                                    ? 'text-[var(--vx-text-primary)] font-semibold hover:bg-[var(--vx-hover)]'
                                    : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)] hover:text-[var(--vx-text-primary)]'
                                }`}
                              >
                                {unread > 0 && !isActive && (
                                  <span className="absolute -left-1.5 w-1 h-2 rounded-r bg-[var(--vx-text-primary)]" />
                                )}
                                <span className="flex items-center gap-2 min-w-0">
                                  {renderChannelIcon(ch.type)}
                                  <span className="truncate">{ch.name}</span>
                                </span>
                                {unread > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--vx-red)] text-white text-[10px] font-bold tabular-nums shrink-0">
                                    {unread}
                                  </span>
                                )}
                              </button>

                              {/* Voice Participants Under Voice Channel */}
                              {ch.type === 'voice' && (isSelfInVoice || peersHere.length > 0) && (
                                <div className="pl-6 pr-1 py-1 space-y-1">
                                  {isSelfInVoice && (
                                    <div className="flex items-center justify-between py-0.5 px-1.5 rounded hover:bg-[var(--vx-hover)]">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <Avatar
                                          src={currentUser.avatar}
                                          name={currentUser.displayName}
                                          size="xs"
                                          speaking={voiceSession.speaking && !voiceSession.muted}
                                        />
                                        <span className="text-xs truncate text-[var(--vx-text-primary)]">
                                          {currentUser.displayName}
                                        </span>
                                      </div>
                                        <div className="flex items-center gap-1 text-[var(--vx-text-muted)] shrink-0">
                                          {voiceSession.screenSharing && (
                                            <span className="px-1 py-0.5 rounded bg-[#f23f43] text-white text-[8px] font-bold leading-none uppercase">
                                              Live
                                            </span>
                                          )}
                                          {voiceSession.muted && <MicOff className="w-3 h-3 text-[#f23f43]" />}
                                          {voiceSession.deafened && <VolumeX className="w-3 h-3 text-[#f23f43]" />}
                                        </div>
                                      </div>
                                    )}
                                    {peersHere.map((peer) => {
                                      const pUser = users.find((u) => u.id === peer.userId);
                                      if (!pUser) return null;
                                      return (
                                        <button
                                          key={peer.userId}
                                          type="button"
                                          onClick={() => onOpenUserProfile(peer.userId)}
                                          className="w-full flex items-center justify-between py-0.5 px-1.5 rounded hover:bg-[var(--vx-hover)] cursor-pointer"
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <Avatar
                                              src={pUser.avatar}
                                              name={pUser.displayName}
                                              size="xs"
                                              speaking={peer.speaking && !peer.muted}
                                            />
                                            <span className="text-xs truncate text-[var(--vx-text-secondary)]">
                                              {pUser.displayName}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1 shrink-0">
                                            {peer.screenSharing && (
                                              <span className="px-1 py-0.5 rounded bg-[#f23f43] text-white text-[8px] font-bold leading-none uppercase">
                                                Live
                                              </span>
                                            )}
                                            {peer.muted && <MicOff className="w-3 h-3 text-[#f23f43]" />}
                                          </div>
                                        </button>
                                      );
                                    })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  );
                })}
            </>
          )
        )}
      </div>

      {/* Bottom Connected Voice Bar + User Control Dock */}
      <div className="shrink-0 bg-[var(--vx-surface)] border-t border-[var(--vx-border)]">
        {voiceSession && (
          <div className="px-3 py-2 border-b border-[var(--vx-border)] space-y-2">
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--vx-green)] flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3" />
                  <span>Voice Connected</span>
                </div>
                <div className="text-[11px] text-[var(--vx-text-muted)] truncate">
                  {voiceChannelName || 'Voice Room'} · 320kbps
                </div>
              </div>
              <button
                type="button"
                onClick={onDisconnectVoice}
                title="Disconnect Voice"
                className="p-1.5 rounded-lg hover:bg-[#f23f43]/15 text-[var(--vx-text-secondary)] hover:text-[#f23f43] cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={onToggleVoiceCamera}
                className={`py-1 rounded-md text-xs font-medium flex items-center justify-center gap-1 cursor-pointer ${
                  voiceSession.cameraOn
                    ? 'bg-[var(--vx-green)] text-white'
                    : 'bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)]'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>Video</span>
              </button>
              <button
                type="button"
                onClick={onToggleVoiceScreenShare}
                className={`py-1 rounded-md text-xs font-medium flex items-center justify-center gap-1 cursor-pointer ${
                  voiceSession.screenSharing
                    ? 'bg-[var(--vx-green)] text-white'
                    : 'bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Screen</span>
              </button>
              <button
                type="button"
                onClick={onToggleSoundboardMute}
                title={currentUser.settings.soundboardMuted ? 'Unmute Soundboard' : 'Mute Soundboard'}
                className={`py-1 rounded-md text-xs font-medium flex items-center justify-center gap-1 cursor-pointer ${
                  currentUser.settings.soundboardMuted
                    ? 'bg-[#f23f43]/20 text-[#ff8f92]'
                    : 'bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)]'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{currentUser.settings.soundboardMuted ? 'Muted' : 'SB'}</span>
              </button>
            </div>
          </div>
        )}

        {!voiceSession && activeDMCallTitle && onDisconnectDMCall && (
          <div className="px-3 py-2 border-b border-[var(--vx-border)]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--vx-green)] flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>DM Call Connected</span>
                </div>
                <div className="text-[11px] text-[var(--vx-text-muted)] truncate">
                  {activeDMCallTitle} · Voice
                </div>
              </div>
              <button
                type="button"
                onClick={onDisconnectDMCall}
                title="Disconnect DM Call"
                className="p-1.5 rounded-lg hover:bg-[#f23f43]/15 text-[var(--vx-text-secondary)] hover:text-[#f23f43] cursor-pointer shrink-0"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Pinned User Control Dock */}
        <div className="h-14 px-2.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => onOpenUserProfile(currentUser.id)}
            className="flex items-center gap-2 min-w-0 p-1 rounded-lg hover:bg-[var(--vx-hover)] transition-colors cursor-pointer text-left flex-1"
          >
            <Avatar
              src={currentUser.avatar}
              name={currentUser.displayName}
              size="sm"
              status={currentUser.presence}
              showStatus
              ringBg="var(--vx-surface)"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate leading-tight">{currentUser.displayName}</div>
              <div className="text-[11px] text-[var(--vx-text-muted)] truncate leading-tight">
                {activeCustomStatus
                  ? `${activeCustomStatus.emoji} ${activeCustomStatus.text}`
                  : `@${currentUser.username}`}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              title={effectiveMuted ? 'Unmute Microphone' : 'Mute Microphone'}
              className={`p-1.5 rounded-lg hover:bg-[var(--vx-hover)] transition-colors cursor-pointer ${
                effectiveMuted ? 'text-[#f23f43]' : 'text-[var(--vx-text-secondary)]'
              }`}
            >
              {effectiveMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleDeafen}
              title={effectiveDeafened ? 'Undeafen Audio' : 'Deafen Audio'}
              className={`p-1.5 rounded-lg hover:bg-[var(--vx-hover)] transition-colors cursor-pointer ${
                effectiveDeafened ? 'text-[#f23f43]' : 'text-[var(--vx-text-secondary)]'
              }`}
            >
              {effectiveDeafened ? <VolumeX className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenUserSettings}
              title="User Settings"
              className="p-1.5 rounded-lg hover:bg-[var(--vx-hover)] text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};

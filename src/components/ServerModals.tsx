import React, { useEffect, useState } from 'react';
import {
  AtSign,
  Bell,
  BellOff,
  Check,
  Compass,
  Copy,
  Hash,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  Smile,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  Channel,
  DMThread,
  FriendRelationship,
  Role,
  RolePermission,
  Server,
  ServerNotificationLevel,
  User,
} from '../types/vortex';
import { ServerTemplateName } from '../services/vortexFirebase';
import { Avatar } from './Avatar';

/* =========================================================
   1. INVITE MODAL (6-Digit Code + Direct DM Friend Invites)
========================================================= */
export const InviteModal: React.FC<{
  server: Server;
  currentUser: User;
  users: User[];
  friendships: FriendRelationship[];
  onClose: () => void;
  onSendInviteToFriend: (friendId: string, server: Server) => void;
}> = ({ server, currentUser, users, friendships, onClose, onSendInviteToFriend }) => {
  const [copied, setCopied] = useState(false);
  const [sentIds, setSentIds] = useState<string[]>([]);

  const friends = friendships
    .filter((f) => f.status === 'accepted' && (f.fromUserId === currentUser.id || f.toUserId === currentUser.id))
    .map((f) => users.find((u) => u.id === (f.fromUserId === currentUser.id ? f.toUserId : f.fromUserId)))
    .filter((u): u is User => Boolean(u));

  const copyCode = () => {
    navigator.clipboard.writeText(server.inviteCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] p-6 space-y-5 shadow-2xl animate-vx-pop text-[var(--vx-text-primary)]"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-lg">Invite friends to {server.name}</h3>
            <p className="text-xs text-[var(--vx-text-secondary)]">Share this permanent 6-digit invite code</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--vx-hover)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Giant 6-Digit Invite Code Box */}
        <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-0.5">
              6-Digit Server Code
            </div>
            <div className="font-mono text-3xl font-bold tracking-[0.22em] text-[var(--vx-accent)] tabular-nums">
              {server.inviteCode}
            </div>
          </div>
          <button
            type="button"
            onClick={copyCode}
            className="px-4 py-2 rounded-lg bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        {/* Friends list */}
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-2">
            Send Direct Invite to Friends
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {friends.length === 0 ? (
              <div className="text-xs text-[var(--vx-text-muted)] py-4 text-center">
                No accepted friends yet. Share code <span className="font-mono font-bold">{server.inviteCode}</span> directly!
              </div>
            ) : (
              friends.map((friend) => {
                const alreadySent = sentIds.includes(friend.id);
                return (
                  <div
                    key={friend.id}
                    className="flex items-center justify-between p-2 rounded-xl hover:bg-[var(--vx-hover)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={friend.avatar} name={friend.displayName} size="sm" status={friend.presence} showStatus />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{friend.displayName}</div>
                        <div className="text-xs text-[var(--vx-text-muted)] truncate">@{friend.username}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadySent}
                      onClick={() => {
                        onSendInviteToFriend(friend.id, server);
                        setSentIds((prev) => [...prev, friend.id]);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        alreadySent
                          ? 'bg-[var(--vx-input)] text-[var(--vx-green)] cursor-default'
                          : 'border border-[var(--vx-green)] text-[var(--vx-green)] hover:bg-[var(--vx-green)] hover:text-white'
                      }`}
                    >
                      {alreadySent ? 'Sent!' : 'Send Invite'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================
   2. CREATE OR JOIN SERVER MODAL
========================================================= */
export const CreateJoinServerModal: React.FC<{
  onClose: () => void;
  onCreateServer: (params: {
    name: string;
    icon: string;
    template: ServerTemplateName;
    isPublic: boolean;
    discoverable: boolean;
  }) => void;
  onJoinByCode: (code: string) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
}> = ({ onClose, onCreateServer, onJoinByCode }) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [template, setTemplate] = useState<ServerTemplateName>('Gaming');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('');
  const [discoverable, setDiscoverable] = useState(false);
  const [inviteInput, setInviteInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const templates: ServerTemplateName[] = [
    'Blank',
    'Gaming',
    'Editing & Creators',
    'Study Group',
    'Friends Hangout',
    'Coding',
  ];

  const handleIconUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setIcon(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] p-6 space-y-5 shadow-2xl animate-vx-pop text-[var(--vx-text-primary)]"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 p-1 rounded-xl bg-[var(--vx-surface)]">
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'create' ? 'bg-[var(--vx-accent)] text-white' : 'text-[var(--vx-text-secondary)]'
              }`}
            >
              Create a Server
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('join');
                setJoinError(null);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'join' ? 'bg-[var(--vx-accent)] text-white' : 'text-[var(--vx-text-secondary)]'
              }`}
            >
              Join a Server
            </button>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--vx-hover)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {tab === 'create' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              onCreateServer({ name: name.trim(), icon, template, isPublic: discoverable, discoverable });
              onClose();
            }}
            className="space-y-4"
          >
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-2">
                Choose a Template
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {templates.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTemplate(t);
                      if (!name) setName(t === 'Blank' ? 'My Community' : `${t} Hub`);
                    }}
                    className={`p-2.5 rounded-xl border text-xs font-medium text-left cursor-pointer transition-colors ${
                      template === t
                        ? 'bg-[var(--vx-accent)]/15 border-[var(--vx-accent)] text-[var(--vx-text-primary)]'
                        : 'bg-[var(--vx-surface)] border-[var(--vx-border)] text-[var(--vx-text-secondary)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-4">
              <label className="w-16 h-16 rounded-2xl bg-[var(--vx-surface)] border border-dashed border-[var(--vx-border)] flex flex-col items-center justify-center cursor-pointer overflow-hidden shrink-0 hover:border-[var(--vx-accent)]">
                {icon ? (
                  <img src={icon} alt="Server icon" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <Upload className="w-4 h-4 text-[var(--vx-text-muted)]" />
                    <span className="text-[10px] text-[var(--vx-text-muted)] mt-1">Icon</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleIconUpload(f);
                  }}
                />
              </label>

              <div className="flex-1">
                <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">
                  Server Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter a server name"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm focus:outline-none focus:border-[var(--vx-accent)]"
                />
              </div>
            </div>

            <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] cursor-pointer">
              <div>
                <div className="text-xs font-semibold">Show in Discover</div>
                <div className="text-[11px] text-[var(--vx-text-muted)]">Off by default. Turn on anytime in Server Settings → Overview.</div>
              </div>
              <input
                type="checkbox"
                checked={discoverable}
                onChange={(e) => setDiscoverable(e.target.checked)}
                className="w-4 h-4 accent-[var(--vx-accent)]"
              />
            </label>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white text-sm font-semibold cursor-pointer"
            >
              Create Server (Generates 6-Digit Invite)
            </button>
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (joining) return;
              setJoining(true);
              setJoinError(null);
              try {
                const res = await onJoinByCode(inviteInput.trim());
                if (!res.ok) {
                  setJoinError(res.message);
                } else {
                  onClose();
                }
              } finally {
                setJoining(false);
              }
            }}
            className="space-y-4"
          >
            <div>
              <h4 className="font-display font-bold text-base mb-1">Enter a 6-Digit Invite Code</h4>
              <p className="text-xs text-[var(--vx-text-secondary)]">
                Enter any valid 6-digit server invite code shared across any device or network to join immediately.
              </p>
            </div>
            <input
              type="text"
              required
              maxLength={8}
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
              placeholder="000000"
              className="w-full px-4 py-3 rounded-xl bg-[var(--vx-input)] border border-[var(--vx-border)] font-mono text-2xl text-center tracking-[0.25em] focus:outline-none focus:border-[var(--vx-accent)]"
            />
            {joinError && (
              <div className="p-2.5 rounded-lg bg-[#f23f43]/15 border border-[#f23f43]/40 text-xs text-[#ff8f92]">
                {joinError}
              </div>
            )}
            <button
              type="submit"
              disabled={joining}
              className="w-full py-2.5 rounded-xl bg-[var(--vx-green)] hover:opacity-90 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {joining ? 'Joining Server...' : 'Join Server'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

/* =========================================================
   3. PUBLIC SERVER DIRECTORY (COMPASS)
========================================================= */
export const PublicDiscoveryModal: React.FC<{
  servers: Server[];
  currentUserId: string;
  onClose: () => void;
  onJoinOrOpenServer: (serverId: string) => void;
}> = ({ servers, currentUserId, onClose, onJoinOrOpenServer }) => {
  const [query, setQuery] = useState('');
  const publicServers = servers.filter(
    (s) =>
      s.discoverable === true &&
      !s.bannedUserIds.includes(currentUserId) &&
      (s.name.toLowerCase().includes(query.toLowerCase()) ||
        s.description.toLowerCase().includes(query.toLowerCase()))
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] flex flex-col overflow-hidden shadow-2xl animate-vx-pop text-[var(--vx-text-primary)]"
      >
        <div className="p-6 border-b border-[var(--vx-border)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--vx-green)]/15 text-[var(--vx-green)] flex items-center justify-center">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-lg">Discover Public Communities</h3>
              <p className="text-xs text-[var(--vx-text-secondary)]">Instant 1-click joining across public Vortex servers</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--vx-hover)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-[var(--vx-border)]">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--vx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search public servers..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm focus:outline-none"
            />
          </div>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-4">
          {publicServers.length === 0 ? (
            <div className="col-span-full py-12 text-center space-y-2">
              <Compass className="w-10 h-10 text-[var(--vx-text-muted)] mx-auto opacity-60" />
              <div className="font-display font-bold text-base">No servers in Discover right now</div>
              <p className="text-xs text-[var(--vx-text-secondary)] max-w-sm mx-auto">
                Servers are private by default. Owners can turn on <span className="font-semibold">Show in Discover</span> inside <span className="font-semibold">Server Settings → Overview</span> to list their server here.
              </p>
            </div>
          ) : (
            publicServers.map((srv) => {
              const isMember = srv.members.some((m) => m.userId === currentUserId);
              return (
                <div
                  key={srv.id}
                  className="rounded-2xl overflow-hidden bg-[var(--vx-surface)] border border-[var(--vx-border)] flex flex-col justify-between"
                >
                  <div>
                    <div className="h-24 bg-gradient-to-br from-[#1e293b] to-[#312e81] relative">
                      {srv.banner && (
                        <img src={srv.banner} alt={srv.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      )}
                      <div className="absolute -bottom-5 left-4 w-12 h-12 rounded-2xl bg-[var(--vx-elevated)] border-2 border-[var(--vx-surface)] overflow-hidden flex items-center justify-center">
                        {srv.icon ? (
                          <img src={srv.icon} alt={srv.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="font-display font-bold text-sm">{srv.name.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>
                    </div>
                    <div className="pt-7 px-4 pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-display font-bold text-base truncate">{srv.name}</h4>
                        <span className="font-mono text-[11px] text-[var(--vx-text-muted)]">{srv.inviteCode}</span>
                      </div>
                      <p className="text-xs text-[var(--vx-text-secondary)] mt-1 line-clamp-2">{srv.description}</p>
                    </div>
                  </div>
                  <div className="px-4 py-3 border-t border-[var(--vx-border)] flex items-center justify-between">
                    <span className="text-xs text-[var(--vx-text-muted)] tabular-nums">
                      {isMember
                        ? `${srv.members.length} ${srv.members.length === 1 ? 'Member' : 'Members'}`
                        : 'Public Community'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onJoinOrOpenServer(srv.id);
                        onClose();
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        isMember
                          ? 'bg-[var(--vx-input)] hover:bg-[var(--vx-active)]'
                          : 'bg-[var(--vx-green)] hover:opacity-90 text-white'
                      }`}
                    >
                      {isMember ? 'Open Server' : 'Join Server'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

/* =========================================================
   4. SERVER SETTINGS MODAL (Overview, Roles, Emojis, Members)
========================================================= */
export const ServerSettingsModal: React.FC<{
  server: Server;
  currentUser: User;
  users: User[];
  onClose: () => void;
  onUpdateServer: (serverId: string, updater: (srv: Server) => Server) => void;
  onDeleteServer: (serverId: string) => void;
  onRegenerateInvite: (serverId: string) => void;
}> = ({ server, currentUser, users, onClose, onUpdateServer, onDeleteServer, onRegenerateInvite }) => {
  const [tab, setTab] = useState<'overview' | 'roles' | 'emojis' | 'members'>('overview');
  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description);
  const [discoverable, setDiscoverable] = useState(Boolean(server.discoverable));

  // New Role form
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleColor, setNewRoleColor] = useState('#5865F2');
  const [newRoleBadge, setNewRoleBadge] = useState('⭐');
  const [newRoleHoist, setNewRoleHoist] = useState(true);
  const [newRolePerms, setNewRolePerms] = useState<RolePermission[]>(['MANAGE_MESSAGES']);

  // New Emoji form
  const [emojiName, setEmojiName] = useState('');
  const [emojiSymbol, setEmojiSymbol] = useState('🚀');

  const isOwner = server.ownerId === currentUser.id;
  const allPermissions: RolePermission[] = [
    'ADMINISTRATOR',
    'MANAGE_CHANNELS',
    'MANAGE_MESSAGES',
    'KICK_BAN',
    'MENTION_EVERYONE',
  ];

  const handleCreateRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    const role: Role = {
      id: `role_${Date.now().toString(36)}`,
      name: newRoleName.trim(),
      color: newRoleColor,
      badge: newRoleBadge.trim() || undefined,
      hoist: newRoleHoist,
      position: server.roles.length + 1,
      permissions: newRolePerms,
    };
    onUpdateServer(server.id, (s) => ({ ...s, roles: [...s.roles, role] }));
    setNewRoleName('');
  };

  const toggleMemberRole = (targetUserId: string, roleId: string) => {
    onUpdateServer(server.id, (s) => ({
      ...s,
      members: s.members.map((m) => {
        if (m.userId !== targetUserId) return m;
        const has = m.roleIds.includes(roleId);
        return {
          ...m,
          roleIds: has ? m.roleIds.filter((id) => id !== roleId) : [...m.roleIds, roleId],
        };
      }),
    }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-[var(--vx-main)] text-[var(--vx-text-primary)] flex animate-vx-pop">
      <aside className="w-60 bg-[var(--vx-sidebar)] border-r border-[var(--vx-border)] p-4 flex flex-col justify-between shrink-0">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] px-2.5 mb-2 truncate">
            {server.name}
          </div>
          <nav className="space-y-1">
            {[
              { id: 'overview', label: 'Overview', icon: Shield },
              { id: 'roles', label: 'Roles & Permissions', icon: Users },
              { id: 'emojis', label: 'Custom Emojis', icon: Smile },
              { id: 'members', label: 'Members & Bans', icon: UserCheck },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                    tab === item.id
                      ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]'
                      : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {isOwner && (
            <>
              <div className="my-4 border-t border-[var(--vx-border)]" />
              <button
                type="button"
                onClick={() => {
                  onDeleteServer(server.id);
                  onClose();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-[#f23f43] hover:bg-[#f23f43]/10 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Server</span>
              </button>
            </>
          )}
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6 md:p-10">
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold capitalize">{tab.replace('_', ' ')}</h2>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full border border-[var(--vx-border)] flex items-center justify-center cursor-pointer hover:bg-[var(--vx-hover)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {tab === 'overview' && (
            <div className="space-y-4 p-5 rounded-2xl bg-[var(--vx-surface)] border border-[var(--vx-border)]">
              <div>
                <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">Server Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm"
                />
              </div>
              <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[var(--vx-main)] border border-[var(--vx-border)]">
                <div>
                  <div className="text-sm font-semibold">Show in Discover</div>
                  <div className="text-xs text-[var(--vx-text-muted)]">
                    {discoverable
                      ? 'Visible in the Discover directory so anyone can find and join.'
                      : 'Private — hidden from Discover. Only people with your invite code can join.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={discoverable}
                  onClick={() => setDiscoverable((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    discoverable ? 'bg-[var(--vx-green)]' : 'bg-[#4e5058]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      discoverable ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--vx-main)] border border-[var(--vx-border)]">
                <div>
                  <div className="text-xs text-[var(--vx-text-muted)]">6-Digit Invite Code</div>
                  <div className="font-mono text-lg font-bold text-[var(--vx-accent)]">{server.inviteCode}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onRegenerateInvite(server.id)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate Code</span>
                </button>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateServer(server.id, (s) => ({
                      ...s,
                      name: name.trim() || s.name,
                      description,
                      isPublic: discoverable,
                      discoverable,
                    }));
                    onClose();
                  }}
                  className="px-4 py-2 rounded-lg bg-[var(--vx-green)] text-white text-sm font-semibold cursor-pointer"
                >
                  Save Overview
                </button>
              </div>
            </div>
          )}

          {tab === 'roles' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateRole}
                className="p-4 rounded-2xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3"
              >
                <div className="text-sm font-semibold">Create Custom Role</div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    placeholder="Role name (e.g. Moderator)"
                    className="flex-1 min-w-[160px] px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm"
                  />
                  <input
                    type="color"
                    value={newRoleColor}
                    onChange={(e) => setNewRoleColor(e.target.value)}
                    className="w-10 h-9 rounded bg-transparent cursor-pointer"
                    title="Role color"
                  />
                  <input
                    type="text"
                    value={newRoleBadge}
                    onChange={(e) => setNewRoleBadge(e.target.value.slice(0, 3))}
                    className="w-12 text-center px-2 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm"
                    title="Role badge"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRoleHoist}
                    onChange={(e) => setNewRoleHoist(e.target.checked)}
                    className="accent-[var(--vx-accent)]"
                  />
                  <span>Display role members separately in member list (Hoist)</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {allPermissions.map((perm) => {
                    const active = newRolePerms.includes(perm);
                    return (
                      <button
                        key={perm}
                        type="button"
                        onClick={() =>
                          setNewRolePerms((prev) =>
                            active ? prev.filter((p) => p !== perm) : [...prev, perm]
                          )
                        }
                        className={`px-2.5 py-1 rounded-md text-[11px] font-mono cursor-pointer border ${
                          active
                            ? 'bg-[var(--vx-accent)]/20 border-[var(--vx-accent)] text-[var(--vx-text-primary)]'
                            : 'bg-[var(--vx-input)] border-[var(--vx-border)] text-[var(--vx-text-muted)]'
                        }`}
                      >
                        {perm}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[var(--vx-accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Add Role
                </button>
              </form>

              <div className="space-y-2">
                {server.roles.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: r.color }} />
                        <span>{r.badge} {r.name}</span>
                        {r.hoist && <span className="text-[11px] text-[var(--vx-text-muted)]">· Hoisted</span>}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--vx-text-muted)] mt-1">
                        {r.permissions.length > 0 ? r.permissions.join(', ') : 'Default Member Permissions'}
                      </div>
                    </div>
                    {server.roles.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateServer(server.id, (s) => ({
                            ...s,
                            roles: s.roles.filter((role) => role.id !== r.id),
                          }))
                        }
                        className="p-1.5 rounded-lg text-[var(--vx-text-muted)] hover:text-[#f23f43] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'emojis' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleanName = emojiName.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
                  if (!cleanName || !emojiSymbol.trim()) return;
                  onUpdateServer(server.id, (s) => ({
                    ...s,
                    customEmojis: [
                      ...s.customEmojis,
                      { id: `ce_${Date.now().toString(36)}`, name: cleanName, symbol: emojiSymbol.trim() },
                    ],
                  }));
                  setEmojiName('');
                }}
                className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] flex flex-wrap gap-2 items-center"
              >
                <input
                  type="text"
                  value={emojiSymbol}
                  onChange={(e) => setEmojiSymbol(e.target.value)}
                  className="w-14 text-center px-2 py-2 rounded-lg bg-[var(--vx-input)] text-lg"
                  title="Emoji character"
                />
                <input
                  type="text"
                  value={emojiName}
                  onChange={(e) => setEmojiName(e.target.value)}
                  placeholder="emoji_shortcode (e.g. hype)"
                  className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-[var(--vx-input)] text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[var(--vx-accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Add Emoji (Free)
                </button>
              </form>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {server.customEmojis.map((em) => (
                  <div
                    key={em.id}
                    className="p-3 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xl">{em.symbol}</span>
                      <span className="font-mono text-xs truncate">:{em.name}:</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateServer(server.id, (s) => ({
                          ...s,
                          customEmojis: s.customEmojis.filter((x) => x.id !== em.id),
                        }))
                      }
                      className="text-[var(--vx-text-muted)] hover:text-[#f23f43] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'members' && (
            <div className="space-y-4">
              {server.members.map((m) => {
                const u = users.find((x) => x.id === m.userId);
                if (!u) return null;
                return (
                  <div
                    key={m.userId}
                    className="p-3.5 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={u.avatar} name={u.displayName} size="sm" />
                        <div>
                          <div className="text-sm font-semibold">{u.displayName}</div>
                          <div className="text-xs text-[var(--vx-text-muted)]">@{u.username}</div>
                        </div>
                      </div>
                      {u.id !== server.ownerId && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateServer(server.id, (s) => ({
                                ...s,
                                members: s.members.filter((x) => x.userId !== u.id),
                              }))
                            }
                            className="px-2.5 py-1 rounded bg-[var(--vx-input)] hover:bg-[#f0b232]/20 text-xs cursor-pointer"
                          >
                            Kick
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateServer(server.id, (s) => ({
                                ...s,
                                members: s.members.filter((x) => x.userId !== u.id),
                                bannedUserIds: [...s.bannedUserIds, u.id],
                              }))
                            }
                            className="px-2.5 py-1 rounded bg-[#f23f43]/15 text-[#f23f43] hover:bg-[#f23f43] hover:text-white text-xs cursor-pointer"
                          >
                            Ban
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {server.roles.map((r) => {
                        const assigned = m.roleIds.includes(r.id);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => toggleMemberRole(u.id, r.id)}
                            className={`px-2 py-0.5 rounded text-xs flex items-center gap-1 border cursor-pointer ${
                              assigned
                                ? 'bg-[var(--vx-active)] border-[var(--vx-accent)]'
                                : 'bg-[var(--vx-input)] border-[var(--vx-border)] opacity-60'
                            }`}
                          >
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.color }} />
                            <span>{r.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {server.bannedUserIds.length > 0 && (
                <div className="pt-4 border-t border-[var(--vx-border)] space-y-2">
                  <div className="text-xs font-bold uppercase text-[var(--vx-text-muted)]">Banned Users</div>
                  {server.bannedUserIds.map((uid) => {
                    const u = users.find((x) => x.id === uid);
                    if (!u) return null;
                    return (
                      <div key={uid} className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--vx-surface)]">
                        <span className="text-sm">{u.displayName} (@{u.username})</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateServer(server.id, (s) => ({
                              ...s,
                              bannedUserIds: s.bannedUserIds.filter((id) => id !== uid),
                            }))
                          }
                          className="px-2.5 py-1 rounded bg-[var(--vx-input)] text-xs cursor-pointer"
                        >
                          Unban
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

/* =========================================================
   5. CREATE GROUP DM MODAL
========================================================= */
export const CreateGroupDMModal: React.FC<{
  currentUser: User;
  users: User[];
  friendships: FriendRelationship[];
  onClose: () => void;
  onCreateGroupDM: (name: string, participantIds: string[]) => void;
}> = ({ currentUser, users, friendships, onClose, onCreateGroupDM }) => {
  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const friends = friendships
    .filter((f) => f.status === 'accepted' && (f.fromUserId === currentUser.id || f.toUserId === currentUser.id))
    .map((f) => users.find((u) => u.id === (f.fromUserId === currentUser.id ? f.toUserId : f.fromUserId)))
    .filter((u): u is User => Boolean(u));

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] p-6 space-y-4 shadow-2xl animate-vx-pop text-[var(--vx-text-primary)]"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg">Create Group DM</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--vx-hover)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          type="text"
          value={groupName}
          onChange={(e) => setGroupName(e.target.value)}
          placeholder="Group name (e.g. Weekend Squad)"
          className="w-full px-3 py-2 rounded-xl bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm focus:outline-none focus:border-[var(--vx-accent)]"
        />

        <div className="space-y-1.5 max-h-56 overflow-y-auto">
          {friends.length === 0 ? (
            <div className="text-xs text-[var(--vx-text-muted)] py-4 text-center">Add friends first to start a Group DM.</div>
          ) : (
            friends.map((f) => {
              const checked = selectedIds.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => toggle(f.id)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${
                    checked ? 'bg-[var(--vx-active)] border-[var(--vx-accent)]' : 'bg-[var(--vx-surface)] border-[var(--vx-border)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar src={f.avatar} name={f.displayName} size="sm" />
                    <span className="text-sm font-medium">{f.displayName}</span>
                  </div>
                  <span
                    className={`w-5 h-5 rounded flex items-center justify-center border ${
                      checked ? 'bg-[var(--vx-accent)] border-[var(--vx-accent)] text-white' : 'border-[var(--vx-border)]'
                    }`}
                  >
                    {checked && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <button
          type="button"
          disabled={selectedIds.length === 0}
          onClick={() => {
            const names = selectedIds
              .map((id) => users.find((u) => u.id === id)?.displayName.split(' ')[0])
              .filter(Boolean)
              .join(', ');
            onCreateGroupDM(groupName.trim() || names || 'Group Chat', selectedIds);
            onClose();
          }}
          className="w-full py-2.5 rounded-xl bg-[var(--vx-accent)] disabled:opacity-40 text-white text-sm font-semibold cursor-pointer"
        >
          Create Group DM ({selectedIds.length} selected)
        </button>
      </div>
    </div>
  );
};

/* =========================================================
   6. QUICK SWITCHER MODAL (Ctrl / Cmd + K)
========================================================= */
export const QuickSwitcherModal: React.FC<{
  currentUser: User;
  users: User[];
  servers: Server[];
  dmThreads: DMThread[];
  onClose: () => void;
  onJumpToDM: (dmId: string) => void;
  onJumpToChannel: (serverId: string, channelId: string) => void;
  onStartDMWithUser: (userId: string) => void;
}> = ({
  currentUser,
  users,
  servers,
  dmThreads,
  onClose,
  onJumpToDM,
  onJumpToChannel,
  onStartDMWithUser,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const q = query.trim().toLowerCase();

  const channelItems = servers.flatMap((srv) =>
    srv.channels.map((ch) => ({
      id: ch.id,
      type: 'channel' as const,
      title: `#${ch.name}`,
      subtitle: srv.name,
      serverId: srv.id,
      channelId: ch.id,
    }))
  );

  const dmItems = dmThreads.map((dm) => {
    const otherId = dm.participantIds.find((id) => id !== currentUser.id) || dm.participantIds[0];
    const other = users.find((u) => u.id === otherId);
    return {
      id: dm.id,
      type: 'dm' as const,
      title: dm.type === 'group' ? dm.name || 'Group DM' : other?.displayName || 'User',
      subtitle: dm.type === 'group' ? 'Group DM' : `@${other?.username || 'user'}`,
      dmId: dm.id,
    };
  });

  const userItems = users
    .filter((u) => u.id !== currentUser.id)
    .map((u) => ({
      id: `u_${u.id}`,
      type: 'user' as const,
      title: u.displayName,
      subtitle: `@${u.username}`,
      userId: u.id,
    }));

  const combined = [...dmItems, ...channelItems, ...userItems].filter(
    (item) =>
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q)
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-start justify-center pt-[15vh] p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] overflow-hidden shadow-2xl animate-vx-pop text-[var(--vx-text-primary)]"
      >
        <div className="p-3 border-b border-[var(--vx-border)] flex items-center gap-2">
          <Search className="w-4 h-4 text-[var(--vx-text-muted)] ml-1" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Where would you like to go? (channels, friends, DMs)"
            className="flex-1 bg-transparent py-1.5 text-sm focus:outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--vx-surface)] text-[var(--vx-text-muted)]">
            ESC
          </kbd>
        </div>
        <div className="max-h-72 overflow-y-auto p-2 space-y-1">
          {combined.slice(0, 12).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.type === 'dm') onJumpToDM(item.dmId);
                else if (item.type === 'channel') onJumpToChannel(item.serverId, item.channelId);
                else onStartDMWithUser(item.userId);
                onClose();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--vx-accent)] hover:text-white transition-colors text-left cursor-pointer group"
            >
              <span className="flex items-center gap-2 text-sm font-medium truncate">
                <Hash className="w-3.5 h-3.5 opacity-60 shrink-0" />
                <span className="truncate">{item.title}</span>
              </span>
              <span className="text-xs opacity-70 truncate ml-3">{item.subtitle}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* =========================================================
   7. LIGHTBOX MODAL (Image Zoom)
========================================================= */
export const LightboxModal: React.FC<{
  imageUrl: string;
  caption?: string;
  mediaType?: 'image' | 'video';
  onClose: () => void;
}> = ({ imageUrl, caption, mediaType = 'image', onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>
      {mediaType === 'video' ? (
        <video
          src={imageUrl}
          controls
          autoPlay
          playsInline
          onClick={(e) => e.stopPropagation()}
          className="max-w-[92vw] max-h-[82vh] rounded-xl bg-black shadow-2xl"
        />
      ) : (
        <img
          src={imageUrl}
          alt={caption || 'Attachment preview'}
          referrerPolicy="no-referrer"
          onClick={(e) => e.stopPropagation()}
          className="max-w-[92vw] max-h-[82vh] rounded-xl object-contain shadow-2xl"
        />
      )}
      {caption && <div className="mt-3 text-sm text-white/80">{caption}</div>}
    </div>
  );
};

/* =========================================================
   8. SERVER NOTIFICATION SETTINGS MODAL
========================================================= */
export const ServerNotificationsModal: React.FC<{
  server: Server;
  currentLevel: ServerNotificationLevel;
  onSelectLevel: (level: ServerNotificationLevel) => void;
  onClose: () => void;
}> = ({ server, currentLevel, onSelectLevel, onClose }) => {
  const options: {
    id: ServerNotificationLevel;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'all',
      title: 'All Messages',
      desc: 'Play the Discord ping sound and show unread badges for every new message.',
      icon: Bell,
    },
    {
      id: 'mentions',
      title: 'Only @mentions',
      desc: 'Only ping and notify when someone @mentions you, @everyone, or @here.',
      icon: AtSign,
    },
    {
      id: 'nothing',
      title: 'Nothing',
      desc: 'Suppress all message pings and unread badges from this server.',
      icon: BellOff,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] p-6 space-y-4 shadow-2xl animate-vx-pop text-[var(--vx-text-primary)]"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-lg">Notification Settings</h3>
            <p className="text-xs text-[var(--vx-text-secondary)] truncate">{server.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--vx-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          {options.map((opt) => {
            const Icon = opt.icon;
            const selected = currentLevel === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSelectLevel(opt.id);
                  onClose();
                }}
                className={`w-full p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[var(--vx-accent)]/15 border-[var(--vx-accent)]'
                    : 'bg-[var(--vx-surface)] border-[var(--vx-border)] hover:bg-[var(--vx-hover)]'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    selected
                      ? 'bg-[var(--vx-accent)] text-white'
                      : 'bg-[var(--vx-input)] text-[var(--vx-text-secondary)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{opt.title}</span>
                    {selected && <Check className="w-4 h-4 text-[var(--vx-accent)] shrink-0" />}
                  </div>
                  <p className="text-xs text-[var(--vx-text-secondary)] mt-0.5 leading-relaxed">
                    {opt.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

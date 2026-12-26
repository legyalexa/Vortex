import React, { useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  MessageSquare,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { FriendRelationship, User } from '../types/vortex';
import { Avatar, getPresenceLabel } from './Avatar';

interface FriendsDashboardProps {
  currentUser: User;
  users: User[];
  friendships: FriendRelationship[];
  onStartDM: (friendUserId: string) => void;
  onSendFriendRequestByUsername: (username: string) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onAcceptRequest: (friendshipId: string) => void;
  onDeclineOrCancelRequest: (friendshipId: string) => void;
  onRemoveFriend: (friendshipId: string) => void;
  onBlockUser: (targetUserId: string) => void;
  onUnblockUser: (friendshipId: string) => void;
  onOpenProfile: (userId: string) => void;
}

export const FriendsDashboard: React.FC<FriendsDashboardProps> = ({
  currentUser,
  users,
  friendships,
  onStartDM,
  onSendFriendRequestByUsername,
  onAcceptRequest,
  onDeclineOrCancelRequest,
  onRemoveFriend,
  onBlockUser,
  onUnblockUser,
  onOpenProfile,
}) => {
  const [tab, setTab] = useState<'online' | 'all' | 'pending' | 'blocked' | 'add'>('online');
  const [searchQuery, setSearchQuery] = useState('');
  const [addUsername, setAddUsername] = useState('');
  const [addFeedback, setAddFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [sendingReq, setSendingReq] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);

  const acceptedFriendships = friendships.filter(
    (f) => f.status === 'accepted' && (f.fromUserId === currentUser.id || f.toUserId === currentUser.id)
  );
  const acceptedFriends = acceptedFriendships
    .map((f) => {
      const otherId = f.fromUserId === currentUser.id ? f.toUserId : f.fromUserId;
      const user = users.find((u) => u.id === otherId);
      return user ? { friendship: f, user } : null;
    })
    .filter((item): item is { friendship: FriendRelationship; user: User } => Boolean(item));

  const onlineFriends = acceptedFriends.filter((item) => item.user.presence !== 'invisible');

  const incomingPending = friendships
    .filter((f) => f.status === 'pending' && f.toUserId === currentUser.id)
    .map((f) => ({ friendship: f, user: users.find((u) => u.id === f.fromUserId) }))
    .filter((x): x is { friendship: FriendRelationship; user: User } => Boolean(x.user));

  const outgoingPending = friendships
    .filter((f) => f.status === 'pending' && f.fromUserId === currentUser.id)
    .map((f) => ({ friendship: f, user: users.find((u) => u.id === f.toUserId) }))
    .filter((x): x is { friendship: FriendRelationship; user: User } => Boolean(x.user));

  const blockedList = friendships
    .filter((f) => f.status === 'blocked' && f.fromUserId === currentUser.id)
    .map((f) => ({ friendship: f, user: users.find((u) => u.id === f.toUserId) }))
    .filter((x): x is { friendship: FriendRelationship; user: User } => Boolean(x.user));

  const filterList = <T extends { user: User }>(list: T[]) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      ({ user }) =>
        user.displayName.toLowerCase().includes(q) || user.username.toLowerCase().includes(q)
    );
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addUsername.trim() || sendingReq) return;
    setSendingReq(true);
    try {
      const res = await onSendFriendRequestByUsername(addUsername.trim().replace(/^@/, ''));
      setAddFeedback(res);
      if (res.ok) setAddUsername('');
    } finally {
      setSendingReq(false);
    }
  };

  const activeFriends = acceptedFriends.filter(
    ({ user }) => user.presence !== 'invisible' && (user.activity || user.customStatus?.text)
  );

  const discoverableAccounts = users.filter(
    (u) =>
      u.id !== currentUser.id &&
      !friendships.some(
        (f) =>
          (f.fromUserId === currentUser.id && f.toUserId === u.id) ||
          (f.fromUserId === u.id && f.toUserId === currentUser.id)
      )
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--vx-main)] text-[var(--vx-text-primary)]">
      {/* Top Bar */}
      <header className="h-12 px-4 border-b border-[var(--vx-border)] flex items-center gap-4 shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 font-display font-bold text-sm shrink-0">
          <Users className="w-4 h-4 text-[var(--vx-text-muted)]" />
          <span>Friends</span>
        </div>

        <span className="h-4 w-[1px] bg-[var(--vx-border)] shrink-0" />

        <div className="flex items-center gap-1.5 shrink-0">
          {(
            [
              { id: 'online', label: 'Online' },
              { id: 'all', label: 'All' },
              { id: 'pending', label: 'Pending', count: incomingPending.length + outgoingPending.length },
              { id: 'blocked', label: 'Blocked' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                tab === t.id
                  ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]'
                  : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)] hover:text-[var(--vx-text-primary)]'
              }`}
            >
              <span>{t.label}</span>
              {'count' in t && (t.count || 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[var(--vx-red)] text-white text-[10px] font-bold tabular-nums">
                  {t.count}
                </span>
              )}
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              setTab('add');
              setAddFeedback(null);
            }}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'add'
                ? 'bg-[var(--vx-green)]/20 text-[var(--vx-green)]'
                : 'bg-[var(--vx-green)] text-white hover:opacity-90'
            }`}
          >
            Add Friend
          </button>
        </div>
      </header>

      {/* Main Content + Active Now Sidebar */}
      <div className="flex-1 flex min-h-0">
        <div className="flex-1 flex flex-col min-w-0 p-5 overflow-y-auto">
          {tab === 'add' ? (
            <div className="max-w-2xl space-y-5">
              <div>
                <h2 className="font-display font-bold text-lg mb-1">Add Friend</h2>
                <p className="text-xs text-[var(--vx-text-secondary)]">
                  Add friends anywhere across devices and WiFi using their exact Vortex username (e.g. <span className="font-mono">@{currentUser.username}</span>).
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)]">
                    Your Shareable @username
                  </div>
                  <div className="font-mono text-sm font-semibold text-[var(--vx-text-primary)] truncate">
                    @{currentUser.username}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(currentUser.username).catch(() => {});
                    setCopiedHandle(true);
                    setTimeout(() => setCopiedHandle(false), 1800);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {copiedHandle ? <Check className="w-3.5 h-3.5 text-[var(--vx-green)]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedHandle ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <form
                onSubmit={handleAddSubmit}
                className="flex items-center gap-2 p-2 rounded-xl bg-[var(--vx-input)] border border-[var(--vx-border)] focus-within:border-[var(--vx-accent)]"
              >
                <input
                  type="text"
                  value={addUsername}
                  onChange={(e) => setAddUsername(e.target.value)}
                  placeholder="Enter a friend's @username"
                  className="flex-1 bg-transparent px-2 py-1.5 text-sm focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingReq}
                  className="px-4 py-2 rounded-lg bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  {sendingReq ? 'Sending...' : 'Send Friend Request'}
                </button>
              </form>

              {addFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs border ${
                    addFeedback.ok
                      ? 'bg-[var(--vx-green)]/10 border-[var(--vx-green)]/30 text-[var(--vx-green)]'
                      : 'bg-[var(--vx-red)]/10 border-[var(--vx-red)]/30 text-[var(--vx-red)]'
                  }`}
                >
                  {addFeedback.message}
                </div>
              )}

              {discoverableAccounts.length > 0 && (
                <div className="pt-4 border-t border-[var(--vx-border)]">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-3">
                    People on Vortex you can add
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {discoverableAccounts.map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between p-3 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={u.avatar} name={u.displayName} size="sm" status={u.presence} showStatus />
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{u.displayName}</div>
                            <div className="text-xs text-[var(--vx-text-muted)] truncate">@{u.username}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onSendFriendRequestByUsername(u.username);
                            setAddFeedback(res);
                          }}
                          className="p-2 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-accent)] hover:text-white transition-colors cursor-pointer shrink-0"
                          title={`Add @${u.username}`}
                        >
                          <UserPlus className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="relative mb-4">
                <Search className="w-4 h-4 text-[var(--vx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search friends..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm focus:outline-none focus:border-[var(--vx-accent)]"
                />
              </div>

              {(tab === 'online' || tab === 'all') && (
                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-2 tabular-nums">
                    {tab === 'online' ? 'Online' : 'All Friends'} —{' '}
                    {filterList(tab === 'online' ? onlineFriends : acceptedFriends).length}
                  </div>
                  {filterList(tab === 'online' ? onlineFriends : acceptedFriends).length === 0 ? (
                    <div className="py-12 text-center text-sm text-[var(--vx-text-muted)] space-y-2">
                      <div>No friends found in this view.</div>
                      <button
                        type="button"
                        onClick={() => setTab('add')}
                        className="px-4 py-2 rounded-lg bg-[var(--vx-accent)] text-white text-xs font-semibold cursor-pointer"
                      >
                        Add a Friend
                      </button>
                    </div>
                  ) : (
                    filterList(tab === 'online' ? onlineFriends : acceptedFriends).map(({ friendship, user }) => (
                      <div
                        key={friendship.id}
                        className="flex items-center justify-between px-3 py-2.5 rounded-xl border-t border-[var(--vx-border)] hover:bg-[var(--vx-hover)] transition-colors group"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProfile(user.id)}
                          className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                        >
                          <Avatar
                            src={user.avatar}
                            name={user.displayName}
                            size="md"
                            status={user.presence}
                            showStatus
                            ringBg="var(--vx-main)"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold truncate">{user.displayName}</span>
                              <span className="text-xs text-[var(--vx-text-muted)] opacity-0 group-hover:opacity-100 transition-opacity">
                                @{user.username}
                              </span>
                            </div>
                            <div className="text-xs text-[var(--vx-text-secondary)] truncate">
                              {user.activity || getPresenceLabel(user.presence)}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onStartDM(user.id)}
                            title="Message"
                            className="w-9 h-9 rounded-full bg-[var(--vx-surface)] hover:bg-[var(--vx-active)] flex items-center justify-center text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFriend(friendship.id)}
                            title="Remove Friend"
                            className="w-9 h-9 rounded-full bg-[var(--vx-surface)] hover:bg-[#f23f43]/20 flex items-center justify-center text-[var(--vx-text-secondary)] hover:text-[#f23f43] cursor-pointer"
                          >
                            <UserMinus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onBlockUser(user.id)}
                            title="Block User"
                            className="w-9 h-9 rounded-full bg-[var(--vx-surface)] hover:bg-[#f23f43]/20 flex items-center justify-center text-[var(--vx-text-secondary)] hover:text-[#f23f43] cursor-pointer"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'pending' && (
                <div className="space-y-6">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-2 tabular-nums">
                      Incoming Requests — {filterList(incomingPending).length}
                    </div>
                    {filterList(incomingPending).length === 0 ? (
                      <div className="text-xs text-[var(--vx-text-muted)] py-3">No incoming friend requests.</div>
                    ) : (
                      filterList(incomingPending).map(({ friendship, user }) => (
                        <div
                          key={friendship.id}
                          className="flex items-center justify-between px-3 py-2.5 rounded-xl border-t border-[var(--vx-border)] hover:bg-[var(--vx-hover)]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar src={user.avatar} name={user.displayName} size="md" />
                            <div>
                              <div className="text-sm font-semibold">{user.displayName}</div>
                              <div className="text-xs text-[var(--vx-text-muted)]">Incoming Friend Request · @{user.username}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onAcceptRequest(friendship.id)}
                              title="Accept"
                              className="w-9 h-9 rounded-full bg-[var(--vx-surface)] hover:bg-[var(--vx-green)] hover:text-white flex items-center justify-center text-[var(--vx-green)] cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeclineOrCancelRequest(friendship.id)}
                              title="Decline"
                              className="w-9 h-9 rounded-full bg-[var(--vx-surface)] hover:bg-[#f23f43] hover:text-white flex items-center justify-center text-[#f23f43] cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-2 tabular-nums">
                      Outgoing Requests — {filterList(outgoingPending).length}
                    </div>
                    {filterList(outgoingPending).length === 0 ? (
                      <div className="text-xs text-[var(--vx-text-muted)] py-3">No outgoing friend requests.</div>
                    ) : (
                      filterList(outgoingPending).map(({ friendship, user }) => (
                        <div
                          key={friendship.id}
                          className="flex items-center justify-between px-3 py-2.5 rounded-xl border-t border-[var(--vx-border)] hover:bg-[var(--vx-hover)]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar src={user.avatar} name={user.displayName} size="md" />
                            <div>
                              <div className="text-sm font-semibold">{user.displayName}</div>
                              <div className="text-xs text-[var(--vx-text-muted)]">Outgoing Friend Request · @{user.username}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeclineOrCancelRequest(friendship.id)}
                            title="Cancel Request"
                            className="w-9 h-9 rounded-full bg-[var(--vx-surface)] hover:bg-[#f23f43] hover:text-white flex items-center justify-center text-[var(--vx-text-secondary)] cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'blocked' && (
                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-2 tabular-nums">
                    Blocked Users — {filterList(blockedList).length}
                  </div>
                  {filterList(blockedList).length === 0 ? (
                    <div className="text-xs text-[var(--vx-text-muted)] py-6 text-center">You haven’t blocked anyone.</div>
                  ) : (
                    filterList(blockedList).map(({ friendship, user }) => (
                      <div
                        key={friendship.id}
                        className="flex items-center justify-between px-3 py-2.5 rounded-xl border-t border-[var(--vx-border)]"
                      >
                        <div className="flex items-center gap-3">
                          <Avatar src={user.avatar} name={user.displayName} size="md" />
                          <div>
                            <div className="text-sm font-semibold">{user.displayName}</div>
                            <div className="text-xs text-[var(--vx-text-muted)]">Blocked</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUnblockUser(friendship.id)}
                          className="px-3 py-1.5 rounded-lg bg-[var(--vx-surface)] hover:bg-[var(--vx-active)] text-xs font-medium cursor-pointer flex items-center gap-1.5"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Unblock</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right Active Now Sidebar */}
        <aside className="hidden xl:flex w-80 shrink-0 border-l border-[var(--vx-border)] bg-[var(--vx-main)] p-5 flex-col overflow-y-auto">
          <h3 className="font-display font-bold text-base mb-4">Active Now</h3>
          {activeFriends.length === 0 ? (
            <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] text-center space-y-1">
              <div className="text-sm font-semibold">It’s quiet for now...</div>
              <div className="text-xs text-[var(--vx-text-muted)]">
                When a friend starts playing, listening, or joins voice, their live activity appears here.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {activeFriends.map(({ user }) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => onStartDM(user.id)}
                  className="w-full p-3.5 rounded-xl bg-[var(--vx-surface)] hover:bg-[var(--vx-hover)] border border-[var(--vx-border)] text-left transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar
                      src={user.avatar}
                      name={user.displayName}
                      size="sm"
                      status={user.presence}
                      showStatus
                      ringBg="var(--vx-surface)"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{user.displayName}</div>
                      <div className="text-xs text-[var(--vx-text-secondary)] truncate">
                        {user.activity || user.customStatus?.text}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

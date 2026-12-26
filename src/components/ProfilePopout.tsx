import React, { useEffect, useState } from 'react';
import { Check, MessageSquare, Send, Shield, UserCheck, UserPlus, X } from 'lucide-react';
import { FriendRelationship, Server, User } from '../types/vortex';
import { MarkdownRenderer } from '../utils/markdown';
import { Avatar, getPresenceLabel } from './Avatar';

interface ProfilePopoutProps {
  targetUser: User;
  currentUser: User;
  currentServer?: Server | null;
  allServers: Server[];
  allUsers: User[];
  friendships: FriendRelationship[];
  onClose: () => void;
  onSaveNote: (targetUserId: string, note: string) => void;
  onQuickMessage: (targetUserId: string, content: string) => void;
  onSendFriendRequest: (targetUserId: string) => void;
  onAcceptFriend: (friendshipId: string) => void;
}

export const ProfilePopout: React.FC<ProfilePopoutProps> = ({
  targetUser,
  currentUser,
  currentServer,
  allServers,
  allUsers,
  friendships,
  onClose,
  onSaveNote,
  onQuickMessage,
  onSendFriendRequest,
  onAcceptFriend,
}) => {
  const [note, setNote] = useState(currentUser.privateNotes[targetUser.id] || '');
  const [quickMsg, setQuickMsg] = useState('');
  const [activeTab, setActiveTab] = useState<'about' | 'mutuals'>('about');

  useEffect(() => {
    setNote(currentUser.privateNotes[targetUser.id] || '');
  }, [targetUser.id, currentUser.privateNotes]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isSelf = targetUser.id === currentUser.id;
  const activeCustomStatus =
    targetUser.customStatus &&
    (!targetUser.customStatus.expiresAt || targetUser.customStatus.expiresAt > Date.now())
      ? targetUser.customStatus
      : null;

  const memberRecord = currentServer?.members.find((m) => m.userId === targetUser.id);
  const memberRoles = currentServer
    ? currentServer.roles
        .filter((r) => memberRecord?.roleIds.includes(r.id))
        .sort((a, b) => b.position - a.position)
    : [];

  const mutualServers = allServers.filter(
    (s) =>
      s.members.some((m) => m.userId === currentUser.id) &&
      s.members.some((m) => m.userId === targetUser.id)
  );

  const getAcceptedFriendIds = (uid: string) =>
    new Set(
      friendships
        .filter((f) => f.status === 'accepted' && (f.fromUserId === uid || f.toUserId === uid))
        .map((f) => (f.fromUserId === uid ? f.toUserId : f.fromUserId))
    );

  const myFriends = getAcceptedFriendIds(currentUser.id);
  const theirFriends = getAcceptedFriendIds(targetUser.id);
  const mutualFriends = allUsers.filter(
    (u) => u.id !== currentUser.id && u.id !== targetUser.id && myFriends.has(u.id) && theirFriends.has(u.id)
  );

  const existingFriendship = friendships.find(
    (f) =>
      (f.fromUserId === currentUser.id && f.toUserId === targetUser.id) ||
      (f.fromUserId === targetUser.id && f.toUserId === currentUser.id)
  );

  const bannerStyle: React.CSSProperties =
    targetUser.bannerType === 'image'
      ? { backgroundImage: `url(${targetUser.banner})`, backgroundSize: 'cover', backgroundPosition: 'center' }
      : { background: targetUser.banner || '#5865F2' };

  const handleSendQuickDM = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickMsg.trim()) return;
    onQuickMessage(targetUser.id, quickMsg.trim());
    setQuickMsg('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] rounded-2xl overflow-hidden bg-[var(--vx-elevated)] border border-[var(--vx-border)] shadow-2xl animate-vx-pop text-[var(--vx-text-primary)]"
      >
        {/* Banner */}
        <div className="h-28 relative" style={bannerStyle}>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Avatar + Action Row */}
        <div className="px-4 pb-4 relative">
          <div className="flex items-end justify-between -mt-10 mb-3">
            <div className="p-1.5 rounded-full bg-[var(--vx-elevated)]">
              <Avatar
                src={targetUser.avatar}
                name={targetUser.displayName}
                size="xl"
                status={targetUser.presence}
                showStatus
                ringBg="var(--vx-elevated)"
              />
            </div>

            {!isSelf && (
              <div className="flex items-center gap-2 pb-1">
                {!existingFriendship && (
                  <button
                    type="button"
                    onClick={() => onSendFriendRequest(targetUser.id)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--vx-green)] hover:opacity-90 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add Friend</span>
                  </button>
                )}
                {existingFriendship?.status === 'pending' &&
                  existingFriendship.toUserId === currentUser.id && (
                    <button
                      type="button"
                      onClick={() => onAcceptFriend(existingFriendship.id)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--vx-green)] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Accept</span>
                    </button>
                  )}
                {existingFriendship?.status === 'pending' &&
                  existingFriendship.fromUserId === currentUser.id && (
                    <span className="px-2.5 py-1 rounded-lg bg-[var(--vx-input)] text-xs text-[var(--vx-text-secondary)]">
                      Pending
                    </span>
                  )}
                {existingFriendship?.status === 'accepted' && (
                  <span className="px-2.5 py-1 rounded-lg bg-[var(--vx-input)] text-xs text-[var(--vx-text-secondary)] flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-[var(--vx-green)]" />
                    <span>Friends</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Card Body */}
          <div className="rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] p-3.5 space-y-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display font-bold text-lg leading-tight">{targetUser.displayName}</h3>
                {targetUser.isBot && (
                  <span className="px-1.5 py-0.5 rounded bg-[#5865f2] text-white text-[10px] font-semibold uppercase tracking-wide">
                    Guide
                  </span>
                )}
              </div>
              <div className="text-xs text-[var(--vx-text-secondary)] flex items-center gap-1.5 mt-0.5 tabular-nums">
                <span>@{targetUser.username}#{targetUser.discriminator}</span>
                <span>·</span>
                <span>{getPresenceLabel(targetUser.presence)}</span>
              </div>

              {activeCustomStatus && (
                <div className="mt-2 text-xs text-[var(--vx-text-primary)] bg-[var(--vx-main)] px-2.5 py-1.5 rounded-lg flex items-center gap-2">
                  <span>{activeCustomStatus.emoji}</span>
                  <span className="truncate">{activeCustomStatus.text}</span>
                </div>
              )}

              {targetUser.activity && (
                <div className="mt-1.5 text-xs text-[var(--vx-text-secondary)]">
                  Activity: <span className="text-[var(--vx-text-primary)] font-medium">{targetUser.activity}</span>
                </div>
              )}
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-4 border-b border-[var(--vx-border)] text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveTab('about')}
                className={`pb-2 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'about'
                    ? 'border-[var(--vx-accent)] text-[var(--vx-text-primary)]'
                    : 'border-transparent text-[var(--vx-text-muted)] hover:text-[var(--vx-text-secondary)]'
                }`}
              >
                User Info
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('mutuals')}
                className={`pb-2 border-b-2 transition-colors cursor-pointer tabular-nums ${
                  activeTab === 'mutuals'
                    ? 'border-[var(--vx-accent)] text-[var(--vx-text-primary)]'
                    : 'border-transparent text-[var(--vx-text-muted)] hover:text-[var(--vx-text-secondary)]'
                }`}
              >
                Mutuals ({mutualServers.length + mutualFriends.length})
              </button>
            </div>

            {activeTab === 'about' ? (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-1">
                    About Me
                  </div>
                  <div className="text-xs text-[var(--vx-text-secondary)]">
                    {targetUser.bio ? (
                      <MarkdownRenderer content={targetUser.bio} users={allUsers} />
                    ) : (
                      <span className="italic text-[var(--vx-text-muted)]">No bio yet.</span>
                    )}
                  </div>
                </div>

                {memberRoles.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-1.5">
                      Roles in {currentServer?.name}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {memberRoles.map((role) => (
                        <span
                          key={role.id}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs bg-[var(--vx-main)] border border-[var(--vx-border)]"
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: role.color }} />
                          <span>{role.badge} {role.name}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {!isSelf && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-1">
                      Note (Only visible to you)
                    </div>
                    <textarea
                      rows={2}
                      value={note}
                      onChange={(e) => {
                        setNote(e.target.value);
                        onSaveNote(targetUser.id, e.target.value);
                      }}
                      placeholder="Click to add a private note..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--vx-main)] border border-[var(--vx-border)] text-xs text-[var(--vx-text-primary)] placeholder-[var(--vx-text-muted)] focus:outline-none focus:border-[var(--vx-accent)] resize-none"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-1.5">
                    Mutual Servers ({mutualServers.length})
                  </div>
                  {mutualServers.length === 0 ? (
                    <div className="text-xs text-[var(--vx-text-muted)]">No servers in common.</div>
                  ) : (
                    <div className="space-y-1">
                      {mutualServers.map((s) => (
                        <div key={s.id} className="flex items-center gap-2 text-xs py-1">
                          <Shield className="w-3.5 h-3.5 text-[var(--vx-text-muted)]" />
                          <span className="font-medium truncate">{s.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] mb-1.5">
                    Mutual Friends ({mutualFriends.length})
                  </div>
                  {mutualFriends.length === 0 ? (
                    <div className="text-xs text-[var(--vx-text-muted)]">No mutual friends.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {mutualFriends.map((f) => (
                        <div key={f.id} className="flex items-center gap-2 text-xs">
                          <Avatar src={f.avatar} name={f.displayName} size="xs" />
                          <span>{f.displayName}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {!isSelf && (
              <form onSubmit={handleSendQuickDM} className="pt-1 flex items-center gap-2">
                <div className="relative flex-1">
                  <MessageSquare className="w-3.5 h-3.5 text-[var(--vx-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={quickMsg}
                    onChange={(e) => setQuickMsg(e.target.value)}
                    placeholder={`Message @${targetUser.username}`}
                    className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--vx-main)] border border-[var(--vx-border)] text-xs text-[var(--vx-text-primary)] placeholder-[var(--vx-text-muted)] focus:outline-none focus:border-[var(--vx-accent)]"
                  />
                </div>
                <button
                  type="submit"
                  aria-label="Send direct message"
                  className="p-2 rounded-lg bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { Role, Server, User } from '../types/vortex';
import { Avatar } from './Avatar';

interface MemberListSidebarProps {
  server: Server;
  users: User[];
  onSelectUser: (userId: string) => void;
}

export const MemberListSidebar: React.FC<MemberListSidebarProps> = ({
  server,
  users,
  onSelectUser,
}) => {
  const memberEntries = server.members.flatMap((m) => {
    const user = users.find((u) => u.id === m.userId);
    if (!user) return [];
    const roles = server.roles
      .filter((r) => m.roleIds.includes(r.id))
      .sort((a, b) => b.position - a.position);
    const topRole = roles.length > 0 ? roles[0] : null;
    const hoistedRole = roles.find((r) => r.hoist) || null;
    return [{ member: m, user, topRole, hoistedRole }];
  });

  const hoistedRoles = server.roles
    .filter((r) => r.hoist)
    .sort((a, b) => b.position - a.position);

  const groups: { id: string; title: string; items: typeof memberEntries }[] = [];
  const assignedIds = new Set<string>();

  // Online members grouped by hoisted roles first
  hoistedRoles.forEach((role) => {
    const items = memberEntries.filter(
      (e) => e.user.presence !== 'invisible' && e.hoistedRole?.id === role.id
    );
    if (items.length > 0) {
      items.forEach((i) => assignedIds.add(i.user.id));
      groups.push({ id: role.id, title: `${role.name.toUpperCase()} — ${items.length}`, items });
    }
  });

  // Remaining Online members
  const remainingOnline = memberEntries.filter(
    (e) => e.user.presence !== 'invisible' && !assignedIds.has(e.user.id)
  );
  if (remainingOnline.length > 0) {
    groups.push({
      id: 'online',
      title: `ONLINE — ${remainingOnline.length}`,
      items: remainingOnline,
    });
  }

  // Offline / Invisible members
  const offline = memberEntries.filter((e) => e.user.presence === 'invisible');
  if (offline.length > 0) {
    groups.push({
      id: 'offline',
      title: `OFFLINE — ${offline.length}`,
      items: offline,
    });
  }

  return (
    <aside className="hidden lg:flex w-60 shrink-0 bg-[var(--vx-sidebar)] border-l border-[var(--vx-border)] flex-col overflow-y-auto px-2 py-4 space-y-5 select-none">
      {groups.map((grp) => (
        <div key={grp.id}>
          <div className="px-2 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] tabular-nums">
            {grp.title}
          </div>
          <div className="space-y-0.5">
            {grp.items.map(({ user, member, topRole }) => {
              const customStatus =
                user.customStatus &&
                (!user.customStatus.expiresAt || user.customStatus.expiresAt > Date.now())
                  ? user.customStatus
                  : null;
              const isOffline = user.presence === 'invisible';

              return (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => onSelectUser(user.id)}
                  className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[var(--vx-hover)] transition-colors text-left cursor-pointer ${
                    isOffline ? 'opacity-50' : ''
                  }`}
                >
                  <Avatar
                    src={user.avatar}
                    name={user.displayName}
                    size="sm"
                    status={user.presence}
                    showStatus
                    ringBg="var(--vx-sidebar)"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span
                        style={{ color: topRole && topRole.color !== '#949BA4' ? topRole.color : undefined }}
                        className="text-sm font-medium truncate"
                      >
                        {member.nickname || user.displayName}
                      </span>
                      {topRole?.badge && <span className="text-xs shrink-0">{topRole.badge}</span>}
                    </div>
                    {(customStatus || user.activity) && (
                      <div className="text-[11px] text-[var(--vx-text-muted)] truncate">
                        {customStatus ? `${customStatus.emoji} ${customStatus.text}` : user.activity}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </aside>
  );
};

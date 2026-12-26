import React, { useState } from 'react';
import { Compass, Plus, Zap } from 'lucide-react';
import { DMThread, Server, User } from '../types/vortex';
import { Avatar } from './Avatar';

interface ServerRailProps {
  currentUser: User;
  servers: Server[];
  dmThreads: DMThread[];
  users: User[];
  unreadTargets: Record<string, number>;
  activeView: { type: 'home' } | { type: 'dm'; dmId: string } | { type: 'server'; serverId: string };
  onSelectHome: () => void;
  onSelectDM: (dmId: string) => void;
  onSelectServer: (serverId: string) => void;
  onOpenCreateJoin: () => void;
  onOpenDiscovery: () => void;
}

const ServerIconButton: React.FC<{
  server: Server;
  isActive: boolean;
  unreadCount: number;
  onClick: () => void;
}> = ({ server, isActive, unreadCount, onClick }) => {
  const [imgErr, setImgErr] = useState(false);
  const initials = server.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative flex items-center justify-center w-full group">
      {/* Animated pill indicator */}
      <span
        className={`absolute left-0 w-1 bg-[var(--vx-text-primary)] rounded-r-full transition-all duration-150 ${
          isActive
            ? 'h-10 opacity-100'
            : unreadCount > 0
            ? 'h-2.5 opacity-100 group-hover:h-5'
            : 'h-0 opacity-0 group-hover:h-5 group-hover:opacity-100'
        }`}
      />
      <button
        type="button"
        onClick={onClick}
        title={`${server.name} (Invite: ${server.inviteCode})`}
        className={`w-12 h-12 overflow-hidden flex items-center justify-center transition-all duration-150 cursor-pointer relative ${
          isActive
            ? 'rounded-2xl bg-[var(--vx-accent)] text-white shadow-md'
            : 'rounded-[24px] hover:rounded-2xl bg-[var(--vx-main)] text-[var(--vx-text-primary)] hover:bg-[var(--vx-accent)] hover:text-white'
        }`}
      >
        {server.icon && !server.icon.startsWith('text:') && !imgErr ? (
          <img
            src={server.icon}
            alt={server.name}
            referrerPolicy="no-referrer"
            onError={() => setImgErr(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="font-display font-bold text-sm">{initials}</span>
        )}
      </button>
      {unreadCount > 0 && (
        <span className="absolute -bottom-0.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--vx-red)] text-white text-[10px] font-bold flex items-center justify-center border-2 border-[var(--vx-rail)] tabular-nums pointer-events-none">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </div>
  );
};

export const ServerRail: React.FC<ServerRailProps> = ({
  currentUser,
  servers,
  dmThreads,
  users,
  unreadTargets,
  activeView,
  onSelectHome,
  onSelectDM,
  onSelectServer,
  onOpenCreateJoin,
  onOpenDiscovery,
}) => {
  const isHomeActive = activeView.type === 'home' || activeView.type === 'dm';
  const unreadDMs = dmThreads.filter((dm) => (unreadTargets[dm.id] || 0) > 0);

  return (
    <nav
      aria-label="Servers"
      className="w-[72px] shrink-0 bg-[var(--vx-rail)] border-r border-[var(--vx-border)] py-3 flex flex-col items-center gap-2 overflow-y-auto no-scrollbar select-none"
    >
      {/* Home / Vortex Button */}
      <div className="relative flex items-center justify-center w-full group">
        <span
          className={`absolute left-0 w-1 bg-[var(--vx-text-primary)] rounded-r-full transition-all duration-150 ${
            isHomeActive ? 'h-10 opacity-100' : 'h-0 opacity-0 group-hover:h-5 group-hover:opacity-100'
          }`}
        />
        <button
          type="button"
          onClick={onSelectHome}
          title="Home & Direct Messages"
          className={`w-12 h-12 flex items-center justify-center transition-all duration-150 cursor-pointer ${
            isHomeActive
              ? 'rounded-2xl bg-[var(--vx-accent)] text-white shadow-md'
              : 'rounded-[24px] hover:rounded-2xl bg-[var(--vx-main)] text-[var(--vx-text-primary)] hover:bg-[var(--vx-accent)] hover:text-white'
          }`}
        >
          <Zap className="w-6 h-6" />
        </button>
      </div>

      {/* Unread DM quick avatars */}
      {unreadDMs.map((dm) => {
        const unread = unreadTargets[dm.id] || 0;
        const otherId = dm.participantIds.find((id) => id !== currentUser.id) || dm.participantIds[0];
        const otherUser = users.find((u) => u.id === otherId);
        const label = dm.type === 'group' ? dm.name || 'Group DM' : otherUser?.displayName || 'User';
        const isActive = activeView.type === 'dm' && activeView.dmId === dm.id;
        return (
          <div key={dm.id} className="relative flex items-center justify-center w-full group">
            <span
              className={`absolute left-0 w-1 bg-[var(--vx-text-primary)] rounded-r-full transition-all duration-150 ${
                isActive ? 'h-10 opacity-100' : 'h-2.5 opacity-100 group-hover:h-5'
              }`}
            />
            <button
              type="button"
              onClick={() => onSelectDM(dm.id)}
              title={label}
              className="cursor-pointer rounded-full transition-transform hover:scale-105"
            >
              <Avatar src={dm.icon || otherUser?.avatar || ''} name={label} size="md" />
            </button>
            <span className="absolute -bottom-0.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--vx-red)] text-white text-[10px] font-bold flex items-center justify-center border-2 border-[var(--vx-rail)] tabular-nums pointer-events-none">
              {unread}
            </span>
          </div>
        );
      })}

      {/* Separator */}
      <div className="w-8 h-[2px] rounded-full bg-[var(--vx-border)] my-1" />

      {/* Joined / Created Servers */}
      <div className="flex flex-col items-center gap-2 w-full">
        {servers.map((srv) => {
          const serverUnread = srv.channels.reduce((sum, ch) => sum + (unreadTargets[ch.id] || 0), 0);
          return (
            <ServerIconButton
              key={srv.id}
              server={srv}
              isActive={activeView.type === 'server' && activeView.serverId === srv.id}
              unreadCount={serverUnread}
              onClick={() => onSelectServer(srv.id)}
            />
          );
        })}
      </div>

      {/* Create or Join Server (+) */}
      <div className="relative flex items-center justify-center w-full group pt-1">
        <button
          type="button"
          onClick={onOpenCreateJoin}
          title="Create or Join a Server (6-Digit Invite)"
          className="w-12 h-12 rounded-[24px] hover:rounded-2xl bg-[var(--vx-main)] hover:bg-[var(--vx-green)] text-[var(--vx-green)] hover:text-white flex items-center justify-center transition-all duration-150 cursor-pointer"
        >
          <Plus className="w-6 h-6" />
        </button>
      </div>

      {/* Public Server Directory (Compass) */}
      <div className="relative flex items-center justify-center w-full group">
        <button
          type="button"
          onClick={onOpenDiscovery}
          title="Discover Public Servers"
          className="w-12 h-12 rounded-[24px] hover:rounded-2xl bg-[var(--vx-main)] hover:bg-[var(--vx-green)] text-[var(--vx-green)] hover:text-white flex items-center justify-center transition-all duration-150 cursor-pointer"
        >
          <Compass className="w-5 h-5" />
        </button>
      </div>
    </nav>
  );
};

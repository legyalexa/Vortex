import React, { useState } from 'react';
import { PresenceStatus } from '../types/vortex';

interface AvatarProps {
  src: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: PresenceStatus;
  showStatus?: boolean;
  speaking?: boolean;
  ringBg?: string;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
};

const STATUS_DOT_SIZE = {
  xs: 'w-2 h-2 border',
  sm: 'w-2.5 h-2.5 border-2',
  md: 'w-3 h-3 border-2',
  lg: 'w-4 h-4 border-[3px]',
  xl: 'w-5 h-5 border-[4px]',
};

export function getPresenceColor(status?: PresenceStatus): string {
  switch (status) {
    case 'online':
      return '#23A559';
    case 'idle':
      return '#F0B232';
    case 'dnd':
      return '#F23F43';
    case 'invisible':
    default:
      return '#80848E';
  }
}

export function getPresenceLabel(status?: PresenceStatus): string {
  switch (status) {
    case 'online':
      return 'Online';
    case 'idle':
      return 'Idle';
    case 'dnd':
      return 'Do Not Disturb';
    case 'invisible':
    default:
      return 'Offline';
  }
}

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  status,
  showStatus = false,
  speaking = false,
  ringBg = 'var(--vx-sidebar)',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const initials = (name || 'U')
    .split(/\s+/)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const isGenerated = !src || src.startsWith('gen:') || imgError;
  let bgColor = '#5865F2';
  let seed = name;
  if (src?.startsWith('gen:')) {
    const parts = src.split(':');
    seed = parts[1] || name;
    bgColor = parts[2] || '#5865F2';
  }

  // Deterministic geometric pattern overlay for generated avatars
  const hash = Array.from(seed).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const angle = (hash * 37) % 360;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full select-none transition-shadow duration-150 ${
        SIZE_MAP[size]
      } ${speaking ? 'ring-2 ring-[var(--vx-green)] ring-offset-2 ring-offset-[var(--vx-main)]' : ''} ${className}`}
    >
      {isGenerated ? (
        <div
          style={{
            background: `linear-gradient(${angle}deg, ${bgColor}, ${bgColor}cc)`,
          }}
          className="w-full h-full rounded-full flex items-center justify-center font-display font-bold text-white shadow-inner overflow-hidden relative"
        >
          <svg
            viewBox="0 0 40 40"
            className="absolute inset-0 w-full h-full opacity-20 pointer-events-none"
            aria-hidden="true"
          >
            <circle cx={(hash % 24) + 8} cy={((hash * 3) % 24) + 8} r="14" fill="#ffffff" />
            <rect
              x={((hash * 7) % 20) + 4}
              y={((hash * 5) % 20) + 4}
              width="12"
              height="12"
              rx="3"
              fill="#000000"
              transform={`rotate(${angle} 20 20)`}
            />
          </svg>
          <span className="relative z-10">{initials}</span>
        </div>
      ) : (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full rounded-full object-cover bg-[var(--vx-elevated)]"
        />
      )}

      {showStatus && status && (
        <span
          style={{
            backgroundColor: getPresenceColor(status),
            borderColor: ringBg,
          }}
          title={getPresenceLabel(status)}
          className={`absolute -bottom-0.5 -right-0.5 rounded-full ${STATUS_DOT_SIZE[size]} box-content`}
        >
          {status === 'dnd' && (
            <span className="absolute inset-x-[2px] top-1/2 -translate-y-1/2 h-[2px] bg-[#1e1f22] rounded-full" />
          )}
          {status === 'idle' && (
            <span
              style={{ backgroundColor: ringBg }}
              className="absolute -top-[1px] -left-[1px] w-[55%] h-[55%] rounded-full"
            />
          )}
        </span>
      )}
    </div>
  );
};

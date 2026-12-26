import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Channel, CustomEmoji, Role, User } from '../types/vortex';

interface MarkdownRendererProps {
  content: string;
  users: User[];
  channels?: Channel[];
  roles?: Role[];
  customEmojis?: CustomEmoji[];
  onMentionUserClick?: (userId: string, event: React.MouseEvent) => void;
  onChannelClick?: (channelId: string) => void;
}

const SpoilerSpan: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((r) => !r);
      }}
      title={revealed ? 'Click to hide spoiler' : 'Spoiler — click to reveal'}
      className={`inline-block rounded px-1.5 py-0.5 transition-all duration-150 ${
        revealed
          ? 'bg-white/10 text-inherit'
          : 'bg-[var(--vx-elevated)] text-transparent select-none hover:bg-black/70 cursor-pointer'
      }`}
    >
      <span className={revealed ? '' : 'blur-[5px] opacity-0'}>{children}</span>
    </button>
  );
};

const CodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Lightweight safe token coloring for code lines
  const highlightLine = (line: string, idx: number) => {
    const tokens = line.split(/(\b(?:const|let|var|function|async|await|return|export|import|from|if|else|interface|type|class|new|true|false|null|undefined)\b|"[^"]*"|'[^']*'|`[^`]*`|\b\d+\b|\/\/.*$)/g);
    return (
      <div key={idx} className="leading-relaxed">
        {tokens.map((tok, i) => {
          if (!tok) return null;
          if (/^\/\/.*/.test(tok)) {
            return <span key={i} className="text-slate-500 italic">{tok}</span>;
          }
          if (/^(const|let|var|function|async|await|return|export|import|from|if|else|interface|type|class|new)$/.test(tok)) {
            return <span key={i} className="text-indigo-400 font-medium">{tok}</span>;
          }
          if (/^(true|false|null|undefined)$/.test(tok)) {
            return <span key={i} className="text-amber-400">{tok}</span>;
          }
          if (/^(".*"|'.*'|`.*`)$/.test(tok)) {
            return <span key={i} className="text-emerald-400">{tok}</span>;
          }
          if (/^\d+$/.test(tok)) {
            return <span key={i} className="text-amber-300">{tok}</span>;
          }
          return <span key={i}>{tok}</span>;
        })}
      </div>
    );
  };

  return (
    <div className="my-1.5 rounded-lg overflow-hidden border border-[var(--vx-border)] bg-[var(--vx-elevated)] max-w-2xl">
      <div className="flex items-center justify-between px-3 py-1.5 bg-black/25 border-b border-[var(--vx-border)] text-xs text-[var(--vx-text-muted)]">
        <span className="font-mono uppercase tracking-wider text-[11px]">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-white/10 text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[var(--vx-green)]" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy Code'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[13px] font-mono text-slate-200">
        <code>{code.split('\n').map((line, i) => highlightLine(line, i))}</code>
      </pre>
    </div>
  );
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  users,
  channels = [],
  roles = [],
  customEmojis = [],
  onMentionUserClick,
  onChannelClick,
}) => {
  // First split by fenced code blocks ```lang\n...\n```
  const codeBlockRegex = /```(\w*)\n?([\s\S]*?)```/g;
  const segments: { type: 'text' | 'code'; content: string; lang?: string }[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: content.slice(lastIndex, match.index) });
    }
    segments.push({ type: 'code', lang: match[1] || 'text', content: match[2].replace(/\n$/, '') });
    lastIndex = codeBlockRegex.lastIndex;
  }
  if (lastIndex < content.length) {
    segments.push({ type: 'text', content: content.slice(lastIndex) });
  }

  const renderInline = (text: string, keyPrefix: string): React.ReactNode[] => {
    // Tokenize spoilers, inline code, bold, italic, strikethrough, urls, mentions, channels, :emojis:
    const inlinePattern =
      /(\|\|[^|]+?\|\||`[^`]+?`|\*\*[^*]+?\*\*|~~[^~]+?~~|\*[^*]+?\*|https?:\/\/[^\s<]+|@[a-zA-Z0-9_]+|#[a-zA-Z0-9_-]+|:[a-zA-Z0-9_]+:)/g;

    const parts = text.split(inlinePattern);
    return parts.map((part, idx) => {
      if (!part) return null;
      const key = `${keyPrefix}-${idx}`;

      if (part.startsWith('||') && part.endsWith('||') && part.length > 4) {
        return <SpoilerSpan key={key}>{renderInline(part.slice(2, -2), key)}</SpoilerSpan>;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code
            key={key}
            className="px-1.5 py-0.5 mx-0.5 rounded bg-[var(--vx-elevated)] font-mono text-[0.86em] text-[var(--vx-text-primary)] border border-[var(--vx-border)]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={key} className="font-semibold text-[var(--vx-text-primary)]">{renderInline(part.slice(2, -2), key)}</strong>;
      }
      if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
        return <del key={key} className="line-through opacity-75">{renderInline(part.slice(2, -2), key)}</del>;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return <em key={key} className="italic">{renderInline(part.slice(1, -1), key)}</em>;
      }
      if (/^https?:\/\//.test(part)) {
        return (
          <a
            key={key}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[#00a8fc] hover:underline break-all"
          >
            {part}
          </a>
        );
      }
      if (part.startsWith('@')) {
        const handle = part.slice(1).toLowerCase();
        if (handle === 'everyone' || handle === 'here') {
          return (
            <span
              key={key}
              className="inline-block rounded px-1 font-medium bg-[var(--vx-mention-bg)] text-[#f0b232]"
            >
              {part}
            </span>
          );
        }
        const matchedUser = users.find((u) => u.username.toLowerCase() === handle);
        if (matchedUser) {
          return (
            <button
              key={key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMentionUserClick?.(matchedUser.id, e);
              }}
              className="inline-block rounded px-1 font-medium bg-[#5865f2]/20 text-[#949cf7] hover:bg-[#5865f2] hover:text-white transition-colors"
            >
              @{matchedUser.displayName}
            </button>
          );
        }
        const matchedRole = roles.find((r) => r.name.toLowerCase().replace(/\s+/g, '') === handle);
        if (matchedRole) {
          return (
            <span
              key={key}
              style={{ backgroundColor: `${matchedRole.color}22`, color: matchedRole.color }}
              className="inline-block rounded px-1 font-medium"
            >
              @{matchedRole.name}
            </span>
          );
        }
      }
      if (part.startsWith('#')) {
        const chName = part.slice(1).toLowerCase();
        const matchedChannel = channels.find((c) => c.name.toLowerCase() === chName);
        if (matchedChannel) {
          return (
            <button
              key={key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChannelClick?.(matchedChannel.id);
              }}
              className="inline-block rounded px-1 font-medium bg-[#5865f2]/20 text-[#949cf7] hover:bg-[#5865f2] hover:text-white transition-colors"
            >
              #{matchedChannel.name}
            </button>
          );
        }
      }
      if (part.startsWith(':') && part.endsWith(':') && part.length > 2) {
        const name = part.slice(1, -1).toLowerCase();
        const custom = customEmojis.find((e) => e.name.toLowerCase() === name);
        if (custom) {
          return (
            <span key={key} title={`:${custom.name}:`} className="inline-block align-middle text-[1.15em]">
              {custom.symbol}
            </span>
          );
        }
        const builtinMap: Record<string, string> = {
          fire: '🔥',
          heart: '❤️',
          thumbsup: '👍',
          rocket: '🚀',
          sparkles: '✨',
          eyes: '👀',
          laughing: '😂',
          party: '🎉',
          check: '✅',
          wave: '👋',
        };
        if (builtinMap[name]) {
          return <span key={key}>{builtinMap[name]}</span>;
        }
      }

      return <React.Fragment key={key}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1 text-[0.95em] leading-[1.45] break-words">
      {segments.map((seg, sIdx) => {
        if (seg.type === 'code') {
          return <CodeBlock key={sIdx} language={seg.lang || 'text'} code={seg.content} />;
        }

        const lines = seg.content.split('\n');
        return (
          <div key={sIdx} className="space-y-0.5">
            {lines.map((line, lIdx) => {
              const key = `${sIdx}-${lIdx}`;
              if (line.startsWith('### ')) {
                return (
                  <h4 key={key} className="text-base font-bold font-display text-[var(--vx-text-primary)] pt-1">
                    {renderInline(line.slice(4), key)}
                  </h4>
                );
              }
              if (line.startsWith('## ')) {
                return (
                  <h3 key={key} className="text-lg font-bold font-display text-[var(--vx-text-primary)] pt-1">
                    {renderInline(line.slice(3), key)}
                  </h3>
                );
              }
              if (line.startsWith('# ')) {
                return (
                  <h2 key={key} className="text-xl font-extrabold font-display text-[var(--vx-text-primary)] pt-1">
                    {renderInline(line.slice(2), key)}
                  </h2>
                );
              }
              if (line.startsWith('> ')) {
                return (
                  <div key={key} className="flex items-stretch gap-2.5 my-0.5 pl-1">
                    <span className="w-1 rounded-full bg-[var(--vx-text-muted)]/60 shrink-0" />
                    <div className="text-[var(--vx-text-secondary)]">{renderInline(line.slice(2), key)}</div>
                  </div>
                );
              }
              if (line.startsWith('- ') || line.startsWith('* ')) {
                return (
                  <div key={key} className="flex items-start gap-2 pl-2">
                    <span className="text-[var(--vx-text-muted)] select-none">•</span>
                    <div>{renderInline(line.slice(2), key)}</div>
                  </div>
                );
              }
              if (!line.trim()) {
                return <div key={key} className="h-2" />;
              }
              return <div key={key}>{renderInline(line, key)}</div>;
            })}
          </div>
        );
      })}
    </div>
  );
};

export function extractFirstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<]+/);
  return match ? match[0] : null;
}

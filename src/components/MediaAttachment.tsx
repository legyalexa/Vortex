import React from 'react';
import { Download, FileText, Film, Maximize2, Music } from 'lucide-react';
import { Attachment } from '../types/vortex';

const AUDIO_EXTS = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i;
const VIDEO_EXTS = /\.(mp4|webm|mov|m4v|ogv)$/i;
const IMAGE_EXTS = /\.(png|jpe?g|webp|bmp|svg|avif)$/i;
const GIF_EXTS = /\.gif$/i;

export function detectAttachmentType(file: File): Attachment['type'] {
  const mime = (file.type || '').toLowerCase();
  const name = file.name || '';
  if (mime === 'image/gif' || GIF_EXTS.test(name)) return 'gif';
  if (mime.startsWith('image/') || IMAGE_EXTS.test(name)) return 'image';
  if (mime.startsWith('audio/') || AUDIO_EXTS.test(name)) return 'audio';
  if (mime.startsWith('video/') || VIDEO_EXTS.test(name)) return 'video';
  return 'file';
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MediaAttachmentCard: React.FC<{
  att: Attachment;
  onOpenLightbox: (url: string, caption?: string, mediaType?: 'image' | 'video') => void;
}> = ({ att, onOpenLightbox }) => {
  const resolvedType: Attachment['type'] =
    att.type === 'audio' || att.type === 'video' || att.type === 'image' || att.type === 'gif'
      ? att.type
      : AUDIO_EXTS.test(att.name)
      ? 'audio'
      : VIDEO_EXTS.test(att.name)
      ? 'video'
      : GIF_EXTS.test(att.name)
      ? 'gif'
      : IMAGE_EXTS.test(att.name)
      ? 'image'
      : 'file';

  if (resolvedType === 'image' || resolvedType === 'gif') {
    return (
      <button
        type="button"
        onClick={() => onOpenLightbox(att.url, att.name, 'image')}
        className="rounded-xl overflow-hidden border border-[var(--vx-border)] max-w-sm max-h-72 cursor-zoom-in hover:brightness-105 transition"
      >
        <img
          src={att.url}
          alt={att.name}
          className="max-h-72 object-cover"
          referrerPolicy="no-referrer"
        />
      </button>
    );
  }

  if (resolvedType === 'audio') {
    return (
      <div className="w-full max-w-md rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] p-3 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[var(--vx-accent)]/15 text-[var(--vx-accent)] flex items-center justify-center shrink-0">
            <Music className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate">{att.name}</div>
            <div className="text-[11px] text-[var(--vx-text-muted)] tabular-nums">
              Audio · {formatFileSize(att.size)}
            </div>
          </div>
          <a
            href={att.url}
            download={att.name}
            title="Download Audio"
            className="p-1.5 rounded-lg hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] shrink-0"
          >
            <Download className="w-4 h-4" />
          </a>
        </div>
        <audio controls preload="metadata" src={att.url} className="w-full h-9" />
      </div>
    );
  }

  if (resolvedType === 'video') {
    return (
      <div className="w-full max-w-lg rounded-xl overflow-hidden bg-[#0b0c0e] border border-[var(--vx-border)]">
        <video
          controls
          preload="metadata"
          playsInline
          src={att.url}
          className="w-full max-h-80 bg-black block"
        />
        <div className="px-3 py-2 bg-[var(--vx-surface)] border-t border-[var(--vx-border)] flex items-center gap-2.5">
          <Film className="w-4 h-4 text-[var(--vx-accent)] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate">{att.name}</div>
            <div className="text-[11px] text-[var(--vx-text-muted)] tabular-nums">
              Video · {formatFileSize(att.size)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenLightbox(att.url, att.name, 'video')}
            title="Expand Video"
            className="p-1.5 rounded-lg hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] cursor-pointer shrink-0"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <a
            href={att.url}
            download={att.name}
            title="Download Video"
            className="p-1.5 rounded-lg hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)] hover:text-[var(--vx-text-primary)] shrink-0"
          >
            <Download className="w-4 h-4" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <a
      href={att.url}
      download={att.name}
      className="flex items-center gap-3 p-3 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] hover:bg-[var(--vx-active)] max-w-xs"
    >
      <FileText className="w-7 h-7 text-[var(--vx-accent)] shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold truncate">{att.name}</div>
        <div className="text-[11px] text-[var(--vx-text-muted)] tabular-nums">
          {formatFileSize(att.size)}
        </div>
      </div>
      <Download className="w-4 h-4 text-[var(--vx-text-secondary)] shrink-0" />
    </a>
  );
};

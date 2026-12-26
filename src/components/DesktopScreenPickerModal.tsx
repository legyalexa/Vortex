import React, { useMemo, useState } from 'react';
import { AppWindow, Monitor, RefreshCw, Volume2, X } from 'lucide-react';
import type { DesktopSource } from '../vite-env';

interface DesktopScreenPickerModalProps {
  sources: DesktopSource[];
  loading: boolean;
  onRefresh: () => void;
  onSelect: (source: DesktopSource, shareAudio: boolean) => void;
  onClose: () => void;
}

export const DesktopScreenPickerModal: React.FC<DesktopScreenPickerModalProps> = ({
  sources,
  loading,
  onRefresh,
  onSelect,
  onClose,
}) => {
  const [tab, setTab] = useState<'screens' | 'windows'>('screens');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shareAudio, setShareAudio] = useState(false);

  const screens = useMemo(() => sources.filter((s) => s.isScreen), [sources]);
  const windows = useMemo(() => sources.filter((s) => !s.isScreen), [sources]);
  const visible = tab === 'screens' ? screens : windows;

  const activeSource =
    sources.find((s) => s.id === selectedId) || visible[0] || sources[0] || null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-[#1e1f22] border border-white/10 text-white shadow-2xl flex flex-col overflow-hidden animate-vx-pop"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-lg">Share Your Screen</h3>
            <p className="text-xs text-[#b5bac1]">
              Choose a screen or application window to stream live.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] disabled:opacity-50 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 pt-3 border-b border-white/10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('screens')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'screens'
                ? 'border-[#5865f2] text-white'
                : 'border-transparent text-[#80848e] hover:text-[#dbdee1]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Screens ({screens.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('windows')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'windows'
                ? 'border-[#5865f2] text-white'
                : 'border-transparent text-[#80848e] hover:text-[#dbdee1]'
            }`}
          >
            <AppWindow className="w-3.5 h-3.5" />
            <span>Windows ({windows.length})</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading && sources.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#80848e]">
              Loading available screens and windows...
            </div>
          ) : visible.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#80848e]">
              No {tab} available to capture. Try refreshing or switching tabs.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              {visible.map((source) => {
                const isSelected = activeSource?.id === source.id;
                return (
                  <button
                    key={source.id}
                    type="button"
                    onClick={() => setSelectedId(source.id)}
                    onDoubleClick={() => onSelect(source, shareAudio)}
                    className={`rounded-xl overflow-hidden border text-left cursor-pointer transition-all bg-[#111215] ${
                      isSelected
                        ? 'border-[#5865f2] ring-2 ring-[#5865f2]/40'
                        : 'border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="aspect-video bg-black flex items-center justify-center overflow-hidden">
                      {source.thumbnail ? (
                        <img
                          src={source.thumbnail}
                          alt={source.name}
                          className="w-full h-full object-cover"
                        />
                      ) : source.isScreen ? (
                        <Monitor className="w-8 h-8 text-[#80848e]" />
                      ) : (
                        <AppWindow className="w-8 h-8 text-[#80848e]" />
                      )}
                    </div>
                    <div className="px-3 py-2 text-xs font-medium truncate text-[#e3e5e8]">
                      {source.name}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 bg-[#18191d] flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-[#b5bac1] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={shareAudio}
              onChange={(e) => setShareAudio(e.target.checked)}
              className="w-4 h-4 accent-[#5865f2]"
            />
            <Volume2 className="w-3.5 h-3.5" />
            <span>Share system audio (if supported)</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!activeSource}
              onClick={() => activeSource && onSelect(activeSource, shareAudio)}
              className="px-4 py-2 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-xs font-semibold cursor-pointer"
            >
              Go Live
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

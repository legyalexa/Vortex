import React, { useEffect, useState } from 'react';
import { Headphones, Mic, MicOff, Phone, PhoneCall, PhoneOff, VolumeX } from 'lucide-react';
import { DMCall, DMThread, User } from '../types/vortex';
import { Avatar } from './Avatar';

function formatCallDuration(startMs: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const IncomingDMCallOverlay: React.FC<{
  call: DMCall;
  caller: User | undefined;
  dmThread: DMThread | undefined;
  onAccept: (call: DMCall) => void;
  onDecline: (call: DMCall) => void;
}> = ({ call, caller, dmThread, onAccept, onDecline }) => {
  const title =
    dmThread?.type === 'group'
      ? dmThread.name || 'Group Call'
      : caller?.displayName || 'Incoming Call';

  return (
    <div className="fixed bottom-5 right-5 z-[60] w-80 rounded-2xl bg-[#18191d] border border-[#23a559]/50 shadow-2xl p-4 text-white animate-vx-pop">
      <div className="flex items-center gap-3.5">
        <div className="relative shrink-0">
          <Avatar
            src={caller?.avatar || ''}
            name={caller?.displayName || 'Caller'}
            size="lg"
            speaking
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#23a559] flex items-center gap-1.5">
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Incoming Voice Call</span>
          </div>
          <div className="font-display font-bold text-base truncate mt-0.5">{title}</div>
          {caller && <div className="text-xs text-[#b5bac1] truncate">@{caller.username}</div>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 mt-4">
        <button
          type="button"
          onClick={() => onDecline(call)}
          className="py-2 px-3 rounded-xl bg-[#f23f43] hover:bg-[#d83539] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <PhoneOff className="w-4 h-4" />
          <span>Decline</span>
        </button>
        <button
          type="button"
          onClick={() => onAccept(call)}
          className="py-2 px-3 rounded-xl bg-[#23a559] hover:bg-[#1d8e4b] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Phone className="w-4 h-4" />
          <span>Accept</span>
        </button>
      </div>
    </div>
  );
};

export const DMCallStageBanner: React.FC<{
  call: DMCall;
  currentUser: User;
  users: User[];
  dmThread: DMThread;
  isConnected: boolean;
  muted: boolean;
  deafened: boolean;
  hasMic: boolean;
  micError?: string | null;
  onRetryMic?: () => void;
  onAcceptOrJoin: (call: DMCall) => void;
  onDeclineOrLeave: (call: DMCall) => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
}> = ({
  call,
  currentUser,
  users,
  dmThread,
  isConnected,
  muted,
  deafened,
  hasMic,
  micError,
  onRetryMic,
  onAcceptOrJoin,
  onDeclineOrLeave,
  onToggleMute,
  onToggleDeafen,
}) => {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (call.status !== 'active' && call.status !== 'ringing') return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [call.status]);

  const participantsToShow =
    call.status === 'ringing'
      ? Array.from(new Set([...dmThread.participantIds]))
      : Array.from(new Set(call.activeParticipantIds));

  const isCaller = call.callerId === currentUser.id;
  const elapsed = formatCallDuration(call.answeredAt || call.startedAt);

  return (
    <div className="bg-[#111215] border-b border-white/10 px-4 py-4 shrink-0 text-white">
      <div className="max-w-3xl mx-auto flex flex-col items-center gap-4">
        <div className="w-full flex items-center justify-between text-xs text-[#b5bac1]">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-white">
              {call.status === 'ringing'
                ? isCaller
                  ? 'Ringing...'
                  : 'Incoming Voice Call'
                : 'Voice Call Connected'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#23a559]">{elapsed}</span>
            {isConnected && !hasMic && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#f0b232]">
                  {micError || 'Listen-only (no mic access)'}
                </span>
                {onRetryMic && (
                  <button
                    type="button"
                    onClick={onRetryMic}
                    className="ml-1 px-2 py-0.5 rounded bg-[#f0b232]/25 hover:bg-[#f0b232]/35 text-white text-[10px] font-semibold cursor-pointer"
                  >
                    Retry Mic
                  </button>
                )}
              </>
            )}
          </div>
          <span className="text-[11px] text-[#80848e] hidden sm:inline">
            End-to-end WebRTC Audio
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-5">
          {participantsToShow.map((pid) => {
            const pUser = users.find((u) => u.id === pid);
            if (!pUser) return null;
            const inCall = call.activeParticipantIds.includes(pid);
            const pState = call.participantStates[pid];
            const isSpeaking = Boolean(pState?.speaking && !pState?.muted && !pState?.deafened);

            return (
              <div
                key={pid}
                className={`flex flex-col items-center gap-1.5 transition-opacity ${
                  inCall ? 'opacity-100' : 'opacity-45'
                }`}
              >
                <div className="relative">
                  <Avatar
                    src={pUser.avatar}
                    name={pUser.displayName}
                    size="lg"
                    speaking={isSpeaking}
                  />
                  {inCall && (pState?.muted || pState?.deafened) && (
                    <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#18191d] border border-white/15 flex items-center justify-center">
                      {pState.deafened ? (
                        <VolumeX className="w-3.5 h-3.5 text-[#f23f43]" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5 text-[#f23f43]" />
                      )}
                    </div>
                  )}
                </div>
                <span className="text-xs font-medium text-[#e3e5e8] max-w-[110px] truncate">
                  {pid === currentUser.id ? `${pUser.displayName} (You)` : pUser.displayName}
                </span>
                {!inCall && call.status === 'ringing' && (
                  <span className="text-[10px] text-[#80848e]">Ringing...</span>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          {isConnected ? (
            <>
              <button
                type="button"
                onClick={onToggleMute}
                title={muted ? 'Unmute Microphone' : 'Mute Microphone'}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  muted
                    ? 'bg-white text-[#111215]'
                    : 'bg-[#2b2d31] hover:bg-[#383a40] text-white'
                }`}
              >
                {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onToggleDeafen}
                title={deafened ? 'Undeafen Audio' : 'Deafen Audio'}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  deafened
                    ? 'bg-white text-[#111215]'
                    : 'bg-[#2b2d31] hover:bg-[#383a40] text-white'
                }`}
              >
                {deafened ? <VolumeX className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => onDeclineOrLeave(call)}
                title={call.status === 'ringing' ? 'Cancel Call' : 'Disconnect Call'}
                className="px-4 h-10 rounded-full bg-[#f23f43] hover:bg-[#d83539] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <PhoneOff className="w-4 h-4" />
                <span>{call.status === 'ringing' ? 'Cancel' : 'Disconnect'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onAcceptOrJoin(call)}
                className="px-4 h-10 rounded-full bg-[#23a559] hover:bg-[#1d8e4b] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Phone className="w-4 h-4" />
                <span>{call.status === 'ringing' ? 'Answer Call' : 'Join Call'}</span>
              </button>
              {call.status === 'ringing' && (
                <button
                  type="button"
                  onClick={() => onDeclineOrLeave(call)}
                  className="px-4 h-10 rounded-full bg-[#f23f43] hover:bg-[#d83539] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>Decline</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

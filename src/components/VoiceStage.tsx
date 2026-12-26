import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  PhoneOff,
  PictureInPicture2,
  Radio,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Channel, Server, SimulatedVoicePeer, User, VoiceSession } from '../types/vortex';
import { audioEngine, SOUNDBOARD_CLIPS } from '../utils/audio';
import { Avatar } from './Avatar';

interface VoiceStageProps {
  channel: Channel;
  server: Server;
  currentUser: User;
  users: User[];
  voiceSession: VoiceSession | null;
  simulatedPeers: SimulatedVoicePeer[];
  screenStream: MediaStream | null;
  remoteScreenStreams?: Record<string, MediaStream>;
  screenShareError: string | null;
  micHasAccess?: boolean;
  micError?: string | null;
  onRetryMic?: () => void;
  soundboardMuted: boolean;
  onToggleSoundboardMute: () => void;
  onBroadcastSoundboard?: (clipId: string, channelId: string) => void;
  onJoinVoice: (channel: Channel) => void;
  onDisconnectVoice: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onSetSpeaking: (speaking: boolean) => void;
  onOpenProfile: (userId: string) => void;
}

interface ActiveScreenOption {
  key: string;
  peerUid: string;
  isLocal: boolean;
  label: string;
  shortLabel: string;
  stream: MediaStream;
}

export const VoiceStage: React.FC<VoiceStageProps> = ({
  channel,
  server,
  currentUser,
  users,
  voiceSession,
  simulatedPeers,
  screenStream,
  remoteScreenStreams = {},
  screenShareError,
  micHasAccess = true,
  micError = null,
  onRetryMic,
  soundboardMuted,
  onToggleSoundboardMute,
  onBroadcastSoundboard,
  onJoinVoice,
  onDisconnectVoice,
  onToggleMute,
  onToggleDeafen,
  onToggleCamera,
  onToggleScreenShare,
  onSetSpeaking,
  onOpenProfile,
}) => {
  const isConnectedHere = voiceSession?.channelId === channel.id;
  const peersInChannel = simulatedPeers.filter((p) => p.channelId === channel.id);
  const [soundboardOpen, setSoundboardOpen] = useState(false);
  const [activeClipFeedback, setActiveClipFeedback] = useState<string | null>(null);
  const [previewAudioMuted, setPreviewAudioMuted] = useState(true);
  const [remoteAudioMuted, setRemoteAudioMuted] = useState(false);
  const [selectedStreamKey, setSelectedStreamKey] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamStats, setStreamStats] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const screenRef = useRef<HTMLVideoElement | null>(null);
  const screenContainerRef = useRef<HTMLDivElement | null>(null);
  const [hasRealCam, setHasRealCam] = useState(false);

  const hasLocalLiveScreen = Boolean(
    isConnectedHere && voiceSession?.screenSharing && screenStream && screenStream.active
  );

  const availableStreams = useMemo<ActiveScreenOption[]>(() => {
    const list: ActiveScreenOption[] = [];
    if (isConnectedHere) {
      peersInChannel.forEach((peer) => {
        const rs = remoteScreenStreams[peer.userId];
        if (!rs) return;
        const hasLiveVideo = rs.getVideoTracks().some((t) => t.readyState === 'live');
        if (!hasLiveVideo) return;
        const pUser = users.find((u) => u.id === peer.userId);
        const name = pUser?.displayName || 'Participant';
        list.push({
          key: peer.userId,
          peerUid: peer.userId,
          isLocal: false,
          label: `${name}'s Screen`,
          shortLabel: name,
          stream: rs,
        });
      });
    }
    if (hasLocalLiveScreen && screenStream) {
      list.push({
        key: 'local',
        peerUid: currentUser.id,
        isLocal: true,
        label: `${currentUser.displayName}'s Screen (You)`,
        shortLabel: 'Your Screen',
        stream: screenStream,
      });
    }
    return list;
  }, [
    isConnectedHere,
    peersInChannel,
    remoteScreenStreams,
    hasLocalLiveScreen,
    screenStream,
    users,
    currentUser.id,
    currentUser.displayName,
  ]);

  const activeScreen =
    availableStreams.find((s) => s.key === selectedStreamKey) || availableStreams[0] || null;
  const activeHasAudio = Boolean(
    activeScreen?.stream.getAudioTracks().some((t) => t.readyState === 'live')
  );
  const isVideoMuted = activeScreen
    ? activeScreen.isLocal
      ? previewAudioMuted || !activeHasAudio
      : remoteAudioMuted || Boolean(voiceSession?.deafened) || !activeHasAudio
    : true;

  // Real camera stream if permitted
  useEffect(() => {
    let stream: MediaStream | null = null;
    if (isConnectedHere && voiceSession?.cameraOn) {
      navigator.mediaDevices
        ?.getUserMedia({ video: true })
        .then((s) => {
          stream = s;
          setHasRealCam(true);
          if (videoRef.current) videoRef.current.srcObject = s;
        })
        .catch(() => setHasRealCam(false));
    } else {
      setHasRealCam(false);
    }
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [isConnectedHere, voiceSession?.cameraOn]);

  // Attach active local or remote screen share MediaStream to the stage video element
  useEffect(() => {
    const el = screenRef.current;
    if (!el) return;

    const updateStats = () => {
      if (!activeScreen) {
        setStreamStats(null);
        return;
      }
      const vTrack = activeScreen.stream.getVideoTracks()[0];
      const settings = vTrack?.getSettings();
      const width = el.videoWidth || settings?.width;
      const height = el.videoHeight || settings?.height;
      const dims =
        width && height
          ? `${width}×${height}`
          : activeScreen.isLocal
          ? currentUser.settings.screenShareQuality
          : 'Live Stream';
      const fps = settings?.frameRate ? `${Math.round(settings.frameRate)} FPS` : 'LIVE';
      setStreamStats(`${dims} · ${fps}`);
    };

    if (activeScreen) {
      if (el.srcObject !== activeScreen.stream) {
        el.srcObject = activeScreen.stream;
      }
      el.play().catch(() => {
        // Fallback: browsers sometimes block unmuted autoplay before interaction
        if (!activeScreen.isLocal && !el.muted) {
          el.muted = true;
          setRemoteAudioMuted(true);
          el.play().catch(() => {});
        }
      });
      updateStats();
      el.addEventListener('loadedmetadata', updateStats);
      el.addEventListener('resize', updateStats);
      return () => {
        el.removeEventListener('loadedmetadata', updateStats);
        el.removeEventListener('resize', updateStats);
      };
    }

    el.srcObject = null;
    setStreamStats(null);
  }, [activeScreen, currentUser.settings.screenShareQuality]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (screenContainerRef.current?.requestFullscreen) {
        await screenContainerRef.current.requestFullscreen();
      }
    } catch {
      // ignore fullscreen restrictions
    }
  };

  const togglePiP = async () => {
    try {
      const el = screenRef.current;
      if (!el) return;
      if (document.pictureInPictureElement === el) {
        await document.exitPictureInPicture();
      } else if (typeof el.requestPictureInPicture === 'function') {
        await el.requestPictureInPicture();
      }
    } catch {
      // ignore PiP restrictions
    }
  };

  const triggerSoundboard = (clipId: string, name: string) => {
    if (!soundboardMuted && !voiceSession?.deafened) {
      audioEngine.playSoundboard(clipId);
    }
    if (isConnectedHere) {
      onBroadcastSoundboard?.(clipId, channel.id);
    }
    setActiveClipFeedback(soundboardMuted ? `${name} (Soundboard Muted)` : name);
    setTimeout(() => setActiveClipFeedback(null), 1400);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#111215] text-white">
      {/* Header */}
      <header className="h-12 px-4 border-b border-white/8 flex items-center justify-between shrink-0 bg-[#18191d]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Volume2 className="w-5 h-5 text-[#80848e] shrink-0" />
          <h2 className="font-display font-bold text-sm truncate">{channel.name}</h2>
          <span className="text-xs text-[#80848e] hidden sm:inline truncate">· {channel.topic}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-[#23a559] font-mono tabular-nums hidden md:inline">
            {currentUser.settings.highBitrateAudio ? '320kbps Opus' : '96kbps'} ·{' '}
            {currentUser.settings.screenShareQuality}
          </span>
          <button
            type="button"
            onClick={onToggleSoundboardMute}
            title={soundboardMuted ? 'Unmute Soundboard' : 'Mute Soundboard'}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              soundboardMuted
                ? 'bg-[#f23f43]/20 text-[#ff8f92] border border-[#f23f43]/40'
                : 'bg-[#2b2d31] hover:bg-[#383a40] text-[#b5bac1]'
            }`}
          >
            {soundboardMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{soundboardMuted ? 'SB Muted' : 'SB On'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSoundboardOpen((o) => !o)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              soundboardOpen ? 'bg-[#5865f2] text-white' : 'bg-[#2b2d31] hover:bg-[#383a40] text-[#b5bac1]'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Soundboard</span>
          </button>
        </div>
      </header>

      {/* Main Stage Grid */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 overflow-y-auto relative">
        {activeClipFeedback && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-full bg-[#5865f2] text-white text-xs font-semibold shadow-lg animate-vx-pop">
            Playing Soundboard: {activeClipFeedback}
          </div>
        )}

        {screenShareError && (
          <div className="w-full max-w-2xl mb-4 px-4 py-3 rounded-xl bg-[#f23f43]/15 border border-[#f23f43]/40 text-xs text-[#ff8f92] flex items-center gap-2">
            <MonitorOff className="w-4 h-4 shrink-0" />
            <span>{screenShareError}</span>
          </div>
        )}

        {isConnectedHere && micError && (
          <div className="w-full max-w-2xl mb-4 px-4 py-3 rounded-xl bg-[#f0b232]/15 border border-[#f0b232]/40 text-xs text-[#f5d07a] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <MicOff className="w-4 h-4 shrink-0" />
              <span>{micError}</span>
            </div>
            {onRetryMic && (
              <button
                type="button"
                onClick={onRetryMic}
                className="px-2.5 py-1 rounded-md bg-[#f0b232]/25 hover:bg-[#f0b232]/35 text-white font-semibold shrink-0 cursor-pointer"
              >
                Retry Mic
              </button>
            )}
          </div>
        )}

        {/* Live Screen Share Showcase (Local or Remote) */}
        {activeScreen && (
          <div
            ref={screenContainerRef}
            className={`w-full max-w-5xl mb-6 rounded-2xl overflow-hidden border border-[#23a559]/50 bg-[#0b0c0e] shadow-2xl flex flex-col ${
              isFullscreen ? 'max-w-none h-screen rounded-none mb-0 border-0' : ''
            }`}
          >
            <div className="px-4 py-2.5 bg-black/70 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#f23f43] text-white font-bold text-[10px] tracking-wide uppercase">
                  LIVE
                </span>
                <Monitor className="w-4 h-4 text-[#23a559] shrink-0" />
                <span className="font-semibold truncate">{activeScreen.label}</span>
                {streamStats && (
                  <span className="text-[#80848e] font-mono tabular-nums hidden sm:inline">
                    · {streamStats}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activeHasAudio && (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeScreen.isLocal) {
                        setPreviewAudioMuted((m) => !m);
                      } else {
                        setRemoteAudioMuted((m) => !m);
                      }
                    }}
                    title={
                      isVideoMuted
                        ? activeScreen.isLocal
                          ? 'Unmute stream audio preview'
                          : 'Unmute stream audio'
                        : activeScreen.isLocal
                        ? 'Mute stream audio preview'
                        : 'Mute stream audio'
                    }
                    className="p-1.5 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    {isVideoMuted ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#23a559]" />
                    )}
                  </button>
                )}
                {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                  <button
                    type="button"
                    onClick={togglePiP}
                    title="Picture in Picture"
                    className="p-1.5 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="p-1.5 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
                {activeScreen.isLocal && (
                  <button
                    type="button"
                    onClick={onToggleScreenShare}
                    className="px-2.5 py-1 rounded bg-[#f23f43] hover:bg-[#d83539] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Stop Sharing
                  </button>
                )}
              </div>
            </div>

            {availableStreams.length > 1 && (
              <div className="px-3 py-2 bg-[#141519] border-b border-white/10 flex items-center gap-2 overflow-x-auto shrink-0">
                {availableStreams.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSelectedStreamKey(opt.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                      activeScreen.key === opt.key
                        ? 'bg-[#5865f2] text-white'
                        : 'bg-[#2b2d31] hover:bg-[#383a40] text-[#b5bac1]'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#f23f43]" />
                    <span>{opt.shortLabel}</span>
                  </button>
                ))}
              </div>
            )}

            <video
              ref={screenRef}
              autoPlay
              playsInline
              muted={isVideoMuted}
              className={`w-full bg-black object-contain ${
                isFullscreen ? 'flex-1 min-h-0' : 'max-h-[460px]'
              }`}
            />
          </div>
        )}

        {/* Participant Cards Grid */}
        <div className="w-full max-w-4xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {isConnectedHere && (
            <div
              className={`rounded-2xl bg-[#1e1f22] border p-5 flex flex-col items-center justify-center gap-3 relative min-h-[190px] transition-all ${
                voiceSession.speaking && !voiceSession.muted
                  ? 'border-[#23a559] shadow-[0_0_0_2px_rgba(35,165,89,0.35)]'
                  : 'border-white/8'
              }`}
            >
              {voiceSession.cameraOn && hasRealCam ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-36 object-cover rounded-xl bg-black"
                />
              ) : (
                <Avatar
                  src={currentUser.avatar}
                  name={currentUser.displayName}
                  size="xl"
                  speaking={voiceSession.speaking && !voiceSession.muted}
                />
              )}
              <div className="text-center">
                <div className="text-sm font-semibold flex items-center justify-center gap-1.5">
                  <span>{currentUser.displayName} (You)</span>
                  {hasLocalLiveScreen && (
                    <span className="px-1.5 py-0.5 rounded bg-[#f23f43] text-[9px] font-bold uppercase">
                      Live
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#80848e]">
                  {!micHasAccess
                    ? 'Listen-only (No Mic)'
                    : voiceSession.muted
                    ? 'Muted'
                    : voiceSession.speaking
                    ? 'Speaking'
                    : 'Mic Live'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSetSpeaking(!voiceSession.speaking)}
                  className="px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/15 text-[11px] text-[#b5bac1] cursor-pointer"
                >
                  {voiceSession.speaking ? 'Stop Speaking Test' : 'Test Speaking Ring'}
                </button>
                {hasLocalLiveScreen && activeScreen?.key !== 'local' && (
                  <button
                    type="button"
                    onClick={() => setSelectedStreamKey('local')}
                    className="px-2.5 py-1 rounded-md bg-[#5865f2] hover:bg-[#4752c4] text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Preview
                  </button>
                )}
              </div>
            </div>
          )}

          {peersInChannel.map((peer) => {
            const pUser = users.find((u) => u.id === peer.userId);
            if (!pUser) return null;
            const peerStream = remoteScreenStreams[peer.userId];
            const peerHasLiveVideo = Boolean(
              peerStream?.getVideoTracks().some((t) => t.readyState === 'live')
            );
            const isLive = Boolean(peer.screenSharing || peerHasLiveVideo);

            return (
              <div
                key={peer.userId}
                className={`rounded-2xl bg-[#1e1f22] border p-5 flex flex-col items-center justify-center gap-3 min-h-[190px] transition-all hover:bg-[#25272b] ${
                  peer.speaking && !peer.muted
                    ? 'border-[#23a559] shadow-[0_0_0_2px_rgba(35,165,89,0.35)]'
                    : 'border-white/8'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(peer.userId)}
                  className="flex flex-col items-center gap-3 cursor-pointer"
                >
                  <Avatar
                    src={pUser.avatar}
                    name={pUser.displayName}
                    size="xl"
                    speaking={peer.speaking && !peer.muted}
                  />
                  <div className="text-center">
                    <div className="text-sm font-semibold flex items-center justify-center gap-1.5">
                      <span>{pUser.displayName}</span>
                      {peer.muted && <MicOff className="w-3.5 h-3.5 text-[#f23f43]" />}
                      {isLive && (
                        <span className="px-1.5 py-0.5 rounded bg-[#f23f43] text-white text-[9px] font-bold uppercase">
                          Live
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#80848e]">
                      {peer.speaking && !peer.muted ? 'Speaking' : pUser.activity || 'In Voice'}
                    </div>
                  </div>
                </button>
                {isConnectedHere && peerHasLiveVideo && (
                  <button
                    type="button"
                    onClick={() => setSelectedStreamKey(peer.userId)}
                    className={`px-3 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      activeScreen?.key === peer.userId
                        ? 'bg-[#23a559] text-white'
                        : 'bg-[#5865f2] hover:bg-[#4752c4] text-white'
                    }`}
                  >
                    <Monitor className="w-3 h-3" />
                    <span>{activeScreen?.key === peer.userId ? 'Watching' : 'Watch Stream'}</span>
                  </button>
                )}
              </div>
            );
          })}

          {!isConnectedHere && peersInChannel.length === 0 && (
            <div className="col-span-full py-14 text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-[#2b2d31] mx-auto flex items-center justify-center">
                <Volume2 className="w-8 h-8 text-[#5865f2]" />
              </div>
              <h3 className="font-display text-xl font-bold">{channel.name}</h3>
              <p className="text-sm text-[#b5bac1] max-w-md mx-auto">
                No one is currently in this voice room. Hop in to test spatial audio, camera, live
                screen share, or the soundboard.
              </p>
            </div>
          )}
        </div>

        {/* Soundboard Drawer */}
        {soundboardOpen && (
          <div className="w-full max-w-2xl mt-6 p-4 rounded-2xl bg-[#1e1f22] border border-white/10 animate-vx-pop">
            <div className="flex items-center justify-between mb-3 gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#b5bac1] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#f0b232]" />
                {server.name} Soundboard (Free for all members)
              </span>
              <button
                type="button"
                onClick={onToggleSoundboardMute}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                  soundboardMuted
                    ? 'bg-[#f23f43]/20 text-[#ff8f92]'
                    : 'bg-[#2b2d31] hover:bg-[#383a40] text-[#b5bac1]'
                }`}
              >
                {soundboardMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                <span>{soundboardMuted ? 'Unmute Soundboard' : 'Mute Soundboard'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {SOUNDBOARD_CLIPS.map((clip) => (
                <button
                  key={clip.id}
                  type="button"
                  onClick={() => triggerSoundboard(clip.id, clip.name)}
                  className="flex items-center gap-2.5 p-3 rounded-xl bg-[#2b2d31] hover:bg-[#5865f2] transition-colors cursor-pointer text-left"
                >
                  <span className="text-xl">{clip.emoji}</span>
                  <span className="text-sm font-medium">{clip.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Voice Controls Dock */}
      <div className="p-4 border-t border-white/8 bg-[#18191d] flex items-center justify-center gap-3 shrink-0">
        {isConnectedHere ? (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              title={voiceSession.muted ? 'Unmute' : 'Mute'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                voiceSession.muted ? 'bg-white text-black' : 'bg-[#2b2d31] hover:bg-[#383a40] text-white'
              }`}
            >
              {voiceSession.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onToggleDeafen}
              title={voiceSession.deafened ? 'Undeafen' : 'Deafen'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                voiceSession.deafened ? 'bg-white text-black' : 'bg-[#2b2d31] hover:bg-[#383a40] text-white'
              }`}
            >
              {voiceSession.deafened ? <VolumeX className="w-5 h-5" /> : <Headphones className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              title={voiceSession.cameraOn ? 'Turn Off Camera' : 'Turn On Camera'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                voiceSession.cameraOn ? 'bg-[#23a559] text-white' : 'bg-[#2b2d31] hover:bg-[#383a40] text-white'
              }`}
            >
              {voiceSession.cameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onToggleScreenShare}
              title={voiceSession.screenSharing ? 'Stop Sharing Screen' : 'Share Screen'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                voiceSession.screenSharing ? 'bg-[#23a559] text-white' : 'bg-[#2b2d31] hover:bg-[#383a40] text-white'
              }`}
            >
              {voiceSession.screenSharing ? <MonitorOff className="w-5 h-5" /> : <Monitor className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onDisconnectVoice}
              title="Disconnect"
              className="w-12 h-12 rounded-full bg-[#f23f43] hover:bg-[#d83539] text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onJoinVoice(channel)}
            className="px-6 py-2.5 rounded-xl bg-[#23a559] hover:opacity-90 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>Join Voice Channel</span>
          </button>
        )}
      </div>
    </div>
  );
};

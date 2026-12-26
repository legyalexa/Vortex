import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Keyboard,
  LogOut,
  Mic,
  Monitor,
  Palette,
  RefreshCw,
  ShieldCheck,
  Upload,
  User as UserIcon,
  Volume2,
  X,
} from 'lucide-react';
import { MessageDisplayMode, PresenceStatus, ThemeMode, User, UserSettings } from '../types/vortex';
import {
  DesktopBuildInfo,
  downloadDesktopBundle,
  DownloadProgress,
} from '../utils/downloadDesktopBundle';
import {
  AudioDeviceOption,
  listAudioDevices,
  normalizeDeviceId,
  requestAudioPermissionAndList,
  subscribeDeviceChanges,
} from '../utils/audioDevices';
import { audioEngine } from '../utils/audio';
import { Avatar } from './Avatar';

interface UserSettingsModalProps {
  user: User;
  onClose: () => void;
  onUpdateUser: (updates: Partial<User> & { newPassword?: string }) => void;
  onLogout: () => void;
}

const BANNER_GRADIENTS = [
  'linear-gradient(135deg, #1e293b 0%, #4338ca 55%, #0f172a 100%)',
  'linear-gradient(135deg, #0f172a 0%, #0d9488 100%)',
  'linear-gradient(135deg, #3b0764 0%, #db2777 100%)',
  'linear-gradient(135deg, #14532d 0%, #16a34a 100%)',
  'linear-gradient(135deg, #7c2d12 0%, #ea580c 100%)',
];

const AVATAR_COLORS = ['#5865F2', '#23A559', '#F0B232', '#F23F43', '#0EA5E9', '#8B5CF6'];

export const UserSettingsModal: React.FC<UserSettingsModalProps> = ({
  user,
  onClose,
  onUpdateUser,
  onLogout,
}) => {
  const [tab, setTab] = useState<'account' | 'appearance' | 'voice' | 'keybinds' | 'logout'>('account');
  const [displayName, setDisplayName] = useState(user.displayName);
  const username = user.username;
  const [bio, setBio] = useState(user.bio);
  const [avatar, setAvatar] = useState(user.avatar);
  const [avatarUrlInput, setAvatarUrlInput] = useState('');
  const [banner, setBanner] = useState(user.banner);
  const [bannerType, setBannerType] = useState<'color' | 'gradient' | 'image'>(user.bannerType);
  const [presence, setPresence] = useState<PresenceStatus>(user.presence);
  const [statusEmoji, setStatusEmoji] = useState(user.customStatus?.emoji || '⚡');
  const [statusText, setStatusText] = useState(user.customStatus?.text || '');
  const [statusExpiry, setStatusExpiry] = useState<'1h' | 'today' | 'never'>('never');
  const [savedNotice, setSavedNotice] = useState(false);

  // Real audio device discovery + mic test state
  const [inputDevices, setInputDevices] = useState<AudioDeviceOption[]>([]);
  const [outputDevices, setOutputDevices] = useState<AudioDeviceOption[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [devicesHaveLabels, setDevicesHaveLabels] = useState(false);
  const [outputSelectionSupported, setOutputSelectionSupported] = useState(true);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micTestError, setMicTestError] = useState<string | null>(null);
  const micIntervalRef = useRef<number | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);

  // Desktop .exe availability (shown when in browser)
  const isElectronDesktop = Boolean(
    typeof window !== 'undefined' && window.vortexDesktop?.isElectron
  );
  const [desktopBuild, setDesktopBuild] = useState<DesktopBuildInfo | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadDone, setDownloadDone] = useState(false);
  const downloadAbortRef = useRef<AbortController | null>(null);

  const handleDesktopDownload = async () => {
    if (!desktopBuild || downloadProgress) return;
    setDownloadError(null);
    setDownloadDone(false);
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloadProgress({
      loadedBytes: 0,
      totalBytes: desktopBuild.sizeBytes || 0,
      percent: 0,
    });
    try {
      const result = await downloadDesktopBundle(
        desktopBuild,
        (progress) => setDownloadProgress(progress),
        controller.signal
      );
      if (result === 'saved') {
        setDownloadDone(true);
        window.setTimeout(() => setDownloadDone(false), 5000);
      }
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed. Please try again.');
    } finally {
      downloadAbortRef.current = null;
      setDownloadProgress(null);
    }
  };

  useEffect(() => {
    if (isElectronDesktop) return;
    let active = true;
    fetch('/api/desktop-build')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.available) {
          setDesktopBuild(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isElectronDesktop]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopMicTest();
      downloadAbortRef.current?.abort();
    };
  }, [onClose]);

  const applyDeviceResult = (res: Awaited<ReturnType<typeof listAudioDevices>>) => {
    setInputDevices(res.inputs);
    setOutputDevices(res.outputs);
    setDevicesHaveLabels(res.hasLabels);
    setOutputSelectionSupported(res.outputSelectionSupported);
    setDeviceError(res.error);
  };

  const refreshAudioDevices = async (requestPermission = false) => {
    setDevicesLoading(true);
    try {
      const res = requestPermission
        ? await requestAudioPermissionAndList()
        : await listAudioDevices();
      applyDeviceResult(res);
    } finally {
      setDevicesLoading(false);
    }
  };

  useEffect(() => {
    if (tab !== 'voice') return;
    let active = true;
    const load = async () => {
      setDevicesLoading(true);
      try {
        const res = await listAudioDevices();
        if (active) applyDeviceResult(res);
      } finally {
        if (active) setDevicesLoading(false);
      }
    };
    void load();
    const unsub = subscribeDeviceChanges(() => {
      void load();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [tab]);

  const stopMicTest = () => {
    if (micIntervalRef.current) {
      window.clearInterval(micIntervalRef.current);
      micIntervalRef.current = null;
    }
    if (micAudioCtxRef.current) {
      micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setMicTesting(false);
    setMicLevel(0);
  };

  const toggleMicTest = async () => {
    if (micTesting) {
      stopMicTest();
      return;
    }
    setMicTestError(null);
    setMicTesting(true);
    const selectedMic = normalizeDeviceId(user.settings.inputDevice);
    const attempts: MediaStreamConstraints[] = [];
    if (selectedMic !== 'default') {
      attempts.push({
        audio: {
          deviceId: { exact: selectedMic },
          noiseSuppression: user.settings.noiseSuppression,
          echoCancellation: true,
          autoGainControl: true,
        },
        video: false,
      });
    }
    attempts.push(
      {
        audio: {
          noiseSuppression: user.settings.noiseSuppression,
          echoCancellation: true,
          autoGainControl: true,
        },
        video: false,
      },
      { audio: true, video: false }
    );

    let stream: MediaStream | null = null;
    for (const c of attempts) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(c);
        break;
      } catch (err) {
        const name = (err as { name?: string })?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') break;
      }
    }

    if (!stream) {
      setMicTesting(false);
      setMicTestError('Could not access the selected microphone. Check mic permissions and try again.');
      return;
    }

    mediaStreamRef.current = stream;
    // Refresh device list now that permission is granted so full hardware names appear
    void refreshAudioDevices(false);

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      micAudioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      micIntervalRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setMicLevel(Math.min(100, Math.round(avg * 2.4)));
      }, 60);
    } catch {
      stopMicTest();
      setMicTestError('Could not start audio level meter.');
    }
  };

  const handleFileUpload = (file: File, target: 'avatar' | 'banner') => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'avatar') setAvatar(reader.result);
        else {
          setBanner(reader.result);
          setBannerType('image');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const saveAccountChanges = () => {
    let expiresAt: number | null = null;
    if (statusExpiry === '1h') expiresAt = Date.now() + 60 * 60 * 1000;
    if (statusExpiry === 'today') {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      expiresAt = end.getTime();
    }

    const updates: Partial<User> = {
      displayName: displayName.trim() || user.displayName,
      bio,
      avatar,
      banner,
      bannerType,
      presence,
      customStatus: statusText.trim()
        ? { emoji: statusEmoji || '💬', text: statusText.trim(), expiresAt }
        : null,
    };

    onUpdateUser(updates);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const updateSettings = (patch: Partial<UserSettings>) => {
    onUpdateUser({ settings: { ...user.settings, ...patch } });
  };

  return (
    <div className="fixed inset-0 z-50 bg-[var(--vx-main)] text-[var(--vx-text-primary)] flex animate-vx-pop">
      {/* Left Navigation Sidebar */}
      <aside className="w-60 sm:w-64 bg-[var(--vx-sidebar)] border-r border-[var(--vx-border)] p-4 flex flex-col justify-between shrink-0 overflow-y-auto">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vx-text-muted)] px-2.5 mb-2">
            User Settings
          </div>
          <nav className="space-y-1">
            {[
              { id: 'account', label: 'My Account', icon: UserIcon },
              { id: 'appearance', label: 'Appearance', icon: Palette },
              { id: 'voice', label: 'Voice & Video', icon: Volume2 },
              { id: 'keybinds', label: 'Keybinds', icon: Keyboard },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--vx-active)] text-[var(--vx-text-primary)]'
                      : 'text-[var(--vx-text-secondary)] hover:bg-[var(--vx-hover)] hover:text-[var(--vx-text-primary)]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="my-4 border-t border-[var(--vx-border)]" />

          <button
            type="button"
            onClick={() => setTab('logout')}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              tab === 'logout'
                ? 'bg-[#f23f43]/15 text-[#f23f43]'
                : 'text-[#f23f43] hover:bg-[#f23f43]/10'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Log Out</span>
          </button>
        </div>

        <div className="px-2.5 pt-4 border-t border-[var(--vx-border)] text-xs text-[var(--vx-text-muted)]">
          All customization unlocked free
        </div>
      </aside>

      {/* Main Settings Content */}
      <main className="flex-1 overflow-y-auto p-6 md:p-10 relative">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-display text-2xl font-bold capitalize">
              {tab === 'account' && 'My Account'}
              {tab === 'appearance' && 'Appearance'}
              {tab === 'voice' && 'Voice & Video'}
              {tab === 'keybinds' && 'Keyboard Shortcuts'}
              {tab === 'logout' && 'Log Out'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="flex flex-col items-center gap-1 text-[var(--vx-text-muted)] hover:text-[var(--vx-text-primary)] cursor-pointer"
              title="Close (Esc)"
            >
              <span className="w-9 h-9 rounded-full border border-[var(--vx-border)] flex items-center justify-center">
                <X className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-mono">ESC</span>
            </button>
          </div>

          {tab === 'account' && (
            <div className="space-y-6">
              {/* Live Profile Preview Card */}
              <div className="rounded-2xl overflow-hidden border border-[var(--vx-border)] bg-[var(--vx-surface)]">
                <div
                  className="h-28 relative"
                  style={
                    bannerType === 'image'
                      ? { backgroundImage: `url(${banner})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                      : { background: banner }
                  }
                />
                <div className="px-5 pb-5 flex items-end justify-between -mt-10 relative z-10">
                  <div className="flex items-end gap-4">
                    <div className="p-1.5 rounded-full bg-[var(--vx-surface)]">
                      <Avatar src={avatar} name={displayName} size="xl" status={presence} showStatus ringBg="var(--vx-surface)" />
                    </div>
                    <div className="pb-1">
                      <div className="font-display font-bold text-lg">{displayName || user.displayName}</div>
                      <div className="text-xs text-[var(--vx-text-secondary)]">@{username || user.username}#{user.discriminator}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Avatar Controls */}
              <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3">
                <div className="text-sm font-semibold">Avatar Customization</div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-1.5 rounded-lg bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFileUpload(file, 'avatar');
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const randomColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
                      const randomSeed = Math.random().toString(36).slice(2, 8);
                      setAvatar(`gen:${randomSeed}:${randomColor}`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Generate Geometric Avatar</span>
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={avatarUrlInput}
                    onChange={(e) => setAvatarUrlInput(e.target.value)}
                    placeholder="Or paste an image URL..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-xs focus:outline-none focus:border-[var(--vx-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (avatarUrlInput.trim()) {
                        setAvatar(avatarUrlInput.trim());
                        setAvatarUrlInput('');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-xs font-medium cursor-pointer"
                  >
                    Apply URL
                  </button>
                </div>
              </div>

              {/* Banner Controls */}
              <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3">
                <div className="text-sm font-semibold">Profile Banner (Solid, Gradient, or Image)</div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <span>Solid Color:</span>
                    <input
                      type="color"
                      value={bannerType === 'color' ? banner : '#5865F2'}
                      onChange={(e) => {
                        setBannerType('color');
                        setBanner(e.target.value);
                      }}
                      className="w-8 h-7 rounded border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                  {BANNER_GRADIENTS.map((grad, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setBannerType('gradient');
                        setBanner(grad);
                      }}
                      style={{ background: grad }}
                      className={`w-10 h-7 rounded-md border cursor-pointer ${
                        banner === grad ? 'border-white ring-2 ring-[var(--vx-accent)]' : 'border-white/20'
                      }`}
                      title={`Gradient ${idx + 1}`}
                    />
                  ))}
                  <label className="px-3 py-1.5 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Banner</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFileUpload(file, 'banner');
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Identity, Bio, Status & Presence */}
              <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm focus:outline-none focus:border-[var(--vx-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">
                      Username (Login Handle)
                    </label>
                    <input
                      type="text"
                      value={`@${username}`}
                      readOnly
                      className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm text-[var(--vx-text-secondary)] cursor-not-allowed focus:outline-none"
                    />
                    <p className="text-[11px] text-[var(--vx-text-muted)] mt-1">
                      Used to sign in. Change your Display Name anytime.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">
                    Presence Status
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'online', label: 'Online', color: '#23A559' },
                        { id: 'idle', label: 'Idle', color: '#F0B232' },
                        { id: 'dnd', label: 'Do Not Disturb', color: '#F23F43' },
                        { id: 'invisible', label: 'Invisible', color: '#80848E' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setPresence(st.id)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                          presence === st.id
                            ? 'bg-[var(--vx-active)] border-[var(--vx-accent)]'
                            : 'bg-[var(--vx-input)] border-[var(--vx-border)]'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                        <span className="truncate">{st.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">
                    Custom Status & Expiration
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={statusEmoji}
                      onChange={(e) => setStatusEmoji(e.target.value.slice(0, 4))}
                      className="w-12 text-center px-2 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm"
                      title="Status Emoji"
                    />
                    <input
                      type="text"
                      value={statusText}
                      onChange={(e) => setStatusText(e.target.value)}
                      placeholder="What are you up to?"
                      className="flex-1 min-w-[160px] px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm focus:outline-none focus:border-[var(--vx-accent)]"
                    />
                    <select
                      value={statusExpiry}
                      onChange={(e) => setStatusExpiry(e.target.value as '1h' | 'today' | 'never')}
                      className="px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-xs"
                    >
                      <option value="1h">Clear after 1 hour</option>
                      <option value="today">Clear Today</option>
                      <option value="never">Never Clear</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">
                    About Me (Markdown Supported)
                  </label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell people about yourself using **Markdown**..."
                    className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm focus:outline-none focus:border-[var(--vx-accent)]"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  {savedNotice && (
                    <span className="text-xs text-[var(--vx-green)] flex items-center gap-1 font-medium">
                      <Check className="w-4 h-4" /> Changes saved!
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={saveAccountChanges}
                    className="px-4 py-2 rounded-lg bg-[var(--vx-green)] hover:opacity-90 text-white text-sm font-semibold cursor-pointer"
                  >
                    Save Profile
                  </button>
                </div>
              </div>

              {!isElectronDesktop && desktopBuild?.available && (
                <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-semibold flex items-center gap-2">
                        <Monitor className="w-4 h-4 text-[var(--vx-accent)] shrink-0" />
                        <span>Vortex Desktop Bundle for Windows (.zip)</span>
                      </div>
                      <p className="text-xs text-[var(--vx-text-secondary)]">
                        Complete package ({desktopBuild.sizeBytes ? `${Math.round(desktopBuild.sizeBytes / (1024 * 1024))} MB` : 'x64'}) containing the standalone <code className="font-mono">Vortex-Windows-x64.exe</code> plus every app file.
                      </p>
                    </div>
                    {downloadProgress ? (
                      <button
                        type="button"
                        onClick={() => downloadAbortRef.current?.abort()}
                        className="px-4 py-2 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-[var(--vx-text-primary)] text-xs font-semibold flex items-center gap-2 shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        <span>Cancel</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleDesktopDownload}
                        className="px-4 py-2 rounded-lg bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white text-xs font-semibold flex items-center gap-2 shrink-0 cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>{downloadDone ? 'Downloaded!' : 'Download .zip'}</span>
                      </button>
                    )}
                  </div>
                  {downloadProgress && (
                    <div className="space-y-1">
                      <div className="h-2 rounded-full bg-[var(--vx-elevated)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--vx-accent)] transition-all duration-150"
                          style={{ width: `${downloadProgress.percent}%` }}
                        />
                      </div>
                      <div className="text-xs text-[var(--vx-text-secondary)] font-mono tabular-nums">
                        Downloading {downloadProgress.percent}% (
                        {Math.round(downloadProgress.loadedBytes / (1024 * 1024))} /{' '}
                        {Math.round(downloadProgress.totalBytes / (1024 * 1024))} MB)
                      </div>
                    </div>
                  )}
                  {downloadError && (
                    <div className="p-2.5 rounded-lg bg-[#f23f43]/15 border border-[#f23f43]/40 text-xs text-[#ff8f92]">
                      {downloadError}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'appearance' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3">
                <div className="text-sm font-semibold">Theme</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(
                    [
                      { id: 'dark', label: 'Dark', bg: '#313338', fg: '#f2f3f5' },
                      { id: 'midnight', label: 'Midnight OLED', bg: '#050507', fg: '#f4f5f7' },
                      { id: 'ash', label: 'Ash Gray', bg: '#36393f', fg: '#f6f6f7' },
                      { id: 'light', label: 'Light', bg: '#ffffff', fg: '#060607' },
                    ] as { id: ThemeMode; label: string; bg: string; fg: string }[]
                  ).map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => updateSettings({ theme: th.id })}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        user.settings.theme === th.id
                          ? 'border-[var(--vx-accent)] ring-2 ring-[var(--vx-accent)]/40'
                          : 'border-[var(--vx-border)]'
                      }`}
                      style={{ backgroundColor: th.bg, color: th.fg }}
                    >
                      <div className="text-xs font-bold">{th.label}</div>
                      <div className="text-[11px] opacity-70 mt-0.5">Free preset</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3">
                <div className="text-sm font-semibold">Message Display</div>
                <div className="grid grid-cols-2 gap-3">
                  {(['cozy', 'compact'] as MessageDisplayMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateSettings({ messageDisplay: mode })}
                      className={`p-3 rounded-xl border text-left cursor-pointer ${
                        user.settings.messageDisplay === mode
                          ? 'bg-[var(--vx-active)] border-[var(--vx-accent)]'
                          : 'bg-[var(--vx-input)] border-[var(--vx-border)]'
                      }`}
                    >
                      <div className="text-sm font-semibold capitalize">{mode}</div>
                      <div className="text-xs text-[var(--vx-text-secondary)]">
                        {mode === 'cozy'
                          ? 'Full avatars with clean spacing between message groups.'
                          : 'Inline timestamps for higher message density.'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Chat Font Size</span>
                  <span className="text-xs font-mono tabular-nums text-[var(--vx-text-secondary)]">
                    {user.settings.fontSize}px
                  </span>
                </div>
                <input
                  type="range"
                  min={13}
                  max={18}
                  step={1}
                  value={user.settings.fontSize}
                  onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
                  className="w-full accent-[var(--vx-accent)] cursor-pointer"
                />
              </div>
            </div>
          )}

          {tab === 'voice' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-[var(--vx-text-secondary)]">
                    {devicesLoading
                      ? 'Scanning system audio devices...'
                      : `${inputDevices.length} input · ${outputDevices.length} output detected`}
                  </div>
                  <div className="flex items-center gap-2">
                    {!devicesHaveLabels && (
                      <button
                        type="button"
                        onClick={() => void refreshAudioDevices(true)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                      >
                        Detect Device Names
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void refreshAudioDevices(false)}
                      disabled={devicesLoading}
                      className="px-2.5 py-1 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-active)] disabled:opacity-50 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${devicesLoading ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {deviceError && (
                  <div className="p-2.5 rounded-lg bg-[#f0b232]/15 border border-[#f0b232]/40 text-xs text-[#f5d07a]">
                    {deviceError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)] mb-1">
                      Input Device (Microphone)
                    </label>
                    <select
                      value={
                        inputDevices.some(
                          (d) => d.deviceId === normalizeDeviceId(user.settings.inputDevice)
                        )
                          ? normalizeDeviceId(user.settings.inputDevice)
                          : 'default'
                      }
                      onChange={(e) => {
                        const nextId = e.target.value;
                        updateSettings({ inputDevice: nextId });
                        if (micTesting) stopMicTest();
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm"
                    >
                      {(inputDevices.length > 0
                        ? inputDevices
                        : [{ deviceId: 'default', label: 'System Default Microphone' }]
                      ).map((dev) => (
                        <option key={dev.deviceId} value={dev.deviceId}>
                          {dev.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold uppercase text-[var(--vx-text-muted)]">
                        Output Device (Speakers)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.setOutputDevice(user.settings.outputDevice);
                          audioEngine.playMessagePing();
                        }}
                        className="text-[11px] font-medium text-[var(--vx-accent)] hover:underline cursor-pointer"
                      >
                        Test Sound
                      </button>
                    </div>
                    <select
                      value={
                        outputDevices.some(
                          (d) => d.deviceId === normalizeDeviceId(user.settings.outputDevice)
                        )
                          ? normalizeDeviceId(user.settings.outputDevice)
                          : 'default'
                      }
                      disabled={!outputSelectionSupported}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        audioEngine.setOutputDevice(nextId);
                        updateSettings({ outputDevice: nextId });
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-sm disabled:opacity-60"
                    >
                      {(outputDevices.length > 0
                        ? outputDevices
                        : [{ deviceId: 'default', label: 'System Default Speakers' }]
                      ).map((dev) => (
                        <option key={dev.deviceId} value={dev.deviceId}>
                          {dev.label}
                        </option>
                      ))}
                    </select>
                    {!outputSelectionSupported && (
                      <div className="text-[11px] text-[var(--vx-text-muted)] mt-1">
                        Output device switching is controlled by your browser/OS in this browser.
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold flex items-center gap-2">
                      <Mic className="w-4 h-4 text-[var(--vx-green)]" />
                      Microphone Test
                    </span>
                    <button
                      type="button"
                      onClick={() => void toggleMicTest()}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        micTesting
                          ? 'bg-[#f23f43] text-white'
                          : 'bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white'
                      }`}
                    >
                      {micTesting ? 'Stop Test' : "Let's Check"}
                    </button>
                  </div>
                  <div className="h-3 rounded-full bg-[var(--vx-elevated)] overflow-hidden border border-[var(--vx-border)]">
                    <div
                      className="h-full bg-gradient-to-r from-[#23a559] via-[#f0b232] to-[#f23f43] transition-all duration-75"
                      style={{ width: `${micLevel}%` }}
                    />
                  </div>
                  {micTestError && (
                    <div className="text-xs text-[#ff8f92] mt-2">{micTestError}</div>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck className="w-4 h-4 text-[var(--vx-green)]" />
                  <span>Unlocked Studio Audio & Video Features</span>
                </div>

                {[
                  {
                    key: 'noiseSuppression' as const,
                    title: 'AI Noise Suppression',
                    desc: 'Reduces keyboard clicks and ambient fan hum.',
                    value: user.settings.noiseSuppression,
                  },
                  {
                    key: 'highBitrateAudio' as const,
                    title: '320kbps High-Bitrate Opus Audio',
                    desc: 'Studio-grade voice & music fidelity — free for all users.',
                    value: user.settings.highBitrateAudio,
                  },
                  {
                    key: 'soundboardMuted' as const,
                    title: 'Mute Soundboard',
                    desc: 'Silence soundboard clips played by you or other members in voice.',
                    value: Boolean(user.settings.soundboardMuted),
                  },
                ].map((toggle) => (
                  <div key={toggle.key} className="flex items-center justify-between py-2 border-t border-[var(--vx-border)]">
                    <div>
                      <div className="text-sm font-medium">{toggle.title}</div>
                      <div className="text-xs text-[var(--vx-text-secondary)]">{toggle.desc}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateSettings({ [toggle.key]: !toggle.value })}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                        toggle.value ? 'bg-[var(--vx-green)]' : 'bg-[var(--vx-input)]'
                      }`}
                    >
                      <span
                        className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                          toggle.value ? 'left-6' : 'left-1'
                        }`}
                      />
                    </button>
                  </div>
                ))}

                <div className="flex items-center justify-between py-2 border-t border-[var(--vx-border)]">
                  <div>
                    <div className="text-sm font-medium">Screen Share Stream Quality</div>
                    <div className="text-xs text-[var(--vx-text-secondary)]">4K 60fps streaming unlocked with zero paywalls.</div>
                  </div>
                  <select
                    value={user.settings.screenShareQuality}
                    onChange={(e) =>
                      updateSettings({ screenShareQuality: e.target.value as '1080p60' | '1440p60' | '4k60' })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-xs"
                  >
                    <option value="1080p60">1080p · 60 FPS</option>
                    <option value="1440p60">1440p · 60 FPS</option>
                    <option value="4k60">4K · 60 FPS (Free)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {tab === 'keybinds' && (
            <div className="rounded-xl bg-[var(--vx-surface)] border border-[var(--vx-border)] divide-y divide-[var(--vx-border)]">
              {[
                { keys: 'Ctrl / Cmd + K', desc: 'Open Quick Switcher (jump to any friend, DM, server, or channel)' },
                { keys: 'Esc', desc: 'Close active modal / drawer or mark current channel read' },
                { keys: 'Up Arrow', desc: 'Edit your last sent message when composer is empty' },
                { keys: 'Shift + Click Delete', desc: 'Instant-delete your message without confirmation' },
                { keys: '/poll | /roll | /shrug', desc: 'Interactive slash commands inside any message box' },
              ].map((kb) => (
                <div key={kb.keys} className="p-4 flex items-center justify-between gap-4">
                  <span className="text-sm text-[var(--vx-text-secondary)]">{kb.desc}</span>
                  <kbd className="px-2.5 py-1 rounded-md bg-[var(--vx-elevated)] border border-[var(--vx-border)] font-mono text-xs whitespace-nowrap">
                    {kb.keys}
                  </kbd>
                </div>
              ))}
            </div>
          )}

          {tab === 'logout' && (
            <div className="p-6 rounded-2xl bg-[var(--vx-surface)] border border-[#f23f43]/30 space-y-4">
              <h3 className="font-display text-lg font-bold">Ready to log out of @{user.username}?</h3>
              <p className="text-sm text-[var(--vx-text-secondary)]">
                Your profile, friends list, servers, 6-digit invite memberships, and complete chat history remain safely persisted. You can log right back in anytime.
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-5 py-2.5 rounded-xl bg-[#f23f43] hover:bg-[#d83539] text-white text-sm font-semibold cursor-pointer"
                >
                  Confirm Log Out
                </button>
                <button
                  type="button"
                  onClick={() => setTab('account')}
                  className="px-4 py-2.5 rounded-xl bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

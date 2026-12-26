import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe2,
  Lock,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DesktopBuildInfo,
  downloadDesktopBundle,
  DownloadProgress,
} from '../utils/downloadDesktopBundle';

interface AuthScreenProps {
  onLogin: (username: string, password: string, rememberMe: boolean) => Promise<string | null>;
  onRegister: (
    username: string,
    password: string,
    displayName: string,
    rememberMe: boolean
  ) => Promise<string | null>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onLogin, onRegister }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [desktopBuild, setDesktopBuild] = useState<DesktopBuildInfo | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadDone, setDownloadDone] = useState(false);
  const downloadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      downloadAbortRef.current?.abort();
    };
  }, []);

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

  const isElectronDesktop = Boolean(
    typeof window !== 'undefined' && window.vortexDesktop?.isElectron
  );

  useEffect(() => {
    if (isElectronDesktop) return;
    let active = true;
    fetch('/api/desktop-build')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.available) setDesktopBuild(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isElectronDesktop]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const cleanUsername = username.trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9_]{2,32}$/.test(cleanUsername)) {
      setError('Username must be 2–32 characters (letters, numbers, and underscores only).');
      return;
    }

    if (mode === 'register') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const err =
        mode === 'login'
          ? await onLogin(cleanUsername, password, rememberMe)
          : await onRegister(cleanUsername, password, displayName.trim() || cleanUsername, rememberMe);
      if (err) setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#111215] text-[#f2f3f5] flex items-center justify-center p-4 md:p-8 overflow-y-auto relative">
      {/* Subtle atmospheric backdrop */}
      <div
        className="fixed inset-0 pointer-events-none opacity-45"
        style={{
          background:
            'radial-gradient(circle at 18% 20%, rgba(88, 101, 242, 0.18), transparent 42%), radial-gradient(circle at 82% 78%, rgba(35, 165, 89, 0.12), transparent 40%)',
        }}
      />

      <div className="relative z-10 w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Brand Column */}
        <div className="lg:col-span-5 bg-[#1e1f22] border border-white/8 rounded-2xl p-6 md:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-[#5865f2] flex items-center justify-center shadow-lg shadow-[#5865f2]/25">
                <Zap className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="font-display font-extrabold text-xl tracking-tight text-white">
                  Vortex
                </h1>
                <p className="text-xs text-[#b5bac1]">Open Real-Time Communication</p>
              </div>
            </div>

            <h2 className="font-display text-2xl font-bold text-white leading-snug mb-3">
              Chat, voice, and communities without paywalls.
            </h2>
            <p className="text-sm text-[#b5bac1] leading-relaxed">
              Custom banners, 4K60 screen share, 320kbps studio audio, custom server emojis,
              soundboards, DM voice calls, and full role controls — unlocked by default for everyone.
            </p>
          </div>

          <div className="border-t border-white/8 pt-5 mt-8 space-y-2.5 text-xs text-[#b5bac1]">
            <div className="flex items-center gap-2 text-white font-medium">
              <Globe2 className="w-4 h-4 text-[#23a559] shrink-0" />
              <span>Real-time cloud sync across devices &amp; WiFi networks</span>
            </div>
            <p className="text-[#80848e] leading-relaxed">
              Add friends anywhere using their unique @username, or share 6-digit server invite
              codes across any network.
            </p>
          </div>
        </div>

        {/* Right Sign-In / Sign-Up Column */}
        <div className="lg:col-span-7 bg-[#2b2d31] border border-white/8 rounded-2xl p-6 md:p-8 flex flex-col justify-center">
          <div className="space-y-2 mb-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#1e1f22] text-xs font-medium text-[#b5bac1] mb-1">
              <ShieldCheck className="w-4 h-4 text-[#23a559]" />
              <span>Username &amp; Password Accounts</span>
            </div>
            <h3 className="font-display text-2xl font-bold text-white">
              {mode === 'login' ? 'Welcome back' : 'Create your Vortex account'}
            </h3>
            <p className="text-sm text-[#b5bac1]">
              {mode === 'login'
                ? 'Sign in with your username and password to access your chats, friends, and servers.'
                : 'Choose a unique @username and password. Everything is saved directly to the Vortex database.'}
            </p>
          </div>

          {/* Mode Toggle Tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#1e1f22] mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#b5bac1] hover:text-white'
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#b5bac1] hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-[#f23f43]/15 border border-[#f23f43]/40 text-xs text-[#ff8f92] leading-relaxed space-y-2">
              <p>{error}</p>
              {error.includes('Email/Password') && firebaseConfig.projectId && (
                <a
                  href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] text-white font-semibold text-xs transition-colors"
                >
                  <span>Open Firebase Sign-in Method Settings</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="vx-username"
                className="block text-[11px] font-bold uppercase tracking-wider text-[#b5bac1] mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#80848e] font-mono text-sm select-none">
                  @
                </span>
                <input
                  id="vx-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) =>
                    setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())
                  }
                  placeholder="your_username"
                  maxLength={32}
                  className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder-[#6d6f78] focus:outline-none focus:border-[#5865f2]"
                />
              </div>
              <p className="text-[11px] text-[#80848e] mt-1">
                2–32 characters: lowercase letters, numbers, and underscores.
              </p>
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="vx-display-name"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#b5bac1] mb-1.5"
                >
                  Display Name (optional)
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="vx-display-name"
                    type="text"
                    autoComplete="nickname"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="How others see your name"
                    maxLength={64}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder-[#6d6f78] focus:outline-none focus:border-[#5865f2]"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="vx-password"
                className="block text-[11px] font-bold uppercase tracking-wider text-[#b5bac1] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="vx-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder-[#6d6f78] focus:outline-none focus:border-[#5865f2]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#80848e] hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="vx-confirm-password"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#b5bac1] mb-1.5"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="vx-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder-[#6d6f78] focus:outline-none focus:border-[#5865f2]"
                  />
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-[#b5bac1] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded accent-[#5865f2] w-3.5 h-3.5 cursor-pointer"
              />
              <span>Keep me signed in on this device</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-5 rounded-xl bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg"
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                ? 'Log In'
                : 'Create Account'}
            </button>
          </form>

          <div className="mt-5 p-3.5 rounded-xl bg-[#1e1f22] border border-white/6 flex items-start gap-2.5 text-xs text-[#b5bac1]">
            <Sparkles className="w-4 h-4 text-[#5865f2] shrink-0 mt-0.5" />
            <p className="text-[#80848e] leading-relaxed">
              Your profile, friends list, direct messages, servers, and 6-digit invites sync live
              across browsers and the Windows desktop app using your unique{' '}
              <span className="font-mono text-[#b5bac1]">@username</span>.
            </p>
          </div>

          {!isElectronDesktop && desktopBuild?.available && (
            <div className="mt-4 pt-4 border-t border-white/8 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-medium text-[#dbdee1]">
                    Download Vortex Desktop (.exe + all app files in a .zip)
                  </div>
                  <div className="text-[11px] text-[#80848e]">
                    {desktopBuild.sizeBytes
                      ? `${Math.round(desktopBuild.sizeBytes / (1024 * 1024))} MB · safe chunked download`
                      : 'Windows x64'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {downloadProgress ? (
                    <button
                      type="button"
                      onClick={() => downloadAbortRef.current?.abort()}
                      className="px-3 py-2 rounded-lg bg-[#1e1f22] hover:bg-[#383a40] text-[#dbdee1] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleDesktopDownload}
                      className="px-3.5 py-2 rounded-lg bg-[#23a559] hover:bg-[#1d8e4b] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{downloadDone ? 'Downloaded!' : 'Download Windows .zip'}</span>
                    </button>
                  )}
                </div>
              </div>
              {downloadProgress && (
                <div className="space-y-1">
                  <div className="h-2 rounded-full bg-[#1e1f22] overflow-hidden">
                    <div
                      className="h-full bg-[#23a559] transition-all duration-150"
                      style={{ width: `${downloadProgress.percent}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-[#b5bac1] font-mono tabular-nums">
                    Downloading {downloadProgress.percent}% (
                    {Math.round(downloadProgress.loadedBytes / (1024 * 1024))} /{' '}
                    {Math.round(downloadProgress.totalBytes / (1024 * 1024))} MB)
                  </div>
                </div>
              )}
              {downloadError && (
                <div className="p-2.5 rounded-lg bg-[#f23f43]/15 border border-[#f23f43]/40 text-[11px] text-[#ff8f92]">
                  {downloadError}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import {
  Attachment,
  Channel,
  DMCall,
  DMThread,
  Message,
  Server,
  ServerNotificationLevel,
  SimulatedVoicePeer,
  User,
  VoiceSession,
  VortexDatabase,
} from './types/vortex';
import * as vf from './services/vortexFirebase';
import { ServerTemplateName } from './services/vortexFirebase';
import { audioEngine } from './utils/audio';
import { dmVoiceManager, serverVoiceManager } from './utils/dmVoiceCallManager';
import { IncomingDMCallOverlay } from './components/DMCallUI';
import { DesktopScreenPickerModal } from './components/DesktopScreenPickerModal';
import type { DesktopSource } from './vite-env';
import { AuthScreen } from './components/AuthScreen';
import { ServerRail } from './components/ServerRail';
import { ChannelSidebar } from './components/ChannelSidebar';
import { FriendsDashboard } from './components/FriendsDashboard';
import { ChatStage } from './components/ChatStage';
import { VoiceStage } from './components/VoiceStage';
import { MemberListSidebar } from './components/MemberListSidebar';
import { ProfilePopout } from './components/ProfilePopout';
import { UserSettingsModal } from './components/UserSettingsModal';
import {
  CreateGroupDMModal,
  CreateJoinServerModal,
  InviteModal,
  LightboxModal,
  PublicDiscoveryModal,
  QuickSwitcherModal,
  ServerNotificationsModal,
  ServerSettingsModal,
} from './components/ServerModals';

export default function App() {
  const [db, setDb] = useState<VortexDatabase | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<
    { type: 'home' } | { type: 'dm'; dmId: string } | { type: 'server'; serverId: string }
  >({ type: 'home' });
  const [activeChannelIdByServer, setActiveChannelIdByServer] = useState<Record<string, string>>({});
  const [showMemberList, setShowMemberList] = useState(true);

  // Modals & Popouts
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [userSettingsOpen, setUserSettingsOpen] = useState(false);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);
  const [notificationsModalOpen, setNotificationsModalOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [createJoinOpen, setCreateJoinOpen] = useState(false);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [createGroupDMOpen, setCreateGroupDMOpen] = useState(false);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const [lightboxData, setLightboxData] = useState<{
    url: string;
    caption?: string;
    mediaType?: 'image' | 'video';
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Live Voice & Peers
  const [voiceSession, setVoiceSession] = useState<VoiceSession | null>(null);
  const [simulatedVoicePeers, setSimulatedVoicePeers] = useState<SimulatedVoicePeer[]>([]);
  const [voiceMicHasAccess, setVoiceMicHasAccess] = useState(true);
  const [voiceMicError, setVoiceMicError] = useState<string | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenStreams, setRemoteScreenStreams] = useState<Record<string, MediaStream>>({});
  const [screenShareError, setScreenShareError] = useState<string | null>(null);
  const [desktopPickerOpen, setDesktopPickerOpen] = useState(false);
  const [desktopSources, setDesktopSources] = useState<DesktopSource[]>([]);
  const [desktopSourcesLoading, setDesktopSourcesLoading] = useState(false);
  const screenStreamRef = useRef<MediaStream | null>(null);

  // Live DM Voice Calls
  const [connectedDMCall, setConnectedDMCall] = useState<{
    dmId: string;
    callSessionId: string;
  } | null>(null);
  const [dmCallMuted, setDmCallMuted] = useState(false);
  const [dmCallDeafened, setDmCallDeafened] = useState(false);
  const [dmCallHasMic, setDmCallHasMic] = useState(true);
  const [dmCallMicError, setDmCallMicError] = useState<string | null>(null);

  const activeUserIdRef = useRef<string | null>(null);
  const prevVoiceSessionRef = useRef<VoiceSession | null>(null);
  const voiceSessionRef = useRef<VoiceSession | null>(null);
  const dbRef = useRef<VortexDatabase | null>(null);
  const currentUserRef = useRef<User | null>(null);
  const connectedDMCallRef = useRef<{ dmId: string; callSessionId: string } | null>(null);
  const dmCallMutedRef = useRef(false);
  const dmCallDeafenedRef = useRef(false);
  const lastRungCallSessionRef = useRef<string | null>(null);
  const serverVoiceSessionIdRef = useRef<string | null>(null);
  const prevPeerSharingRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    activeUserIdRef.current = activeUserId;
  }, [activeUserId]);

  useEffect(() => {
    const prev = prevVoiceSessionRef.current;
    prevVoiceSessionRef.current = voiceSession;
    voiceSessionRef.current = voiceSession;
    if (activeUserIdRef.current) {
      void vf.syncVoicePeerState(activeUserIdRef.current, prev, voiceSession);
    }
  }, [voiceSession]);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    return () => {
      const active = screenStreamRef.current;
      if (active) {
        active.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
        screenStreamRef.current = null;
      }
    };
  }, []);

  const extractReadableError = (err: unknown, fallback: string): string => {
    const raw = err instanceof Error ? err.message : fallback;
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed && typeof parsed.error === 'string' && parsed.error) {
        return parsed.error;
      }
    } catch {
      // plain string error
    }
    return raw || fallback;
  };

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((cur) => (cur === msg ? null : cur)), 3400);
  }, []);

  const currentUser = useMemo(
    () => (db && activeUserId ? db.users.find((u) => u.id === activeUserId) || null : null),
    [db, activeUserId]
  );

  useEffect(() => {
    currentUserRef.current = currentUser;
    audioEngine.setSoundboardMuted(Boolean(currentUser?.settings.soundboardMuted));
    audioEngine.setOutputDevice(currentUser?.settings.outputDevice);
    dmVoiceManager.setOutputDevice(currentUser?.settings.outputDevice);
    serverVoiceManager.setOutputDevice(currentUser?.settings.outputDevice);
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    void dmVoiceManager.setInputDevice(
      currentUser.settings.inputDevice,
      currentUser.settings.noiseSuppression !== false
    );
    void serverVoiceManager.setInputDevice(
      currentUser.settings.inputDevice,
      currentUser.settings.noiseSuppression !== false
    );
  }, [currentUser?.settings.inputDevice, currentUser?.settings.noiseSuppression]);

  // Firebase Auth & Real-Time Firestore Subscription Lifecycle
  useEffect(() => {
    let unsubFirestore: (() => void) | null = null;
    let cancelled = false;

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubFirestore) {
        unsubFirestore();
        unsubFirestore = null;
      }

      if (!firebaseUser) {
        activeUserIdRef.current = null;
        setActiveUserId(null);
        setDb(null);
        setSimulatedVoicePeers([]);
        setVoiceSession(null);
        dmVoiceManager.cleanup();
        serverVoiceManager.cleanup();
        audioEngine.stopIncomingCallRing();
        connectedDMCallRef.current = null;
        setConnectedDMCall(null);
        setDmCallMicError(null);
        setVoiceMicError(null);
        setRemoteScreenStreams({});
        if (!cancelled) setAuthChecked(true);
        return;
      }

      try {
        await vf.ensureUserProfile(firebaseUser);
        if (cancelled) return;
        activeUserIdRef.current = firebaseUser.uid;
        setActiveUserId(firebaseUser.uid);

        unsubFirestore = vf.subscribeVortexState(firebaseUser.uid, {
          onDatabaseUpdate: (nextDb) => {
            setDb(nextDb);
          },
          onVoicePeersUpdate: (peers) => {
            setSimulatedVoicePeers(peers);
          },
          onIncomingMessage: (message, serverId) => {
            const me = currentUserRef.current;
            if (!me || message.authorId === me.id) return;
            if (voiceSessionRef.current?.deafened) return;

            if (message.targetType === 'dm') {
              audioEngine.playMessagePing();
              return;
            }

            if (message.targetType === 'channel' && serverId) {
              const level = me.serverNotifications?.[serverId] || 'all';
              if (level === 'nothing') return;
              if (level === 'all') {
                audioEngine.playMessagePing();
                return;
              }
              const lower = message.content.toLowerCase();
              const srv = dbRef.current?.servers.find((s) => s.id === serverId);
              const myMember = srv?.members.find((m) => m.userId === me.id);
              const myRoles = srv?.roles.filter((r) => myMember?.roleIds.includes(r.id)) || [];
              const mentioned =
                lower.includes(`@${me.username.toLowerCase()}`) ||
                lower.includes('@everyone') ||
                lower.includes('@here') ||
                myRoles.some((r) => lower.includes(`@${r.name.toLowerCase()}`));
              if (mentioned) {
                audioEngine.playMessagePing();
              }
            }
          },
          onRemoteSoundboard: (clipId, channelId, senderId) => {
            const me = currentUserRef.current;
            if (!me || senderId === me.id) return;
            if (voiceSessionRef.current?.channelId !== channelId) return;
            if (voiceSessionRef.current?.deafened) return;
            if (me.settings.soundboardMuted) return;
            audioEngine.playSoundboard(clipId);
          },
        });
      } catch (err) {
        console.error('Auth/Firestore bootstrap error:', err);
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      if (unsubFirestore) unsubFirestore();
    };
  }, []);

  // Sync theme & font scale to document root
  useEffect(() => {
    const theme = currentUser?.settings.theme || 'dark';
    const fontSize = currentUser?.settings.fontSize || 15;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.setProperty('--vx-font-scale', (fontSize / 16).toString());
  }, [currentUser?.settings.theme, currentUser?.settings.fontSize]);

  // Incoming DM Call detection + 3x ringtone playback
  const incomingDMCall = useMemo(() => {
    if (!db?.dmCalls || !activeUserId) return null;
    return (
      db.dmCalls.find(
        (c) =>
          c.status === 'ringing' &&
          c.callerId !== activeUserId &&
          !c.activeParticipantIds.includes(activeUserId) &&
          connectedDMCall?.callSessionId !== c.callSessionId
      ) || null
    );
  }, [db?.dmCalls, activeUserId, connectedDMCall]);

  useEffect(() => {
    if (incomingDMCall) {
      if (lastRungCallSessionRef.current !== incomingDMCall.callSessionId) {
        lastRungCallSessionRef.current = incomingDMCall.callSessionId;
        audioEngine.playIncomingCallRing(3);
      }
    } else {
      lastRungCallSessionRef.current = null;
      audioEngine.stopIncomingCallRing();
    }
  }, [incomingDMCall]);

  // Sync multi-party WebRTC mesh signaling for active DM / Group DM Call
  useEffect(() => {
    if (!connectedDMCall || !activeUserId) return;
    const { dmId } = connectedDMCall;
    const unsub = vf.subscribeDMCallSignals(dmId, (signals) => {
      void dmVoiceManager.syncSignals(signals);
    });
    return () => {
      unsub();
    };
  }, [connectedDMCall?.dmId, connectedDMCall?.callSessionId, activeUserId]);

  useEffect(() => {
    if (!connectedDMCall || !db?.dmCalls) return;
    const liveCall = db.dmCalls.find(
      (c) =>
        c.dmId === connectedDMCall.dmId &&
        c.callSessionId === connectedDMCall.callSessionId
    );
    if (!liveCall) return;

    if (liveCall.status === 'ended') {
      const { dmId } = connectedDMCall;
      dmVoiceManager.cleanup();
      if (activeUserIdRef.current) {
        void vf.cleanupDMCallSignals(dmId, activeUserIdRef.current);
      }
      connectedDMCallRef.current = null;
      setConnectedDMCall(null);
      setDmCallMuted(false);
      setDmCallDeafened(false);
      setDmCallMicError(null);
      dmCallMutedRef.current = false;
      dmCallDeafenedRef.current = false;
      audioEngine.playVoiceLeave();
      return;
    }

    dmVoiceManager.syncPeers(liveCall.activeParticipantIds || []);
  }, [db?.dmCalls, connectedDMCall]);

  // Real microphone capture + multi-party WebRTC mesh for Server Voice Channels
  const activeVoiceServerId = voiceSession?.serverId || null;
  const activeVoiceChannelId = voiceSession?.channelId || null;

  useEffect(() => {
    if (!activeUserId || !activeVoiceServerId || !activeVoiceChannelId) {
      serverVoiceSessionIdRef.current = null;
      serverVoiceManager.cleanup();
      setVoiceMicHasAccess(true);
      setVoiceMicError(null);
      setRemoteScreenStreams({});
      return;
    }

    const sessionId = vf.generateId('vs');
    serverVoiceSessionIdRef.current = sessionId;
    let cancelled = false;

    const unsub = vf.subscribeServerVoiceSignals(activeVoiceServerId, (signals) => {
      if (!cancelled) {
        void serverVoiceManager.syncSignals(signals);
      }
    });

    void serverVoiceManager
      .startSession({
        myUid: activeUserId,
        sessionId,
        channelId: activeVoiceChannelId,
        noiseSuppression: currentUserRef.current?.settings.noiseSuppression !== false,
        inputDeviceId: currentUserRef.current?.settings.inputDevice,
        outputDeviceId: currentUserRef.current?.settings.outputDevice,
        initialScreenStream: screenStreamRef.current,
        hooks: {
          onWriteSignal: (toUid, payload) => {
            if (!cancelled && serverVoiceSessionIdRef.current === sessionId) {
              void vf.writeServerVoiceSignal(activeVoiceServerId, activeUserId, toUid, payload);
            }
          },
          onSpeakingChange: (speaking) => {
            if (!cancelled && serverVoiceSessionIdRef.current === sessionId) {
              setVoiceSession((vs) => (vs && vs.speaking !== speaking ? { ...vs, speaking } : vs));
            }
          },
          onMicStatusChange: (hasMic, error) => {
            if (!cancelled && serverVoiceSessionIdRef.current === sessionId) {
              setVoiceMicHasAccess(hasMic);
              setVoiceMicError(error);
            }
          },
          onRemoteScreenStream: (peerUid, stream) => {
            if (cancelled || serverVoiceSessionIdRef.current !== sessionId) return;
            setRemoteScreenStreams((prev) => {
              if (!stream) {
                if (!(peerUid in prev)) return prev;
                const next = { ...prev };
                delete next[peerUid];
                return next;
              }
              return { ...prev, [peerUid]: stream };
            });
          },
        },
      })
      .then((res) => {
        if (cancelled) return;
        const cur = voiceSessionRef.current;
        if (cur) {
          serverVoiceManager.setMuteAndDeafen(cur.muted, cur.deafened);
        }
        setVoiceMicHasAccess(res.hasMic);
        setVoiceMicError(res.micError);
      });

    return () => {
      cancelled = true;
      unsub();
      serverVoiceManager.cleanup();
      setRemoteScreenStreams({});
      void vf.cleanupServerVoiceSignals(activeVoiceServerId, activeUserId);
    };
  }, [activeUserId, activeVoiceServerId, activeVoiceChannelId]);

  useEffect(() => {
    if (!voiceSession) return;
    serverVoiceManager.setMuteAndDeafen(voiceSession.muted, voiceSession.deafened);
  }, [voiceSession?.muted, voiceSession?.deafened, voiceSession?.channelId]);

  useEffect(() => {
    serverVoiceManager.setLocalScreenStream(screenStream);
  }, [screenStream]);

  useEffect(() => {
    if (!activeVoiceChannelId || !activeUserId) return;
    const channelPeers = simulatedVoicePeers.filter(
      (p) => p.channelId === activeVoiceChannelId && p.userId !== activeUserId
    );
    const peerIds = channelPeers.map((p) => p.userId);
    serverVoiceManager.syncPeers(peerIds);

    // Clear remote screen streams when peers leave or explicitly stop sharing (true -> false)
    const prevSharing = prevPeerSharingRef.current;
    const nextSharing: Record<string, boolean> = {};
    channelPeers.forEach((p) => {
      nextSharing[p.userId] = Boolean(p.screenSharing);
    });
    prevPeerSharingRef.current = nextSharing;

    setRemoteScreenStreams((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      let changed = false;
      const next: Record<string, MediaStream> = {};
      for (const uid of keys) {
        const peer = channelPeers.find((p) => p.userId === uid);
        const stoppedSharing = Boolean(prevSharing[uid] && peer && !peer.screenSharing);
        if (peer && !stoppedSharing) {
          next[uid] = prev[uid];
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [simulatedVoicePeers, activeVoiceChannelId, activeUserId]);

  useEffect(() => {
    return () => {
      dmVoiceManager.cleanup();
      serverVoiceManager.cleanup();
      audioEngine.stopIncomingCallRing();
    };
  }, []);

  const markTargetRead = useCallback(
    async (targetId: string) => {
      if (!activeUserId || !dbRef.current) return;
      const curUnreads = dbRef.current.unreadTargets[activeUserId] || {};
      if (!curUnreads[targetId]) return;
      await vf.markTargetRead(activeUserId, curUnreads, targetId);
    },
    [activeUserId]
  );

  // Global keyboard shortcuts (Ctrl/Cmd+K & Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (currentUser) {
          e.preventDefault();
          setQuickSwitcherOpen((o) => !o);
        }
      } else if (e.key === 'Escape') {
        if (lightboxData) setLightboxData(null);
        else if (quickSwitcherOpen) setQuickSwitcherOpen(false);
        else if (profileUserId) setProfileUserId(null);
        else if (inviteModalOpen) setInviteModalOpen(false);
        else if (notificationsModalOpen) setNotificationsModalOpen(false);
        else if (createJoinOpen) setCreateJoinOpen(false);
        else if (discoveryOpen) setDiscoveryOpen(false);
        else if (createGroupDMOpen) setCreateGroupDMOpen(false);
        else if (serverSettingsOpen) setServerSettingsOpen(false);
        else if (userSettingsOpen) setUserSettingsOpen(false);
        else if (activeView.type === 'dm') void markTargetRead(activeView.dmId);
        else if (activeView.type === 'server') {
          const chId = activeChannelIdByServer[activeView.serverId];
          if (chId) void markTargetRead(chId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentUser,
    lightboxData,
    quickSwitcherOpen,
    profileUserId,
    inviteModalOpen,
    notificationsModalOpen,
    createJoinOpen,
    discoveryOpen,
    createGroupDMOpen,
    serverSettingsOpen,
    userSettingsOpen,
    activeView,
    activeChannelIdByServer,
    markTargetRead,
  ]);

  const handleLogin = async (
    username: string,
    password: string,
    rememberMe: boolean
  ): Promise<string | null> => {
    try {
      await vf.signInWithUsername(username, password, rememberMe);
      setActiveView({ type: 'home' });
      return null;
    } catch (err) {
      return extractReadableError(err, 'Unable to sign in.');
    }
  };

  const handleRegister = async (
    username: string,
    password: string,
    displayName: string,
    rememberMe: boolean
  ): Promise<string | null> => {
    try {
      await vf.signUpWithUsername(username, password, displayName, rememberMe);
      setActiveView({ type: 'home' });
      return null;
    } catch (err) {
      return extractReadableError(err, 'Unable to create account.');
    }
  };

  const handleLogout = async () => {
    audioEngine.stopIncomingCallRing();
    if (activeUserId && connectedDMCallRef.current) {
      const dmId = connectedDMCallRef.current.dmId;
      const live = dbRef.current?.dmCalls?.find(
        (c) =>
          c.dmId === dmId &&
          c.callSessionId === connectedDMCallRef.current?.callSessionId
      );
      if (live) {
        await vf.leaveOrEndDMCall(activeUserId, live.dmId, live).catch(() => {});
      }
      await vf.cleanupDMCallSignals(dmId, activeUserId).catch(() => {});
    }
    dmVoiceManager.cleanup();
    serverVoiceManager.cleanup();
    connectedDMCallRef.current = null;
    setConnectedDMCall(null);
    if (activeUserId && voiceSession) {
      await vf.syncVoicePeerState(activeUserId, voiceSession, null);
    }
    setVoiceSession(null);
    setUserSettingsOpen(false);
    setServerSettingsOpen(false);
    setNotificationsModalOpen(false);
    await vf.signOutUser();
  };

  if (!authChecked || (activeUserId && (!currentUser || !db))) {
    return (
      <div className="h-screen w-screen bg-[#111215] text-white flex items-center justify-center font-display">
        Loading Vortex...
      </div>
    );
  }

  if (!currentUser || !db) {
    return <AuthScreen onLogin={handleLogin} onRegister={handleRegister} />;
  }

  // Derived User Data
  const myServers = db.servers.filter(
    (s) => s.members.some((m) => m.userId === currentUser.id) && !s.bannedUserIds.includes(currentUser.id)
  );
  const myDMs = db.dmThreads.filter((dm) => dm.participantIds.includes(currentUser.id));
  const myUnreads = db.unreadTargets[currentUser.id] || {};
  const myCollapsed = db.collapsedCategories[currentUser.id] || [];
  const pendingIncomingCount = db.friendships.filter(
    (f) => f.status === 'pending' && f.toUserId === currentUser.id
  ).length;

  const activeServer =
    activeView.type === 'server' ? myServers.find((s) => s.id === activeView.serverId) || null : null;

  const getDefaultChannelForServer = (srv: Server): Channel | null => {
    const savedId = activeChannelIdByServer[srv.id];
    const found = savedId ? srv.channels.find((c) => c.id === savedId) : null;
    return found || srv.channels.find((c) => c.type !== 'voice') || srv.channels[0] || null;
  };

  const activeChannel = activeServer ? getDefaultChannelForServer(activeServer) : null;
  const activeDM =
    activeView.type === 'dm' ? myDMs.find((d) => d.id === activeView.dmId) || null : null;

  const activeTargetId =
    activeView.type === 'server'
      ? activeChannel?.id || null
      : activeView.type === 'dm'
      ? activeDM?.id || null
      : null;

  const activeMessages = activeTargetId
    ? db.messages.filter((m) => m.targetId === activeTargetId)
    : [];

  const openOrCreateDM = async (otherUserId: string): Promise<DMThread | null> => {
    const existing = db.dmThreads.find(
      (dm) =>
        dm.type === 'dm' &&
        dm.participantIds.length === 2 &&
        dm.participantIds.includes(currentUser.id) &&
        dm.participantIds.includes(otherUserId)
    );
    if (existing) return existing;
    try {
      return await vf.openOrCreateDM(currentUser.id, otherUserId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start DM.');
      return null;
    }
  };

  const handleToggleSoundboardMute = async () => {
    const nextMuted = !currentUser.settings.soundboardMuted;
    audioEngine.setSoundboardMuted(nextMuted);
    try {
      await vf.updateMyProfile(currentUser.id, currentUser, {
        settings: { ...currentUser.settings, soundboardMuted: nextMuted },
      });
      showToast(nextMuted ? 'Soundboard muted' : 'Soundboard unmuted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update soundboard preference.');
    }
  };

  const handleSelectNotificationLevel = async (
    serverId: string,
    level: ServerNotificationLevel
  ) => {
    try {
      await vf.setServerNotificationLevel(
        currentUser.id,
        currentUser.serverNotifications || {},
        serverId,
        level
      );
      const label =
        level === 'all' ? 'All Messages' : level === 'mentions' ? 'Only @mentions' : 'Nothing (Muted)';
      showToast(`Server notifications set to: ${label}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update notifications.');
    }
  };

  const handleSendMessage = async (params: {
    content: string;
    replyToId?: string;
    threadParentId?: string;
    attachments?: Attachment[];
    poll?: Message['poll'];
    forumMeta?: Message['forumMeta'];
  }) => {
    if (!activeTargetId) return;
    const targetType = activeView.type === 'server' ? 'channel' : 'dm';
    try {
      await vf.sendMessage(currentUser.id, {
        serverId: activeServer?.id,
        targetId: activeTargetId,
        targetType,
        channelType: activeChannel?.type,
        ...params,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const handleJoinByCode = async (rawCode: string): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await vf.joinServerByCode(currentUser.id, rawCode);
      if (res.ok && res.serverId) {
        setActiveView({ type: 'server', serverId: res.serverId });
        showToast(res.message);
      }
      return res;
    } catch (err) {
      return {
        ok: false,
        message: extractReadableError(err, 'Failed to join server.'),
      };
    }
  };

  const handleJoinOrOpenPublicServer = async (serverId: string) => {
    try {
      await vf.joinPublicServer(currentUser.id, serverId);
      setActiveView({ type: 'server', serverId });
    } catch (err) {
      showToast(extractReadableError(err, 'Unable to join server.'));
    }
  };

  const handleSendInviteToFriend = async (friendId: string, srv: Server) => {
    try {
      await vf.sendInviteDM(currentUser.id, friendId, srv);
      showToast(`Invite sent to ${db.users.find((u) => u.id === friendId)?.displayName || 'friend'}!`);
    } catch (err) {
      showToast(extractReadableError(err, 'Failed to send invite.'));
    }
  };

  const handleSendFriendRequestByUsername = async (
    username: string
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      return await vf.sendFriendRequestByUsername(currentUser.id, username);
    } catch (err) {
      return {
        ok: false,
        message: extractReadableError(err, 'Unable to send friend request.'),
      };
    }
  };

  const createDMVoiceHooks = (uid: string, dmId: string, callSessionId: string) => ({
    onWriteSignal: (
      toUid: string,
      payload: {
        sessionId: string;
        channelId?: string;
        offer?: string;
        answer?: string;
        candidates?: string[];
        reset?: boolean;
      }
    ) => {
      if (
        connectedDMCallRef.current?.dmId === dmId &&
        connectedDMCallRef.current?.callSessionId === callSessionId
      ) {
        void vf.writeDMCallSignal(dmId, uid, toUid, payload);
      }
    },
    onSpeakingChange: (speaking: boolean) => {
      if (
        connectedDMCallRef.current?.dmId === dmId &&
        connectedDMCallRef.current?.callSessionId === callSessionId
      ) {
        void vf.updateDMCallParticipantState(uid, dmId, {
          muted: dmCallMutedRef.current,
          deafened: dmCallDeafenedRef.current,
          speaking,
        });
      }
    },
    onMicStatusChange: (hasMic: boolean, error: string | null) => {
      if (
        connectedDMCallRef.current?.dmId === dmId &&
        connectedDMCallRef.current?.callSessionId === callSessionId
      ) {
        setDmCallHasMic(hasMic);
        setDmCallMicError(error);
      }
    },
  });

  const handleRetryDMCallMic = async () => {
    const res = await dmVoiceManager.retryMicrophone(currentUser.settings.noiseSuppression !== false);
    setDmCallHasMic(res.hasMic);
    setDmCallMicError(res.micError);
    if (res.hasMic) showToast('Microphone connected.');
  };

  const handleRetryServerMic = async () => {
    const res = await serverVoiceManager.retryMicrophone(currentUser.settings.noiseSuppression !== false);
    setVoiceMicHasAccess(res.hasMic);
    setVoiceMicError(res.micError);
    if (res.hasMic) showToast('Microphone connected.');
  };

  const handleDeclineOrLeaveDMCall = async (call: DMCall) => {
    audioEngine.stopIncomingCallRing();
    if (connectedDMCallRef.current?.callSessionId === call.callSessionId) {
      dmVoiceManager.cleanup();
      void vf.cleanupDMCallSignals(call.dmId, currentUser.id);
      connectedDMCallRef.current = null;
      setConnectedDMCall(null);
      dmCallMutedRef.current = false;
      dmCallDeafenedRef.current = false;
      setDmCallMuted(false);
      setDmCallDeafened(false);
      setDmCallMicError(null);
      audioEngine.playVoiceLeave();
    }
    await vf.leaveOrEndDMCall(currentUser.id, call.dmId, call).catch(() => {});
  };

  const handleAcceptOrJoinDMCall = async (call: DMCall) => {
    audioEngine.stopIncomingCallRing();
    if (voiceSession) {
      setVoiceSession(null);
    }
    if (
      connectedDMCallRef.current &&
      connectedDMCallRef.current.callSessionId !== call.callSessionId
    ) {
      const prevDmId = connectedDMCallRef.current.dmId;
      const prevCall = db.dmCalls?.find(
        (c) =>
          c.dmId === prevDmId &&
          c.callSessionId === connectedDMCallRef.current?.callSessionId
      );
      if (prevCall) {
        await vf.leaveOrEndDMCall(currentUser.id, prevCall.dmId, prevCall).catch(() => {});
      }
      void vf.cleanupDMCallSignals(prevDmId, currentUser.id);
      dmVoiceManager.cleanup();
    }

    dmCallMutedRef.current = false;
    dmCallDeafenedRef.current = false;
    setDmCallMuted(false);
    setDmCallDeafened(false);
    setDmCallHasMic(true);
    setDmCallMicError(null);

    const nextConn = { dmId: call.dmId, callSessionId: call.callSessionId };
    connectedDMCallRef.current = nextConn;
    setConnectedDMCall(nextConn);
    setActiveView({ type: 'dm', dmId: call.dmId });
    void markTargetRead(call.dmId);

    const { hasMic, micError } = await dmVoiceManager.startSession({
      myUid: currentUser.id,
      sessionId: call.callSessionId,
      noiseSuppression: currentUser.settings.noiseSuppression !== false,
      inputDeviceId: currentUser.settings.inputDevice,
      outputDeviceId: currentUser.settings.outputDevice,
      hooks: createDMVoiceHooks(currentUser.id, call.dmId, call.callSessionId),
    });
    setDmCallHasMic(hasMic);
    setDmCallMicError(micError);
    if (!hasMic) {
      showToast(micError || 'Joined call in listen-only mode (no microphone detected).');
    }
    await vf.answerDMCall(currentUser.id, call.dmId, call).catch((err) => {
      showToast(extractReadableError(err, 'Unable to answer call.'));
    });
    dmVoiceManager.syncPeers(Array.from(new Set([...(call.activeParticipantIds || []), currentUser.id])));
    audioEngine.playVoiceJoin();
  };

  const handleStartDMCall = async (dm: DMThread) => {
    const existing = (db.dmCalls || []).find(
      (c) => c.dmId === dm.id && c.status !== 'ended'
    );
    if (existing) {
      if (connectedDMCallRef.current?.callSessionId === existing.callSessionId) {
        showToast('You are already connected to this voice call.');
        return;
      }
      await handleAcceptOrJoinDMCall(existing);
      return;
    }

    if (voiceSession) {
      setVoiceSession(null);
    }
    if (connectedDMCallRef.current) {
      const prevDmId = connectedDMCallRef.current.dmId;
      const prevCall = db.dmCalls?.find(
        (c) =>
          c.dmId === prevDmId &&
          c.callSessionId === connectedDMCallRef.current?.callSessionId
      );
      if (prevCall) {
        await vf.leaveOrEndDMCall(currentUser.id, prevCall.dmId, prevCall).catch(() => {});
      }
      void vf.cleanupDMCallSignals(prevDmId, currentUser.id);
      dmVoiceManager.cleanup();
    }

    dmCallMutedRef.current = false;
    dmCallDeafenedRef.current = false;
    setDmCallMuted(false);
    setDmCallDeafened(false);
    setDmCallHasMic(true);
    setDmCallMicError(null);

    const callSessionId = vf.generateId('call');
    const nextConn = { dmId: dm.id, callSessionId };
    connectedDMCallRef.current = nextConn;
    setConnectedDMCall(nextConn);

    const { hasMic, micError } = await dmVoiceManager.startSession({
      myUid: currentUser.id,
      sessionId: callSessionId,
      noiseSuppression: currentUser.settings.noiseSuppression !== false,
      inputDeviceId: currentUser.settings.inputDevice,
      outputDeviceId: currentUser.settings.outputDevice,
      hooks: createDMVoiceHooks(currentUser.id, dm.id, callSessionId),
    });
    setDmCallHasMic(hasMic);
    setDmCallMicError(micError);
    if (!hasMic) {
      showToast(micError || 'Calling in listen-only mode (no microphone detected).');
    }

    try {
      await vf.startOrRingDMCall(currentUser.id, dm.id, callSessionId);
      audioEngine.playVoiceJoin();
    } catch (err) {
      dmVoiceManager.cleanup();
      connectedDMCallRef.current = null;
      setConnectedDMCall(null);
      showToast(extractReadableError(err, 'Unable to start voice call.'));
    }
  };

  const handleToggleDMCallMute = () => {
    const nextMuted = !dmCallMutedRef.current;
    dmCallMutedRef.current = nextMuted;
    setDmCallMuted(nextMuted);
    dmVoiceManager.setMuteAndDeafen(nextMuted, dmCallDeafenedRef.current);
    audioEngine.playMuteToggle(nextMuted);
    if (connectedDMCallRef.current) {
      void vf.updateDMCallParticipantState(currentUser.id, connectedDMCallRef.current.dmId, {
        muted: nextMuted,
        deafened: dmCallDeafenedRef.current,
        speaking: false,
      });
    }
  };

  const handleToggleDMCallDeafen = () => {
    const nextDeafened = !dmCallDeafenedRef.current;
    const nextMuted = nextDeafened ? true : dmCallMutedRef.current;
    dmCallDeafenedRef.current = nextDeafened;
    dmCallMutedRef.current = nextMuted;
    setDmCallDeafened(nextDeafened);
    setDmCallMuted(nextMuted);
    dmVoiceManager.setMuteAndDeafen(nextMuted, nextDeafened);
    audioEngine.playMuteToggle(nextDeafened);
    if (connectedDMCallRef.current) {
      void vf.updateDMCallParticipantState(currentUser.id, connectedDMCallRef.current.dmId, {
        muted: nextMuted,
        deafened: nextDeafened,
        speaking: false,
      });
    }
  };

  const stopScreenShare = (playSound = true) => {
    const active = screenStreamRef.current;
    if (active) {
      active.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setScreenShareError(null);
    if (voiceSessionRef.current?.screenSharing) {
      setVoiceSession((vs) => (vs ? { ...vs, screenSharing: false } : vs));
      if (playSound) {
        audioEngine.playStreamStop();
      }
    }
  };

  const getPreferredStreamDims = () => {
    const q = currentUserRef.current?.settings.screenShareQuality || '1080p60';
    return q === '4k60'
      ? { width: 3840, height: 2160 }
      : q === '1440p60'
      ? { width: 2560, height: 1440 }
      : { width: 1920, height: 1080 };
  };

  const attachScreenStream = (stream: MediaStream) => {
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    screenStreamRef.current = stream;
    setScreenStream(stream);
    setScreenShareError(null);
    setVoiceSession((vs) => (vs ? { ...vs, screenSharing: true } : vs));
    audioEngine.playStreamStart();
    videoTrack.onended = () => {
      stopScreenShare(true);
    };
  };

  const loadDesktopSources = async () => {
    if (!window.vortexDesktop?.getDesktopSources) return;
    setDesktopSourcesLoading(true);
    try {
      const list = await window.vortexDesktop.getDesktopSources();
      setDesktopSources(list || []);
    } catch {
      setDesktopSources([]);
    } finally {
      setDesktopSourcesLoading(false);
    }
  };

  const startElectronSourceCapture = async (source: DesktopSource, shareAudio: boolean) => {
    setDesktopPickerOpen(false);
    setScreenShareError(null);
    const dims = getPreferredStreamDims();

    const videoMandatory = {
      chromeMediaSource: 'desktop',
      chromeMediaSourceId: source.id,
      maxWidth: dims.width,
      maxHeight: dims.height,
      maxFrameRate: 60,
    };

    const attempts: MediaStreamConstraints[] = [];
    if (shareAudio) {
      attempts.push({
        audio: { mandatory: { chromeMediaSource: 'desktop' } } as unknown as MediaTrackConstraints,
        video: { mandatory: videoMandatory } as unknown as MediaTrackConstraints,
      });
    }
    attempts.push({
      audio: false,
      video: { mandatory: videoMandatory } as unknown as MediaTrackConstraints,
    });
    attempts.push({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: source.id,
        },
      } as unknown as MediaTrackConstraints,
    });

    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        attachScreenStream(stream);
        return;
      } catch {
        // try next fallback constraint set
      }
    }

    const msg = 'Could not capture the selected screen or window. Try another source or click Refresh.';
    setScreenShareError(msg);
    showToast(msg);
  };

  const handleToggleScreenShare = async () => {
    if (!voiceSessionRef.current) return;
    if (voiceSessionRef.current.screenSharing || screenStreamRef.current) {
      stopScreenShare(true);
      return;
    }

    setScreenShareError(null);

    // Electron desktop app: open native-backed screen & window picker via desktopCapturer IPC
    if (typeof window !== 'undefined' && typeof window.vortexDesktop?.getDesktopSources === 'function') {
      setDesktopPickerOpen(true);
      await loadDesktopSources();
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      const msg =
        'Screen sharing is not supported in this browser window. Open Vortex in its own tab or the Windows desktop app.';
      setScreenShareError(msg);
      showToast(msg);
      return;
    }

    const dims = getPreferredStreamDims();

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: dims.width },
            height: { ideal: dims.height },
            frameRate: { ideal: 60 },
          },
          audio: true,
        });
      } catch (audioErr) {
        const errName = (audioErr as { name?: string })?.name || '';
        if (errName === 'NotAllowedError' || errName === 'AbortError') {
          throw audioErr;
        }
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: dims.width },
            height: { ideal: dims.height },
            frameRate: { ideal: 60 },
          },
          audio: false,
        });
      }

      attachScreenStream(stream);
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      if (name === 'NotAllowedError' || name === 'AbortError') {
        if (name === 'NotAllowedError') {
          setScreenShareError(
            'Screen share permission was cancelled or blocked by this frame. Open Vortex in its own tab or use the desktop app.'
          );
        }
        return;
      }
      const msg = 'Could not start screen sharing on this device.';
      setScreenShareError(msg);
      showToast(msg);
    }
  };

  const handleSelectChannel = (ch: Channel) => {
    if (!activeServer) return;
    setActiveChannelIdByServer((prev) => ({ ...prev, [activeServer.id]: ch.id }));
    void markTargetRead(ch.id);
    if (ch.type === 'voice' && voiceSession?.channelId !== ch.id) {
      if (connectedDMCallRef.current) {
        const live = db.dmCalls?.find(
          (c) =>
            c.dmId === connectedDMCallRef.current?.dmId &&
            c.callSessionId === connectedDMCallRef.current?.callSessionId
        );
        if (live) void handleDeclineOrLeaveDMCall(live);
      }
      stopScreenShare(false);
      audioEngine.playVoiceJoin();
      setVoiceSession({
        channelId: ch.id,
        serverId: activeServer.id,
        muted: false,
        deafened: false,
        cameraOn: false,
        screenSharing: false,
        speaking: false,
      });
    }
  };

  const connectedDMCallObj = connectedDMCall
    ? (db.dmCalls || []).find(
        (c) =>
          c.dmId === connectedDMCall.dmId &&
          c.callSessionId === connectedDMCall.callSessionId &&
          c.status !== 'ended'
      ) || null
    : null;
  const connectedDMThread = connectedDMCallObj
    ? myDMs.find((d) => d.id === connectedDMCallObj.dmId) || null
    : null;
  const connectedDMCallTitle = connectedDMThread
    ? connectedDMThread.type === 'group'
      ? connectedDMThread.name || 'Group Call'
      : db.users.find(
          (u) => u.id === connectedDMThread.participantIds.find((id) => id !== currentUser.id)
        )?.displayName || 'Direct Call'
    : null;
  const activeDMCallForStage = activeDM
    ? (db.dmCalls || []).find((c) => c.dmId === activeDM.id && c.status !== 'ended') || null
    : null;

  const profileUser = profileUserId ? db.users.find((u) => u.id === profileUserId) || null : null;
  const activeServerNotificationLevel: ServerNotificationLevel = activeServer
    ? currentUser.serverNotifications?.[activeServer.id] || 'all'
    : 'all';

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[var(--vx-main)] text-[var(--vx-text-primary)]">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[var(--vx-elevated)] border border-[var(--vx-accent)] shadow-2xl text-xs font-semibold animate-vx-pop">
          {toastMessage}
        </div>
      )}

      {/* Column 1: Server Rail (72px) */}
      <ServerRail
        currentUser={currentUser}
        servers={myServers}
        dmThreads={myDMs}
        users={db.users}
        unreadTargets={myUnreads}
        activeView={activeView}
        onSelectHome={() => setActiveView({ type: 'home' })}
        onSelectDM={(dmId) => {
          setActiveView({ type: 'dm', dmId });
          void markTargetRead(dmId);
        }}
        onSelectServer={(serverId) => {
          setActiveView({ type: 'server', serverId });
          const srv = myServers.find((s) => s.id === serverId);
          if (srv) {
            const defCh = getDefaultChannelForServer(srv);
            if (defCh) void markTargetRead(defCh.id);
          }
        }}
        onOpenCreateJoin={() => setCreateJoinOpen(true)}
        onOpenDiscovery={() => setDiscoveryOpen(true)}
      />

      {/* Column 2: Channel / DM Sidebar (240px) */}
      <ChannelSidebar
        mode={activeView.type === 'server' ? 'server' : 'home'}
        currentUser={currentUser}
        users={db.users}
        server={activeServer}
        activeChannelId={activeChannel?.id}
        activeDmId={activeView.type === 'dm' ? activeView.dmId : null}
        dmThreads={myDMs}
        pendingIncomingCount={pendingIncomingCount}
        collapsedCategories={myCollapsed}
        unreadTargets={myUnreads}
        voiceSession={voiceSession}
        simulatedVoicePeers={simulatedVoicePeers}
        onSelectFriends={() => setActiveView({ type: 'home' })}
        onSelectDM={(dmId) => {
          setActiveView({ type: 'dm', dmId });
          void markTargetRead(dmId);
        }}
        onOpenCreateGroupDM={() => setCreateGroupDMOpen(true)}
        onOpenQuickSwitcher={() => setQuickSwitcherOpen(true)}
        onSelectChannel={handleSelectChannel}
        onToggleCategory={async (catId) => {
          await vf.toggleCollapseCategory(currentUser.id, myCollapsed, catId).catch(() => {});
        }}
        onCreateChannel={async (categoryId, name, type) => {
          if (!activeServer) return;
          if (activeServer.ownerId !== currentUser.id) {
            showToast('Only the server owner can create channels.');
            return;
          }
          try {
            const channel = await vf.createChannel(activeServer, { categoryId, name, type });
            setActiveChannelIdByServer((prev) => ({ ...prev, [activeServer.id]: channel.id }));
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to create channel.');
          }
        }}
        onCreateCategory={async (name) => {
          if (!activeServer || activeServer.ownerId !== currentUser.id) return;
          await vf.createCategory(activeServer, name).catch(() => {});
        }}
        onRenameCategory={async (categoryId, newName) => {
          if (!activeServer || activeServer.ownerId !== currentUser.id) return;
          await vf.renameCategory(activeServer, categoryId, newName).catch(() => {});
        }}
        onMoveCategory={async (categoryId, dir) => {
          if (!activeServer || activeServer.ownerId !== currentUser.id) return;
          await vf.reorderCategories(activeServer, categoryId, dir).catch(() => {});
        }}
        onOpenInviteModal={() => setInviteModalOpen(true)}
        onOpenServerNotifications={() => setNotificationsModalOpen(true)}
        onOpenServerSettings={() => setServerSettingsOpen(true)}
        onLeaveServer={async (serverId) => {
          await vf.leaveServer(currentUser.id, serverId).catch(() => {});
          setActiveView({ type: 'home' });
        }}
        onToggleMute={() => {
          if (connectedDMCallObj) {
            handleToggleDMCallMute();
            return;
          }
          if (!voiceSession) {
            audioEngine.playMuteToggle(true);
            showToast('Join a voice channel or DM call to use mic controls.');
            return;
          }
          audioEngine.playMuteToggle(!voiceSession.muted);
          setVoiceSession((vs) => (vs ? { ...vs, muted: !vs.muted } : vs));
        }}
        onToggleDeafen={() => {
          if (connectedDMCallObj) {
            handleToggleDMCallDeafen();
            return;
          }
          if (!voiceSession) {
            audioEngine.playMuteToggle(true);
            return;
          }
          audioEngine.playMuteToggle(!voiceSession.deafened);
          setVoiceSession((vs) =>
            vs ? { ...vs, deafened: !vs.deafened, muted: !vs.deafened ? true : vs.muted } : vs
          );
        }}
        onToggleSoundboardMute={handleToggleSoundboardMute}
        onDisconnectVoice={() => {
          stopScreenShare(false);
          audioEngine.playVoiceLeave();
          setVoiceSession(null);
        }}
        onToggleVoiceCamera={() =>
          setVoiceSession((vs) => (vs ? { ...vs, cameraOn: !vs.cameraOn } : vs))
        }
        onToggleVoiceScreenShare={() => void handleToggleScreenShare()}
        onOpenUserSettings={() => setUserSettingsOpen(true)}
        onOpenUserProfile={(uid) => setProfileUserId(uid)}
        activeDMCallTitle={connectedDMCallTitle}
        dmCallMuted={dmCallMuted}
        dmCallDeafened={dmCallDeafened}
        onDisconnectDMCall={() => {
          if (connectedDMCallObj) void handleDeclineOrLeaveDMCall(connectedDMCallObj);
        }}
      />

      {/* Column 3: Main Stage */}
      {activeView.type === 'home' && (
        <FriendsDashboard
          currentUser={currentUser}
          users={db.users}
          friendships={db.friendships}
          onStartDM={async (friendId) => {
            const dm = await openOrCreateDM(friendId);
            if (dm) {
              setActiveView({ type: 'dm', dmId: dm.id });
              void markTargetRead(dm.id);
            }
          }}
          onSendFriendRequestByUsername={handleSendFriendRequestByUsername}
          onAcceptRequest={async (frId) => {
            await vf.acceptFriendRequest(frId).catch((e) => showToast(String(e)));
          }}
          onDeclineOrCancelRequest={async (frId) => {
            await vf.removeFriendship(frId).catch(() => {});
          }}
          onRemoveFriend={async (frId) => {
            await vf.removeFriendship(frId).catch(() => {});
          }}
          onBlockUser={async (targetUserId) => {
            await vf.blockUser(currentUser.id, targetUserId).catch(() => {});
          }}
          onUnblockUser={async (frId) => {
            await vf.removeFriendship(frId).catch(() => {});
          }}
          onOpenProfile={(uid) => setProfileUserId(uid)}
        />
      )}

      {activeView.type === 'dm' && activeDM && (
        <ChatStage
          mode="dm"
          currentUser={currentUser}
          users={db.users}
          dmThread={activeDM}
          allServers={db.servers}
          messages={activeMessages}
          allMessages={db.messages}
          newDividerMessageId={db.newDividerMessageId[currentUser.id]?.[activeDM.id]}
          typingUserIds={[]}
          showMemberList={false}
          onTypingChange={() => {}}
          onToggleMemberList={() => {}}
          onSendMessage={handleSendMessage}
          onEditMessage={async (msgId, content) => {
            const msg = activeMessages.find((m) => m.id === msgId);
            if (msg) await vf.editMessage(msg, content).catch(() => {});
          }}
          onDeleteMessage={async (msgId) => {
            const msg = activeMessages.find((m) => m.id === msgId);
            if (msg) await vf.deleteMessage(msg).catch(() => {});
          }}
          onTogglePin={async (msgId) => {
            const msg = activeMessages.find((m) => m.id === msgId);
            if (msg) await vf.togglePinMessage(msg).catch(() => {});
          }}
          onToggleReaction={async (msgId, emoji) => {
            const msg = activeMessages.find((m) => m.id === msgId);
            if (msg) await vf.toggleMessageReaction(msg, currentUser.id, emoji).catch(() => {});
          }}
          onVotePoll={async (msgId, optId) => {
            const msg = activeMessages.find((m) => m.id === msgId);
            if (msg) await vf.votePoll(msg, currentUser.id, optId).catch(() => {});
          }}
          onJoinServerByInvite={async (code) => {
            const res = await handleJoinByCode(code);
            if (!res.ok) showToast(res.message);
          }}
          onOpenProfile={(uid) => setProfileUserId(uid)}
          onSelectChannel={() => {}}
          onOpenLightbox={(url, caption, mediaType) => setLightboxData({ url, caption, mediaType })}
          onClearChannelLocal={async () => {
            await vf.clearChannelMessages(currentUser.id, activeDM.id, 'dm').catch(() => {});
          }}
          activeDMCall={activeDMCallForStage}
          isInActiveDMCall={Boolean(
            activeDMCallForStage &&
              connectedDMCall?.callSessionId === activeDMCallForStage.callSessionId
          )}
          dmCallMuted={dmCallMuted}
          dmCallDeafened={dmCallDeafened}
          dmCallHasMic={dmCallHasMic}
          dmCallMicError={dmCallMicError}
          onRetryDMCallMic={() => void handleRetryDMCallMic()}
          onStartDMCall={() => void handleStartDMCall(activeDM)}
          onAcceptOrJoinDMCall={(call) => void handleAcceptOrJoinDMCall(call)}
          onDeclineOrLeaveDMCall={(call) => void handleDeclineOrLeaveDMCall(call)}
          onToggleDMCallMute={handleToggleDMCallMute}
          onToggleDMCallDeafen={handleToggleDMCallDeafen}
        />
      )}

      {activeView.type === 'server' && (!activeServer || !activeChannel) && (
        <main className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[var(--vx-main)]">
          <div className="space-y-3 max-w-xs">
            <div className="font-display font-bold text-base">Connecting to server...</div>
            <p className="text-xs text-[var(--vx-text-secondary)]">
              Syncing server channels and member list across the network.
            </p>
            <button
              type="button"
              onClick={() => setActiveView({ type: 'home' })}
              className="px-4 py-2 rounded-xl bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-xs font-semibold cursor-pointer"
            >
              Back to Friends
            </button>
          </div>
        </main>
      )}

      {activeView.type === 'server' && activeServer && activeChannel && (
        <>
          {activeChannel.type === 'voice' ? (
            <VoiceStage
              channel={activeChannel}
              server={activeServer}
              currentUser={currentUser}
              users={db.users}
              voiceSession={voiceSession}
              simulatedPeers={simulatedVoicePeers}
              screenStream={screenStream}
              remoteScreenStreams={remoteScreenStreams}
              screenShareError={screenShareError}
              micHasAccess={voiceMicHasAccess}
              micError={voiceMicError}
              onRetryMic={() => void handleRetryServerMic()}
              soundboardMuted={Boolean(currentUser.settings.soundboardMuted)}
              onToggleSoundboardMute={handleToggleSoundboardMute}
              onBroadcastSoundboard={(clipId) => {
                if (voiceSession) {
                  void vf.broadcastSoundboardClip(currentUser.id, voiceSession, clipId);
                }
              }}
              onJoinVoice={(ch) => handleSelectChannel(ch)}
              onDisconnectVoice={() => {
                stopScreenShare(false);
                audioEngine.playVoiceLeave();
                setVoiceSession(null);
              }}
              onToggleMute={() => {
                audioEngine.playMuteToggle(!voiceSession?.muted);
                setVoiceSession((vs) => (vs ? { ...vs, muted: !vs.muted } : vs));
              }}
              onToggleDeafen={() => {
                audioEngine.playMuteToggle(!voiceSession?.deafened);
                setVoiceSession((vs) =>
                  vs ? { ...vs, deafened: !vs.deafened, muted: !vs.deafened ? true : vs.muted } : vs
                );
              }}
              onToggleCamera={() =>
                setVoiceSession((vs) => (vs ? { ...vs, cameraOn: !vs.cameraOn } : vs))
              }
              onToggleScreenShare={() => void handleToggleScreenShare()}
              onSetSpeaking={(speaking) =>
                setVoiceSession((vs) => (vs ? { ...vs, speaking } : vs))
              }
              onOpenProfile={(uid) => setProfileUserId(uid)}
            />
          ) : (
            <ChatStage
              mode="channel"
              currentUser={currentUser}
              users={db.users}
              server={activeServer}
              channel={activeChannel}
              allServers={db.servers}
              messages={activeMessages}
              allMessages={db.messages}
              newDividerMessageId={db.newDividerMessageId[currentUser.id]?.[activeChannel.id]}
              typingUserIds={[]}
              showMemberList={showMemberList}
              notificationLevel={activeServerNotificationLevel}
              onOpenServerNotifications={() => setNotificationsModalOpen(true)}
              onTypingChange={() => {}}
              onToggleMemberList={() => setShowMemberList((s) => !s)}
              onSendMessage={handleSendMessage}
              onEditMessage={async (msgId, content) => {
                const msg = activeMessages.find((m) => m.id === msgId);
                if (msg) await vf.editMessage(msg, content, activeServer.id).catch(() => {});
              }}
              onDeleteMessage={async (msgId) => {
                const msg = activeMessages.find((m) => m.id === msgId);
                if (msg) await vf.deleteMessage(msg, activeServer.id).catch(() => {});
              }}
              onTogglePin={async (msgId) => {
                const msg = activeMessages.find((m) => m.id === msgId);
                if (msg) await vf.togglePinMessage(msg, activeServer.id).catch(() => {});
              }}
              onToggleReaction={async (msgId, emoji) => {
                const msg = activeMessages.find((m) => m.id === msgId);
                if (msg) {
                  await vf
                    .toggleMessageReaction(msg, currentUser.id, emoji, activeServer.id)
                    .catch(() => {});
                }
              }}
              onVotePoll={async (msgId, optId) => {
                const msg = activeMessages.find((m) => m.id === msgId);
                if (msg) await vf.votePoll(msg, currentUser.id, optId, activeServer.id).catch(() => {});
              }}
              onJoinServerByInvite={async (code) => {
                const res = await handleJoinByCode(code);
                if (!res.ok) showToast(res.message);
              }}
              onOpenProfile={(uid) => setProfileUserId(uid)}
              onSelectChannel={(cid) => {
                const ch = activeServer.channels.find((c) => c.id === cid);
                if (ch) handleSelectChannel(ch);
              }}
              onOpenLightbox={(url, caption, mediaType) => setLightboxData({ url, caption, mediaType })}
              onClearChannelLocal={async () => {
                if (activeServer.ownerId === currentUser.id) {
                  await vf
                    .clearChannelMessages(currentUser.id, activeChannel.id, 'channel', activeServer.id)
                    .catch(() => {});
                  showToast('Cleared channel messages.');
                } else {
                  showToast('Only server owners can purge channel history.');
                }
              }}
              onToggleForumSolved={async (msgId) => {
                const msg = activeMessages.find((m) => m.id === msgId);
                if (msg) await vf.toggleForumSolved(msg, activeServer.id).catch(() => {});
              }}
            />
          )}

          {/* Column 4: Member List Sidebar (240px) */}
          {showMemberList && (
            <MemberListSidebar
              server={activeServer}
              users={db.users}
              onSelectUser={(uid) => setProfileUserId(uid)}
            />
          )}
        </>
      )}

      {/* Interactive Modals & Popouts */}
      {profileUser && (
        <ProfilePopout
          targetUser={profileUser}
          currentUser={currentUser}
          currentServer={activeServer}
          allServers={db.servers}
          allUsers={db.users}
          friendships={db.friendships}
          onClose={() => setProfileUserId(null)}
          onSaveNote={async (targetId, note) => {
            await vf
              .updateMyProfile(currentUser.id, currentUser, {
                privateNotes: { ...currentUser.privateNotes, [targetId]: note },
              })
              .catch(() => {});
          }}
          onQuickMessage={async (targetId, text) => {
            const dm = await openOrCreateDM(targetId);
            if (!dm) return;
            await vf
              .sendMessage(currentUser.id, {
                targetId: dm.id,
                targetType: 'dm',
                content: text,
              })
              .catch(() => {});
            setActiveView({ type: 'dm', dmId: dm.id });
          }}
          onSendFriendRequest={async (targetId) => {
            const target = db.users.find((u) => u.id === targetId);
            if (target) {
              const res = await handleSendFriendRequestByUsername(target.username);
              showToast(res.message);
            }
          }}
          onAcceptFriend={async (frId) => {
            await vf.acceptFriendRequest(frId).catch(() => {});
          }}
        />
      )}

      {userSettingsOpen && (
        <UserSettingsModal
          user={currentUser}
          onClose={() => setUserSettingsOpen(false)}
          onUpdateUser={async (updates) => {
            try {
              await vf.updateMyProfile(currentUser.id, currentUser, updates);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Failed to save settings.');
            }
          }}
          onLogout={handleLogout}
        />
      )}

      {serverSettingsOpen && activeServer && (
        <ServerSettingsModal
          server={activeServer}
          currentUser={currentUser}
          users={db.users}
          onClose={() => setServerSettingsOpen(false)}
          onUpdateServer={async (srvId, updater) => {
            const target = db.servers.find((s) => s.id === srvId);
            if (!target) return;
            if (target.ownerId !== currentUser.id) {
              showToast('Only the server owner can change server settings.');
              return;
            }
            const next = updater(target);
            try {
              await vf.updateServerAndMembers(srvId, target, next, currentUser.id);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Failed to update server.');
            }
          }}
          onDeleteServer={async (srvId) => {
            const target = db.servers.find((s) => s.id === srvId);
            if (!target) return;
            await vf.deleteServer(currentUser.id, target).catch(() => {});
            setActiveView({ type: 'home' });
          }}
          onRegenerateInvite={async (srvId) => {
            const target = db.servers.find((s) => s.id === srvId);
            if (!target) return;
            try {
              const inviteCode = await vf.regenerateInviteCode(currentUser.id, target);
              showToast(`New 6-digit invite code: ${inviteCode}`);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to regenerate code.');
            }
          }}
        />
      )}

      {notificationsModalOpen && activeServer && (
        <ServerNotificationsModal
          server={activeServer}
          currentLevel={activeServerNotificationLevel}
          onSelectLevel={(level) => void handleSelectNotificationLevel(activeServer.id, level)}
          onClose={() => setNotificationsModalOpen(false)}
        />
      )}

      {inviteModalOpen && activeServer && (
        <InviteModal
          server={activeServer}
          currentUser={currentUser}
          users={db.users}
          friendships={db.friendships}
          onClose={() => setInviteModalOpen(false)}
          onSendInviteToFriend={handleSendInviteToFriend}
        />
      )}

      {createJoinOpen && (
        <CreateJoinServerModal
          onClose={() => setCreateJoinOpen(false)}
          onCreateServer={async ({ name, icon, template, isPublic, discoverable }) => {
            try {
              const srv = await vf.createServer(currentUser.id, {
                name,
                icon,
                template: template as ServerTemplateName,
                isPublic,
                discoverable,
              });
              setActiveView({ type: 'server', serverId: srv.id });
              showToast(`Created ${srv.name} · Invite Code: ${srv.inviteCode}`);
            } catch (err) {
              showToast(extractReadableError(err, 'Failed to create server.'));
            }
          }}
          onJoinByCode={handleJoinByCode}
        />
      )}

      {discoveryOpen && (
        <PublicDiscoveryModal
          servers={db.servers}
          currentUserId={currentUser.id}
          onClose={() => setDiscoveryOpen(false)}
          onJoinOrOpenServer={handleJoinOrOpenPublicServer}
        />
      )}

      {createGroupDMOpen && (
        <CreateGroupDMModal
          currentUser={currentUser}
          users={db.users}
          friendships={db.friendships}
          onClose={() => setCreateGroupDMOpen(false)}
          onCreateGroupDM={async (name, participantIds) => {
            try {
              const dm = await vf.createGroupDM(currentUser.id, name, participantIds);
              setActiveView({ type: 'dm', dmId: dm.id });
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to create group DM.');
            }
          }}
        />
      )}

      {quickSwitcherOpen && (
        <QuickSwitcherModal
          currentUser={currentUser}
          users={db.users}
          servers={myServers}
          dmThreads={myDMs}
          onClose={() => setQuickSwitcherOpen(false)}
          onJumpToDM={(dmId) => {
            setActiveView({ type: 'dm', dmId });
            void markTargetRead(dmId);
          }}
          onJumpToChannel={(serverId, channelId) => {
            setActiveView({ type: 'server', serverId });
            setActiveChannelIdByServer((prev) => ({ ...prev, [serverId]: channelId }));
            void markTargetRead(channelId);
          }}
          onStartDMWithUser={async (uid) => {
            const dm = await openOrCreateDM(uid);
            if (dm) {
              setActiveView({ type: 'dm', dmId: dm.id });
              void markTargetRead(dm.id);
            }
          }}
        />
      )}

      {lightboxData && (
        <LightboxModal
          imageUrl={lightboxData.url}
          caption={lightboxData.caption}
          mediaType={lightboxData.mediaType}
          onClose={() => setLightboxData(null)}
        />
      )}

      {incomingDMCall && (
        <IncomingDMCallOverlay
          call={incomingDMCall}
          caller={db.users.find((u) => u.id === incomingDMCall.callerId)}
          dmThread={myDMs.find((d) => d.id === incomingDMCall.dmId)}
          onAccept={(call) => void handleAcceptOrJoinDMCall(call)}
          onDecline={(call) => void handleDeclineOrLeaveDMCall(call)}
        />
      )}

      {desktopPickerOpen && (
        <DesktopScreenPickerModal
          sources={desktopSources}
          loading={desktopSourcesLoading}
          onRefresh={() => void loadDesktopSources()}
          onSelect={(source, shareAudio) => void startElectronSourceCapture(source, shareAudio)}
          onClose={() => setDesktopPickerOpen(false)}
        />
      )}
    </div>
  );
}

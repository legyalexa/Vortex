import {
  User as FirebaseUser,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  Unsubscribe,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  onSnapshot,
  FieldValue,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  Attachment,
  Channel,
  ChannelCategory,
  ChannelType,
  DMCall,
  DMCallParticipantState,
  DMThread,
  FriendRelationship,
  Message,
  Role,
  Server,
  ServerMember,
  ServerNotificationLevel,
  SimulatedVoicePeer,
  User,
  UserSettings,
  VoiceMeshSignal,
  VoiceSession,
  VortexDatabase,
} from '../types/vortex';

export type ServerTemplateName =
  | 'Blank'
  | 'Gaming'
  | 'Editing & Creators'
  | 'Study Group'
  | 'Friends Hangout'
  | 'Coding';

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  messageDisplay: 'cozy',
  fontSize: 15,
  inputDevice: 'default',
  outputDevice: 'default',
  noiseSuppression: true,
  highBitrateAudio: true,
  screenShareQuality: '4k60',
  soundboardMuted: false,
};

export function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function toMillis(value: unknown, fallback = Date.now()): number {
  if (typeof value === 'number') return value;
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function stripUndefinedDeep<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (input instanceof FieldValue || input instanceof Timestamp) return input;
  if (Array.isArray(input)) {
    return input
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return input;
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (cleaned.length >= 2) return cleaned.slice(0, 24);
  return `user_${Math.floor(1000 + Math.random() * 9000)}`;
}

async function claimAvailableUsername(preferred: string): Promise<string> {
  const base = sanitizeUsername(preferred);
  for (let i = 0; i < 20; i++) {
    const candidate =
      i === 0 ? base : `${base.slice(0, 18)}_${Math.floor(100 + Math.random() * 900)}`;
    const ref = doc(db, 'usernames', candidate);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return candidate;
    }
  }
  return `vx_${Date.now().toString(36)}`;
}

async function generateUniqueInviteCode(): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const snap = await getDoc(doc(db, 'serverInvites', code));
    if (!snap.exists()) return code;
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

const inFlightProfileEnsures = new Map<string, Promise<void>>();

const AUTH_EMAIL_DOMAIN = 'users.vortex.app';
const USERNAME_PATTERN = /^[a-z0-9_]{2,32}$/;

let pendingSignupMeta: { username: string; displayName: string } | null = null;

export function normalizeLoginUsername(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase();
}

function usernameToAuthEmail(cleanUsername: string): string {
  return `${cleanUsername}@${AUTH_EMAIL_DOMAIN}`;
}

function mapAuthError(err: unknown, context: 'login' | 'signup'): string {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : '';
  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return 'Username & password sign-in is not enabled yet in Firebase Authentication. Enable "Email/Password" under Authentication → Sign-in method in the Firebase Console.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'That username is already taken. Try logging in or choose a different username.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password'
  ) {
    return 'Incorrect username or password.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid username (2–32 letters, numbers, or underscores).';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Please check your internet connection and try again.';
  }
  return context === 'signup'
    ? msg || 'Unable to create your account. Please try again.'
    : msg || 'Unable to sign in. Please try again.';
}

export async function signUpWithUsername(
  rawUsername: string,
  password: string,
  displayName?: string,
  rememberMe = true
): Promise<FirebaseUser> {
  const cleanUsername = normalizeLoginUsername(rawUsername);
  if (!USERNAME_PATTERN.test(cleanUsername)) {
    throw new Error('Username must be 2–32 characters using only letters, numbers, and underscores.');
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  const cleanDisplay = (displayName || '').trim().slice(0, 64) || cleanUsername;
  const email = usernameToAuthEmail(cleanUsername);

  pendingSignupMeta = { username: cleanUsername, displayName: cleanDisplay };
  try {
    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    try {
      await updateProfile(cred.user, { displayName: cleanDisplay });
    } catch {
      // non-fatal; Firestore profile stores the authoritative displayName
    }
    await ensureUserProfile(cred.user, {
      preferredUsername: cleanUsername,
      preferredDisplayName: cleanDisplay,
    });
    return cred.user;
  } catch (err) {
    const isFirebaseAuthError = Boolean((err as { code?: string })?.code?.startsWith('auth/'));
    if (isFirebaseAuthError) {
      throw new Error(mapAuthError(err, 'signup'));
    }
    throw err;
  } finally {
    pendingSignupMeta = null;
  }
}

export async function signInWithUsername(
  rawUsername: string,
  password: string,
  rememberMe = true
): Promise<FirebaseUser> {
  const cleanUsername = normalizeLoginUsername(rawUsername);
  if (!USERNAME_PATTERN.test(cleanUsername)) {
    throw new Error('Please enter a valid username (2–32 letters, numbers, or underscores).');
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }
  const email = usernameToAuthEmail(cleanUsername);

  try {
    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await ensureUserProfile(cred.user, { preferredUsername: cleanUsername });
    return cred.user;
  } catch (err) {
    const isFirebaseAuthError = Boolean((err as { code?: string })?.code?.startsWith('auth/'));
    if (isFirebaseAuthError) {
      throw new Error(mapAuthError(err, 'login'));
    }
    throw err;
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(
  firebaseUser: FirebaseUser,
  options?: { preferredUsername?: string; preferredDisplayName?: string }
): Promise<void> {
  const uid = firebaseUser.uid;
  const existingPromise = inFlightProfileEnsures.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async () => {
    const userRef = doc(db, 'users', uid);
    const privateRef = doc(db, 'users', uid, 'private', 'info');

    let userSnap;
    let privateSnap;
    try {
      [userSnap, privateSnap] = await Promise.all([getDoc(userRef), getDoc(privateRef)]);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }

    if (userSnap.exists() && privateSnap.exists()) {
      return;
    }

    const emailLocal = firebaseUser.email?.split('@')[0]?.toLowerCase() || '';
    const matchingPending =
      pendingSignupMeta && usernameToAuthEmail(pendingSignupMeta.username) === firebaseUser.email
        ? pendingSignupMeta
        : null;

    const batch = writeBatch(db);
    const colors = ['#5865F2', '#23A559', '#0EA5E9', '#8B5CF6', '#EC4899'];
    const color = colors[Math.floor(Math.random() * colors.length)];
    const displayName =
      options?.preferredDisplayName?.trim().slice(0, 64) ||
      matchingPending?.displayName?.trim().slice(0, 64) ||
      firebaseUser.displayName?.trim().slice(0, 64) ||
      options?.preferredUsername ||
      emailLocal ||
      'Vortex User';

    let username = userSnap.exists() ? (userSnap.data().username as string) : '';
    if (!userSnap.exists()) {
      const seed =
        options?.preferredUsername || matchingPending?.username || emailLocal || displayName;
      const sanitizedSeed = sanitizeUsername(seed);
      const exactClaimRef = doc(db, 'usernames', sanitizedSeed);
      const exactSnap = await getDoc(exactClaimRef);
      username =
        !exactSnap.exists() || exactSnap.data().userId === uid
          ? sanitizedSeed
          : await claimAvailableUsername(seed);

      const avatar = `gen:${username}:${color}`;
      batch.set(userRef, {
        id: uid,
        username,
        displayName,
        discriminator: Math.floor(1000 + Math.random() * 9000).toString(),
        avatar,
        banner: 'linear-gradient(135deg, #1e293b 0%, #4338ca 100%)',
        bannerType: 'gradient',
        bio: '',
        customStatus: null,
        presence: 'online',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (!exactSnap.exists() || username !== sanitizedSeed) {
        batch.set(doc(db, 'usernames', username), {
          username,
          userId: uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    if (!privateSnap.exists()) {
      batch.set(privateRef, {
        userId: uid,
        email: '',
        settings: { ...DEFAULT_SETTINGS },
        privateNotes: {},
        serverNotifications: {},
        collapsedCategories: [],
        unreadTargets: {},
        newDividerMessageId: {},
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  })();

  inFlightProfileEnsures.set(uid, run);
  try {
    await run;
  } finally {
    inFlightProfileEnsures.delete(uid);
  }
}

export interface PrivateUserState {
  email: string;
  settings: UserSettings;
  privateNotes: Record<string, string>;
  serverNotifications: Record<string, ServerNotificationLevel>;
  collapsedCategories: string[];
  unreadTargets: Record<string, number>;
  newDividerMessageId: Record<string, string>;
}

export interface LiveStreamCallbacks {
  onDatabaseUpdate: (dbState: VortexDatabase) => void;
  onVoicePeersUpdate: (peers: SimulatedVoicePeer[]) => void;
  onIncomingMessage: (msg: Message, serverId: string | null) => void;
  onRemoteSoundboard: (clipId: string, channelId: string, senderId: string) => void;
}

export function subscribeVortexState(
  uid: string,
  callbacks: LiveStreamCallbacks
): () => void {
  let disposed = false;

  const usersMap = new Map<string, User>();
  const userUnsubs = new Map<string, Unsubscribe>();
  let privateState: PrivateUserState = {
    email: '',
    settings: { ...DEFAULT_SETTINGS },
    privateNotes: {},
    serverNotifications: {},
    collapsedCategories: [],
    unreadTargets: {},
    newDividerMessageId: {},
  };

  const membershipsSet = new Set<string>();
  const joinedServersMap = new Map<string, Server>();
  const publicServersMap = new Map<string, Server>();
  const serverMembersMap = new Map<string, ServerMember[]>();
  const serverBansMap = new Map<string, string[]>();
  const serverMessagesMap = new Map<string, Message[]>();
  const serverVoicePeersMap = new Map<string, SimulatedVoicePeer[]>();
  const serverSubs = new Map<string, Unsubscribe[]>();
  const serverInitialMsgLoaded = new Set<string>();

  const friendshipsMap = new Map<string, FriendRelationship>();
  const dmThreadsMap = new Map<string, DMThread>();
  const dmCallsMap = new Map<string, DMCall>();
  const dmMessagesMap = new Map<string, Message[]>();
  const dmMsgSubs = new Map<string, Unsubscribe>();
  const dmCallSubs = new Map<string, Unsubscribe>();
  const dmInitialMsgLoaded = new Set<string>();

  const lastSoundboardSeen = new Map<string, number>();

  const serverRetryCounts = new Map<string, number>();

  const emit = () => {
    if (disposed) return;

    const getMembersForServer = (id: string, fallback: ServerMember[] = []): ServerMember[] => {
      const loaded = serverMembersMap.get(id);
      if (loaded) return loaded;
      if (membershipsSet.has(id)) {
        return [{ userId: uid, serverId: id, roleIds: [], joinedAt: Date.now() }];
      }
      return fallback;
    };

    const mergedServersMap = new Map<string, Server>();
    publicServersMap.forEach((srv, id) => {
      mergedServersMap.set(id, {
        ...srv,
        members: getMembersForServer(id, srv.members || []),
        bannedUserIds: serverBansMap.get(id) || [],
      });
    });
    joinedServersMap.forEach((srv, id) => {
      mergedServersMap.set(id, {
        ...srv,
        members: getMembersForServer(id),
        bannedUserIds: serverBansMap.get(id) || [],
      });
    });

    const allMessages: Message[] = [];
    serverMessagesMap.forEach((msgs) => allMessages.push(...msgs));
    dmMessagesMap.forEach((msgs) => allMessages.push(...msgs));
    allMessages.sort((a, b) => a.createdAt - b.createdAt);

    const me = usersMap.get(uid);
    const usersList = Array.from(usersMap.values()).map((u) =>
      u.id === uid
        ? {
            ...u,
            email: privateState.email,
            settings: privateState.settings,
            privateNotes: privateState.privateNotes,
            serverNotifications: privateState.serverNotifications,
          }
        : u
    );
    if (!me) {
      // Wait until own user profile snapshot arrives
      return;
    }

    const dbSnapshot: VortexDatabase = {
      version: 3,
      users: usersList,
      friendships: Array.from(friendshipsMap.values()),
      servers: Array.from(mergedServersMap.values()),
      dmThreads: Array.from(dmThreadsMap.values()).sort(
        (a, b) => b.lastMessageAt - a.lastMessageAt
      ),
      dmCalls: Array.from(dmCallsMap.values()),
      messages: allMessages,
      collapsedCategories: { [uid]: privateState.collapsedCategories },
      unreadTargets: { [uid]: privateState.unreadTargets },
      newDividerMessageId: { [uid]: privateState.newDividerMessageId },
    };

    callbacks.onDatabaseUpdate(dbSnapshot);

    const allPeers: SimulatedVoicePeer[] = [];
    serverVoicePeersMap.forEach((peers) => {
      peers.forEach((p) => {
        if (p.userId !== uid) allPeers.push(p);
      });
    });
    callbacks.onVoicePeersUpdate(allPeers);
  };

  const ensureUserListener = (targetUid: string) => {
    if (!targetUid || userUnsubs.has(targetUid) || disposed) return;
    const unsub = onSnapshot(
      doc(db, 'users', targetUid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          usersMap.set(targetUid, {
            id: d.id,
            username: d.username,
            displayName: d.displayName,
            discriminator: d.discriminator,
            email: '',
            passwordHash: '',
            avatar: d.avatar,
            banner: d.banner,
            bannerType: d.bannerType,
            bio: d.bio || '',
            customStatus: d.customStatus ?? null,
            presence: d.presence || 'online',
            activity: d.activity,
            createdAt: toMillis(d.createdAt),
            settings: { ...DEFAULT_SETTINGS },
            privateNotes: {},
            serverNotifications: {},
          });
          emit();
        }
      },
      (err) => {
        // Ignore transient permission errors for removed peers; log unexpected errors
        console.warn(`User profile listener warning (${targetUid}):`, err.message);
      }
    );
    userUnsubs.set(targetUid, unsub);
  };

  const mapServerDoc = (id: string, d: Record<string, unknown>): Server => ({
    id,
    name: String(d.name || 'Server'),
    icon: String(d.icon || ''),
    banner: typeof d.banner === 'string' ? d.banner : undefined,
    description: String(d.description || ''),
    ownerId: String(d.ownerId || ''),
    inviteCode: String(d.inviteCode || ''),
    isPublic: Boolean(d.isPublic),
    discoverable: Boolean(d.discoverable),
    template: typeof d.template === 'string' ? d.template : undefined,
    categories: (d.categories as ChannelCategory[]) || [],
    channels: (d.channels as Channel[]) || [],
    roles: (d.roles as Role[]) || [],
    members: serverMembersMap.get(id) || [],
    customEmojis: (d.customEmojis as Server['customEmojis']) || [],
    bannedUserIds: serverBansMap.get(id) || [],
    createdAt: toMillis(d.createdAt),
  });

  const mapMessageDoc = (d: Record<string, unknown>): Message => ({
    id: String(d.id),
    targetId: String(d.targetId),
    targetType: d.targetType === 'dm' ? 'dm' : 'channel',
    threadParentId: typeof d.threadParentId === 'string' ? d.threadParentId : undefined,
    authorId: String(d.authorId),
    content: String(d.content || ''),
    createdAt: toMillis(d.createdAt),
    editedAt: typeof d.editedAt === 'number' ? d.editedAt : undefined,
    pinned: typeof d.pinned === 'boolean' ? d.pinned : undefined,
    replyToId: typeof d.replyToId === 'string' ? d.replyToId : undefined,
    attachments: Array.isArray(d.attachments) ? (d.attachments as Attachment[]) : undefined,
    reactions: Array.isArray(d.reactions) ? (d.reactions as Message['reactions']) : [],
    poll: (d.poll as Message['poll']) || undefined,
    inviteEmbed: (d.inviteEmbed as Message['inviteEmbed']) || undefined,
    forumMeta: (d.forumMeta as Message['forumMeta']) || undefined,
    published: typeof d.published === 'boolean' ? d.published : undefined,
    linkPreview: (d.linkPreview as Message['linkPreview']) || undefined,
  });

  const cleanupServerSubs = (serverId: string) => {
    const unsubs = serverSubs.get(serverId);
    if (unsubs) {
      unsubs.forEach((u) => u());
      serverSubs.delete(serverId);
    }
    joinedServersMap.delete(serverId);
    serverMembersMap.delete(serverId);
    serverBansMap.delete(serverId);
    serverMessagesMap.delete(serverId);
    serverVoicePeersMap.delete(serverId);
    serverInitialMsgLoaded.delete(serverId);
  };

  const handleServerListenerPermissionError = (serverId: string) => {
    void getDoc(doc(db, 'servers', serverId, 'members', uid))
      .then((memberSnap) => {
        if (!memberSnap.exists()) {
          cleanupServerSubs(serverId);
          void deleteDoc(doc(db, 'users', uid, 'memberships', serverId)).catch(() => {});
          emit();
          return;
        }
        const attempts = serverRetryCounts.get(serverId) ?? 0;
        if (attempts >= 4) {
          console.warn(`Giving up re-attaching listeners for ${serverId} after ${attempts} attempts.`);
          return;
        }
        serverRetryCounts.set(serverId, attempts + 1);
        cleanupServerSubs(serverId);
        setTimeout(() => {
          if (!disposed && membershipsSet.has(serverId)) {
            attachServerListeners(serverId);
          }
        }, 350 * (attempts + 1));
      })
      .catch(() => {
        cleanupServerSubs(serverId);
      });
  };

  const attachServerListeners = (serverId: string) => {
    if (serverSubs.has(serverId) || disposed) return;
    const unsubs: Unsubscribe[] = [];

    // Server metadata doc
    unsubs.push(
      onSnapshot(
        doc(db, 'servers', serverId),
        (snap) => {
          if (!snap.exists()) {
            cleanupServerSubs(serverId);
            void deleteDoc(doc(db, 'users', uid, 'memberships', serverId)).catch(() => {});
            emit();
            return;
          }
          serverRetryCounts.delete(serverId);
          joinedServersMap.set(serverId, mapServerDoc(serverId, snap.data()));
          emit();
        },
        (err) => {
          console.warn(`Server doc listener (${serverId}):`, err.message);
          if (err.message.includes('permission') || err.code === 'permission-denied') {
            handleServerListenerPermissionError(serverId);
          }
        }
      )
    );

    // Server members subcollection
    unsubs.push(
      onSnapshot(
        collection(db, 'servers', serverId, 'members'),
        (snap) => {
          serverRetryCounts.delete(serverId);
          const list: ServerMember[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            list.push({
              userId: d.userId,
              serverId: d.serverId,
              roleIds: Array.isArray(d.roleIds) ? d.roleIds : [],
              joinedAt: toMillis(d.joinedAt),
              nickname: typeof d.nickname === 'string' ? d.nickname : undefined,
            });
            ensureUserListener(d.userId);
          });
          serverMembersMap.set(serverId, list);
          emit();
        },
        (err) => {
          if (err.message.includes('permission') || err.code === 'permission-denied') {
            handleServerListenerPermissionError(serverId);
          }
        }
      )
    );

    // Bans subcollection (only owner needs full list; non-owners check gracefully)
    unsubs.push(
      onSnapshot(
        collection(db, 'servers', serverId, 'bans'),
        (snap) => {
          const banned: string[] = [];
          snap.forEach((b) => {
            banned.push(b.id);
            ensureUserListener(b.id);
          });
          serverBansMap.set(serverId, banned);
          emit();
        },
        () => {
          // Non-owners do not have list access to bans — expected
        }
      )
    );

    // Voice peers + remote soundboard clip events
    unsubs.push(
      onSnapshot(
        collection(db, 'servers', serverId, 'voicePeers'),
        (snap) => {
          const peers: SimulatedVoicePeer[] = [];
          snap.forEach((pSnap) => {
            const d = pSnap.data();
            peers.push({
              userId: d.userId,
              channelId: d.channelId,
              serverId: d.serverId,
              muted: Boolean(d.muted),
              deafened: Boolean(d.deafened),
              cameraOn: Boolean(d.cameraOn),
              screenSharing: Boolean(d.screenSharing),
              speaking: Boolean(d.speaking),
            });
            ensureUserListener(d.userId);

            if (
              d.userId !== uid &&
              typeof d.lastSoundboardClip === 'string' &&
              typeof d.lastSoundboardAt === 'number'
            ) {
              const prevTs = lastSoundboardSeen.get(d.userId) ?? 0;
              if (d.lastSoundboardAt > prevTs && Date.now() - d.lastSoundboardAt < 8000) {
                lastSoundboardSeen.set(d.userId, d.lastSoundboardAt);
                if (prevTs !== 0 || Date.now() - d.lastSoundboardAt < 3500) {
                  callbacks.onRemoteSoundboard(d.lastSoundboardClip, d.channelId, d.userId);
                }
              } else if (prevTs === 0) {
                lastSoundboardSeen.set(d.userId, d.lastSoundboardAt);
              }
            }
          });
          serverVoicePeersMap.set(serverId, peers);
          emit();
        },
        (err) => {
          console.warn(`Voice peers listener (${serverId}):`, err.message);
          if (err.message.includes('permission') || err.code === 'permission-denied') {
            handleServerListenerPermissionError(serverId);
          }
        }
      )
    );

    // Channel messages subcollection
    const msgQuery = query(
      collection(db, 'servers', serverId, 'messages'),
      orderBy('createdAt', 'asc')
    );
    unsubs.push(
      onSnapshot(
        msgQuery,
        (snap) => {
          const wasInitialized = serverInitialMsgLoaded.has(serverId);
          const msgs: Message[] = [];
          snap.forEach((mSnap) => {
            const mapped = mapMessageDoc(mSnap.data());
            msgs.push(mapped);
            ensureUserListener(mapped.authorId);
          });
          serverMessagesMap.set(serverId, msgs);

          if (wasInitialized) {
            snap.docChanges().forEach((change) => {
              if (change.type === 'added') {
                const added = mapMessageDoc(change.doc.data());
                if (added.authorId !== uid) {
                  callbacks.onIncomingMessage(added, serverId);
                }
              }
            });
          } else {
            serverInitialMsgLoaded.add(serverId);
          }
          emit();
        },
        (err) => {
          console.warn(`Server messages listener (${serverId}):`, err.message);
          if (err.message.includes('permission') || err.code === 'permission-denied') {
            handleServerListenerPermissionError(serverId);
          }
        }
      )
    );

    serverSubs.set(serverId, unsubs);
  };

  // Start self user listener immediately
  ensureUserListener(uid);

  const rootUnsubs: Unsubscribe[] = [];

  // 1. Private user info listener
  rootUnsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'private', 'info'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          privateState = {
            email: String(d.email || ''),
            settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
            privateNotes: (d.privateNotes as Record<string, string>) || {},
            serverNotifications:
              (d.serverNotifications as Record<string, ServerNotificationLevel>) || {},
            collapsedCategories: Array.isArray(d.collapsedCategories)
              ? d.collapsedCategories
              : [],
            unreadTargets: (d.unreadTargets as Record<string, number>) || {},
            newDividerMessageId: (d.newDividerMessageId as Record<string, string>) || {},
          };
          emit();
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`);
      }
    )
  );

  // 2. Memberships listener -> mounts per-server listeners
  rootUnsubs.push(
    onSnapshot(
      collection(db, 'users', uid, 'memberships'),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const currentIds = new Set<string>();
        snap.forEach((mSnap) => {
          currentIds.add(mSnap.id);
          if (!membershipsSet.has(mSnap.id)) {
            membershipsSet.add(mSnap.id);
            attachServerListeners(mSnap.id);
          }
        });
        Array.from(membershipsSet).forEach((oldId) => {
          if (!currentIds.has(oldId)) {
            membershipsSet.delete(oldId);
            cleanupServerSubs(oldId);
          }
        });
        emit();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/memberships`);
      }
    )
  );

  // 3. Public servers directory listener (Discover)
  rootUnsubs.push(
    onSnapshot(
      query(collection(db, 'servers'), where('discoverable', '==', true)),
      (snap) => {
        publicServersMap.clear();
        snap.forEach((sSnap) => {
          publicServersMap.set(sSnap.id, mapServerDoc(sSnap.id, sSnap.data()));
        });
        emit();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'servers');
      }
    )
  );

  // 4. Friendships listener
  rootUnsubs.push(
    onSnapshot(
      query(collection(db, 'friendships'), where('participantIds', 'array-contains', uid)),
      (snap) => {
        friendshipsMap.clear();
        snap.forEach((fSnap) => {
          const d = fSnap.data();
          friendshipsMap.set(fSnap.id, {
            id: d.id,
            fromUserId: d.fromUserId,
            toUserId: d.toUserId,
            status: d.status,
            createdAt: toMillis(d.createdAt),
          });
          ensureUserListener(d.fromUserId);
          ensureUserListener(d.toUserId);
        });
        emit();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'friendships');
      }
    )
  );

  // 5. DM Threads listener -> mounts per-DM message listeners
  rootUnsubs.push(
    onSnapshot(
      query(collection(db, 'dmThreads'), where('participantIds', 'array-contains', uid)),
      (snap) => {
        const activeDmIds = new Set<string>();
        snap.forEach((dmSnap) => {
          const d = dmSnap.data();
          const dmId = dmSnap.id;
          activeDmIds.add(dmId);
          const participants = Array.isArray(d.participantIds)
            ? (d.participantIds as string[])
            : [];
          participants.forEach((pId) => ensureUserListener(pId));
          dmThreadsMap.set(dmId, {
            id: dmId,
            type: d.type === 'group' ? 'group' : 'dm',
            name: typeof d.name === 'string' ? d.name : undefined,
            icon: typeof d.icon === 'string' ? d.icon : undefined,
            participantIds: participants,
            ownerId: typeof d.ownerId === 'string' ? d.ownerId : undefined,
            createdAt: toMillis(d.createdAt),
            lastMessageAt: typeof d.lastMessageAt === 'number' ? d.lastMessageAt : Date.now(),
          });

          if (!dmMsgSubs.has(dmId)) {
            const dmMsgQuery = query(
              collection(db, 'dmThreads', dmId, 'messages'),
              orderBy('createdAt', 'asc')
            );
            const unsubMsg = onSnapshot(
              dmMsgQuery,
              (msgSnap) => {
                const wasInit = dmInitialMsgLoaded.has(dmId);
                const list: Message[] = [];
                msgSnap.forEach((mSnap) => {
                  const mapped = mapMessageDoc(mSnap.data());
                  list.push(mapped);
                  ensureUserListener(mapped.authorId);
                });
                dmMessagesMap.set(dmId, list);
                if (wasInit) {
                  msgSnap.docChanges().forEach((change) => {
                    if (change.type === 'added') {
                      const added = mapMessageDoc(change.doc.data());
                      if (added.authorId !== uid) {
                        callbacks.onIncomingMessage(added, null);
                      }
                    }
                  });
                } else {
                  dmInitialMsgLoaded.add(dmId);
                }
                emit();
              },
              (err) => {
                console.warn(`DM messages listener (${dmId}):`, err.message);
              }
            );
            dmMsgSubs.set(dmId, unsubMsg);
          }
          if (!dmCallSubs.has(dmId)) {
            const unsubCall = onSnapshot(
              doc(db, 'dmThreads', dmId, 'calls', 'active'),
              (callSnap) => {
                if (callSnap.exists()) {
                  const cd = callSnap.data();
                  dmCallsMap.set(dmId, {
                    id: String(cd.id || 'active'),
                    callSessionId: String(cd.callSessionId || ''),
                    dmId: String(cd.dmId || dmId),
                    callerId: String(cd.callerId || ''),
                    status: (cd.status as DMCall['status']) || 'ended',
                    activeParticipantIds: Array.isArray(cd.activeParticipantIds)
                      ? (cd.activeParticipantIds as string[])
                      : [],
                    participantStates:
                      (cd.participantStates as Record<string, DMCallParticipantState>) || {},
                    offer: typeof cd.offer === 'string' ? cd.offer : undefined,
                    answer: typeof cd.answer === 'string' ? cd.answer : undefined,
                    callerCandidates: Array.isArray(cd.callerCandidates)
                      ? (cd.callerCandidates as string[])
                      : [],
                    calleeCandidates: Array.isArray(cd.calleeCandidates)
                      ? (cd.calleeCandidates as string[])
                      : [],
                    startedAt: typeof cd.startedAt === 'number' ? cd.startedAt : Date.now(),
                    answeredAt: typeof cd.answeredAt === 'number' ? cd.answeredAt : undefined,
                  });
                } else {
                  dmCallsMap.delete(dmId);
                }
                emit();
              },
              (err) => {
                console.warn(`DM call listener (${dmId}):`, err.message);
              }
            );
            dmCallSubs.set(dmId, unsubCall);
          }
        });

        Array.from(dmMsgSubs.keys()).forEach((oldDmId) => {
          if (!activeDmIds.has(oldDmId)) {
            dmMsgSubs.get(oldDmId)?.();
            dmMsgSubs.delete(oldDmId);
            dmCallSubs.get(oldDmId)?.();
            dmCallSubs.delete(oldDmId);
            dmThreadsMap.delete(oldDmId);
            dmCallsMap.delete(oldDmId);
            dmMessagesMap.delete(oldDmId);
            dmInitialMsgLoaded.delete(oldDmId);
          }
        });
        emit();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'dmThreads');
      }
    )
  );

  return () => {
    disposed = true;
    rootUnsubs.forEach((u) => u());
    userUnsubs.forEach((u) => u());
    serverSubs.forEach((list) => list.forEach((u) => u()));
    dmMsgSubs.forEach((u) => u());
    dmCallSubs.forEach((u) => u());
  };
}

// ============================================================
// USER PROFILE & PRIVATE SETTINGS MUTATIONS
// ============================================================

export async function updateMyProfile(
  uid: string,
  currentUser: User,
  updates: Partial<User>
): Promise<void> {
  const batch = writeBatch(db);
  const publicPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  // Username is kept immutable after signup so it stays in sync with the login handle.
  if (typeof updates.displayName === 'string' && updates.displayName.trim()) {
    publicPatch.displayName = updates.displayName.trim().slice(0, 64);
  }
  if (typeof updates.avatar === 'string') publicPatch.avatar = updates.avatar;
  if (typeof updates.banner === 'string') publicPatch.banner = updates.banner;
  if (
    updates.bannerType === 'color' ||
    updates.bannerType === 'gradient' ||
    updates.bannerType === 'image'
  ) {
    publicPatch.bannerType = updates.bannerType;
  }
  if (typeof updates.bio === 'string') publicPatch.bio = updates.bio.slice(0, 500);
  if (updates.customStatus !== undefined) publicPatch.customStatus = updates.customStatus;
  if (
    updates.presence === 'online' ||
    updates.presence === 'idle' ||
    updates.presence === 'dnd' ||
    updates.presence === 'invisible'
  ) {
    publicPatch.presence = updates.presence;
  }
  if (typeof updates.activity === 'string') publicPatch.activity = updates.activity.slice(0, 120);

  if (Object.keys(publicPatch).length > 1) {
    batch.update(doc(db, 'users', uid), stripUndefinedDeep(publicPatch));
  }

  const privatePatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.settings) privatePatch.settings = updates.settings;
  if (updates.privateNotes) privatePatch.privateNotes = updates.privateNotes;
  if (updates.serverNotifications) privatePatch.serverNotifications = updates.serverNotifications;

  if (Object.keys(privatePatch).length > 1) {
    batch.update(doc(db, 'users', uid, 'private', 'info'), stripUndefinedDeep(privatePatch));
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function setServerNotificationLevel(
  uid: string,
  currentMap: Record<string, ServerNotificationLevel>,
  serverId: string,
  level: ServerNotificationLevel
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      serverNotifications: { ...currentMap, [serverId]: level },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/info`);
  }
}

export async function toggleCollapseCategory(
  uid: string,
  currentCollapsed: string[],
  categoryId: string
): Promise<void> {
  const next = currentCollapsed.includes(categoryId)
    ? currentCollapsed.filter((c) => c !== categoryId)
    : [...currentCollapsed, categoryId];
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      collapsedCategories: next,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/info`);
  }
}

export async function markTargetRead(
  uid: string,
  currentUnreads: Record<string, number>,
  targetId: string
): Promise<void> {
  if (!currentUnreads[targetId]) return;
  const next = { ...currentUnreads };
  delete next[targetId];
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      unreadTargets: next,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

// ============================================================
// FRIENDS SYSTEM (CROSS-WIFI VIA FIRESTORE)
// ============================================================

export async function sendFriendRequestByUsername(
  fromUid: string,
  rawUsername: string
): Promise<{ ok: boolean; message: string }> {
  const clean = rawUsername.trim().replace(/^@/, '').toLowerCase();
  if (!/^[a-z0-9_]{2,32}$/.test(clean)) {
    return {
      ok: false,
      message: 'Please enter a valid @username (letters, numbers, underscores).',
    };
  }

  let unameSnap;
  try {
    unameSnap = await getDoc(doc(db, 'usernames', clean));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
  }

  if (!unameSnap.exists()) {
    return {
      ok: false,
      message: `No user found with username "@${clean}". Ask your friend to copy their exact @username from their Add Friend or Account panel.`,
    };
  }

  const targetUid = String(unameSnap.data().userId || '');
  if (!targetUid || targetUid === fromUid) {
    return { ok: false, message: "You can't add yourself as a friend." };
  }

  const pairId =
    fromUid < targetUid ? `fr_${fromUid}_${targetUid}` : `fr_${targetUid}_${fromUid}`;
  const frRef = doc(db, 'friendships', pairId);

  let existingSnap;
  try {
    existingSnap = await getDoc(frRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendships/${pairId}`);
  }

  if (existingSnap.exists()) {
    const existing = existingSnap.data();
    if (existing.status === 'accepted') {
      return { ok: false, message: `You are already friends with @${clean}.` };
    }
    if (existing.status === 'pending') {
      if (existing.toUserId === fromUid) {
        return {
          ok: false,
          message: `@${clean} already sent you a friend request! Open your Pending tab to accept.`,
        };
      }
      return { ok: false, message: `A friend request to @${clean} is already pending.` };
    }
    return { ok: false, message: 'Cannot send request while one of you has blocked the other.' };
  }

  try {
    await setDoc(frRef, {
      id: pairId,
      fromUserId: fromUid,
      toUserId: targetUid,
      participantIds: [fromUid, targetUid],
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ok: true, message: `Friend request sent to @${clean}!` };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendships/${pairId}`);
  }
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendships', friendshipId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendships/${friendshipId}`);
  }
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendships', friendshipId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendships/${friendshipId}`);
  }
}

export async function blockUser(fromUid: string, targetUserId: string): Promise<void> {
  if (!targetUserId || targetUserId === fromUid) return;
  const pairId =
    fromUid < targetUserId ? `fr_${fromUid}_${targetUserId}` : `fr_${targetUserId}_${fromUid}`;
  const frRef = doc(db, 'friendships', pairId);
  try {
    const existing = await getDoc(frRef);
    const batch = writeBatch(db);
    if (existing.exists()) {
      batch.delete(frRef);
    }
    batch.set(frRef, {
      id: pairId,
      fromUserId: fromUid,
      toUserId: targetUserId,
      participantIds: [fromUid, targetUserId],
      status: 'blocked',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendships/${pairId}`);
  }
}

// ============================================================
// SERVERS & 6-DIGIT INVITE CODES (CROSS-WIFI VIA FIRESTORE)
// ============================================================

export async function createServer(
  ownerUid: string,
  params: {
    name: string;
    icon: string;
    template: ServerTemplateName;
    isPublic: boolean;
    discoverable?: boolean;
  }
): Promise<Server> {
  const serverId = generateId('srv');
  const inviteCode = await generateUniqueInviteCode();
  const adminRoleId = generateId('role');
  const memberRoleId = generateId('role');

  const tpl = params.template || 'Blank';
  const catTemplates: Record<
    string,
    { name: string; channels: { name: string; type: ChannelType; topic: string }[] }[]
  > = {
    Blank: [
      {
        name: 'TEXT CHANNELS',
        channels: [{ name: 'general', type: 'text', topic: 'Main conversation channel.' }],
      },
      {
        name: 'VOICE CHANNELS',
        channels: [{ name: 'Lounge', type: 'voice', topic: 'Hang out and talk.' }],
      },
    ],
    Gaming: [
      {
        name: 'LOBBY',
        channels: [
          { name: 'announcements', type: 'announcement', topic: 'Patch notes & game nights.' },
          { name: 'general', type: 'text', topic: 'Squad banter and chat.' },
          { name: 'clips-and-lfg', type: 'forum', topic: 'Share highlights or find teammates.' },
        ],
      },
      {
        name: 'VOICE SQUADS',
        channels: [
          { name: 'Squad Alpha', type: 'voice', topic: 'Competitive voice comms.' },
          { name: 'Chill Lobby', type: 'voice', topic: 'Casual gaming voice.' },
        ],
      },
    ],
    'Editing & Creators': [
      {
        name: 'STUDIO',
        channels: [
          { name: 'releases', type: 'announcement', topic: 'New uploads & launches.' },
          { name: 'general', type: 'text', topic: 'Creator chat & gear talk.' },
          { name: 'feedback-forum', type: 'forum', topic: 'Post cuts and renders.' },
        ],
      },
      {
        name: 'EDITING SUITES',
        channels: [{ name: 'Render Review', type: 'voice', topic: '4K60 screen share room.' }],
      },
    ],
    'Study Group': [
      {
        name: 'COURSEWORK',
        channels: [
          { name: 'schedule', type: 'announcement', topic: 'Exam dates & sessions.' },
          { name: 'general-chat', type: 'text', topic: 'Share notes and ask questions.' },
          { name: 'q-and-a', type: 'forum', topic: 'Homework help threads.' },
        ],
      },
      {
        name: 'STUDY ROOMS',
        channels: [{ name: 'Quiet Pomodoro', type: 'voice', topic: 'Focus blocks.' }],
      },
    ],
    'Friends Hangout': [
      {
        name: 'HANGOUT',
        channels: [
          { name: 'living-room', type: 'text', topic: 'Anything and everything.' },
          { name: 'memes-and-pics', type: 'forum', topic: 'Drop your best memes.' },
        ],
      },
      {
        name: 'VOICE',
        channels: [{ name: 'Late Night Couch', type: 'voice', topic: 'Grab a snack and hop in.' }],
      },
    ],
    Coding: [
      {
        name: 'ARCHITECTURE',
        channels: [
          { name: 'changelog', type: 'announcement', topic: 'Commits and releases.' },
          { name: 'general', type: 'text', topic: 'Dev talk and debugging.' },
          { name: 'help-forum', type: 'forum', topic: 'Bug reports & solutions.' },
        ],
      },
      {
        name: 'PAIRING',
        channels: [{ name: 'Pair Session 1', type: 'voice', topic: 'Live screen sharing.' }],
      },
    ],
  };

  const chosen = catTemplates[tpl] || catTemplates.Blank;
  const categories: ChannelCategory[] = [];
  const channels: Channel[] = [];
  chosen.forEach((cat, cIdx) => {
    const catId = generateId('cat');
    categories.push({ id: catId, name: cat.name, position: cIdx });
    cat.channels.forEach((ch, chIdx) => {
      channels.push({
        id: generateId('ch'),
        serverId,
        categoryId: catId,
        name: ch.name,
        type: ch.type,
        topic: ch.topic,
        position: chIdx,
      });
    });
  });

  const cleanName = params.name.trim().slice(0, 80) || 'Untitled Server';
  const roles: Role[] = [
    {
      id: adminRoleId,
      name: 'Admin',
      color: '#F23F43',
      badge: '🛡️',
      hoist: true,
      position: 2,
      permissions: [
        'ADMINISTRATOR',
        'MANAGE_CHANNELS',
        'MANAGE_MESSAGES',
        'KICK_BAN',
        'MENTION_EVERYONE',
      ],
    },
    {
      id: memberRoleId,
      name: 'Member',
      color: '#949BA4',
      hoist: false,
      position: 1,
      permissions: [],
    },
  ];
  const customEmojis = [
    { id: generateId('ce'), name: 'gg', symbol: '🎉' },
    { id: generateId('ce'), name: 'fire', symbol: '🔥' },
  ];

  const batch = writeBatch(db);
  batch.set(
    doc(db, 'servers', serverId),
    stripUndefinedDeep({
      id: serverId,
      name: cleanName,
      icon: params.icon || '',
      description: `${tpl} community created on Vortex.`,
      ownerId: ownerUid,
      inviteCode,
      isPublic: Boolean(params.discoverable),
      discoverable: Boolean(params.discoverable),
      template: tpl,
      categories,
      channels,
      roles,
      customEmojis,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  batch.set(doc(db, 'serverInvites', inviteCode), {
    inviteCode,
    serverId,
    serverName: cleanName,
    ownerId: ownerUid,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'servers', serverId, 'members', ownerUid), {
    userId: ownerUid,
    serverId,
    roleIds: [adminRoleId],
    joinedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', ownerUid, 'memberships', serverId), {
    serverId,
    userId: ownerUid,
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `servers/${serverId}`);
  }

  return {
    id: serverId,
    name: cleanName,
    icon: params.icon || '',
    description: `${tpl} community created on Vortex.`,
    ownerId: ownerUid,
    inviteCode,
    isPublic: Boolean(params.discoverable),
    discoverable: Boolean(params.discoverable),
    template: tpl,
    categories,
    channels,
    roles,
    members: [{ userId: ownerUid, serverId, roleIds: [adminRoleId], joinedAt: Date.now() }],
    customEmojis,
    bannedUserIds: [],
    createdAt: Date.now(),
  };
}

export async function joinServerByCode(
  uid: string,
  rawCode: string
): Promise<{ ok: boolean; serverId?: string; message: string }> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return {
      ok: false,
      message: 'Please enter a valid 6-character server invite code.',
    };
  }

  let inviteSnap;
  try {
    inviteSnap = await getDoc(doc(db, 'serverInvites', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `serverInvites/${code}`);
  }

  if (!inviteSnap.exists()) {
    return {
      ok: false,
      message: `No server found with invite code "${code}". Check the 6-digit code and try again.`,
    };
  }

  const inviteData = inviteSnap.data();
  const serverId = String(inviteData.serverId || '');
  const serverName = String(inviteData.serverName || 'Server');

  try {
    const banSnap = await getDoc(doc(db, 'servers', serverId, 'bans', uid));
    if (banSnap.exists()) {
      return { ok: false, message: 'You are banned from joining this server.' };
    }

    const membershipRef = doc(db, 'users', uid, 'memberships', serverId);
    const memberRef = doc(db, 'servers', serverId, 'members', uid);
    const [existingMembership, existingMember] = await Promise.all([
      getDoc(membershipRef),
      getDoc(memberRef),
    ]);

    if (existingMember.exists()) {
      if (!existingMembership.exists()) {
        await setDoc(membershipRef, {
          serverId,
          userId: uid,
          joinedAt: serverTimestamp(),
        });
      }
      return { ok: true, serverId, message: `Opened ${serverName}` };
    }

    const batch = writeBatch(db);
    batch.set(memberRef, {
      userId: uid,
      serverId,
      roleIds: [],
      joinedAt: serverTimestamp(),
      inviteCodeUsed: code,
    });
    batch.set(membershipRef, {
      serverId,
      userId: uid,
      joinedAt: serverTimestamp(),
    });
    await batch.commit();

    return { ok: true, serverId, message: `Joined ${serverName}` };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `servers/${serverId}/members/${uid}`);
  }
}

export async function joinPublicServer(uid: string, serverId: string): Promise<void> {
  try {
    const banSnap = await getDoc(doc(db, 'servers', serverId, 'bans', uid));
    if (banSnap.exists()) {
      throw new Error('You are banned from this server.');
    }

    const membershipRef = doc(db, 'users', uid, 'memberships', serverId);
    const memberRef = doc(db, 'servers', serverId, 'members', uid);
    const [existingMembership, existingMember] = await Promise.all([
      getDoc(membershipRef),
      getDoc(memberRef),
    ]);

    if (existingMember.exists()) {
      if (!existingMembership.exists()) {
        await setDoc(membershipRef, {
          serverId,
          userId: uid,
          joinedAt: serverTimestamp(),
        });
      }
      return;
    }

    const srvSnap = await getDoc(doc(db, 'servers', serverId));
    if (!srvSnap.exists() || srvSnap.data().discoverable !== true) {
      throw new Error('Public server not found.');
    }
    const roles = (srvSnap.data().roles as Role[]) || [];
    const defaultRole = roles.find((r) => !r.permissions.includes('ADMINISTRATOR')) || roles[0];

    const batch = writeBatch(db);
    batch.set(memberRef, {
      userId: uid,
      serverId,
      roleIds: defaultRole ? [defaultRole.id] : [],
      joinedAt: serverTimestamp(),
    });
    batch.set(membershipRef, {
      serverId,
      userId: uid,
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    if (err instanceof Error && (err.message.includes('banned') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `servers/${serverId}/members/${uid}`);
  }
}

export async function leaveServer(uid: string, serverId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'servers', serverId, 'members', uid));
    batch.delete(doc(db, 'users', uid, 'memberships', serverId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `servers/${serverId}/members/${uid}`);
  }
}

export async function deleteServer(uid: string, server: Server): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (server.inviteCode) {
      batch.delete(doc(db, 'serverInvites', server.inviteCode));
    }
    batch.delete(doc(db, 'users', uid, 'memberships', server.id));
    batch.delete(doc(db, 'servers', server.id));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `servers/${server.id}`);
  }
}

export async function regenerateInviteCode(uid: string, server: Server): Promise<string> {
  const newCode = await generateUniqueInviteCode();
  const batch = writeBatch(db);
  if (server.inviteCode) {
    batch.delete(doc(db, 'serverInvites', server.inviteCode));
  }
  batch.set(doc(db, 'serverInvites', newCode), {
    inviteCode: newCode,
    serverId: server.id,
    serverName: server.name,
    ownerId: uid,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'servers', server.id), {
    inviteCode: newCode,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    return newCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `servers/${server.id}`);
  }
}

export async function updateServerAndMembers(
  serverId: string,
  prevServer: Server,
  nextServer: Server,
  ownerUid: string
): Promise<void> {
  const batch = writeBatch(db);

  batch.update(
    doc(db, 'servers', serverId),
    stripUndefinedDeep({
      name: nextServer.name.trim() || prevServer.name,
      description: nextServer.description,
      isPublic: Boolean(nextServer.discoverable),
      discoverable: Boolean(nextServer.discoverable),
      roles: nextServer.roles,
      customEmojis: nextServer.customEmojis,
      categories: nextServer.categories,
      channels: nextServer.channels,
      updatedAt: serverTimestamp(),
    })
  );

  // Sync member role changes, kicks, and bans
  const prevMemberMap = new Map(prevServer.members.map((m) => [m.userId, m]));
  const nextMemberMap = new Map(nextServer.members.map((m) => [m.userId, m]));

  prevServer.members.forEach((pm) => {
    if (!nextMemberMap.has(pm.userId)) {
      batch.delete(doc(db, 'servers', serverId, 'members', pm.userId));
    }
  });

  nextServer.members.forEach((nm) => {
    const pm = prevMemberMap.get(nm.userId);
    if (
      pm &&
      (JSON.stringify(pm.roleIds) !== JSON.stringify(nm.roleIds) ||
        (pm.nickname || '') !== (nm.nickname || ''))
    ) {
      const memberPatch: Record<string, unknown> = { roleIds: nm.roleIds };
      if (nm.nickname !== undefined) memberPatch.nickname = nm.nickname;
      batch.update(doc(db, 'servers', serverId, 'members', nm.userId), memberPatch);
    }
  });

  const prevBanSet = new Set(prevServer.bannedUserIds);
  const nextBanSet = new Set(nextServer.bannedUserIds);

  nextServer.bannedUserIds.forEach((bId) => {
    if (!prevBanSet.has(bId)) {
      batch.set(doc(db, 'servers', serverId, 'bans', bId), {
        userId: bId,
        serverId,
        bannedBy: ownerUid,
        createdAt: serverTimestamp(),
      });
    }
  });

  prevServer.bannedUserIds.forEach((bId) => {
    if (!nextBanSet.has(bId)) {
      batch.delete(doc(db, 'servers', serverId, 'bans', bId));
    }
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `servers/${serverId}`);
  }
}

export async function createChannel(
  server: Server,
  params: { categoryId: string | null; name: string; type: ChannelType }
): Promise<Channel> {
  const cleanName =
    params.type === 'voice'
      ? params.name.trim()
      : params.name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-_]/g, '');
  if (!cleanName) throw new Error('Channel name required');
  const ch: Channel = {
    id: generateId('ch'),
    serverId: server.id,
    categoryId: params.categoryId || null,
    name: cleanName,
    type: params.type,
    topic: '',
    position: server.channels.filter((c) => c.categoryId === (params.categoryId || null)).length,
  };
  try {
    await updateDoc(doc(db, 'servers', server.id), {
      channels: [...server.channels, ch],
      updatedAt: serverTimestamp(),
    });
    return ch;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `servers/${server.id}`);
  }
}

export async function createCategory(server: Server, name: string): Promise<void> {
  const clean = name.trim().toUpperCase();
  if (!clean) return;
  try {
    await updateDoc(doc(db, 'servers', server.id), {
      categories: [
        ...server.categories,
        { id: generateId('cat'), name: clean, position: server.categories.length },
      ],
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `servers/${server.id}`);
  }
}

export async function renameCategory(
  server: Server,
  categoryId: string,
  newName: string
): Promise<void> {
  const clean = newName.trim().toUpperCase();
  if (!clean) return;
  try {
    await updateDoc(doc(db, 'servers', server.id), {
      categories: server.categories.map((c) => (c.id === categoryId ? { ...c, name: clean } : c)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `servers/${server.id}`);
  }
}

export async function reorderCategories(
  server: Server,
  categoryId: string,
  dir: 'up' | 'down'
): Promise<void> {
  const sorted = server.categories.slice().sort((a, b) => a.position - b.position);
  const idx = sorted.findIndex((c) => c.id === categoryId);
  const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
  [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];
  try {
    await updateDoc(doc(db, 'servers', server.id), {
      categories: sorted.map((c, i) => ({ ...c, position: i })),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `servers/${server.id}`);
  }
}

// ============================================================
// DMs & MESSAGES (CROSS-WIFI VIA FIRESTORE)
// ============================================================

export async function openOrCreateDM(uid: string, otherUserId: string): Promise<DMThread> {
  const dmId = uid < otherUserId ? `dm_${uid}_${otherUserId}` : `dm_${otherUserId}_${uid}`;
  const dmRef = doc(db, 'dmThreads', dmId);
  try {
    const snap = await getDoc(dmRef);
    if (snap.exists()) {
      const d = snap.data();
      return {
        id: dmId,
        type: 'dm',
        participantIds: d.participantIds as string[],
        createdAt: toMillis(d.createdAt),
        lastMessageAt: typeof d.lastMessageAt === 'number' ? d.lastMessageAt : Date.now(),
      };
    }
    const now = Date.now();
    await setDoc(dmRef, {
      id: dmId,
      type: 'dm',
      participantIds: [uid, otherUserId],
      createdAt: serverTimestamp(),
      lastMessageAt: now,
    });
    return {
      id: dmId,
      type: 'dm',
      participantIds: [uid, otherUserId],
      createdAt: now,
      lastMessageAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `dmThreads/${dmId}`);
  }
}

export async function createGroupDM(
  uid: string,
  name: string,
  participantIds: string[]
): Promise<DMThread> {
  const dmId = generateId('grp');
  const allParticipants = Array.from(new Set([uid, ...participantIds]));
  const cleanName = name.trim() || 'Group Chat';
  const now = Date.now();
  try {
    await setDoc(doc(db, 'dmThreads', dmId), {
      id: dmId,
      type: 'group',
      name: cleanName,
      participantIds: allParticipants,
      ownerId: uid,
      createdAt: serverTimestamp(),
      lastMessageAt: now,
    });
    return {
      id: dmId,
      type: 'group',
      name: cleanName,
      participantIds: allParticipants,
      ownerId: uid,
      createdAt: now,
      lastMessageAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `dmThreads/${dmId}`);
  }
}

export async function sendInviteDM(
  uid: string,
  friendId: string,
  server: Server
): Promise<void> {
  const dm = await openOrCreateDM(uid, friendId);
  const msgId = generateId('msg');
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'dmThreads', dm.id, 'messages', msgId),
      stripUndefinedDeep({
        id: msgId,
        targetId: dm.id,
        targetType: 'dm',
        authorId: uid,
        content: `Hey! Join **${server.name}** on Vortex with code \`${server.inviteCode}\``,
        createdAt: serverTimestamp(),
        reactions: [],
        inviteEmbed: {
          inviteCode: server.inviteCode,
          serverId: server.id,
          serverName: server.name,
          serverIcon: server.icon,
          memberCount: server.members.length,
        },
      })
    );
    batch.update(doc(db, 'dmThreads', dm.id), { lastMessageAt: Date.now() });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `dmThreads/${dm.id}/messages/${msgId}`);
  }
}

export async function sendMessage(
  uid: string,
  params: {
    serverId?: string;
    targetId: string;
    targetType: 'channel' | 'dm';
    channelType?: ChannelType;
    content: string;
    replyToId?: string;
    threadParentId?: string;
    attachments?: Attachment[];
    poll?: Message['poll'];
    forumMeta?: Message['forumMeta'];
  }
): Promise<void> {
  const msgId = generateId('msg');
  const cleanContent = params.content || '';
  const urlMatch = cleanContent.match(/https?:\/\/[^\s<]+/);
  let linkPreview: Message['linkPreview'];
  if (urlMatch) {
    try {
      const parsed = new URL(urlMatch[0]);
      linkPreview = {
        url: urlMatch[0],
        domain: parsed.hostname,
        title: `${parsed.hostname} — Shared Link`,
        description: urlMatch[0],
      };
    } catch {
      linkPreview = undefined;
    }
  }

  const payload = stripUndefinedDeep({
    id: msgId,
    targetId: params.targetId,
    targetType: params.targetType,
    threadParentId: params.threadParentId,
    authorId: uid,
    content: cleanContent,
    createdAt: serverTimestamp(),
    replyToId: params.replyToId,
    attachments: params.attachments,
    reactions: [],
    poll: params.poll,
    forumMeta: params.forumMeta,
    published: params.channelType === 'announcement' ? true : undefined,
    linkPreview,
  });

  if (params.targetType === 'channel') {
    if (!params.serverId) throw new Error('Missing serverId for channel message.');
    const path = `servers/${params.serverId}/messages/${msgId}`;
    try {
      await setDoc(doc(db, 'servers', params.serverId, 'messages', msgId), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    const path = `dmThreads/${params.targetId}/messages/${msgId}`;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'dmThreads', params.targetId, 'messages', msgId), payload);
      batch.update(doc(db, 'dmThreads', params.targetId), { lastMessageAt: Date.now() });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

function getMessageDocRef(msg: Message, serverId?: string) {
  if (msg.targetType === 'channel') {
    if (!serverId) throw new Error('Missing serverId');
    return doc(db, 'servers', serverId, 'messages', msg.id);
  }
  return doc(db, 'dmThreads', msg.targetId, 'messages', msg.id);
}

export async function editMessage(
  msg: Message,
  content: string,
  serverId?: string
): Promise<void> {
  const clean = content.trim();
  if (!clean) return;
  const ref = getMessageDocRef(msg, serverId);
  try {
    await updateDoc(ref, { content: clean, editedAt: Date.now() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function deleteMessage(msg: Message, serverId?: string): Promise<void> {
  const ref = getMessageDocRef(msg, serverId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, ref.path);
  }
}

export async function togglePinMessage(msg: Message, serverId?: string): Promise<void> {
  const ref = getMessageDocRef(msg, serverId);
  try {
    await updateDoc(ref, { pinned: !msg.pinned });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function toggleMessageReaction(
  msg: Message,
  uid: string,
  emoji: string,
  serverId?: string
): Promise<void> {
  const existing = msg.reactions.find((r) => r.emoji === emoji);
  let nextReactions: Message['reactions'];
  if (!existing) {
    nextReactions = [...msg.reactions, { emoji, userIds: [uid] }];
  } else {
    const hasMe = existing.userIds.includes(uid);
    const updatedUserIds = hasMe
      ? existing.userIds.filter((id) => id !== uid)
      : [...existing.userIds, uid];
    nextReactions =
      updatedUserIds.length === 0
        ? msg.reactions.filter((r) => r.emoji !== emoji)
        : msg.reactions.map((r) => (r.emoji === emoji ? { ...r, userIds: updatedUserIds } : r));
  }
  const ref = getMessageDocRef(msg, serverId);
  try {
    await updateDoc(ref, { reactions: nextReactions });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function votePoll(
  msg: Message,
  uid: string,
  optionId: string,
  serverId?: string
): Promise<void> {
  if (!msg.poll) return;
  const nextPoll = {
    ...msg.poll,
    options: msg.poll.options.map((opt) => ({
      ...opt,
      voterIds:
        opt.id === optionId
          ? opt.voterIds.includes(uid)
            ? opt.voterIds.filter((id) => id !== uid)
            : [...opt.voterIds, uid]
          : opt.voterIds.filter((id) => id !== uid),
    })),
  };
  const ref = getMessageDocRef(msg, serverId);
  try {
    await updateDoc(ref, { poll: nextPoll });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function toggleForumSolved(msg: Message, serverId?: string): Promise<void> {
  if (!msg.forumMeta) return;
  const nextMeta = { ...msg.forumMeta, solved: !msg.forumMeta.solved };
  const ref = getMessageDocRef(msg, serverId);
  try {
    await updateDoc(ref, { forumMeta: nextMeta });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function clearChannelMessages(
  uid: string,
  targetId: string,
  targetType: 'channel' | 'dm',
  serverId?: string
): Promise<void> {
  try {
    const colRef =
      targetType === 'channel'
        ? collection(db, 'servers', serverId!, 'messages')
        : collection(db, 'dmThreads', targetId, 'messages');
    const snap = await getDocs(query(colRef, where('targetId', '==', targetId)));
    const batch = writeBatch(db);
    snap.forEach((docSnap) => {
      if (targetType === 'channel' || docSnap.data().authorId === uid) {
        batch.delete(docSnap.ref);
      }
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, targetId);
  }
}

// ============================================================
// VOICE PRESENCE & SOUNDBOARD SYNC (CROSS-WIFI VIA FIRESTORE)
// ============================================================

export async function syncVoicePeerState(
  uid: string,
  prevSession: VoiceSession | null,
  nextSession: VoiceSession | null
): Promise<void> {
  try {
    if (prevSession && (!nextSession || prevSession.serverId !== nextSession.serverId)) {
      await deleteDoc(doc(db, 'servers', prevSession.serverId, 'voicePeers', uid)).catch(
        () => {}
      );
    }
    if (nextSession) {
      await setDoc(
        doc(db, 'servers', nextSession.serverId, 'voicePeers', uid),
        {
          userId: uid,
          serverId: nextSession.serverId,
          channelId: nextSession.channelId,
          muted: nextSession.muted,
          deafened: nextSession.deafened,
          cameraOn: nextSession.cameraOn,
          screenSharing: nextSession.screenSharing,
          speaking: nextSession.speaking,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch {
    // non-fatal voice telemetry update
  }
}

export async function broadcastSoundboardClip(
  uid: string,
  session: VoiceSession,
  clipId: string
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'servers', session.serverId, 'voicePeers', uid),
      {
        userId: uid,
        serverId: session.serverId,
        channelId: session.channelId,
        muted: session.muted,
        deafened: session.deafened,
        cameraOn: session.cameraOn,
        screenSharing: session.screenSharing,
        speaking: session.speaking,
        lastSoundboardClip: clipId,
        lastSoundboardAt: Date.now(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // non-fatal
  }
}

// ============================================================
// DM VOICE CALL SIGNALING (CROSS-WIFI VIA FIRESTORE + WEBRTC)
// ============================================================

export async function startOrRingDMCall(
  uid: string,
  dmId: string,
  callSessionId: string,
  offerSdp?: string
): Promise<void> {
  const ref = doc(db, 'dmThreads', dmId, 'calls', 'active');
  try {
    await setDoc(
      ref,
      stripUndefinedDeep({
        id: 'active',
        callSessionId,
        dmId,
        callerId: uid,
        status: 'ringing',
        activeParticipantIds: [uid],
        participantStates: {
          [uid]: { muted: false, deafened: false, speaking: false },
        },
        offer: offerSdp,
        callerCandidates: [],
        calleeCandidates: [],
        startedAt: Date.now(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `dmThreads/${dmId}/calls/active`);
  }
}

export async function answerDMCall(
  uid: string,
  dmId: string,
  call: DMCall,
  answerSdp?: string
): Promise<void> {
  const ref = doc(db, 'dmThreads', dmId, 'calls', 'active');
  const nextParticipants = Array.from(new Set([...(call.activeParticipantIds || []), uid]));
  const nextStates: Record<string, DMCallParticipantState> = {
    ...(call.participantStates || {}),
    [uid]: { muted: false, deafened: false, speaking: false },
  };
  try {
    const patch: Record<string, unknown> = {
      status: 'active',
      activeParticipantIds: nextParticipants,
      participantStates: nextStates,
      answeredAt: call.answeredAt || Date.now(),
      updatedAt: serverTimestamp(),
    };
    if (answerSdp) {
      patch.answer = answerSdp;
    }
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dmThreads/${dmId}/calls/active`);
  }
}

export async function appendDMCallCandidates(
  dmId: string,
  role: 'caller' | 'callee',
  candidates: string[]
): Promise<void> {
  if (!candidates.length) return;
  const ref = doc(db, 'dmThreads', dmId, 'calls', 'active');
  const field = role === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  try {
    await updateDoc(ref, {
      [field]: arrayUnion(...candidates.slice(0, 20)),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore if call already ended or max candidates reached
  }
}

export async function updateDMCallParticipantState(
  uid: string,
  dmId: string,
  state: DMCallParticipantState
): Promise<void> {
  const ref = doc(db, 'dmThreads', dmId, 'calls', 'active');
  try {
    await updateDoc(ref, {
      [`participantStates.${uid}`]: state,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

export async function leaveOrEndDMCall(
  uid: string,
  dmId: string,
  call: DMCall
): Promise<void> {
  const ref = doc(db, 'dmThreads', dmId, 'calls', 'active');
  const remaining = (call.activeParticipantIds || []).filter((id) => id !== uid);
  const nextStates = { ...(call.participantStates || {}) };
  delete nextStates[uid];
  const shouldEnd =
    call.status === 'ringing' || remaining.length === 0 || (call.callerId === uid && remaining.length <= 1);

  try {
    await updateDoc(ref, {
      status: shouldEnd ? 'ended' : call.status,
      activeParticipantIds: shouldEnd ? [] : remaining,
      participantStates: shouldEnd ? {} : nextStates,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore if already ended
  }
}

// ============================================================
// MULTI-PARTY WEBRTC MESH SIGNALING (GROUP DMs + VOICE ROOMS)
// ============================================================

async function writeMeshSignalDoc(
  collectionPath: [string, string, string],
  fromUid: string,
  toUid: string,
  payload: {
    sessionId: string;
    channelId?: string;
    offer?: string;
    answer?: string;
    candidates?: string[];
    reset?: boolean;
  }
): Promise<void> {
  if (!fromUid || !toUid || fromUid === toUid) return;
  const signalId = `${fromUid}__${toUid}`;
  const ref = doc(db, collectionPath[0], collectionPath[1], collectionPath[2], signalId);
  try {
    if (payload.reset) {
      await setDoc(
        ref,
        stripUndefinedDeep({
          id: signalId,
          sessionId: payload.sessionId,
          fromUid,
          toUid,
          channelId: payload.channelId,
          offer: payload.offer,
          answer: payload.answer,
          candidates: payload.candidates ? payload.candidates.slice(0, 20) : [],
          updatedAt: serverTimestamp(),
        })
      );
      return;
    }

    const patch: Record<string, unknown> = {
      id: signalId,
      sessionId: payload.sessionId,
      fromUid,
      toUid,
      updatedAt: serverTimestamp(),
    };
    if (payload.channelId) patch.channelId = payload.channelId;
    if (payload.offer) patch.offer = payload.offer;
    if (payload.answer) patch.answer = payload.answer;
    if (payload.candidates && payload.candidates.length > 0) {
      patch.candidates = arrayUnion(...payload.candidates.slice(0, 20));
    }
    await setDoc(ref, stripUndefinedDeep(patch), { merge: true });
  } catch {
    // non-fatal signaling race or permission change on leave
  }
}

function subscribeMeshSignals(
  collectionPath: [string, string, string],
  onSignals: (signals: VoiceMeshSignal[]) => void
): Unsubscribe {
  const colRef = collection(db, collectionPath[0], collectionPath[1], collectionPath[2]);
  return onSnapshot(
    colRef,
    (snap) => {
      const list: VoiceMeshSignal[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (!d || !d.fromUid || !d.toUid || !d.sessionId) return;
        list.push({
          id: String(d.id || docSnap.id),
          sessionId: String(d.sessionId),
          fromUid: String(d.fromUid),
          toUid: String(d.toUid),
          channelId: typeof d.channelId === 'string' ? d.channelId : undefined,
          offer: typeof d.offer === 'string' ? d.offer : undefined,
          answer: typeof d.answer === 'string' ? d.answer : undefined,
          candidates: Array.isArray(d.candidates) ? (d.candidates as string[]) : undefined,
          updatedAt: toMillis(d.updatedAt),
        });
      });
      onSignals(list);
    },
    () => {
      // ignore on disconnect/leave
    }
  );
}

async function cleanupMeshSignals(
  collectionPath: [string, string, string],
  myUid: string
): Promise<void> {
  try {
    const colRef = collection(db, collectionPath[0], collectionPath[1], collectionPath[2]);
    const snap = await getDocs(colRef);
    const batch = writeBatch(db);
    let count = 0;
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (d?.fromUid === myUid || d?.toUid === myUid) {
        batch.delete(docSnap.ref);
        count += 1;
      }
    });
    if (count > 0) await batch.commit();
  } catch {
    // non-fatal cleanup
  }
}

export function writeDMCallSignal(
  dmId: string,
  fromUid: string,
  toUid: string,
  payload: Parameters<typeof writeMeshSignalDoc>[3]
): Promise<void> {
  return writeMeshSignalDoc(['dmThreads', dmId, 'callSignals'], fromUid, toUid, payload);
}

export function subscribeDMCallSignals(
  dmId: string,
  onSignals: (signals: VoiceMeshSignal[]) => void
): Unsubscribe {
  return subscribeMeshSignals(['dmThreads', dmId, 'callSignals'], onSignals);
}

export function cleanupDMCallSignals(dmId: string, myUid: string): Promise<void> {
  return cleanupMeshSignals(['dmThreads', dmId, 'callSignals'], myUid);
}

export function writeServerVoiceSignal(
  serverId: string,
  fromUid: string,
  toUid: string,
  payload: Parameters<typeof writeMeshSignalDoc>[3]
): Promise<void> {
  return writeMeshSignalDoc(['servers', serverId, 'voiceSignals'], fromUid, toUid, payload);
}

export function subscribeServerVoiceSignals(
  serverId: string,
  onSignals: (signals: VoiceMeshSignal[]) => void
): Unsubscribe {
  return subscribeMeshSignals(['servers', serverId, 'voiceSignals'], onSignals);
}

export function cleanupServerVoiceSignals(serverId: string, myUid: string): Promise<void> {
  return cleanupMeshSignals(['servers', serverId, 'voiceSignals'], myUid);
}



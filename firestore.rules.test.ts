/**
 * Security Rules Payload-First Verification Suite (Phase 0)
 * Documents and validates the "Dirty Dozen" adversarial payloads against Vortex invariants.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  callerUid: string;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Public Profile',
    targetPath: '/users/victim_uid',
    operation: 'create',
    callerUid: 'attacker_uid',
    payload: { id: 'victim_uid', username: 'victim' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) && incoming().id == request.auth.uid',
  },
  {
    id: 2,
    name: 'Shadow Update with Ghost Field',
    targetPath: '/users/attacker_uid',
    operation: 'update',
    callerUid: 'attacker_uid',
    payload: { displayName: 'Hacker', isAdmin: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'affectedKeys().hasOnly(...) + isValidPublicUserKeys()',
  },
  {
    id: 3,
    name: 'Self-Accepting Friend Request on Create',
    targetPath: '/friendships/fr_spoof',
    operation: 'create',
    callerUid: 'attacker_uid',
    payload: {
      id: 'fr_spoof',
      fromUserId: 'attacker_uid',
      toUserId: 'victim_uid',
      participantIds: ['attacker_uid', 'victim_uid'],
      status: 'accepted',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: "incoming().status in ['pending', 'blocked']",
  },
  {
    id: 4,
    name: 'Sender Accepting Own Pending Friend Request',
    targetPath: '/friendships/fr_1',
    operation: 'update',
    callerUid: 'attacker_uid',
    payload: { status: 'accepted' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'existing().toUserId == request.auth.uid',
  },
  {
    id: 5,
    name: 'Private PII Snooping Across Accounts',
    targetPath: '/users/victim_uid/private/info',
    operation: 'get',
    callerUid: 'attacker_uid',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId)',
  },
  {
    id: 6,
    name: 'Blanket List Scraping on Users Collection',
    targetPath: '/users',
    operation: 'list',
    callerUid: 'attacker_uid',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'allow list: if false on /users',
  },
  {
    id: 7,
    name: 'Banned User Re-Joining Server',
    targetPath: '/servers/srv_1/members/banned_uid',
    operation: 'create',
    callerUid: 'banned_uid',
    payload: { userId: 'banned_uid', serverId: 'srv_1', roleIds: ['role_member'] },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: '!exists(/servers/srv_1/bans/banned_uid)',
  },
  {
    id: 8,
    name: 'Message Author Impersonation',
    targetPath: '/servers/srv_1/messages/msg_1',
    operation: 'create',
    callerUid: 'attacker_uid',
    payload: { id: 'msg_1', authorId: 'victim_uid', content: 'spoofed' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().authorId == request.auth.uid',
  },
  {
    id: 9,
    name: 'Resource Poisoning with Oversized ID or Content',
    targetPath: '/servers/srv_1/messages/' + 'a'.repeat(200),
    operation: 'create',
    callerUid: 'attacker_uid',
    payload: { content: 'x'.repeat(10000) },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(messageId) && incoming().content.size() <= 4000',
  },
  {
    id: 10,
    name: 'Non-Member Channel Message Injection',
    targetPath: '/servers/private_srv/messages/msg_2',
    operation: 'create',
    callerUid: 'outsider_uid',
    payload: { id: 'msg_2', authorId: 'outsider_uid', content: 'hi' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isServerMember(serverId)',
  },
  {
    id: 11,
    name: 'Backdated Timestamp Forgery',
    targetPath: '/dmThreads/dm_1/messages/msg_3',
    operation: 'create',
    callerUid: 'attacker_uid',
    payload: { createdAt: 1000 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 12,
    name: 'Unauthorized Server Owner or Role Hijack',
    targetPath: '/servers/srv_1',
    operation: 'update',
    callerUid: 'regular_member_uid',
    payload: { ownerId: 'regular_member_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().ownerId == existing().ownerId && isServerOwner(serverId)',
  },
];

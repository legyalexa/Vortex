# Vortex Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. A public user profile (`/users/{userId}`) cannot contain PII (`email`, `privateNotes`, `serverNotifications`, or `settings`), and `id` must strictly equal `request.auth.uid`.
2. Private PII (`/users/{userId}/private/info`) is readable and writable exclusively by `request.auth.uid == userId`.
3. A username reservation (`/usernames/{username}`) can only be claimed by `request.auth.uid` and only if lowercase alphanumeric + underscore (2–32 chars).
4. A friendship (`/friendships/{friendshipId}`) can only be created by `fromUserId == request.auth.uid` with `status in ['pending', 'blocked']` (never pre-accepted), and only `toUserId` may transition `pending` -> `accepted`.
5. Server memberships (`/servers/{serverId}/members/{memberId}`) cannot be created by a user who is present in `/servers/{serverId}/bans/{userId}`, and require either a valid `/serverInvites/{inviteCode}` match or `isPublic == true` on `/servers/{serverId}` (or being the creator in the same atomic batch).
6. Server channel messages (`/servers/{serverId}/messages/{messageId}`) require active membership in `/servers/{serverId}/members/{request.auth.uid}` and `authorId == request.auth.uid` on create.
7. DM threads (`/dmThreads/{dmId}`) and DM messages (`/dmThreads/{dmId}/messages/{messageId}`) are readable and writable exclusively by users listed in `participantIds`.
8. Timestamps (`createdAt`, `updatedAt`, `joinedAt`) must strictly equal `request.time` on creation/update and remain immutable afterward (`createdAt`).

## 2. Dirty Dozen Adversarial Payloads
1. **Identity Spoofing (Profile)**: Creating `/users/victim_uid` while signed in as `attacker_uid` -> `PERMISSION_DENIED`.
2. **Ghost Field / Shadow Update (Profile)**: Updating `/users/attacker_uid` with `{ isAdmin: true, displayName: 'x' }` -> `PERMISSION_DENIED` (`hasOnly` blocks unknown fields).
3. **Self-Accepting Friend Request**: Creating `/friendships/fr_1` with `{ fromUserId: 'attacker', toUserId: 'victim', status: 'accepted' }` -> `PERMISSION_DENIED` (only `pending` or `blocked` allowed on create).
4. **Sender Accepting Own Request**: Updating `/friendships/fr_1` (`status: 'pending'`) as `fromUserId` to `status: 'accepted'` -> `PERMISSION_DENIED`.
5. **PII Snooping**: Calling `get(/users/victim_uid/private/info)` as `attacker_uid` -> `PERMISSION_DENIED`.
6. **Unauthorized List Scraping**: Calling `list(/users)` or `list(/friendships)` without `participantIds` filter -> `PERMISSION_DENIED`.
7. **Banned User Re-Joining**: Creating `/servers/srv_1/members/banned_uid` when `/servers/srv_1/bans/banned_uid` exists -> `PERMISSION_DENIED`.
8. **Impersonating Message Author**: Creating `/servers/srv_1/messages/m_1` with `{ authorId: 'victim_uid' }` while authenticated as `attacker_uid` -> `PERMISSION_DENIED`.
9. **Resource Poisoning (Oversized ID / Content)**: Creating a document with a 500-char ID or 10KB message `content` -> `PERMISSION_DENIED` (`isValidId` + `.size()` limits).
10. **Non-Member Message Injection**: Creating `/servers/srv_1/messages/m_1` without an existing `/servers/srv_1/members/attacker_uid` document -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Creating a message or friendship with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
12. **Role / Server Owner Hijack**: Updating `/servers/srv_1` as a regular member to change `ownerId` or `roles` -> `PERMISSION_DENIED`.

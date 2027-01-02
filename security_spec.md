# AniVerse Firestore Security Spec

## Invariants
1. **Default-Deny Catch-All**: Any path not explicitly matched is denied for all reads and writes.
2. **Identity Isolation (PII)**: `/users/{userId}` and every subcollection under it (`library`, `history`, `downloads`, `ratings`, `notificationReads`) are readable and writable only by `request.auth.uid == userId`. Administrators may read/list `/users` and toggle `isSuspended` only.
3. **Privilege Escalation Prevention**: Users cannot write `/admins/{uid}`, cannot set `isSuspended: true` or elevate roles, and cannot modify `uid`, `email`, or `createdAt` after creation.
4. **Verified Admin Bootstrap**: `isAdmin()` grants access only if `request.auth.token.email == 'vipin3031988@gmail.com' && request.auth.token.email_verified == true` OR `exists(/databases/$(database)/documents/admins/$(request.auth.uid))`.
5. **Public Read / Admin Write Catalog**: `/catalog`, `/catalog/{animeKey}/episodes`, `/announcements`, and `/providers` are publicly readable (bounded lists) and writable only by `isAdmin()`.
6. **Strict Schema & Size Bounds**: Every write validates required fields (`hasAll`), disallowed extra keys (`hasOnly`), string lengths, numeric ranges, enum literals, `http(s)` URL prefixes for image/stream URLs, and server-side timestamps (`request.time`).
7. **Path Variable Hardening**: Every wildcard ID passes `isValidId()` (`^[a-zA-Z0-9_-]{1,128}$`).

## Dirty Dozen Test Matrix (Rejected Payloads)
1. Unauthenticated read of `/users/alice` -> DENY
2. Signed-in `bob` reading `/users/alice/library/al_21` -> DENY
3. Signed-in `bob` creating `/users/alice/history/ep_1` -> DENY
4. Signed-in `alice` creating `/users/alice` with `isSuspended: true` -> DENY
5. Signed-in `alice` updating `/users/alice` changing `email` or `uid` -> DENY
6. Signed-in `alice` adding unexpected field `role: 'admin'` to `/users/alice` -> DENY
7. Non-admin `alice` writing `/admins/alice` -> DENY
8. Non-admin `alice` creating `/announcements/spam` -> DENY
9. Non-admin `alice` updating `/providers/anaya` -> DENY
10. Non-admin `alice` writing `/catalog/custom_hack` -> DENY
11. Unverified email matching admin address attempting admin write -> DENY (`email_verified == true` required)
12. Signed-in `alice` saving `javascript:alert(1)` in `posterUrl` or rating `score: 99` -> DENY

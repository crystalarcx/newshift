# Security Specification — 加班單小幫手 (Chi Mei Overtime Helper)

## 1. Data Access & Role Invariants

- **Default Deny**: Every unmatched path in Firestore MUST be denied (`allow read, write: if false;`).
- **Collection `/schedules/{scheduleId}`**:
  - **Public Single-Doc Read (`get`)**: General hospital staff do not log in (`一般使用者無須登入`) and need to fetch `schedules/global_schedule` automatically on app load. Any other document ID in `/schedules` is readable only by verified admins.
  - **List Disabled**: `allow list: if false;` to prevent collection enumeration.
  - **Admin-Only Writes (`create`, `update`, `delete`)**: Only verified administrators (`request.auth != null && request.auth.token.email_verified == true` and either the bootstrapped owner email `crystalarcx@gmail.com` or an active `/admins/{uid}` record) may create, update, or delete schedule documents.
  - **Strict Schema & Bounds**:
    - Exact fields required: `['csvData', 'lastUpdated', 'updatedBy']` (`hasAll` + `hasOnly`).
    - `csvData`: non-empty JSON string (`size() >= 2 && size() <= 900000`).
    - `lastUpdated`: server timestamp (`request.resource.data.lastUpdated == request.time`).
    - `updatedBy`: string equal to `request.auth.uid` (`size() >= 1 && size() <= 128`).
- **Collection `/admins/{adminId}`**:
  - **Read (`get`)**: Signed-in users may read only their own admin record (`request.auth.uid == adminId`) or verified admins may read any admin record.
  - **List Disabled**: `allow list: if false;` to prevent enumerating administrator emails/UIDs.
  - **Writes (`create`, `update`, `delete`)**: Exclusively verified admins (`isAdmin()`). No user can self-escalate by writing their own `/admins/{uid}` doc.
  - **Immutability**: `createdAt` must equal `request.time` on create and remain immutable (`incoming().createdAt == existing().createdAt`) on update; `updatedAt` must equal `request.time`.

## 2. Adversarial "Dirty Dozen" Payloads (Must All Be DENIED)

1. Unauthenticated `create`/`update`/`delete` on `/schedules/global_schedule`.
2. Unauthenticated `list` on `/schedules` or `/admins`.
3. Non-admin authenticated user attempting `setDoc` on `/schedules/global_schedule`.
4. Authenticated user with `email_verified: false` attempting admin write.
5. Non-admin authenticated user attempting self-privilege escalation via `create` on `/admins/{ownUid}`.
6. Admin attempting to write `/schedules/global_schedule` with extra injected field (`{ ..., isAdmin: true }`).
7. Admin attempting to write `/schedules/global_schedule` with oversized `csvData` (`> 900000` chars).
8. Admin attempting to forge `updatedBy` to another UID (`updatedBy != request.auth.uid`).
9. Admin attempting to forge `lastUpdated` using a client timestamp (`lastUpdated != request.time`) or string.
10. Admin attempting to mutate `createdAt` when updating `/admins/{adminId}`.
11. Unauthenticated user attempting `get` on an arbitrary `/schedules/other_secret_doc`.
12. Any read or write to an undeclared collection such as `/test/connection` or `/users/abc`.

# Admin panel: what the backend needs to provide

For the FastAPI and Supabase backend team. Written from the code of the admin panel (`admin-web`), so it describes exactly what the screens send and expect. Every endpoint under `/admin` here is a **proposal**: backend spec v4.0 only defines the `/admin/*` prefix and the response envelope. Please confirm or change anything that does not fit, and tell the frontend team what changed.

The demo mode of the panel (`VITE_USE_MOCK=true`) implements every rule below in `src/lib/mock-*.ts`. Those files and the tests in `src/lib/mock-api.test.ts` are a runnable example of the behaviour. Money is whole rupees. Times are ISO 8601 UTC. The panel shows IST.

## 1. Conventions

**Envelope.** Success: `{ "success": true, "data": …, "message": "…", "timestamp": "…" }`. Error: `{ "success": false, "error": { "code": "…", "message": "…", "details": { "field": "text" } }, "timestamp": "…" }`. The panel shows `error.message` to the person, so write it in plain language.

**Lists.** Query: `page` (from 1), `page_size` (default 25, most 100), `sort` (`field` or `-field`), `q`, and the filters named per endpoint. Response `data`: `{ items, page, page_size, total }`, sometimes with one extra key (for example `summary`). Sorting and paging are done by the server.

**Headers the panel sends.**

| Header | When | Meaning |
|---|---|---|
| `X-CSRF-Token` | every write | The value of `csrf_token` returned with the profile (section 2). |
| `Idempotency-Key` | endpoints in 5.2 | A UUID per dialog. The same key must return the first result and never do the work twice. |
| `If-Match` | endpoints in 5.3 | The `version` number the person saw. A different current version returns `409 CONFLICT`. |

**Status codes and what the panel does.**

| Status | Panel behaviour |
|---|---|
| 401 | Calls `POST /auth/refresh` once, retries once, then goes to Login and keeps the page to return to. |
| 403 | Shows "Access denied" and reloads permissions. |
| 404 | Shows "Not found". Also use it for another tenant's records, so a Tenant Moderator cannot tell they exist. |
| 409 | Shows `error.message` (for example "Already handled by another reviewer"), then refetches. |
| 422 | Shows `error.details` next to the fields. Use the field names in the tables below. Reason and code errors use `details.reason` and `details.totp`. |
| 429 | Disables the action until `Retry-After` (seconds). |
| 5xx | Shows a retry button and the `X-Request-ID` header. Writes are never retried automatically. |

**Reasons and fresh codes.** A body field `reason` (at least 5 characters) is required on every destructive action. A body field `totp` (6 digits) is a fresh authenticator code, required where section 5.1 says so. A wrong code is `422` with `details.totp`.

**Member text** (names, bios, messages, statements) is shown as plain text, never as HTML. Store and return it as typed.

## 2. Sign-in, sessions and security

- Cookies are `Secure; HttpOnly; SameSite=Strict`. The panel never stores a token. No self-registration, no social login.
- **Login is two steps.** `POST /auth/login` with email and password returns `mfa_token`. `POST /auth/mfa/verify` with `mfa_token` and the 6-digit code sets the cookies and returns the **profile**: `{ id, name, email, role, tenant: {id,name}|null, permissions: [...], csrf_token }`. `GET /me` returns the same profile. The panel keeps `csrf_token` in memory only and sends it as `X-CSRF-Token` on writes. `POST /auth/refresh` may return a new `csrf_token`.
- **Errors are generic**: wrong email, password or code all return `401 INVALID_CREDENTIALS`. Limit: 5 attempts a minute and a 15-minute lock after 5 failures (`429` with `Retry-After`).
- **Idle timeout** 15 minutes (the panel warns at 13), **maximum session** 8 hours. The panel signs out on its own at these times. The server must enforce both.
- **Disabling a staff account ends all its sessions at once.** The next request returns 401.
- **Role source** is a server table or Supabase `app_metadata`, never `user_metadata`.
- **Invite flow.** SuperAdmin invites by email: single-use link, 24 hours. The panel opens `/invite/{token}`: `GET /auth/invite/{token}`, then `POST /auth/invite/accept` (password of at least 12 characters, returns `enrolment_token`, `secret`, `otpauth_uri`), then `POST /auth/mfa/enrol` with a code (activates the account, returns 8 `recovery_codes` shown once).
- **Password reset never removes the authenticator.** Only another SuperAdmin can reset it (`POST /staff/{id}/reset-2fa`). Keep at least two SuperAdmins.
- Also needed (not an endpoint): IP allowlist for admin routes, a separate admin CSP that allows the API and Storage domains (`img-src` must allow `data:` for the demo files only), `X-XSS-Protection: 0`, and CORS limited to the admin origin with credentials.

## 3. Roles and permissions

The server decides everything. The `permissions` list in the profile only hides buttons. Names must match exactly.

| Permission | SuperAdmin | Moderator | Tenant Moderator |
|---|---|---|---|
| `analytics.read` | Yes | Yes | Yes (own tenant) |
| `users.read` | Yes | Yes | Yes (own tenant) |
| `users.edit` | Yes | No | No |
| `users.reveal` | Yes | No | No |
| `users.suspend` | Yes | Yes | Yes (own tenant) |
| `users.ban` | Yes | No | No |
| `users.ban.recommend` | No | Yes | No |
| `verification.review` | Yes | Yes | Yes (own tenant) |
| `reports.handle` | Yes | Yes | Yes (own tenant) |
| `moderation.handle` | Yes | Yes | Yes (own tenant) |
| `enforcement.manage` | Yes | Yes | Yes (own tenant) |
| `grievances.manage` | Yes | Yes | No |
| `privacy.manage` | Yes | No | No |
| `guardians.manage` | Yes | Yes | No |
| `billing.plans` | Yes | No | No |
| `payments.read` | Yes | No | No |
| `payments.refund` | Yes | No | No |
| `announcements.manage` | Yes | No | No |
| `masterdata.manage` | Yes | No | No |
| `tenants.manage` | Yes | No | No |
| `staff.manage` | Yes | No | No |
| `audit.read` | Yes | Yes (own actions) | Yes (own tenant) |
| `audit.export` | Yes | No | No |
| `settings.manage` | Yes | No | No |
| `account.manage` | Yes | Yes | Yes |

This is derived from the capability table in the documentation. Its Yes/No marks were unreadable in the copy used, so please check it against the original.

**Scoping.** A Tenant Moderator sees only members, verifications, reports, moderation items, sanctions, appeals and audit entries of their own tenant. Moderators see everyone. Member contact details are always masked by the server (`phone_masked`, `email_masked`); only `POST /users/{id}/reveal` returns them.

## 4. Endpoints

"Who" is SA (SuperAdmin), M (Moderator), TM (Tenant Moderator, own tenant only). All paths start with `/admin`.

### 4.1 Auth and profile

| Endpoint | Who | Body or query | Returns and rules |
|---|---|---|---|
| `POST /auth/login` | public | `email`, `password` | `{ mfa_required: true, mfa_token }`. 401 generic, 429 limit. |
| `POST /auth/mfa/verify` | public | `mfa_token`, `code` | The profile with `csrf_token`. Sets cookies. |
| `GET /me` | staff | none | The profile. 401 when signed out. |
| `POST /auth/refresh` | staff | none | Rotates the cookies. May return `{ csrf_token }`. |
| `POST /auth/logout` | staff | none | Ends the session. |
| `GET /auth/invite/{token}` | public | none | `{ name, email, role, tenant }`. 404 if invalid, used or expired. |
| `POST /auth/invite/accept` | public | `token`, `password` (12+) | `{ enrolment_token, secret, otpauth_uri }`. Token becomes single-use. 422 `password`. |
| `POST /auth/mfa/enrol` | public | `enrolment_token`, `code` | `{ recovery_codes: [8] }`. Activates the account. 422 `code`, 404 if the setup ended. |
| `POST /auth/password/forgot` | public | `email` | `{}` and the **same answer for unknown emails**. Sends a single-use link. |
| `POST /auth/password/reset` | public | `token`, `password` (12+) | `{}`. 404 invalid. Does not touch the authenticator. |

### 4.2 Dashboard

| Endpoint | Who | Query | Returns |
|---|---|---|---|
| `GET /analytics/summary` | SA, M, TM | `range` = 7, 30 or 90 | `{ signups, active_users, pending_verifications, open_reports, sla_breaches, matches, revenue? }`. Scoped to role and tenant. `revenue` only for SA. `sla_breaches` = overdue reports plus overdue grievances (grievances only for SA and M). |
| `GET /analytics/trends` | SA, M, TM | `range` | `{ items: [{ date, signups, matches }] }`, scoped the same way. |

### 4.3 Users

| Endpoint | Who | Body or query | Returns and rules |
|---|---|---|---|
| `GET /users` | SA, M, TM | `q` (name or ID), `status` (active, suspended, banned), `plan` (free, premium), `verification` (unverified, pending, verified, rejected), `sort` (name, id, status, plan, verification, completion, last_active, joined; default `-joined`) | Items: `{ id, name, status, plan, verification, completion, last_active, joined, phone_masked, email_masked, tenant }`. Deleted members are excluded. |
| `GET /users/{id}` | SA, M, TM | none | List fields plus `age, gender, city, suspended_until, warnings, contact{phone,email masked}`, `profile`, `family`, `horoscope`, `preferences` (each `{label: value}`), `photos[{id,label,moderation: pending/approved/rejected}]`, `bio{text,moderation}`, `documents[{id,kind,status,uploaded_at}]`, `reports[{id,category,severity,status,created_at}]`, `payments[]` (**SA only**, same ids as `/payments`), `history[{id,at,actor,action,reason}]` (every audit entry whose target is this member, newest first). |
| `GET /users/{id}/media/{mediaId}/url` | SA, M, TM | none | `{ url, expires_at }`. A signed URL valid for about 5 minutes, fetched only when someone opens the file. Never return a permanent URL. |
| `POST /users/{id}/reveal` | SA | `reason` | `{ phone, email }`. Audit `user.reveal`. |
| `POST /users/{id}/actions` | see below | `type`, `reason`, `days?`, `totp?` | The updated member. `Idempotency-Key` sent. |
| `POST /exports` with `kind: "users"` | SA | `filters{status,plan,verification}`, `reason`, `totp` | `{ download_url, expires_at, rows }`. See 5.6. |

Action types: `verify` (SA, M, TM) · `warn` (SA, M, TM) · `suspend` (needs `days`; longest total: SA 90, M 30, TM 7 → 422 `days`; 409 `ALREADY_BANNED`) · `ban` (SA only; needs `totp`) · `recommend_ban` (M only; logs a recommendation, changes nothing) · `force_logout` (SA) · `delete` (SA; needs `totp`; payment records are kept 7 years). Anything else for the role is 403. Suspend and ban create a **sanction** (4.7); a newer sanction replaces the member's older active one.

### 4.4 Verification queue

A request holds one ID document for a member whose verification is `pending`.

| Endpoint | Who | Body or query | Returns and rules |
|---|---|---|---|
| `GET /verifications` | SA, M, TM | `view` (`unclaimed`, `mine`), `sort` (default `submitted_at`, oldest first) | Open requests: `{ id, status, submitted_at, document_kind, claimed_by{id,name}|null, claim_expires_at, mine, user{id,name,age,gender,city,plan,tenant} }`. Polled every 30 s. |
| `POST /verifications/claim-next` | SA, M, TM | none | Claims the oldest unclaimed request (or one already yours). 404 "Nothing is waiting". |
| `GET /verifications/{id}` | SA, M, TM | none | The item plus `profile{label:value}`, `photos[]`, `document{id,kind}`. The file itself comes from the media URL endpoint. |
| `POST /verifications/{id}/claim` | SA, M, TM | none | Locks it for 15 minutes. 409 `ALREADY_CLAIMED` ("Already being reviewed by X") or `ALREADY_HANDLED`. Claiming your own claim extends it. |
| `POST /verifications/{id}/release` | SA, M, TM | none | Frees your claim. |
| `POST /verifications/{id}/decision` | SA, M, TM | `decision` (`approve`, `reject`, `reupload`), `reason` (optional for approve, 5+ otherwise), `reason_code?` | Only the holder of an active claim on an open request, else 409 `ALREADY_HANDLED` ("Already handled by another reviewer"). Sets the member to verified, rejected or unverified. |

### 4.5 Reports

| Endpoint | Who | Body or query | Returns and rules |
|---|---|---|---|
| `GET /reports` | SA, M, TM | `view` (`unassigned`, `mine`, `escalated`, `resolved`; default all open), `category`, `severity`, `q`, `sort` (default `due_at`, nearest first) | Items: `{ id, category, severity, status (open/escalated/resolved), resolution (dismissed/warned/suspended), created_at, resolved_at, due_at, sla_hours, assignee, mine, reported{id,name}, reporter{id,name} }`. |
| `GET /reports/{id}` | SA, M, TM | none | The item plus `note` (what the reporter said), `reported{…status, warnings, verification, prior_reports, tenant}`, `messages[]`, `photo{user_id,media_id}|null`. **`messages` holds only the reported message(s) plus 2 lines before and 1 after**, each `{ id, at, sender, sender_name, text, flagged, photo }`. Never return the whole chat. |
| `POST /reports/{id}/actions` | SA, M, TM | `type` (`assign`, `dismiss`, `warn`, `suspend`, `escalate`), `reason` (all but assign), `days` (suspend) | `Idempotency-Key` sent. Resolved → 409 `ALREADY_HANDLED`. Assigned to someone else and you are not SA → 409 `ALREADY_ASSIGNED`. Suspend caps as in 4.3. `escalate` is refused for SA (403), sets `escalated` and clears the assignee. Warn and suspend also write a user history entry. |

**Time limits** (from the compliance table; confirm with a lawyer): Nudity, Impersonation, Morphed image → 2 h; Government or court order → 3 h; Harassment, Inappropriate photo, Fake profile, Spam, Asking for money → 36 h. `due_at = created_at + sla_hours`. Severity: High for the first four, Medium for Harassment, Inappropriate photo and Asking for money, Low for Fake profile and Spam.

### 4.6 Content moderation

| Endpoint | Who | Body or query | Returns and rules |
|---|---|---|---|
| `GET /moderation/items` | SA, M, TM | `type` (`photo`, `bio`, `fake_flag`), `sort` (default `submitted_at`) | Items: `{ id, type, submitted_at, user{…}, photo{media_id,label}?, bio{text}?, signals[]? }`. Pending only. The panel asks for 12 per page. |
| `POST /moderation/decisions` | SA, M, TM | `ids` (1 to 50), `decision` (`approve`, `reject`), `reason?`, `reason_code?` | `{ results: [{ id, ok, error? }] }`. **Reject takes exactly one id and a reason** (422 otherwise). Approving many is allowed, but `fake_flag` items only individually (per-item error). A single failing id returns 409. Effects: photo or bio becomes approved or rejected; rejecting a fake flag makes the member `unverified`. |

### 4.7 Suspensions and appeals

| Endpoint | Who | Body or query | Returns and rules |
|---|---|---|---|
| `GET /sanctions` | SA, M, TM | `view` (`ended`), `type` (`suspension`, `ban`), `sort` (default `expires_at`, permanent bans last) | Items: `{ id, user, type, reason, issued_by{id,name}, issued_by_me, started_at, expires_at|null, status (active/lifted/expired), ended_at, end_note, appeal{id,status}|null }`. Suspensions end by themselves at `expires_at`. |
| `GET /appeals` | SA, M, TM | `status` (`decided`), `sort` | Items: `{ id, status, message, submitted_at, decided_by, decided_at, decision_reason, user, sanction{id,type,reason,issued_by,issued_by_me,expires_at}, can_decide, blocked_reason }`. |
| `POST /sanctions/{id}/lift` | SA, M, TM | `reason` | Restores the member. Closes a waiting appeal as overturned. Banned → SA only (403). Already ended → 409. |
| `POST /sanctions/{id}/extend` | SA, M, TM | `days`, `reason` | Total length counted from the start must stay within the role cap (SA 90, M 30, TM 7) → 422 `days`. A ban cannot be extended (422). |
| `POST /appeals/{id}/decision` | SA, M, TM | `decision` (`uphold`, `overturn`), `reason` | **Whoever issued the action cannot decide** → 403 `SAME_REVIEWER`. Appeals against a ban need SA. Overturn lifts the action. Already decided → 409. |

`Idempotency-Key` is sent on lift, extend and decision.

### 4.8 Grievances (SA and M only)

| Endpoint | Body or query | Returns and rules |
|---|---|---|
| `GET /grievances` | `view` (`overdue`, `unacknowledged`, `unassigned`, `mine`, `resolved`), `category`, `q`, `sort` (default `next_due_at`) | Items: `{ id, category, category_label, subject, received_at, channel, status (received/acknowledged/resolved), assignee, mine, complainant{name,contact_masked}, ack_hours, ack_due_at, acknowledged_at, resolve_hours, resolve_rule, resolve_due_at, resolved_at, next_due_at, next_due_kind (acknowledge/resolve) }`. |
| `GET /grievances/assignees` | none | `{ items: [{ id, name, role }] }`: active SA and M. |
| `GET /grievances/{id}` | none | The item plus `description`, `related_user`, `order_required`, `order{authority,reference,order_date,summary,recorded_by,recorded_at}`, `resolution{outcome,message}`, `timeline[]`. |
| `PATCH /grievances/{id}` | `action` + fields | `acknowledge`: **anyone** may do it. `assign`: `assignee_id` (default you), `reason?`. `record_order`: `authority`, `reference`, `order_date` (not in the future), `reason` (summary); only for court or government orders. `resolve`: `outcome` (`content_removed`, `no_action`, `information_provided`), `reason` (message to the complainant); a court or government order needs a recorded order first (422 `order`); resolving also counts as the acknowledgement. Resolved → 409 `ALREADY_HANDLED`. Assigned to another and you are not SA → 409 `ALREADY_ASSIGNED` (except acknowledge). |

**Clocks.** Acknowledge within 24 h of receipt for every grievance. Then resolve within: Nudity, impersonation or morphed image 2 h; Court or government order 3 h; Content removal request 36 h; General grievance 7 days. `next_due_at` is the acknowledge deadline until acknowledged and sooner than the resolve deadline, otherwise the resolve deadline, and null once resolved. Categories are `nudity_impersonation`, `legal_order`, `content_removal`, `general`.

### 4.9 Privacy requests (SA only)

| Endpoint | Body or query | Returns and rules |
|---|---|---|
| `GET /privacyrequests` | `view` (`needs_identity`, `ready`, `overdue`, `closed`), `type`, `q`, `sort` (default `due_at`) | Items: `{ id, type (access/correction/deletion/export/consent_withdrawal), type_label, received_at, channel, status (received/identity_verified/fulfilled/rejected), member{id,name}, due_at, deadline_days, resolved_at, identity{verified_by,method,at}|null }`. **Only deletions have a deadline: 30 days from receipt.** Deadline-bound requests sort first, the rest oldest first. |
| `GET /privacyrequests/{id}` | none | The item plus `details` (`field,current,requested` for corrections; `purpose` for consent), `outcome`, `member{id,name,status,plan,verification}`, `retention{payment_records,keep_years:7,keep_until}|null` (deletions), `timeline[]`. |
| `PATCH /privacyrequests/{id}` | `action` + fields | `verify_identity`: `method` (`registered_phone`, `registered_email`, `id_document`), `reason?`; 409 if already verified. `fulfil`: needs identity verified first (422 `identity`), `reason`; **`totp` for deletion, access and export**; deletion removes personal data and **keeps payment records for 7 years**; access and export return `{ download_url, expires_at }` (10 minutes); correction applies `details.requested`. `reject`: `reason` shown to the member. Closed → 409. |

### 4.10 Parent links (SA and M only)

| Endpoint | Body or query | Returns and rules |
|---|---|---|
| `GET /guardian-links` | `view` (`waiting`, `attention`), `status`, `consent`, `q`, `sort` (default `requested_at`) | Items: `{ id, status (requested/approved/revoked/rejected), requested_at, decided_at, decided_by, parent{name,relation,phone_masked,email_masked,verification}, child{id,name,age}, consent{status (pending/given/declined/withdrawn), at, fields[]}, shared_fields[], needs_attention }`. `needs_attention` = approved but the member withdrew consent. |
| `GET /guardian-links/{id}` | none | The item plus `note`, `available_fields[]`, `timeline[]`. |
| `PATCH /guardian-links/{id}` | `action` + fields | `approve`: only when the **adult member's consent is `given`** (422 `consent`) **and the parent is verified** (422 `parent`); `fields[]` must be a non-empty subset of what the member agreed to (422 `fields`: an admin may narrow access, never widen it). `reject`: `reason`. `revoke`: `reason`; the parent loses access at once. Others → 409. |

When a member withdraws consent in the mobile app, the backend should flag `needs_attention` (or revoke by itself).

### 4.11 Plans, subscriptions and payments (SA only)

| Endpoint | Body or query | Returns and rules |
|---|---|---|
| `GET /plans` | `status` (`active`, `retired`), `sort` (default `price_inr`) | `{ id, name, description, price_inr, duration_months, limits{interests_per_day, contact_views_per_month, boosts_per_month}, status, version, created_at, active_subscribers }`. |
| `POST /plans` | `name, description, price_inr, duration_months, limits`, `reason?` | Name 2–40, unique ignoring case; price whole ₹1 to ₹1,00,000; months 1, 3, 6 or 12; interests 1–200, contact views 0–500, boosts 0–20. `Idempotency-Key`. |
| `PATCH /plans/{id}` | edit fields, or `action: "retire" / "reactivate"`, `reason` | `If-Match`. A **price change needs a reason and never changes running subscriptions** (members keep the price they paid). Retired plans cannot be edited (409 `RETIRED`) or granted. Retiring keeps current members. |
| `GET /subscriptions` | `status` (default active; `ended`), `plan`, `source` (`purchase`, `grant`), `sort` | `{ id, user{id,name}, plan{id,name}, source, granted_by, price_paid_inr, started_at, ends_at }`. |
| `POST /subscriptions` | `user_id, plan_id, reason` | Grants a plan for free (`Idempotency-Key`). 422 unknown or banned member, retired plan; 409 `ALREADY_SUBSCRIBED`. Makes the member premium. |
| `GET /payments` | `q`, `status` (`paid`, `pending`, `failed`, `refunded` which includes partly refunded), `view` (`waiting`), `plan`, `from`, `to` (dates), `sort` (default `-created_at`) | Items: `{ id (Razorpay payment id), order_id, user, plan, amount_inr, refunded_inr, status (paid/pending/failed/refunded/partially_refunded), refund_pending, method, created_at, webhook_verified_at, waiting_too_long, invoice_no, failure_reason }`. Extra key `summary{collected_inr, refunded_inr, waiting}` over all rows matching the filters. |
| `GET /payments/{id}` | none | The item plus `captured_at`, `refunds[{id,amount_inr,status (pending/processed),created_at,processed_at,reason,by}]`, `invoice{number,issued_at,billed_to,description,amount_inr}|null`, `refundable_inr`. |
| `POST /payments/{id}/refund` | `amount?` (default everything left), `reason`, **`totp`** | `Idempotency-Key`. Only paid payments (409 `NOT_REFUNDABLE`). Amount 1 to what is left, counting pending refunds (422 `amount`). Returns `{ refund_id, status: "pending", amount_inr }`. A refund does **not** cancel the plan. |
| `POST /payments/reconcile` | `reason?` | Asks Razorpay about every payment with no confirmation for over an hour and fixes the difference. Returns `{ checked, matched, fixed: [{ id, from, to }] }`. A payment fixed to paid also issues its invoice and gives the member the plan. Safe to repeat. |

**Status only ever comes from verified Razorpay webhooks** (`payment.captured`, `payment.failed`, `refund.processed`). The panel has no way to mark a payment paid. A refund stays `pending` (`refund_pending: true`) until its webhook arrives. Verify the webhook signature and store each event once.

### 4.12 Announcements (SA only)

| Endpoint | Body or query | Returns and rules |
|---|---|---|
| `GET /announcements/options` | none | `{ cities: [...] }` for the audience picker. |
| `POST /announcements/preview` | `audience`, `channels` | `{ audience_total, push{recipients,skipped}, email{recipients,skipped} }`. Counts **active** members only, then removes members who turned that channel off (`skipped`). |
| `GET /announcements` | `status` (`draft`, `scheduled`, `sent`, `cancelled`), `sort` (default `-created_at`) | `{ id, title, body, channels[], audience{plan,verification,city}, status, scheduled_at, sent_at, created_at, updated_at, created_by, version, stats }`. `stats` only when sent. |
| `POST /announcements` | `title, body, channels, audience` | Creates a draft (`Idempotency-Key`). Title 3–60; body at least 10, **push at most 178 characters**, otherwise 1,000; channels `push` and/or `email`; plan `all/free/premium`, verification `any/verified/unverified`, city from the options list. |
| `GET /announcements/{id}` | none | The item plus `estimate` (same shape as preview, for today) and `timeline[]`. A scheduled one whose time has passed shows as `sent`. |
| `PATCH /announcements/{id}` | same fields as create | Drafts only (409 `NOT_A_DRAFT`). `If-Match`. |
| `POST /announcements/{id}/schedule` | `send_at`, `reason?` | Drafts only. **At least 10 minutes from now and at most 90 days** (422 `send_at`), and someone must be reachable (422 `audience`). `Idempotency-Key`. **There is no send-now.** |
| `POST /announcements/{id}/cancel` | `reason` | Scheduled only (409 otherwise, including already sent). |
| `POST /announcements/{id}/duplicate` | none | New draft titled "… (copy)". |

When it goes out, **only active members are included, members who turned off the channel are skipped**, and `stats` records per channel `recipients, skipped, delivered, failed`. Banned, suspended and deleted accounts never receive announcements.

### 4.13 Master data (SA only)

Lists: `religion`, `caste` (parent: a religion), `location` (states have no parent; cities have a state), `education`, `occupation`.

| Endpoint | Body or query | Returns and rules |
|---|---|---|
| `GET /master-data/summary` | none | `{ religion: {values, active}, … }`. |
| `GET /master-data` | `type`, `status`, `parent` (an id, or `none` for states), `q`, `sort` (default `name`) | `{ id, type, name, parent{id,name}|null, status (active/disabled), in_use, version, updated_at, has_children }`. `in_use` = members using it. |
| `POST /master-data` | `type, name, parent_id?` | `Idempotency-Key`. Name 2–60, letters, numbers and simple punctuation; unique ignoring case under the same parent; a caste needs a religion; a city needs a state; the parent must be active. |
| `PATCH /master-data/{id}` | `action` (`edit` default, `disable`, `enable`), `name?`, `reason` | `If-Match`. Rename keeps members on the value. **Disable** needs a reason and no active children (409 `HAS_ACTIVE_CHILDREN`); members who already use it keep it. **Enable** needs an active parent (409 `PARENT_DISABLED`). |
| `POST /master-data/{id}/merge` | `into_id`, `reason` | `If-Match`. Same list and same parent, target active (422 `into_id`); no children (409 `HAS_CHILDREN`). Members move to the kept value, the old value is removed. |
| `DELETE /master-data/{id}` | `reason` | `If-Match`. **A value in use can never be deleted** (409 `IN_USE`, message names the count). No children. |

### 4.14 Settings (SA only)

| Endpoint | Body | Returns and rules |
|---|---|---|
| `GET /settings` | none | `{ flags{version, items[{key,label,description,critical,enabled}]}, weights{version, items[{key,label,hint,min,max,unit,value}], total}, interest{version, items[…]}, uploads{version, items[…], photo_types{options,value}} }`. The server owns labels and ranges. |
| `PATCH /settings/flags` | `changes{key: boolean}`, `reason`, `totp?` | `If-Match`. Reason always. **`totp` when a critical flag changes** (`premium_purchases`, `maintenance_mode`). 422 for unknown keys or no change. |
| `PATCH /settings/weights` | `values{key: int}`, `reason` | **The weights must add up to exactly 100** (422 `total`); each 0–100. |
| `PATCH /settings/interest` | `values{…}`, `reason` | Ranges as returned by `GET`. |
| `PATCH /settings/uploads` | `values{…}`, `photo_types[]`, `reason` | At least one of JPEG, PNG, WebP. |
| `GET /settings/history` | `section`, `sort` (default `-at`) | `{ id, at, actor, section, reason, changes[{key,label,from,to}] }`. `from` and `to` are already formatted text. |

Each section has its own `version`. The `tenants` flag also controls whether the Tenants menu appears.

### 4.15 Tenants (SA only; hidden until Phase 3)

| Endpoint | Body or query | Returns and rules |
|---|---|---|
| `GET /tenants` | `status`, `q`, `sort` | `{ id, name, status, branding{display_name,primary_color,tagline}, user_count, moderators[{id,name,email,status}], version, created_at, suspended_reason }`. Also used by the staff screens with `status=active`. |
| `POST /tenants` | `name, display_name, primary_color, tagline` | `Idempotency-Key`. Name 2–60, unique ignoring case; colour `#RRGGBB` **with at least 4.5:1 contrast against white** (WCAG AA for white text) → 422 `primary_color`. |
| `PATCH /tenants/{id}` | `action` (`edit` default, `suspend`, `reactivate`), fields, `reason` | `If-Match`. Suspend needs a reason. |
| `POST /tenants/{id}/moderators` | `staff_id, reason, totp` | A role change. The staff member must be active and not a SuperAdmin. If they are already a Tenant Moderator elsewhere they **move**. Suspended tenant → 409. There is deliberately no "remove": to end someone's access, disable the account. |

### 4.16 Staff (SA only)

| Endpoint | Body or query | Returns and rules |
|---|---|---|
| `GET /staff` | `q`, `role`, `status` (`active`, `invited`, `disabled`), `sort` | `{ id, name, email, role, tenant, status, last_login, two_fa, version }`. |
| `POST /staff/invite` | `name, email, role, tenant_id` | `{ id, invite_expires_at }`. A Tenant Moderator needs an active tenant (422 `tenant_id`); duplicate email 422 `email`. |
| `PATCH /staff/{id}` | `role, tenant_id, reason, totp` | Change role. `If-Match`. Not yourself (422 `SELF_CHANGE`); the last active SuperAdmin cannot be demoted (409 `LAST_SUPERADMIN`). |
| `POST /staff/{id}/disable` | `reason` | Ends all that person's sessions at once. Not yourself; not the last SuperAdmin. `If-Match`. |
| `POST /staff/{id}/enable` | `reason` | `If-Match`. |
| `POST /staff/{id}/reset-2fa` | `reason, totp` | Removes the authenticator; they enrol a new one at next sign-in. `If-Match`. |

### 4.17 Audit logs and exports

| Endpoint | Who | Body or query | Returns and rules |
|---|---|---|---|
| `GET /audit-logs` | SA all, M own actions, TM own tenant | `q`, `action`, `from`, `to` (dates), `sort` (default `-at`) | `{ id, at, actor, action, target, reason, ip }`. Read-only: no edit, no delete. |
| `POST /exports` | SA | `kind` (`audit-logs`, `users`, `payments`), `filters`, `reason`, `totp` | `{ download_url, expires_at, rows }`. See 5.6. |

### 4.18 My account (all roles, own account only)

| Endpoint | Body | Returns and rules |
|---|---|---|
| `GET /account` | none | `{ profile{id,name,role,tenant}, password{changed_at}, two_fa{enabled,enrolled_at,recovery_codes_left}, sessions[{id,device,ip,created_at,last_active_at,current}] }`. |
| `POST /account/password` | `current_password, new_password (12+, different), totp` | Signs out **every other session**. Returns `{ revoked_sessions }`. Field errors: `current_password`, `new_password`, `totp`. |
| `POST /account/recovery-codes` | `totp` | `{ recovery_codes: [8] }` shown once. Old codes stop working. |
| `POST /account/authenticator/start` | `totp` | `{ enrolment_token, secret, otpauth_uri }`. The old authenticator keeps working. |
| `POST /account/authenticator/confirm` | `enrolment_token, code` | Replaces the authenticator only when the new app proves itself (422 `code`, 404 if the setup ended). |
| `DELETE /account/sessions/{id}` | none | Signs out that device. 422 for the session in use, 404 if gone. |
| `POST /account/sessions/revoke-others` | none | `{ revoked }`. |

## 5. Rules that apply across endpoints

### 5.1 Fresh authenticator code (`totp`) required

Role change, ban, deletion of a member, refund, every export, reset of someone's authenticator, assigning a Tenant Moderator, fulfilling a privacy deletion, access or export, switching a critical feature flag. Also (my choice, please confirm): changing your own password, creating recovery codes and replacing your authenticator.

### 5.2 `Idempotency-Key` is sent on

User actions, report actions, sanction lift and extend, appeal decisions, refunds, plan create, plan grants, announcement create, schedule, cancel and duplicate, master data add, tenant create.

### 5.3 `If-Match` (version number) is sent on

Staff changes (role, disable, enable, reset 2FA), plan edit, retire and reactivate, master data edit, disable, enable, merge and delete, announcement edit, settings sections, tenant edit, suspend and reactivate. A stale version returns `409 CONFLICT`.

### 5.4 Audit log

Every write, reveal and export creates one entry: actor, action, target, reason, IP, time. Entries cannot be edited or deleted. Targets used by the panel: `user:{id}` (also drives the member's History tab), `report:{id}`, `staff:{id}`, `tenant:{id}`, `plan:{id}`, `payment:{id}`, `announcement:{id}`, `masterdata:{id}`, `settings:{section}`, `grievance:{id}`, `privacy:{id}`.

Action names: `auth.login`, `staff.invite`, `staff.accept_invite`, `staff.change_role`, `staff.disable`, `staff.enable`, `staff.reset_2fa`, `verification.approve`, `verification.reject`, `verification.request_reupload`, `report.assign`, `report.dismiss`, `report.warn`, `report.suspend`, `report.escalate`, `tenant.create`, `tenant.edit`, `tenant.suspend`, `tenant.reactivate`, `tenant.assign_moderator`, `account.change_password`, `account.recovery_codes`, `account.replace_authenticator`, `account.revoke_session`, `settings.update`, `masterdata.add`, `masterdata.edit`, `masterdata.disable`, `masterdata.enable`, `masterdata.merge`, `masterdata.delete`, `announcement.create`, `announcement.edit`, `announcement.schedule`, `announcement.cancel`, `guardian.approve`, `guardian.reject`, `guardian.revoke`, `payment.refund`, `payment.reconcile`, `export.payments`, `plan.create`, `plan.edit`, `plan.retire`, `plan.reactivate`, `plan.grant`, `privacy.verify_identity`, `privacy.fulfil`, `privacy.reject`, `grievance.acknowledge`, `grievance.assign`, `grievance.record_order`, `grievance.resolve`, `sanction.lift`, `sanction.extend`, `appeal.uphold`, `appeal.overturn`, `user.verify`, `user.warn`, `user.suspend`, `user.ban`, `user.recommend_ban`, `user.force_logout`, `user.delete`, `user.reveal`, `moderation.approve`, `moderation.reject`, `export.audit_logs`, `export.users`.

### 5.5 Webhooks and scheduled work

| What | Needed |
|---|---|
| Razorpay webhooks | `payment.captured`, `payment.failed`, `refund.processed`: verify the signature, store each event id once, update the payment, issue the invoice, activate the plan. This is the only source of payment status. |
| Announcement sender | Sends at `scheduled_at`, skipping inactive members and opted-out channels, and records `stats`. |
| Claim locks | Verification claims lapse after 15 minutes. |
| Suspensions | End by themselves at `expires_at`. |
| Deadlines | Reports (2 h, 3 h, 36 h), grievances (24 h acknowledge, then 2 h, 3 h, 36 h or 7 days), deletions (30 days). The panel computes the countdown from the dates you send; **alerts for approaching deadlines** (launch checklist) need a job on your side. |
| Retention | Payment records kept 7 years after an account is deleted. |
| Sessions | Idle 15 minutes, maximum 8 hours, invite links 24 hours, signed file URLs about 5 minutes, export links 10 minutes. |
| Breach register | The documentation also asks for an incident register and a 72-hour report workflow. The panel has no screen for it yet. |

### 5.6 Files and exports

- ID documents and photos: signed URL on demand only. The panel overlays the viewer's staff ID on ID documents. A server-side watermark is better if you can.
- Exports are generated by the server and returned as an expiring link (10 minutes in the demo), a reason and a fresh code are required, and the export is itself audit logged. **Escape spreadsheet formulas** in CSV (prefix `'` to any cell starting with `=`, `+`, `-`, `@`, tab or return). User and payment exports contain **no contact details**.

## 6. Tables and data the backend needs

Staff roles and permissions, tenants, verification requests (with claim lock), moderation items and actions, sanctions, appeals, grievances with events and recorded orders, privacy requests, consents, guardian links, plans, subscriptions, payments, refunds, webhook events, announcements and deliveries, master data lists, settings with change history, the audit log (append-only), admin sessions, recovery codes, and exports. Row Level Security needs role and tenant isolation policies, with tests that a Tenant Moderator cannot read another tenant's rows by changing an ID. This matches the "missing tables" blocker in the documentation.

## 7. Please confirm

1. Everything in this file is a proposal for `/admin`. Paths, payload names and error codes can change; tell the frontend team.
2. The permission matrix (section 3) against the original backend table.
3. Deadlines (reports, grievances, deletion 30 days, 7-year retention): confirm with a lawyer. The documentation gives no deadline for other privacy requests, so they show "No fixed deadline".
4. My choices where the documentation is silent: fresh code on password change, new recovery codes and authenticator replacement; other devices signed out after a password change; fresh code on `premium_purchases` and `maintenance_mode`; lifting a ban and deciding ban appeals are SuperAdmin only; suspension caps SA 90 / M 30 / TM 7 days; announcements have no send-now and a 10-minute lead time; contrast 4.5:1 for tenant colours.
5. What suspending a tenant should block for its members and Tenant Moderators (the demo only stops new staff being added).
6. Who receives an access or export file for a privacy request, the member or the staff member.
7. Whether a full refund should also end the member's plan (the panel says it does not).
8. Invoices: the panel shows number, member, plan and amount only. Tax details are not in the documentation.
9. The documentation says both "search held in the URL" and "no personal data in URLs". The panel keeps searches that could contain a name, phone or email out of the URL.
10. Parent access: confirm the parent APIs and consent rules are live, as the documentation's gap list asks.

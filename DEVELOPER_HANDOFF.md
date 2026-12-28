# BUORIN BOOKS — Developer handoff

Product slogan: **Where stories find their world.**

This repository began as the KoraTales prototype. It is being rebranded and narrowed to BUORIN BOOKS. Product scope is ebooks and audiobooks only: no stationery, printables or paperback sales.

## Preserve and build on existing functionality
The current prototype already contains book discovery/search, book detail pages, copy-book-link sharing, ratings/reviews, purchases, reader library, author book upload/edit flows, audiobook support, PUBBY integration, promotions, referrals, reports, admin tools/settings, Paystack function calls, Google sign-in, PWA support and error logging. Verify each against the live Supabase schema and edge functions before release.

## Reader product requirements
- Responsive Home, Discover, Search, Library and Settings; collapsible sidebar; light/dark theme.
- Search books normally first; a separate **Find Books** entry opens **PUBBY AI**.
- Ebook reader, audiobook player, reading/listening progress, bookmarks, favourites and history.
- One-off purchases and Reader Plus; Nigeria checkout in NGN, international checkout in USD.
- Ratings (1–5 stars), written reviews, verified-reader indication, report controls.
- Book comments/discussions; authors can reply to comments.
- Reader profiles, notifications, author profiles and direct reader-to-author messaging.
- Readers can share book pages; authors can copy a permanent public book URL and share to WhatsApp, Facebook, X and other apps.

## Author studio requirements
- Dashboard, book/audiobook publishing and management, drafts, cover/metadata editing.
- Analytics, sales, verified page reads, ratings/reviews, comments and reply management.
- Reader inbox/direct messages and notifications.
- Earnings ledger and payout request/status history. No minimum payout; rolling weekly processing after request.
- Promotion packages: Starter 7 days ₦2,000 / $2.99; Growth 14 days ₦4,000 / $5.99; Premium 30 days ₦8,000 / $11.99. Preserve copy-link promotion independently of paid promotion.
- Author share 80%, BUORIN 20%; payment processor fees deducted from gross before split; payout transfer fees may reduce payout; author handles applicable taxes.
- AI writing assistant generated manuscript content must be labelled **AI-Written**; editing/proofreading alone does not trigger the label.

## Admin requirements
- Dashboard; user/author management and advanced filters; book moderation; review/comment/message reports; payment, subscription, promotions and payout monitoring.
- Three-strike flow: warning, account lock with appeal, then permanent deletion for repeat violations after process.
- RBAC, admin 2FA, secure sessions, audit logs for financial/admin actions, monitoring and account deletion/retention.

## Platform policies and rules
- Non-exclusive publishing; authors retain rights. Refund requests only within 3 days.
- ContentGuard duplicate checks for ebooks and audiobooks. Audiobook verified listen threshold: 70% of runtime. Reader Plus pool is allocated 80/20 based on verified monthly page reads.
- PUBBY daily search limits are settings-driven (free 3/day; Reader Plus 20/day unless changed by approved settings).
- Secure storage for books, audio, covers and unpublished manuscripts; daily database backups and more frequent recovery points where supported; documented restore tests.

## Backend work required — do not treat front-end controls as complete services
Confirm/create Supabase tables and policies for `book_comments`, `comment_replies` (or threaded comments), `author_conversations`, `direct_messages`, `notifications`, `bookmarks`, `reading_progress`, `user_reports` and moderation actions. Add indexes, foreign keys, RLS policies and realtime subscriptions where appropriate. Ensure only authenticated participants can read a private conversation; only authors can reply as the author; users can edit/delete only their own eligible content; admins have audited moderation access.

Implement server-side validation for verified reviews, purchases, audiobook listen threshold, page-read accounting, subscription entitlement, payout calculations, promotion purchases, referral rewards and payment webhooks. Never trust client-side totals or user-supplied role flags. Add migrations and seed/configuration documentation.

## Release checklist
1. Test signup/login, reader/author/admin roles and RLS with separate test accounts.
2. Test purchase, Paystack webhook verification, refund request window, subscription and author payout ledger.
3. Test comments/replies, messaging privacy, notifications, reports and moderation.
4. Test mobile layouts, sidebar open/close, keyboard accessibility, light/dark mode and low-bandwidth behavior.
5. Test backups and restoration; scan dependencies; verify no secrets are committed.

**Important:** This handoff describes the agreed target scope. Any item not backed by working Supabase schema, RLS, Edge Functions and end-to-end tests must be marked *backend pending*, not represented as production-ready.

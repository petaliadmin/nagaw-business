-- Signing in again after a while away (ADR-077): a phone left aside in
-- the shop must not stay open to anyone. After this many minutes outside
-- the application, the session is closed and the code (or the
-- fingerprint, ADR-076) is asked again. Offline, the till keeps selling
-- (ADR-020): only an expired session, never a sign-out.

alter table app.platform_settings
  add column session_idle_minutes integer not null default 15
    check (session_idle_minutes between 1 and 1440);

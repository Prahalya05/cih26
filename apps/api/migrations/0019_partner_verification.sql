-- Partner organisation verification status for employer and funder accounts.
alter table account
  add column if not exists org_status text not null default 'pending'
    check (org_status in ('pending', 'approved', 'rejected'));

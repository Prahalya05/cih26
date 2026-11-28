-- Teacher-witnessed face enrolment (hash only, never raw descriptor or ID) and single-use signed identity challenges.
create table if not exists face_enrolment (
  student_id         text primary key references student on delete cascade,
  descriptor_hash    text not null,
  witness_teacher_id text,
  witnessed_at       timestamptz,
  created_at         timestamptz not null default now()
);

create table if not exists identity_challenge (
  nonce      text primary key,
  student_id text not null references student on delete cascade,
  asked      int not null,
  signature  text not null,
  expires_at timestamptz not null,
  used_at    timestamptz
);

alter table face_enrolment enable row level security;
alter table identity_challenge enable row level security;
create policy by_student on face_enrolment for all to disha_api
  using (app_can_see_student(student_id)) with check (app_can_see_student(student_id));
create policy by_student on identity_challenge for all to disha_api
  using (app_can_see_student(student_id)) with check (app_can_see_student(student_id));

grant select, insert, update, delete on face_enrolment, identity_challenge to disha_api;

# Disha — 4-Person Team Ownership Sheet

All **12 modules** and all shared/infrastructure files, split evenly across 4 team members so every file has a clear owner.

---

| Owner | Priority & Modules | Owned Files | Also Touches / Rules |
| :--- | :--- | :--- | :--- |
| **Person 1** *(Core Lead)* | **#1** Skill Tracing, Adaptive IRT & Discover<br>**#2** Offline Sync, Career & Scheme Matching<br>**Shell** App Shell & Design System | `apps/api/app/services/tracing.py`, `irt.py`, `packages/engine/src/{tracing,irt,safety,interests,keywords,uimode,fitreach,matcher,eligibility,jsonlogic,pymath,rpl,graph,persongraph}.ts`, `apps/api/app/services/{fitreach,eligibility,schemes}.py`, `apps/web/src/screens/{Assess,Game,Talk,Cards,Questions,Facts,Situation,Graph,CareerDetail,Results,Home,NewStudent}.tsx`, `apps/web/src/components/{FactQuestionView,Items,BottomNav,ui,Icon}.tsx`, `apps/web/src/{App.tsx,index.css}`, `apps/web/src/lib/{db,sync,events,schemes}.ts`, `scripts/{simulate,calibrate,gen_golden,scenarios,gen_aptitude}.py` | **Owns `/v2/sync` section of `v2.py`**. Changes to `tracing` / `fitreach` / `eligibility` must update both Python + TS and pass `scripts/gen_golden.py`. Sole owner of layout/shell (`ui.tsx`, `BottomNav.tsx`). |
| **Person 2** *(Trust & Chain)* | **#3** Proof Pays (ZK + Smart Contracts)<br>**#6** Teacher Queue, Rater Trust & Witnessed Face ID<br>**#9** Paid-Job Orders & Buyer Privacy<br>**Migrations** Schema Gatekeeper | `packages/zk/*`, `contracts/src/*`, `apps/api/app/routers/proof.py`, `apps/api/app/zk/credential.py`, `apps/api/app/chain.py`, `apps/web/src/screens/{Proof,Funder,Teacher,Rate,ReviewTeachers,TeacherProfile,Order,ConfirmJob}.tsx`, `apps/web/src/lib/{proof,identity}.ts`, `scripts/{deploy_contracts,verify_deployment,check_zk_vk,init_milestones,gen_zk_fixtures,rater_stats,purge_buyer_data}.py`, `apps/api/app/services/{raters,trust}.py`, `packages/engine/src/trust.ts`, `apps/web/src/components/{TeacherTools,IdentityGate}.tsx`, `apps/api/migrations/*` | **Owns orders/confirm section of `v2.py`**. Approves all new DB migrations (must be `0023+`, no duplicate numbers). **Security-reviewed by Person 4** on ZK, contracts, and face/trust rules. |
| **Person 3** *(Payouts, AI, Voice & Learn)* | **#4** Donor PayCheck, Docs & Resume Export<br>**#7** Voice, TTS/STT & **Languages (`i18n.ts`)**<br>**#8** Jobs Board & Interest Matching<br>**#10** Learn (Courses), Aim High & **Video AI** | `apps/api/app/routers/{trust,see,v1,courses}.py`, `apps/api/app/adapters/{gemini_docs,gemini_video,gemini_vision,gemini_tasks,gemini_tts,razorpay}.py`, `packages/engine/src/{resume,readiness,voice,courses,pathways,aichecks}.ts`, `apps/web/src/components/{PayCheck,Opportunities,VideoRules}.tsx`, `apps/web/src/screens/{Docs,Resume,WorkSample,Jobs,VoiceSettings,Courses,Course,CourseBuilder,TeacherCourses,AimHigh,AimTrack,AimQuiz}.tsx`, `apps/web/src/lib/{docs,resume,video,proctor,integrity,samples,longParts,postings,speech,courses,aim,i18n}.ts`, `scripts/gen_voice_prompts.py` | **Sole gatekeeper for `apps/web/src/lib/i18n.ts`** (all Tamil/Hindi/English strings go through Person 3). Coordinates with Person 2 on `services/trust.py` (`paycheck` rule). |
| **Person 4** *(Security, Privacy & Ops)* | **#5** Auth, SMS/Email OTP & School RLS<br>**#11** Partner Verification, Publishing & DPDP Privacy<br>**#12** Decision X-Ray, KB & Fairness<br>**Ops** CI, Docker, Render & Docs | `apps/api/app/routers/{accounts,classrooms,publish}.py`, `apps/api/app/adapters/{sms,brevo}.py`, `apps/api/app/{auth,ratelimit,db}.py`, `apps/web/src/screens/{SignIn,Account,Roles,FindClass,Classrooms,FindTeacher,Consent,Privacy,SchoolProfiles,BrowseProfiles,StudentProfile,PublicProfile,HowItDecides}.tsx`, `apps/web/src/components/WhyFlow.tsx`, `apps/web/src/lib/xray.ts`, `packages/engine/src/registry.ts`, `packages/kb/*`, `apps/api/tests/test_fairness.py`, `scripts/{add_join_code,check_privacy,load_kb,validate_kb,pilot_report,make_pilot_pack,load_test}.py`, `.github/workflows/ci.yml`, `Dockerfile`, `docker-compose.yml`, `render.yaml`, `docs/*` | **Owns consent/privacy section of `v2.py`**. Acts as **Security Reviewer** for Person 2's ZK/chain/trust PRs and owns CI, `check_privacy.py`, and `validate_kb.py`. |

---

## Team Coordination Guardrails

1. **`apps/api/app/routers/v2.py` (shared file):** Split into `sync.py`, `orders.py`, and `consent.py` before parallel work — or restrict edits to each owner's section (**Person 1**: sync, **Person 2**: orders/confirm, **Person 4**: consent).
2. **Python ↔ TypeScript Twins:** Whoever edits `tracing`, `trust`, `fitreach`, or `eligibility` must update **both** copies and run:
   ```powershell
   python scripts/gen_golden.py
   npm test -w packages/engine
   ```
3. **Single Gatekeepers:**
   - **UI Shell/Layout:** Person 1 (`ui.tsx`, `BottomNav.tsx`, `App.tsx`, `index.css`)
   - **Translations (`i18n.ts`):** Person 3
   - **DB Migrations (`apps/api/migrations/`):** Person 2 (`0023+`)
   - **CI, Infra & Docs (`render.yaml`, `Dockerfile`, `ci.yml`, `docs/`):** Person 4

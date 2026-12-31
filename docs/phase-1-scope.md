# A1 360 — Phase 1 scope: match Palm Nova's starter, plus QR attendance

Goal (CEO direction, 30 Dec 2026): everything Palm Nova built in their Django starter works in A1 360, plus QR attendance as Smart School has it. It runs on Next.js + MySQL on Hostinger Cloud Startup, in the new design.

**Order (proposed by Rogers, 30 Dec 2026; draft until the CEO's written, dated OK is logged in the Decision Register):** go live early with what staff use every day (sign-in, settings, people, attendance, customers, field work), then build the rest while staff use the system.

- **Blueprint:** `C:\Users\USER\Desktop\test` (read-only). The route names below are Palm Nova's, so each feature can be checked against their code.
- **Look:** the design canvas screen named in each row.
- **Data:** clean start. Only the staff and customer lists are imported from CSV (P7).
- **Estimate:** Phase 0 takes 1–2 weeks and P1–P12 take 8–10 weeks. These are estimates, not promises.

"Done" for every feature means:
- each Palm Nova behaviour listed works;
- permissions are enforced by code and scope;
- an audit entry is written;
- mobile layout works at 390 px;
- tests cover the rules;
- typecheck, lint, test and build pass.

## Progress

| Step | Name | Status |
|---|---|---|
| P0 | System foundation | Implemented; verification needed |
| P1 | Company and system settings | Implemented; verification needed |
| P2 | Users, roles and employees | Implemented; verification needed |
| P3 | Fuller staff record and QR attendance (GPS deferred) | Implemented; verification needed |
| P4 | Customer management | Planned |
| P5 | Field operations and assessments | Planned |
| P6 | Dashboards and search (go-live set) | Planned |
| P7 | Data migration and go-live | Planned |
| | *Go-live: staff start using A1 360. The steps below are built while they do.* | |
| P8 | Tickets | Planned |
| P9 | Project management | Planned |
| P10 | Finance | Planned |
| P11 | Leave management | Planned |
| P12 | Dashboards, search and reports (full) | Planned |

"Implemented; verification needed" means the code is written and the automated checks pass, but Rogers has not yet clicked through the manual test steps.

---

## Before go-live

## P0 — System foundation (prompt: `prompts/p0-setup.md`)

| Item | Palm Nova | Canvas |
|---|---|---|
| Project: Next.js, TypeScript, Tailwind, Prisma (MySQL), Vitest | — | — |
| Sign-in, sign-out, forced password change on first sign-in | `login`, `logout`, `password-reset-required` | SignIn |
| Roles and permissions: 51 codes, scopes all / own team / own projects, 9 seeded roles | `accounts/permission_registry.py`, `seed_data.py`, `docs/permission-matrix.md` | Roles |
| Audit log of sign-ins and every change | `AuditEntry`, `settings-audit-log` | AuditLog |
| App shell: fixed sidebar filtered by permission, top bar, home per role | `accounts/navigation.py` | Sidebar, TopBar, RoleHome |
| Email sending (SMTP), cron route pattern, error pages | `config/notifications.py` | ErrorStates |
| First deploy to Hostinger (a page that shows it can reach MySQL) | `docs/deploy-railway.md` (as reference) | — |

## P1 — Company and system settings (11 routes; prompt: `prompts/p1-settings.md`)

`settings-company`, `settings-policy`, `settings-service-types` (+ create, edit, questions, retire, reorder), `settings-status-lists` (+ create, edit)

Covers:
- company details;
- policy settings (workday start, late after N minutes, leave rest days, etc.);
- service types with their assessment questions: add, retire and reorder;
- status lists for tickets and projects;
- document numbering.

Canvas: Settings, Numbering.

## P2 — Users, roles and employees (17 + part of HR)

`settings-users` (+ create, edit, deactivate, temporary-password), `settings-roles` (+ create, edit), `profile`, `profile-photo` (+ remove), `profile-security`, `profile-activity`; HR `hr-employees`, `hr-departments` (+ create, edit), `hr-employee-create`, `hr-employee-edit`, `hr-employee-deactivate`

Covers:
- users and roles managed by Admin;
- my profile, my photo, my security and my activity;
- departments;
- employees, with staff ID, supervisor and start date, and a link to a user account.

Canvas: Roles, HR, EmployeeProfile, Settings.

Decided (Rogers, 30 Dec 2026): photos are stored on the Hostinger disk and served only through the API to signed-in staff; no separate photo consent step (the consent rule is the Technical Institute's, not A-1's); ending someone's employment closes their account too. Also in P2: sign-in and password rate limits, an atomic lockout counter, refused requests in the audit log, a remembered sidebar state, and GitHub Actions CI (it never deploys).

## P3 — QR and GPS attendance (Palm Nova's 12 HR routes + new QR features)

Palm Nova: `hr-clock`, `hr-clock-event`, `hr-roll-call`, `hr-employee-attendance`, `hr-correction-create`, `hr-monthly-report`, `hr-office-location`, `hr-codes`, `hr-code-create`, `hr-code-print`, `hr-code-image`, `hr-code-revoke`

Covers:
- clock in and out;
- roll-call;
- per-person attendance;
- corrections with reasons;
- the monthly report and CSV export;
- the office location;
- printed codes with a mandatory expiry.

**New in A1 360 (Smart School model):**
- **Door screen:** a tablet at reception shows a QR code that changes every 20 s. Staff scan it with their own phone while signed in. The code is an HMAC of (screen id, 20 s window), and the server accepts only the current or previous window. Polling, not WebSockets.
- **Printable code fallback:** each code has a version and a mandatory end date. "Make a new code" stops the old sheet at once.
- **Phone tie (switchable):**
  - each account is tied to the first phone that checks in;
  - staff send a request to change phones;
  - HR approves it.
- **GPS check-in: deferred** (Rogers, 31 Dec 2026). P3 never asks for or stores a location. Door codes rely on changing every few seconds; a printed code works anywhere until it is stopped or expires, and the screens say so. Office and site geofencing can come with P5.
- **Clear messages:** "Code expired or not recognised — scan the screen again". Never "not configured" (a lesson from Smart School).
- **Late rule:** after workday start plus grace (draft: 8:00 + 15 min). It's a policy setting and needs the CEO's written OK.
- **Absence emails:** a cron job (hPanel) after the cut-off time.

Until leave management (P11) is built, a day of approved leave shows as absent. HR marks it with a correction and the reason "on leave".

**As built (31 Dec 2026):**
- Days are worked out from scans plus approved corrections every time; there is no stored day table, so a later day can never wipe an earlier one. Corrections sit beside the scans and never change them. Nobody corrects or approves their own attendance.
- Server time only; one check-in at a time per person (row lock); a repeated request is answered once. Refused scans are kept with their reason.
- "One phone, one person a day" always applies. Tying each account to one phone (`attendance_one_phone`) and the absence email time (`attendance_absence_email_at`) are policy switches, seeded as drafts and off.
- Part A adds contract terms, personal details (HR only), bank and tax details, salary behind the draft switch `hr_salary_fields_enabled` (off), and documents (PDF, JPEG or PNG up to 10 MB; supervisors see CVs and certificates but not contracts).
- Added on 31 Dec 2026 (P3c, approved by Rogers): **half day** (marked by a correction, or automatic under `attendance_half_day_hours`, draft 4 h, once the person has checked out) and **left early** (before `attendance_workday_end`, draft 17:00), both drafts until the CEO's written OK. A half day counts as 0.5 days present in the payroll CSV: a pay rule awaiting the CEO's written approval (check with a Liberian lawyer or accountant). A **daily register CSV** lists each day's sign-in and sign-out times. **Staff IDs are given automatically** on onboarding (A1-001, A1-002, …; SmartSchool's method on Settings → Numbering, skipping IDs already used), and the CEO (Admin) can **reset a password from the staff record**.
- Screens: My attendance, Check in (phone), HR → Attendance (today, month with payroll CSV, corrections, holidays), HR → Check-in codes (door screens, printed codes, phone requests, today's scans), the door screen at `/door`, and the Attendance, Documents and Pay tabs on a staff record.

Canvas: CheckInScreen, MobileCheckIn, CheckInCodes, Attendance, MyAttendance.

## P4 — Customer management (6 routes)

`crm-customers`, `crm-customer-create`, `crm-customer-detail`, `crm-customer-edit`, `crm-site-create`, `crm-contact-create`

Covers customers, their sites and their contacts, with deactivation in place of deletion. Field jobs (P5) are attached to a customer's site. Canvas: Customer.

## P5 — Field operations and assessments (10 + 3 routes)

`fieldjobs-my-jobs`, `-job-detail`, `-job-edit`, `-job-remove`, `-check-in` (GPS), `-job-complete`, `-assessment`, `-assessment-submit`, `-board`, `-schedule`; approvals `approvals-queue`, `-assessment-review`, `-assessment-decide`

Covers:
- field jobs created directly against a customer's site (in Palm Nova they are raised from tickets and projects; those links come with P8 and P9);
- my jobs on the phone;
- GPS check-in at the site;
- site assessments that work **offline**, with answers and photos, and sync when back online;
- the board and schedule;
- the supervisor's review and approval of assessments.

Moved to later steps: `-schedule-for-project` (P9) and `-job-requisition` (P9, with material requisitions).

Canvas: FieldJob, Dispatch, Assessments, Approvals, TechToday, MobileHome.

## P6 — Dashboards and search, go-live set (part of Palm Nova's 5 + 2 routes)

`dashboard-index`, `dashboard-my-tasks`, `dashboard-attention`, `global-search`

Covers:
- a home per role, with widgets for attendance and field work;
- the attention list (late or absent today, assessments waiting for review, overdue field jobs);
- my tasks (my field jobs and approvals);
- global search over staff, customers, sites and field jobs;
- email notices for field jobs and assessments (assignment, approval needed, decision made).

Canvas: Dashboard, RoleHome, MyTasks, Search, Notifications.

## P7 — Data migration and go-live

- Import staff and customers from CSV, using Palm Nova's templates (`test/docs/staff-import-template.csv`, `customer-import-template.csv`). Every row is validated, and a report shows the rejected rows.
- Each department tests its own screens (user acceptance testing) and signs off in writing.
- Switch-over date: staff stop using the test app (test-production-1bdd) for attendance, customers and field work, and start on A1 360. What the test app is still used for until P8–P11 land, and when it is switched off, is Palm Nova's or the CEO's decision, in writing.
- Backups: Hostinger's backups, plus a nightly database export (cron) that has been restored at least once.

---

## After go-live

Staff use A1 360 while these are built. Each step is released on its own, with a short note to staff on what changed.

## P8 — Tickets (10 routes)

`crm-tickets`, `crm-ticket-create`, `-detail`, `-assign`, `-update`, `-close`, `-reopen`, `-convert` (to project), `-edit`, `-remove`

Covers:
- ticket list and detail;
- an event history (TicketEvent);
- assign, close, reopen;
- raising a field job from a ticket;
- convert to a project (the button appears once P9 is live).

Canvas: Tickets, TicketDetail.

## P9 — Project management (15 + 2 routes)

`projects-list`, `-create`, `-detail`, `-advance` (stage), `-work-complete`, `-edit`, `-remove`, tasks (`-task-create`, `-edit`, `-remove`, `-toggle`), crew (`-crew-add`, `-remove`), `-document-upload`, `-requisition-create`; field jobs `fieldjobs-schedule-for-project`, `-job-requisition`

Covers:
- projects with stages and a stage history;
- tasks, crew and documents;
- material requisitions, with items;
- scheduling field jobs for a project.

Canvas: Projects, ProjectDetail.

## P10 — Finance (21 routes)

- **Quotations:** `finance-quotations`, `-quotation-create`, `-detail`, `-edit`, `-line-add`, `-line-remove`, `-send`, `-decide`, `-invoice` (quote → invoice), `-print`
- **Invoices:** `finance-invoices`, `-invoice-create`, `-detail`, `-line-add`, `-line-remove`, `-issue`
- **Payments:** `finance-payment-record`
- **Expenses:** `finance-expenses`, `-expense-create`
- **Requisitions:** `finance-requisitions`, `-requisition-decide`

Covers quotations with lines and print, invoices with states (draft, sent, part paid, paid), payments, expense categories and expenses, and requisition decisions.

Rules:
- Tax lines show "rate to confirm" until the CEO confirms the rates with a Liberian accountant.
- Anything sent to a customer goes through a confirm step.

Canvas: Invoices, InvoiceDetail, InvoiceNew, Proposals, Bills (look only).

## P11 — Leave management (16 routes)

`hr-leave-mine`, `-create`, `-cancel`, `-queue`, `-detail`, `-decide`, `-calendar`, `-balances`, `-adjustment-create`, `-settings`, `-type-create`, `-type-edit`, `-rule-create`, `-rule-edit`, `-holiday-create`, `-holiday-edit`

Covers:
- leave types: paid and unpaid;
- entitlement rules by length of service (Palm Nova: 6/12/18/24 days at 0/12/36/60 months);
- public holidays;
- requests, cancellation and the approval queue;
- calendar, balances and adjustments;
- approved leave written into attendance as "on leave", not "absent" (Palm Nova's key fix), including leave taken between go-live and this step.

Read `test/docs/leave-management-plan.md`. Entitlements and rules: "check with a Liberian lawyer or accountant".

Canvas: Leave, MyLeave.

## P12 — Dashboards, search and reports (full; rest of Palm Nova's 5 + 2 routes)

`dashboard-command-view`, `reports-index`, `reports-detail`

Covers:
- the executive command view;
- Palm Nova's 6 fixed reports, with export;
- dashboard widgets, attention items and search for tickets, projects, finance and leave;
- email notices for tickets, projects, finance and leave.

Canvas: Dashboard, Reports, Notifications.

---

## Not in Phase 1 (later phases)

- Ledger, bills, banking and budgets
- Leads, pipeline and the customer portal
- SLA timers
- Payroll
- Recruitment
- Stock, assets and fleet
- OKRs
- The AI assistant
- WhatsApp and payment integrations

Canvas screens for these exist, but don't build them yet.

## Decisions still open (Rogers / CEO)

- The new order (go live after P7, then build P8–P12) and the go-live date need the CEO's written OK.
- Roles: start with Palm Nova's 9 roles. Sales officer and Storekeeper come in later phases.
- Approval limits (draft: over US$5,000 goes to the CEO), the late rule and the leave entitlements need the CEO's written OK.
- File storage for documents (photos went to the Hostinger disk in P2).
- Domains: one app at `360.a1lib.com`, with the API under `/api` (later `portal.a1lib.com`). DNS changes need approval.

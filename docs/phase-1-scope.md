# A1 360 — Phase 1 scope: match Palm Nova's starter, plus QR attendance

Goal (CEO direction, 30 Dec 2026): everything Palm Nova built in their Django starter works in A1 360, plus QR attendance as Smart School has it. It runs on Next.js + MySQL on Hostinger Cloud Startup, in the new design.

- **Blueprint:** `C:\Users\USER\Desktop\test` (read-only). The route names below are Palm Nova's, so each feature can be checked against their code.
- **Look:** the design canvas screen named in each row.
- **Data:** clean start. Only the staff and customer lists are imported from CSV (P11).
- **Estimate:** Phase 0 takes 1–2 weeks and P1–P11 take 8–10 weeks. These are estimates, not promises.

"Done" for every feature means:
- each Palm Nova behaviour listed works;
- permissions are enforced by code and scope;
- an audit entry is written;
- mobile layout works at 390 px;
- tests cover the rules;
- typecheck, lint, test and build pass.

---

## P0 — Setup and shell (prompt: `prompts/p0-setup.md`)

| Item | Palm Nova | Canvas |
|---|---|---|
| Project: Next.js, TypeScript, Tailwind, Prisma (MySQL), Vitest | — | — |
| Sign-in, sign-out, forced password change on first sign-in | `login`, `logout`, `password-reset-required` | SignIn |
| Roles and permissions: 51 codes, scopes all / own team / own projects, 9 seeded roles | `accounts/permission_registry.py`, `seed_data.py`, `docs/permission-matrix.md` | Roles |
| Audit log of sign-ins and every change | `AuditEntry`, `settings-audit-log` | AuditLog |
| App shell: fixed sidebar filtered by permission, top bar, home per role | `accounts/navigation.py` | Sidebar, TopBar, RoleHome |
| Email sending (SMTP), cron route pattern, error pages | `config/notifications.py` | ErrorStates |
| First deploy to Hostinger (a page that shows it can reach MySQL) | `docs/deploy-railway.md` (as reference) | — |

## P1 — Settings (11 routes)

`settings-company`, `settings-policy`, `settings-service-types` (+ create, edit, questions, retire, reorder), `settings-status-lists` (+ create, edit)

Covers:
- company details;
- policy settings (workday start, late after N minutes, leave rest days, etc.);
- service types with their assessment questions: add, retire and reorder;
- status lists for tickets and projects.

Canvas: Settings, Numbering.

## P2 — Users, profile and people (17 + part of HR)

`settings-users` (+ create, edit, deactivate, temporary-password), `settings-roles` (+ create, edit), `profile`, `profile-photo` (+ remove), `profile-security`, `profile-activity`; HR `hr-employees`, `hr-departments` (+ create, edit), `hr-employee-create`, `hr-employee-edit`, `hr-employee-deactivate`

Covers:
- users and roles managed by Admin;
- my profile, my photo (needs signed consent before use), my security and my activity;
- departments;
- employees, with staff ID, supervisor and start date, and a link to a user account.

Canvas: Roles, HR, EmployeeProfile, Settings.

## P3 — Customers (6 routes)

`crm-customers`, `crm-customer-create`, `crm-customer-detail`, `crm-customer-edit`, `crm-site-create`, `crm-contact-create`

Covers customers, their sites and their contacts, with deactivation in place of deletion. Canvas: Customer.

## P4 — Tickets (10 routes)

`crm-tickets`, `crm-ticket-create`, `-detail`, `-assign`, `-update`, `-close`, `-reopen`, `-convert` (to project), `-edit`, `-remove`

Covers:
- ticket list and detail;
- an event history (TicketEvent);
- assign, close, reopen;
- convert to a project.

Canvas: Tickets, TicketDetail.

## P5 — Projects (15 routes)

`projects-list`, `-create`, `-detail`, `-advance` (stage), `-work-complete`, `-edit`, `-remove`, tasks (`-task-create`, `-edit`, `-remove`, `-toggle`), crew (`-crew-add`, `-remove`), `-document-upload`, `-requisition-create`

Covers:
- projects with stages and a stage history;
- tasks, crew and documents;
- material requisitions, with items.

Canvas: Projects, ProjectDetail.

## P6 — Field jobs and assessments (12 + 3 routes)

`fieldjobs-my-jobs`, `-job-detail`, `-job-edit`, `-job-remove`, `-check-in` (GPS), `-job-complete`, `-job-requisition`, `-assessment`, `-assessment-submit`, `-board`, `-schedule`, `-schedule-for-project`; approvals `approvals-queue`, `-assessment-review`, `-assessment-decide`

Covers:
- my jobs on the phone;
- GPS check-in at the site;
- site assessments that work **offline**, with answers and photos, and sync when back online;
- the board and schedule;
- the supervisor's review and approval of assessments.

Canvas: FieldJob, Dispatch, Assessments, Approvals, TechToday, MobileHome.

## P7 — Finance (21 routes)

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

## P8 — Attendance and QR check-in (Palm Nova's 12 HR routes + new QR features)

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
- **Site check-in by GPS** against the day's field job, within a set radius (default 150 m, editable).
- **Clear messages:** "Code expired or not recognised — scan the screen again". Never "not configured" (a lesson from Smart School).
- **Late rule:** after workday start plus grace (draft: 8:00 + 15 min). It's a policy setting and needs the CEO's written OK.
- **Absence emails:** a cron job (hPanel) after the cut-off time.

Canvas: CheckInScreen, MobileCheckIn, CheckInCodes, Attendance, MyAttendance.

## P9 — Leave (16 routes)

`hr-leave-mine`, `-create`, `-cancel`, `-queue`, `-detail`, `-decide`, `-calendar`, `-balances`, `-adjustment-create`, `-settings`, `-type-create`, `-type-edit`, `-rule-create`, `-rule-edit`, `-holiday-create`, `-holiday-edit`

Covers:
- leave types: paid and unpaid;
- entitlement rules by length of service (Palm Nova: 6/12/18/24 days at 0/12/36/60 months);
- public holidays;
- requests, cancellation and the approval queue;
- calendar, balances and adjustments;
- approved leave written into attendance as "on leave", not "absent" (Palm Nova's key fix).

Read `test/docs/leave-management-plan.md`. Entitlements and rules: "check with a Liberian lawyer or accountant".

Canvas: Leave, MyLeave.

## P10 — Dashboard, search, reports and notifications (5 + 2 routes)

`dashboard-index`, `dashboard-command-view`, `global-search`, `dashboard-my-tasks`, `dashboard-attention`, `reports-index`, `reports-detail`

Covers:
- a home per role;
- the executive command view;
- the attention list;
- my tasks;
- global search;
- Palm Nova's 6 fixed reports, with export;
- email notices (assignment, approval needed, decision made).

Canvas: Dashboard, RoleHome, MyTasks, Search, Notifications, Reports.

## P11 — Imports and go-live

- Import staff and customers from CSV, using Palm Nova's templates (`test/docs/staff-import-template.csv`, `customer-import-template.csv`). Every row is validated, and a report shows the rejected rows.
- Each department tests its own screens (user acceptance testing) and signs off in writing.
- Switch-over date: staff stop using the test app (test-production-1bdd) and start on A1 360. The test app is then switched off; Palm Nova's or the CEO's decision, in writing.
- Backups: Hostinger's backups, plus a nightly database export (cron) that has been restored at least once.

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

- Roles: start with Palm Nova's 9 roles. Sales officer and Storekeeper come in later phases.
- Approval limits (draft: over US$5,000 goes to the CEO), the late rule and the leave entitlements need the CEO's written OK.
- File storage for photos and documents: Cloudinary or Hostinger. Decide in P2.
- The domain for A1 360 on Hostinger.

// Generated from Palm Nova's accounts/permission_registry.py and accounts/seed_data.py
// (C:\Users\USER\Desktop\test). Regenerate rather than edit by hand when the source changes.

export type Scope = 'all' | 'team' | 'projects';

export const PERMISSIONS = [
  {
    "code": "manage_users",
    "module": "settings",
    "description": "Create, edit and deactivate user accounts"
  },
  {
    "code": "manage_roles",
    "module": "settings",
    "description": "Create roles and grant permissions to them"
  },
  {
    "code": "manage_service_types",
    "module": "settings",
    "description": "Manage service types and their assessment question sets"
  },
  {
    "code": "manage_status_lists",
    "module": "settings",
    "description": "Manage ticket/project status option lists"
  },
  {
    "code": "manage_company_details",
    "module": "settings",
    "description": "Edit company details shown across the system"
  },
  {
    "code": "view_audit_log",
    "module": "settings",
    "description": "View the system audit log"
  },
  {
    "code": "manage_records",
    "module": "settings",
    "description": "Correct or remove any operational record"
  },
  {
    "code": "view_dashboard",
    "module": "dashboard",
    "description": "View the role-aware dashboard landing screen"
  },
  {
    "code": "view_executive_dashboard",
    "module": "dashboard",
    "description": "View the executive command view"
  },
  {
    "code": "view_customers",
    "module": "crm",
    "description": "View the customer register"
  },
  {
    "code": "create_customer",
    "module": "crm",
    "description": "Create a new customer record"
  },
  {
    "code": "create_ticket",
    "module": "crm",
    "description": "Create a new ticket"
  },
  {
    "code": "assign_ticket",
    "module": "crm",
    "description": "Assign a ticket to a technician"
  },
  {
    "code": "view_ticket_status",
    "module": "crm",
    "description": "View ticket status and history"
  },
  {
    "code": "close_ticket",
    "module": "crm",
    "description": "Close a ticket"
  },
  {
    "code": "convert_ticket_to_project",
    "module": "crm",
    "description": "Convert a ticket into a project"
  },
  {
    "code": "view_projects",
    "module": "projects",
    "description": "View project records"
  },
  {
    "code": "create_project",
    "module": "projects",
    "description": "Start a project that did not come from a ticket"
  },
  {
    "code": "manage_project",
    "module": "projects",
    "description": "Manage a project's tasks, crew and lifecycle stage"
  },
  {
    "code": "view_project_cost",
    "module": "projects",
    "description": "View a project's running cost and revenue"
  },
  {
    "code": "raise_requisition",
    "module": "projects",
    "description": "Raise a requisition against a project"
  },
  {
    "code": "schedule_field_job",
    "module": "fieldjobs",
    "description": "Schedule a field job and assign it to a technician"
  },
  {
    "code": "view_field_jobs",
    "module": "fieldjobs",
    "description": "View the field job schedule across the company"
  },
  {
    "code": "view_own_job_list",
    "module": "fieldjobs",
    "description": "View own assigned field job list"
  },
  {
    "code": "gps_check_in",
    "module": "fieldjobs",
    "description": "GPS check in on arrival at a field job"
  },
  {
    "code": "submit_assessment",
    "module": "fieldjobs",
    "description": "Submit a structured site assessment"
  },
  {
    "code": "review_assessment",
    "module": "approvals",
    "description": "Review a submitted assessment"
  },
  {
    "code": "approve_assessment",
    "module": "approvals",
    "description": "Approve or return a submitted assessment"
  },
  {
    "code": "view_quotations",
    "module": "finance",
    "description": "View quotations and what was offered"
  },
  {
    "code": "manage_quotations",
    "module": "finance",
    "description": "Raise, send and decide quotations"
  },
  {
    "code": "view_invoices",
    "module": "finance",
    "description": "View invoices and payment status"
  },
  {
    "code": "issue_invoice",
    "module": "finance",
    "description": "Create and send an invoice"
  },
  {
    "code": "record_payment",
    "module": "finance",
    "description": "Record a payment against an invoice"
  },
  {
    "code": "log_expense",
    "module": "finance",
    "description": "Log an expense against a project"
  },
  {
    "code": "approve_requisition",
    "module": "finance",
    "description": "Approve a requisition (subject to the configured threshold)"
  },
  {
    "code": "view_financial_reports",
    "module": "finance",
    "description": "View financial reports"
  },
  {
    "code": "view_reports",
    "module": "reports",
    "description": "View the fixed operational report set"
  },
  {
    "code": "export_reports",
    "module": "reports",
    "description": "Export report data"
  },
  {
    "code": "view_employees",
    "module": "hr",
    "description": "View the employee register"
  },
  {
    "code": "manage_employees",
    "module": "hr",
    "description": "Create, edit and deactivate employee records"
  },
  {
    "code": "view_attendance_records",
    "module": "hr",
    "description": "View attendance records"
  },
  {
    "code": "correct_attendance",
    "module": "hr",
    "description": "Correct an attendance event, with a mandatory reason"
  },
  {
    "code": "view_attendance_reports",
    "module": "hr",
    "description": "View the monthly attendance report"
  },
  {
    "code": "clock_in_out",
    "module": "hr",
    "description": "Clock in and out, and view own attendance history"
  },
  {
    "code": "manage_attendance_codes",
    "module": "hr",
    "description": "Create, print and revoke the attendance QR codes employees scan"
  },
  {
    "code": "request_leave",
    "module": "hr",
    "description": "Put in for leave, and view own leave history and balance"
  },
  {
    "code": "view_leave",
    "module": "hr",
    "description": "View leave requests and who is away"
  },
  {
    "code": "approve_leave",
    "module": "hr",
    "description": "Approve or decline a leave request"
  },
  {
    "code": "manage_leave",
    "module": "hr",
    "description": "Record or cancel leave on somebody's behalf, and adjust a balance"
  },
  {
    "code": "manage_leave_types",
    "module": "hr",
    "description": "Manage leave types, entitlement rules and the public holiday list"
  },
  {
    "code": "view_leave_reports",
    "module": "hr",
    "description": "View leave balances and entitlement across the company"
  }
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]['code'];

export const ROLE_GRANTS: Record<string, ReadonlyArray<readonly [PermissionCode, Scope]>> = {
  "Admin": [
    [
      "approve_assessment",
      "all"
    ],
    [
      "approve_leave",
      "all"
    ],
    [
      "approve_requisition",
      "all"
    ],
    [
      "assign_ticket",
      "all"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "close_ticket",
      "all"
    ],
    [
      "convert_ticket_to_project",
      "all"
    ],
    [
      "correct_attendance",
      "all"
    ],
    [
      "create_customer",
      "all"
    ],
    [
      "create_project",
      "all"
    ],
    [
      "create_ticket",
      "all"
    ],
    [
      "export_reports",
      "all"
    ],
    [
      "gps_check_in",
      "all"
    ],
    [
      "issue_invoice",
      "all"
    ],
    [
      "log_expense",
      "all"
    ],
    [
      "manage_attendance_codes",
      "all"
    ],
    [
      "manage_company_details",
      "all"
    ],
    [
      "manage_employees",
      "all"
    ],
    [
      "manage_leave",
      "all"
    ],
    [
      "manage_leave_types",
      "all"
    ],
    [
      "manage_project",
      "all"
    ],
    [
      "manage_quotations",
      "all"
    ],
    [
      "manage_records",
      "all"
    ],
    [
      "manage_roles",
      "all"
    ],
    [
      "manage_service_types",
      "all"
    ],
    [
      "manage_status_lists",
      "all"
    ],
    [
      "manage_users",
      "all"
    ],
    [
      "raise_requisition",
      "all"
    ],
    [
      "record_payment",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "review_assessment",
      "all"
    ],
    [
      "schedule_field_job",
      "all"
    ],
    [
      "submit_assessment",
      "all"
    ],
    [
      "view_attendance_records",
      "all"
    ],
    [
      "view_attendance_reports",
      "all"
    ],
    [
      "view_audit_log",
      "all"
    ],
    [
      "view_customers",
      "all"
    ],
    [
      "view_dashboard",
      "all"
    ],
    [
      "view_employees",
      "all"
    ],
    [
      "view_executive_dashboard",
      "all"
    ],
    [
      "view_field_jobs",
      "all"
    ],
    [
      "view_financial_reports",
      "all"
    ],
    [
      "view_invoices",
      "all"
    ],
    [
      "view_leave",
      "all"
    ],
    [
      "view_leave_reports",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ],
    [
      "view_project_cost",
      "all"
    ],
    [
      "view_projects",
      "all"
    ],
    [
      "view_quotations",
      "all"
    ],
    [
      "view_reports",
      "all"
    ],
    [
      "view_ticket_status",
      "all"
    ]
  ],
  "Executive": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "view_quotations",
      "all"
    ],
    [
      "view_executive_dashboard",
      "all"
    ],
    [
      "view_customers",
      "all"
    ],
    [
      "view_ticket_status",
      "all"
    ],
    [
      "view_projects",
      "all"
    ],
    [
      "view_project_cost",
      "all"
    ],
    [
      "view_field_jobs",
      "all"
    ],
    [
      "review_assessment",
      "all"
    ],
    [
      "view_invoices",
      "all"
    ],
    [
      "approve_requisition",
      "all"
    ],
    [
      "view_financial_reports",
      "all"
    ],
    [
      "view_reports",
      "all"
    ],
    [
      "export_reports",
      "all"
    ],
    [
      "view_employees",
      "all"
    ],
    [
      "view_attendance_records",
      "all"
    ],
    [
      "view_attendance_reports",
      "all"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_leave",
      "all"
    ],
    [
      "view_leave_reports",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ]
  ],
  "Finance": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "view_projects",
      "all"
    ],
    [
      "view_project_cost",
      "all"
    ],
    [
      "view_quotations",
      "all"
    ],
    [
      "manage_quotations",
      "all"
    ],
    [
      "view_invoices",
      "all"
    ],
    [
      "issue_invoice",
      "all"
    ],
    [
      "record_payment",
      "all"
    ],
    [
      "log_expense",
      "all"
    ],
    [
      "approve_requisition",
      "all"
    ],
    [
      "view_financial_reports",
      "all"
    ],
    [
      "view_reports",
      "all"
    ],
    [
      "export_reports",
      "all"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ]
  ],
  "HR": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "view_employees",
      "all"
    ],
    [
      "manage_employees",
      "all"
    ],
    [
      "view_attendance_records",
      "all"
    ],
    [
      "correct_attendance",
      "all"
    ],
    [
      "view_attendance_reports",
      "all"
    ],
    [
      "manage_attendance_codes",
      "all"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_leave",
      "all"
    ],
    [
      "approve_leave",
      "all"
    ],
    [
      "manage_leave",
      "all"
    ],
    [
      "manage_leave_types",
      "all"
    ],
    [
      "view_leave_reports",
      "all"
    ],
    [
      "manage_records",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ],
    [
      "gps_check_in",
      "all"
    ],
    [
      "submit_assessment",
      "all"
    ],
    [
      "view_projects",
      "projects"
    ],
    [
      "raise_requisition",
      "projects"
    ]
  ],
  "Receptionist": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "view_customers",
      "all"
    ],
    [
      "create_customer",
      "all"
    ],
    [
      "create_ticket",
      "all"
    ],
    [
      "view_ticket_status",
      "all"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ]
  ],
  "Supervisor": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "view_customers",
      "all"
    ],
    [
      "view_ticket_status",
      "all"
    ],
    [
      "assign_ticket",
      "all"
    ],
    [
      "close_ticket",
      "all"
    ],
    [
      "schedule_field_job",
      "all"
    ],
    [
      "view_field_jobs",
      "all"
    ],
    [
      "view_projects",
      "all"
    ],
    [
      "review_assessment",
      "team"
    ],
    [
      "approve_assessment",
      "team"
    ],
    [
      "view_attendance_records",
      "team"
    ],
    [
      "correct_attendance",
      "team"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_leave",
      "team"
    ],
    [
      "view_own_job_list",
      "all"
    ]
  ],
  "Project Manager": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "view_customers",
      "all"
    ],
    [
      "view_ticket_status",
      "all"
    ],
    [
      "convert_ticket_to_project",
      "all"
    ],
    [
      "create_project",
      "all"
    ],
    [
      "schedule_field_job",
      "all"
    ],
    [
      "view_field_jobs",
      "all"
    ],
    [
      "view_projects",
      "projects"
    ],
    [
      "manage_project",
      "projects"
    ],
    [
      "view_project_cost",
      "projects"
    ],
    [
      "raise_requisition",
      "projects"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ]
  ],
  "Technician": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ],
    [
      "gps_check_in",
      "all"
    ],
    [
      "submit_assessment",
      "all"
    ],
    [
      "view_projects",
      "projects"
    ],
    [
      "raise_requisition",
      "projects"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ]
  ],
  "Employee": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ],
    [
      "gps_check_in",
      "all"
    ],
    [
      "submit_assessment",
      "all"
    ],
    [
      "view_projects",
      "projects"
    ],
    [
      "raise_requisition",
      "projects"
    ]
  ]
};

/** Grants a system role can never lose (Palm Nova's 'floors'); the seed restores them. */
export const ROLE_FLOORS: Record<string, ReadonlyArray<readonly [PermissionCode, Scope]>> = {
  "Admin": [
    [
      "request_leave",
      "all"
    ]
  ],
  "Executive": [
    [
      "request_leave",
      "all"
    ]
  ],
  "Finance": [
    [
      "request_leave",
      "all"
    ]
  ],
  "HR": [
    [
      "request_leave",
      "all"
    ]
  ],
  "Receptionist": [
    [
      "request_leave",
      "all"
    ]
  ],
  "Supervisor": [
    [
      "request_leave",
      "all"
    ]
  ],
  "Project Manager": [
    [
      "request_leave",
      "all"
    ]
  ],
  "Technician": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ],
    [
      "gps_check_in",
      "all"
    ],
    [
      "submit_assessment",
      "all"
    ],
    [
      "view_projects",
      "projects"
    ],
    [
      "raise_requisition",
      "projects"
    ]
  ],
  "Employee": [
    [
      "view_dashboard",
      "all"
    ],
    [
      "clock_in_out",
      "all"
    ],
    [
      "request_leave",
      "all"
    ],
    [
      "view_own_job_list",
      "all"
    ],
    [
      "gps_check_in",
      "all"
    ],
    [
      "submit_assessment",
      "all"
    ],
    [
      "view_projects",
      "projects"
    ],
    [
      "raise_requisition",
      "projects"
    ]
  ]
};

export const SYSTEM_ROLE_NAMES = Object.keys(ROLE_GRANTS);

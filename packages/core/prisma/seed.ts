/**
 * Idempotent seed: 51 permissions, the 9 system roles (and their floors), the
 * day-one settings (status lists, service types, draft policy values, numbering), and
 * the first Admin from ADMIN_EMAIL / ADMIN_NAME / ADMIN_PASSWORD.
 * Safe on every deploy. Never put real staff details in this file.
 *
 * Local only: SEED_DEMO_EMPLOYEE=true also adds a placeholder Employee
 * account (employee@example.test) for the permission checks in P0's tests.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { createPrisma } from '../src/db/index';
import { seedPermissionsAndRoles } from '../src/seed/roles';
import { seedSettings } from '../src/seed/settings';
import { createStaffAccountIfMissing } from '../src/seed/users';

// The one .env for the monorepo is at the repo root.
loadEnv({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env'), quiet: true });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set (copy .env.example to .env at the repo root)');
  const db = createPrisma(url);
  try {
    const report = await seedPermissionsAndRoles(db);
    console.log('[seed] permissions created %d, updated %d', report.permissionsCreated, report.permissionsUpdated);
    console.log('[seed] roles created: %s', report.rolesCreated.join(', ') || 'none (already there)');
    console.log('[seed] floor grants added: %d', report.floorGrantsAdded);

    const settings = await seedSettings(db);
    console.log(
      '[seed] settings created: company %s, statuses %d, service types %d (questions %d), draft policy values %d, number sequences %d',
      settings.company ? 'yes' : 'already there',
      settings.statuses,
      settings.serviceTypes,
      settings.questions,
      settings.policies,
      settings.sequences,
    );

    const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;
    if (ADMIN_EMAIL && ADMIN_PASSWORD) {
      const created = await createStaffAccountIfMissing(db, {
        email: ADMIN_EMAIL,
        name: ADMIN_NAME || 'Administrator',
        password: ADMIN_PASSWORD,
        roleNames: ['Admin'],
        mustChangePassword: true,
      });
      console.log(created ? '[seed] first Admin created (must change password)' : '[seed] Admin already exists, left as is');
    } else {
      console.log('[seed] ADMIN_EMAIL / ADMIN_PASSWORD not set: no Admin created');
    }

    if (process.env.SEED_DEMO_EMPLOYEE === 'true') {
      if (process.env.NODE_ENV === 'production') throw new Error('SEED_DEMO_EMPLOYEE is for local use only');
      const created = await createStaffAccountIfMissing(db, {
        email: 'employee@example.test',
        name: '[Employee 1]',
        password: 'employee-local-only',
        roleNames: ['Employee'],
        mustChangePassword: false,
      });
      console.log(created ? '[seed] demo Employee created' : '[seed] demo Employee already exists');
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('[seed] failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});

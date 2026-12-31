import type { PrismaClient } from '../generated/prisma/client';
import { seedPermissionsAndRoles } from './roles';
import { seedSettings } from './settings';
import { createStaffAccountIfMissing } from './users';

type SeedEnv = Partial<Record<'ADMIN_EMAIL' | 'ADMIN_NAME' | 'ADMIN_PASSWORD' | 'SEED_DEMO_EMPLOYEE' | 'NODE_ENV', string>>;

/**
 * Idempotent seed: 51 permissions, the 9 system roles (and their floors), the
 * day-one settings (status lists, service types, draft policy values, numbering), and
 * the first Admin from ADMIN_EMAIL / ADMIN_NAME / ADMIN_PASSWORD. It adds what is
 * missing and leaves everything else as it is, so it is safe on every deploy and
 * every start (`npm run db:seed`, and the one app at start-up).
 * Never put real staff details in this file.
 *
 * Local only: SEED_DEMO_EMPLOYEE=true also adds a placeholder Employee
 * account (employee@example.test) for the permission checks in P0's tests.
 */
export async function runSeed(db: PrismaClient, env: SeedEnv, log: (line: string) => void = console.log): Promise<void> {
  const report = await seedPermissionsAndRoles(db);
  log(`[seed] permissions created ${report.permissionsCreated}, updated ${report.permissionsUpdated}`);
  log(`[seed] roles created: ${report.rolesCreated.join(', ') || 'none (already there)'}`);
  log(`[seed] floor grants added: ${report.floorGrantsAdded}`);

  const settings = await seedSettings(db);
  log(
    `[seed] settings created: company ${settings.company ? 'yes' : 'already there'}, statuses ${settings.statuses}, service types ${settings.serviceTypes} (questions ${settings.questions}), draft policy values ${settings.policies}, number sequences ${settings.sequences}`,
  );

  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const created = await createStaffAccountIfMissing(db, {
      email: env.ADMIN_EMAIL,
      name: env.ADMIN_NAME || 'Administrator',
      password: env.ADMIN_PASSWORD,
      roleNames: ['Admin'],
      mustChangePassword: true,
    });
    log(created ? '[seed] first Admin created (must change password)' : '[seed] Admin already exists, left as is');
  } else {
    log('[seed] ADMIN_EMAIL / ADMIN_PASSWORD not set: no Admin created');
  }

  if (env.SEED_DEMO_EMPLOYEE === 'true') {
    if (env.NODE_ENV === 'production') throw new Error('SEED_DEMO_EMPLOYEE is for local use only');
    const created = await createStaffAccountIfMissing(db, {
      email: 'employee@example.test',
      name: '[Employee 1]',
      password: 'employee-local-only',
      roleNames: ['Employee'],
      mustChangePassword: false,
    });
    log(created ? '[seed] demo Employee created' : '[seed] demo Employee already exists');
  }
}

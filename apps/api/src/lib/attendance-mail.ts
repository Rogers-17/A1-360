import { checkInEmail, recordEmailOutcome } from '@a1/core/services';
import type { AppDeps } from '../deps';

/**
 * The check-in email, sent after the scan is saved. The caller does not wait
 * for it, so a slow or broken mail server never holds up a scan; the outcome
 * is counted on Check-in codes. Returns the promise for tests.
 */
export function sendCheckInEmail(deps: AppDeps, scan: { scanId: number; kind: 'in' | 'out'; late: boolean }): Promise<void> {
  return (async () => {
    try {
      if (scan.kind !== 'in') return;
      const message = await checkInEmail(deps.db, scan.scanId, scan.late);
      if (!message) return;
      try {
        await deps.sendMail(message);
        await recordEmailOutcome(deps.db, 'check_in', true, deps.now());
      } catch (error) {
        console.error('[mail] check-in email failed', (error as Error).message);
        await recordEmailOutcome(deps.db, 'check_in', false, deps.now());
      }
    } catch (error) {
      console.error('[mail] check-in email not sent', (error as Error).message);
    }
  })();
}

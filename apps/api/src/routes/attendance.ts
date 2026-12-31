import { Router, type Request, type Response } from 'express';
import {
  checkInInput,
  correctionInput,
  correctionListQuery,
  dayCorrectionInput,
  directCorrectionInput,
  hashSecret,
  holidayInput,
  holidayListQuery,
  isDay,
  lateReasonInput,
  monthGridQuery,
  monthQuery,
  newSecret,
  pairInput,
  printedCodeInput,
  rejectInput,
  screenInput,
  screenUpdate,
  stopInput,
  todayQuery,
} from '@a1/core/attendance';
import {
  addHoliday,
  approveCorrection,
  checkIn,
  codesOverview,
  createPrintedCode,
  createScreen,
  currentDoorCode,
  decidePhoneRequest,
  employeeAttendance,
  listCorrections,
  listHolidays,
  makeCorrection,
  monthCsv,
  monthGrid,
  myAttendance,
  pairScreen,
  printSheet,
  registerCsv,
  rejectCorrection,
  removeHoliday,
  requestCorrection,
  requestDayCorrection,
  requestPhoneMove,
  rollCall,
  screenPairingLink,
  setLateReason,
  stopPrintedCode,
  unpairScreen,
  updateScreen,
} from '@a1/core/services';
import type { AppDeps } from '../deps';
import { longCookie, readCookie } from '../lib/cookies';
import { notFound } from '../lib/http-error';
import { actorOf, idParam, parseQuery } from '../lib/params';
import { requestMeta } from '../lib/request-meta';
import { parseBody } from '../lib/validate';
import { createLimiter, rateLimit } from '../middleware/rate-limit';
import { requirePermission, requireSession } from '../middleware/session';

/** The phone's device cookie (only its hash is stored) and the door screen's cookie. */
export const DEVICE_COOKIE = 'a1360_device';
export const DOOR_COOKIE = 'a1360_door';
const DEVICE_PATH = '/api/v1/attendance';
const DOOR_PATH = '/api/v1/door';

/**
 * Attendance (P3). Permissions are checked here by code and, for records,
 * again by scope in the services (a record outside your scope is a 404).
 */
export function attendanceRoutes(deps: AppDeps): Router {
  const router = Router();
  const session = requireSession(deps);
  router.use(['/attendance', '/employees/:id/attendance'], session);
  const checkInLimiter = createLimiter({ limit: 10, windowMs: 60_000, now: deps.now });

  /** The phone's device id, set on its first check-in. */
  const deviceHash = (req: Request, res: Response) => {
    let value = readCookie(req, DEVICE_COOKIE);
    if (!value || !/^[A-Za-z0-9_-]{40,60}$/.test(value)) {
      value = newSecret();
      res.cookie(DEVICE_COOKIE, value, longCookie(deps.env.APP_URL, DEVICE_PATH));
    }
    return hashSecret(value);
  };

  // My check-ins: clock_in_out ---------------------------------------------------
  router.post(
    '/attendance/check-in',
    requirePermission('clock_in_out'),
    rateLimit([{ limiter: checkInLimiter, key: (req) => req.user?.id ?? null }], 'Too many scans in a minute. Wait a moment and scan again.'),
    async (req, res) => {
      const input = parseBody(checkInInput, req.body);
      const device = { hash: deviceHash(req, res), userAgent: req.get('user-agent') ?? null };
      const result = await checkIn(deps.db, actorOf(req), input, device, { now: deps.now(), secret: deps.env.ATTENDANCE_QR_SECRET });
      res.status(result.repeated ? 200 : 201).json({ checkIn: result });
    },
  );
  router.patch('/attendance/scans/:id/late-reason', requirePermission('clock_in_out'), async (req, res) => {
    await setLateReason(deps.db, actorOf(req), idParam(req), parseBody(lateReasonInput, req.body).reason, deps.now());
    res.json({ ok: true });
  });
  router.get('/attendance/me', requirePermission('clock_in_out'), async (req, res) => {
    res.json({ attendance: await myAttendance(deps.db, req.user!.id, parseQuery(monthQuery, req.query).month, deps.now()) });
  });
  router.post('/attendance/me/corrections', requirePermission('clock_in_out'), async (req, res) => {
    res.status(201).json({ correction: await requestCorrection(deps.db, actorOf(req), parseBody(correctionInput, req.body), deps.now()) });
  });
  // The canvas dialog: a day with the correct clock-in and/or clock-out (one or two corrections, all or none).
  router.post('/attendance/me/corrections/day', requirePermission('clock_in_out'), async (req, res) => {
    res.status(201).json({ corrections: await requestDayCorrection(deps.db, actorOf(req), parseBody(dayCorrectionInput, req.body), deps.now()) });
  });
  router.post('/attendance/me/phone-request', requirePermission('clock_in_out'), async (req, res) => {
    res.json(await requestPhoneMove(deps.db, actorOf(req), deviceHash(req, res)));
  });

  // Records: view_attendance_records (scoped) ------------------------------------
  router.get('/attendance/today', requirePermission('view_attendance_records'), async (req, res) => {
    res.json(await rollCall(deps.db, actorOf(req), parseQuery(todayQuery, req.query), deps.now()));
  });
  router.get('/attendance/month', requirePermission('view_attendance_records'), async (req, res) => {
    res.json(await monthGrid(deps.db, actorOf(req), parseQuery(monthGridQuery, req.query), deps.now()));
  });
  router.get('/employees/:id/attendance', requirePermission('view_attendance_records'), async (req, res) => {
    res.json({ attendance: await employeeAttendance(deps.db, actorOf(req), idParam(req), parseQuery(monthQuery, req.query).month, deps.now()) });
  });

  // The payroll export: view_attendance_reports (scoped) -------------------------
  router.get('/attendance/month.csv', requirePermission('view_attendance_reports'), async (req, res) => {
    const { month, csv } = await monthCsv(deps.db, actorOf(req), parseQuery(monthQuery, req.query).month, deps.now());
    res.set('Cache-Control', 'private, no-store');
    res.attachment(`attendance-${month}.csv`);
    res.type('text/csv; charset=utf-8').send(`\uFEFF${csv}`);
  });

  router.get('/attendance/register.csv', requirePermission('view_attendance_reports'), async (req, res) => {
    const { month, csv } = await registerCsv(deps.db, actorOf(req), parseQuery(monthQuery, req.query).month, deps.now());
    res.set('Cache-Control', 'private, no-store');
    res.attachment(`attendance-register-${month}.csv`);
    res.type('text/csv; charset=utf-8').send(`\uFEFF${csv}`);
  });

  // Corrections: correct_attendance (scoped, never your own) ---------------------
  router.get('/attendance/corrections', requirePermission('correct_attendance'), async (req, res) => {
    res.json({ corrections: await listCorrections(deps.db, actorOf(req), parseQuery(correctionListQuery, req.query).status) });
  });
  router.post('/attendance/corrections', requirePermission('correct_attendance'), async (req, res) => {
    const input = parseBody(directCorrectionInput, req.body);
    res.status(201).json({ correction: await makeCorrection(deps.db, actorOf(req), input.employeeId, input, deps.now()) });
  });
  router.post('/attendance/corrections/:id/approve', requirePermission('correct_attendance'), async (req, res) => {
    res.json({ correction: await approveCorrection(deps.db, actorOf(req), idParam(req), deps.now()) });
  });
  router.post('/attendance/corrections/:id/reject', requirePermission('correct_attendance'), async (req, res) => {
    res.json({ correction: await rejectCorrection(deps.db, actorOf(req), idParam(req), parseBody(rejectInput, req.body).reason, deps.now()) });
  });

  // Holidays: read with the records, managed with the leave settings ------------
  router.get('/attendance/holidays', requirePermission(['view_attendance_records', 'manage_leave_types']), async (req, res) => {
    const year = parseQuery(holidayListQuery, req.query).year ?? deps.now().getUTCFullYear();
    res.json({ year, holidays: await listHolidays(deps.db, year) });
  });
  router.post('/attendance/holidays', requirePermission('manage_leave_types'), async (req, res) => {
    res.status(201).json({ holiday: await addHoliday(deps.db, actorOf(req), parseBody(holidayInput, req.body)) });
  });
  router.delete('/attendance/holidays/:day', requirePermission('manage_leave_types'), async (req, res) => {
    const day = String(req.params.day);
    if (!isDay(day)) throw notFound();
    await removeHoliday(deps.db, actorOf(req), day);
    res.json({ ok: true });
  });

  // Check-in codes: manage_attendance_codes -------------------------------------
  const codes = requirePermission('manage_attendance_codes');
  router.get('/attendance/codes/overview', codes, async (_req, res) => {
    res.json(await codesOverview(deps.db, deps.now()));
  });
  router.post('/attendance/screens', codes, async (req, res) => {
    res.status(201).json({ screen: await createScreen(deps.db, actorOf(req), parseBody(screenInput, req.body), deps.now()) });
  });
  router.patch('/attendance/screens/:id', codes, async (req, res) => {
    res.json({ screen: await updateScreen(deps.db, actorOf(req), idParam(req), parseBody(screenUpdate, req.body), deps.now()) });
  });
  router.post('/attendance/screens/:id/pairing-link', codes, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await screenPairingLink(deps.db, actorOf(req), idParam(req), deps.env.APP_URL, deps.now()));
  });
  router.post('/attendance/screens/:id/unpair', codes, async (req, res) => {
    await unpairScreen(deps.db, actorOf(req), idParam(req));
    res.json({ ok: true });
  });
  router.post('/attendance/printed-codes', codes, async (req, res) => {
    res.status(201).json({ code: await createPrintedCode(deps.db, actorOf(req), parseBody(printedCodeInput, req.body), deps.now()) });
  });
  router.post('/attendance/printed-codes/:id/stop', codes, async (req, res) => {
    await stopPrintedCode(deps.db, actorOf(req), idParam(req), parseBody(stopInput, req.body).reason, deps.now());
    res.json({ ok: true });
  });
  router.get('/attendance/printed-codes/:id/sheet', codes, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.json({ sheet: await printSheet(deps.db, idParam(req), deps.env.APP_URL, deps.now()) });
  });
  router.post('/attendance/phone-requests/:id/move', codes, async (req, res) => {
    await decidePhoneRequest(deps.db, actorOf(req), idParam(req), 'move', deps.now());
    res.json({ ok: true });
  });
  router.post('/attendance/phone-requests/:id/decline', codes, async (req, res) => {
    await decidePhoneRequest(deps.db, actorOf(req), idParam(req), 'decline', deps.now());
    res.json({ ok: true });
  });

  return router;
}

/**
 * The door screen's own routes. No user session: the screen proves itself
 * with the cookie it got from a one-time pairing link, and that cookie can
 * read only the screen's current code.
 */
export function doorRoutes(deps: AppDeps): Router {
  const router = Router();
  const pairLimiter = createLimiter({ limit: 10, windowMs: 15 * 60_000, now: deps.now });

  router.post('/pair', rateLimit([{ limiter: pairLimiter, key: (req) => req.ip ?? 'unknown' }], 'Too many tries. Wait a few minutes.'), async (req, res) => {
    const { cookie } = await pairScreen(deps.db, parseBody(pairInput, req.body).token, deps.now(), requestMeta(req));
    res.cookie(DOOR_COOKIE, cookie, longCookie(deps.env.APP_URL, DOOR_PATH));
    res.json({ ok: true });
  });

  router.get('/code', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await currentDoorCode(deps.db, readCookie(req, DOOR_COOKIE), deps.env.ATTENDANCE_QR_SECRET, deps.env.APP_URL, deps.now()));
  });

  return router;
}

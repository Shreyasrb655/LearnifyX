import { catchAsync } from '../utils/catchAsync.js';
import { authService } from '../services/authService.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { deviceSessionService, requestContext } from '../services/deviceSessionService.js';
import { ApiError } from '../utils/ApiError.js';
import { DEVICE_ID } from '../services/deviceLockService.js';
import { deviceLabel } from '../utils/userAgent.js';
import { env } from '../config/environment.js';

// logic-fixes 3.2: the browser's device id comes from the request body (localStorage) or the httpOnly
// cookie, whichever survived. Last, the id a browser without one offers: only for a student who is not registered yet.
const DEVICE_COOKIE = 'lx_device';
function loginContext(req) {
  const ctx = requestContext(req);
  const cookie = String(req.headers.cookie || '').split(';').map((p) => p.trim()).find((p) => p.startsWith(`${DEVICE_COOKIE}=`))?.slice(DEVICE_COOKIE.length + 1);
  const ids = [req.body?.device_id, cookie, req.body?.device_offer].filter((v) => typeof v === 'string' && DEVICE_ID.test(v));
  return { ...ctx, device: { ids, label: deviceLabel(req.body?.device, ctx.userAgent), ip: ctx.ip } };
}
function keepDevice(res, data) {
  if (!data?.device_id) return;
  const prod = env.NODE_ENV === 'production'; // the deployed API is on another site than the pages
  res.cookie(DEVICE_COOKIE, data.device_id, { httpOnly: true, secure: prod, sameSite: prod ? 'none' : 'lax', maxAge: 400 * 24 * 3600e3, path: '/api/auth' });
}

export const register = catchAsync(async (req, res) => {
  // requireAdminCode has already verified the access code for role=ADMIN.
  const data = req.body.role === 'ADMIN'
    ? await authService.registerAdmin(req.body, requestContext(req))
    : await authService.register(req.body, loginContext(req));
  keepDevice(res, data);
  ApiResponse.created(res, data, 'Registration successful');
});

export const login = catchAsync(async (req, res) => {
  const data = await authService.login(req.body, loginContext(req));
  keepDevice(res, data);
  ApiResponse.success(res, data, 'Login successful');
});

export const getMe = catchAsync(async (req, res) => {
  const data = await authService.getMe(req.user.id);
  ApiResponse.success(res, data, 'User profile fetched successfully');
});

export const forgotPassword = catchAsync(async (req, res) => {
  const data = await authService.forgotPassword(req.body.email);
  ApiResponse.success(res, data, 'Password reset email sent');
});

export const verifyResetToken = catchAsync(async (req, res) => {
  const data = await authService.verifyResetToken(req.body.token);
  ApiResponse.success(res, data, 'Reset link is valid');
});

export const resetPassword = catchAsync(async (req, res) => {
  const { token, newPassword } = req.body;
  const data = await authService.resetPassword(token, newPassword);
  ApiResponse.success(res, data, 'Password reset successfully');
});


// ─── Phase 13 A2: devices ────────────────────────────────
export const listSessions = catchAsync(async (req, res) => {
  const data = await deviceSessionService.list(req.user.id, req.user.sid);
  ApiResponse.success(res, data, 'Sessions fetched');
});

/** "Log out this device": revokes the session the request came from. */
export const logout = catchAsync(async (req, res) => {
  if (req.user.sid) await deviceSessionService.revoke(req.user.id, req.user.sid, 'logout');
  ApiResponse.success(res, { revoked: !!req.user.sid }, 'Logged out');
});

/** Revokes one of the user's own sessions (the "Log out" button on another device's row). */
export const revokeSession = catchAsync(async (req, res) => {
  const n = await deviceSessionService.revoke(req.user.id, String(req.params.sid), 'logout_remote');
  if (!n) throw ApiError.notFound('Session not found');
  ApiResponse.success(res, { revoked: true, current: req.params.sid === req.user.sid }, 'Device logged out');
});

/** "Log out all other devices": returns a fresh token for this device. */
export const logoutOthers = catchAsync(async (req, res) => {
  const data = await deviceSessionService.revokeOthers(req.user, req.user.sid, requestContext(req));
  ApiResponse.success(res, data, 'Other devices logged out');
});

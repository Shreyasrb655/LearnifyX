import { catchAsync } from '../utils/catchAsync.js';
import { authService } from '../services/authService.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { deviceSessionService, requestContext } from '../services/deviceSessionService.js';
import { ApiError } from '../utils/ApiError.js';

export const register = catchAsync(async (req, res) => {
  // requireAdminCode has already verified the access code for role=ADMIN.
  const data = req.body.role === 'ADMIN'
    ? await authService.registerAdmin(req.body, requestContext(req))
    : await authService.register(req.body, requestContext(req));
  ApiResponse.created(res, data, 'Registration successful');
});

export const login = catchAsync(async (req, res) => {
  const data = await authService.login(req.body, requestContext(req));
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

import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import * as nt from '../services/notificationService.js';

// class-tests Part 3: the bell (/api/notifications, any signed-in user; not behind the evaluation
// gate) and admin announcements (/api/admin/announcements).
export const notificationRoutes = numericIds(Router());
notificationRoutes.use(authenticate);
notificationRoutes.get('/', catchAsync(async (req, res) => ApiResponse.success(res, await nt.listNotifications(req.user.id, req.query.limit), 'Notifications fetched')));
notificationRoutes.post('/read-all', catchAsync(async (req, res) => ApiResponse.success(res, await nt.markAllRead(req.user.id), 'All marked read')));
notificationRoutes.post('/:id/read', catchAsync(async (req, res) => ApiResponse.success(res, await nt.markRead(req.user.id, req.params.id), 'Marked read')));

export const announcementRoutes = Router();
announcementRoutes.use(authenticate, authorize('ADMIN'));
announcementRoutes.get('/', catchAsync(async (req, res) => ApiResponse.success(res, await nt.listAnnouncements(), 'Announcements fetched')));
announcementRoutes.post('/', catchAsync(async (req, res) => ApiResponse.created(res, await nt.sendAnnouncement(req.user, req.body ?? {}), 'Announcement sent')));

import { Server } from 'socket.io';
import { verifyAccessToken } from '../middleware/authenticate.js';
import { corsOriginAllowed } from '../app.js';
import * as live from '../services/liveTestService.js';
import * as notifications from '../services/notificationService.js';

/**
 * Phase 13 C: Socket.IO for live test monitoring.
 * Every socket authenticates with the same JWT as the REST API (signature, expiry, device session).
 * Students join their own running test's room and report events; only admins may join the
 * monitoring room, which receives a fresh card for every event.
 */
export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: (origin, cb) => cb(null, corsOriginAllowed(origin)), credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) throw new Error('No token');
      const ctx = {
        userAgent: String(socket.handshake.headers['user-agent'] || '').slice(0, 512),
        ip: String(socket.handshake.headers['x-forwarded-for'] || socket.handshake.address || '').split(',')[0].trim().replace(/^::ffff:/, ''),
      };
      socket.data.user = await verifyAccessToken(token, ctx);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  // Wraps a handler: errors go back in the ack (if any), never crash the socket.
  const handle = (socket, fn) => async (payload = {}, ack) => {
    try {
      const out = await fn(payload);
      if (typeof ack === 'function') ack({ ok: true, ...(out ?? {}) });
    } catch (err) {
      if (typeof ack === 'function') ack({ ok: false, message: err.message });
    }
  };

  io.on('connection', (socket) => {
    const user = socket.data.user;
    // class-tests Part 3: every socket gets its user's notifications ('notification:new').
    socket.join(notifications.userRoom(user.id));

    socket.on('monitor:join', handle(socket, async () => {
      if (user.role !== 'ADMIN') throw new Error('Admins only');
      socket.join(live.ADMIN_ROOM);
      return { cards: await live.liveCards() };
    }));

    socket.on('test:join', handle(socket, async ({ attemptId }) => {
      if (user.role !== 'STUDENT') throw new Error('Students only');
      const id = Number(attemptId);
      // Validate first (theirs, monitored), then join: the room carries "time added" / "ended".
      const status = await live.canJoin(user, id);
      socket.join(live.attemptRoom(id));
      socket.data.attemptId = id;
      await live.joinTest(user, id);
      return { status };
    }));

    socket.on('test:answer', handle(socket, (p) => live.reportAnswer(user, p)));
    socket.on('test:position', handle(socket, (p) => live.reportPosition(user, p)));
    socket.on('test:focus', handle(socket, (p) => live.reportFocus(user, p)));
    socket.on('test:idle', handle(socket, (p) => live.reportIdle(user, p)));

    socket.on('test:leave', handle(socket, async () => {
      const id = socket.data.attemptId;
      if (!id) return;
      socket.leave(live.attemptRoom(id));
      socket.data.attemptId = null;
    }));

    socket.on('disconnect', () => {
      const id = socket.data.attemptId;
      if (id) live.reportDisconnect(user.id, id).catch(() => {});
    });
  });

  live.attachIo(io);
  notifications.attachIo(io);
  return io;
}

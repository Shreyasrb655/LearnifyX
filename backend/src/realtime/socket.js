import { Server } from 'socket.io';
import { verifyAccessToken } from '../middleware/authenticate.js';
import { corsOriginAllowed } from '../app.js';
import { ApiError } from '../utils/ApiError.js';
import * as live from '../services/liveTestService.js';
import * as notifications from '../services/notificationService.js';
import { onClassTestSubmitted } from '../services/classTestService.js';

/**
 * Phase 13 C: Socket.IO for live test monitoring.
 * Every socket authenticates with the same JWT as the REST API (signature, expiry, device session).
 * Students join their own running test's room and report events; only admins may join the
 * monitoring room, which receives a fresh card for every event.
 */
export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    path: '/socket.io',
    cors: { origin: (origin, cb) => cb(null, corsOriginAllowed(origin)), credentials: true, methods: ['GET', 'POST'] },
    // class-fix Part 1: Render's proxy closes idle connections; ping well inside its window.
    pingInterval: 20000,
    pingTimeout: 25000,
  });
  // Handshake failures (CORS origin, bad request) were silent: log them, without values.
  io.engine.on('connection_error', (err) => {
    console.error('[socket] connection error:', err.code, err.message, 'origin:', err.req?.headers?.origin ?? '-', 'transport:', err.req?._query?.transport ?? '-');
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
    } catch (err) {
      if (!err?.statusCode || err.statusCode >= 500) console.error('[socket] auth failed:', err?.code ?? '', err?.message);
      next(new Error('unauthorized'));
    }
  });

  // Wraps a handler: errors go back in the ack (if any), never crash the socket.
  // Answers and moves from one socket are handled in the order they were sent: a debounced answer that
  // is still being saved must not land after the move and put "task x of n" back on the earlier task.
  // The next message waits until fn calls its second argument (saved) or ends: checking an SQL answer may take
  // seconds, and the answers behind it must be saved by then.
  const inOrder = (socket, fn) => (payload, ack) => {
    const turn = () => new Promise((next) => { handle(socket, (p) => fn(p, next))(payload, ack).then(next, next); });
    socket.data.liveChain = (socket.data.liveChain ?? Promise.resolve()).then(turn);
    return socket.data.liveChain;
  };
  const handle = (socket, fn) => async (payload, ack) => {
    try {
      const out = await fn(payload && typeof payload === 'object' ? payload : {});
      if (typeof ack === 'function') ack({ ok: true, ...(out ?? {}) });
    } catch (err) {
      // class-fix Part 1: a failed handler (e.g. monitor:join hitting a DB error) used to vanish into
      // the ack, so production logs showed nothing while the admin page sat on "Connecting...".
      if (!err?.statusCode || err.statusCode >= 500) {
        console.error('[socket] handler failed:', err?.code ?? '', err?.message, err?.sqlTemplate ? `SQL: ${err.sqlTemplate.replace(/\s+/g, ' ')}` : '');
      }
      if (typeof ack === 'function') ack({ ok: false, message: err?.statusCode && err.statusCode < 500 ? err.message : 'That did not work. Please try again.', ...(err?.code === 'TEST_MOVED' ? { code: err.code } : {}) });
    }
  };

  io.on('connection', (socket) => {
    const user = socket.data.user;
    // class-tests Part 3: every socket gets its user's notifications ('notification:new').
    socket.join(notifications.userRoom(user.id));

    socket.on('monitor:join', handle(socket, async () => {
      if (user.role !== 'ADMIN') throw ApiError.forbidden('Admins only');
      socket.join(live.ADMIN_ROOM);
      return { cards: await live.liveCards() };
    }));

    socket.on('test:join', handle(socket, async ({ attemptId, device, page }) => {
      if (user.role !== 'STUDENT') throw ApiError.forbidden('Students only');
      const id = Number(attemptId);
      // Validate first (theirs, monitored), then join: the room carries "time added" / "ended".
      const status = await live.canJoin(user, id);
      socket.join(live.attemptRoom(id));
      socket.data.attemptId = id;
      socket.data.page = typeof page === 'string' ? page : null;
      // Asked after joining the room: a page the test moved away from at this moment is told here or by test:moved.
      const { messages, limit, moved } = await live.joinTest(user, id, { device, page: socket.data.page, userAgent: socket.handshake.headers['user-agent'] });
      if (moved) live.becomeOlder(socket, id);
      return { status, messages, ...(limit === undefined ? {} : { time_limit_seconds: limit }), ...(moved ? { moved: true } : {}) };
    }));

    // logic-fixes 3.4: delivered / seen receipts for teacher messages (students never send text).
    socket.on('test:message-ack', handle(socket, (p) => live.reportReceipt(user, p)));

    socket.on('test:answer', inOrder(socket, (p, saved) => live.reportAnswer(user, p, saved)));
    socket.on('test:position', inOrder(socket, (p) => live.reportPosition(user, p)));
    socket.on('test:focus', handle(socket, (p) => live.reportFocus(user, p)));
    socket.on('test:idle', handle(socket, (p) => live.reportIdle(user, p)));
    // class-fix Part 4: the class-test page came back after being hidden; counted on the server.
    // In order with the answers: a test handed in here holds every answer sent before it.
    socket.on('test:away', inOrder(socket, async (p) => {
      if (user.role !== 'STUDENT') throw ApiError.forbidden('Students only');
      const out = await live.reportAway(user, p);
      if (out.auto_submitted) await onClassTestSubmitted(Number(p.attemptId)).catch(() => {});
      return out;
    }));

    socket.on('test:leave', handle(socket, async () => {
      const id = socket.data.attemptId;
      if (!id) return; // also an older page: closing its socket is all there is to do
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

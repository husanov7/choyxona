import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { authenticate } from './auth.js';
import { config } from './config.js';
import { one } from './db.js';

let io: Server | null = null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Kanallar:
 *   staff          — barcha xodimlar: bronlar taxtasi o'zgardi, ofitsiant chaqirildi
 *   booking:<id>   — shu xona daftarini ochib turganlar
 *   bill:<token>   — stoldagi QR orqali hisobni ko'rayotgan mijoz
 * Tekshiruv ulanish tugashidan OLDIN bo'ladi — ulangan zahoti xabarlar keladi.
 */
export function initRealtime(server: HttpServer) {
  io = new Server(server, { cors: config.corsOrigin ? { origin: config.corsOrigin } : undefined, maxHttpBufferSize: 10_000 });

  io.use(async (socket, next) => {
    const { token, billToken } = socket.handshake.auth ?? {};
    try {
      if (token) {
        socket.data.user = await authenticate(String(token));
        return next();
      }
      if (billToken && UUID.test(String(billToken))) {
        const b = await one(`SELECT id FROM bookings WHERE public_token = $1 AND status = 'seated'`, [String(billToken)]);
        if (b) {
          socket.data.billToken = String(billToken);
          return next();
        }
      }
    } catch {
      /* pastda rad etiladi */
    }
    next(new Error('unauthorized'));
  });

  io.on('connection', (socket) => {
    if (socket.data.user) {
      socket.join('staff');
      socket.on('booking:join', (id: unknown) => Number.isInteger(Number(id)) && socket.join(`booking:${Number(id)}`));
      socket.on('booking:leave', (id: unknown) => socket.leave(`booking:${Number(id)}`));
    } else if (socket.data.billToken) {
      socket.join(`bill:${socket.data.billToken}`);
    }
  });
  return io;
}

export function emitBooking(booking: { id: number; public_token?: string }, event: string, payload: unknown = {}) {
  if (!io) return;
  io.to('staff').to(`booking:${booking.id}`).emit(event, { bookingId: booking.id, ...((payload as object) ?? {}) });
  if (booking.public_token) io.to(`bill:${booking.public_token}`).emit('bill:changed', { bookingId: booking.id });
}

export function emitStaff(event: string, payload: unknown) {
  io?.to('staff').emit(event, payload);
}

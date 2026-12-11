import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getToken } from './api';

/** Ma'lumotni yuklash: { data, error, loading, reload } */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = useCallback(() => {
    const my = ++seq.current;
    setLoading(true);
    return fn()
      .then((d) => {
        if (my === seq.current) {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => my === seq.current && setError(e.message ?? 'Xato'))
      .finally(() => my === seq.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

let shared: Socket | null = null;
let sharedToken: string | null = null;

/** Xodimlar uchun bitta umumiy Socket.IO ulanish */
export function staffSocket() {
  const token = getToken();
  if (!token) return null;
  if (shared && sharedToken === token) return shared;
  shared?.close();
  sharedToken = token;
  shared = io({ auth: { token }, transports: ['websocket', 'polling'] });
  return shared;
}

/** Hodisa kelganda funksiyani chaqirish (masalan, qayta yuklash) */
export function useSocketEvent(event: string, handler: (payload: any) => void, joinBookingId?: number) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const s = staffSocket();
    if (!s) return;
    const fn = (p: any) => ref.current(p);
    s.on(event, fn);
    const join = () => joinBookingId && s.emit('booking:join', joinBookingId);
    join();
    s.on('connect', join);
    return () => {
      s.off(event, fn);
      s.off('connect', join);
      if (joinBookingId) s.emit('booking:leave', joinBookingId);
    };
  }, [event, joinBookingId]);
}

/** Har N soniyada qayta chizish (masalan "hozir" chizig'i uchun) */
export function useNow(intervalMs = 60000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

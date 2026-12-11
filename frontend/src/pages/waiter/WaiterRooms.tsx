import { ChevronRight, Coffee, LogOut, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { Empty, ErrorNote, useToast } from '../../components/ui';
import { hhmm } from '../../format';
import { useLoad, useSocketEvent } from '../../hooks';

/** Ofitsiant telefonida: hozir o'tirgan xonalar */
export function WaiterRooms() {
  const { user, signOut } = useAuth();
  const toast = useToast();
  const active = useLoad(() => api<any[]>('/bookings/active'), []);
  useSocketEvent('board:changed', () => active.reload());
  useSocketEvent('waiter:called', (p) => toast({ kind: 'ok', text: `${p.room}: mijoz chaqiryapti` }));

  return (
    <div className="phone">
      <header className="phone-head">
        <Coffee size={24} className="accent" aria-hidden />
        <div className="grow">
          <div className="b" style={{ fontSize: 18 }}>Xonalar</div>
          <div className="muted small">{user?.name}</div>
        </div>
        <button className="icon-btn ghost" onClick={signOut} aria-label="Chiqish"><LogOut size={19} /></button>
      </header>
      <div className="phone-body">
        <ErrorNote error={active.error} />
        {active.data?.length === 0 && <Empty>Hozir hech qaysi xonada mijoz yo‘q</Empty>}
        {active.data?.map((b) => (
          <Link key={b.id} to={`/ofitsiant/${b.id}`} className="room-card">
            <div className="grow">
              <div className="b" style={{ fontSize: 20 }}>{b.roomName}</div>
              <div className="muted small row" style={{ gap: 5, marginTop: 2 }}><Users size={14} aria-hidden />{b.customerName} · {b.guests} kishi · {hhmm(b.seatedAt ?? b.startsAt)} dan</div>
            </div>
            <ChevronRight size={20} className="muted" aria-hidden />
          </Link>
        ))}
      </div>
    </div>
  );
}

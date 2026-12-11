import { BarChart3, BookOpen, CalendarDays, Coffee, History, LogOut, Phone, Receipt, Settings, Users, UtensilsCrossed } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';
import { ROLE } from '../format';
import { useSocketEvent } from '../hooks';
import { OverdueReminders } from './OverdueReminders';
import { useToast } from './ui';

export function AdminLayout() {
  const { user, signOut } = useAuth();
  const toast = useToast();
  useSocketEvent('booking:requested', (b) => toast({ kind: 'ok', text: `Saytdan yangi bron so‘rovi: ${b.room}` }));
  useSocketEvent('waiter:called', (p) => toast({ kind: 'ok', text: `${p.room}: mijoz ofitsiantni chaqiryapti` }));

  const link = ({ isActive }: { isActive: boolean }) => `nav-link ${isActive ? 'on' : ''}`;
  return (
    <div className="admin">
      <nav className="sidebar" aria-label="Asosiy menyu">
        <div className="brand">
          <Coffee size={26} className="accent" aria-hidden />
          <span>Choyxona</span>
        </div>
        <NavLink to="/admin" end className={link}>
          <CalendarDays size={19} aria-hidden />
          Bronlar
        </NavLink>
        <NavLink to="/admin/ovqat" className={link}>
          <Phone size={19} aria-hidden />
          Ovqat kelishish
        </NavLink>
        <NavLink to="/admin/daftar" className={link}>
          <BookOpen size={19} aria-hidden />
          Xona daftari
        </NavLink>
        <NavLink to="/admin/hisoblar" className={link}>
          <Receipt size={19} aria-hidden />
          Hisoblar
        </NavLink>
        {user?.role === 'owner' && (
          <NavLink to="/admin/menyu" className={link}>
            <UtensilsCrossed size={19} aria-hidden />
            Menyu va narxlar
          </NavLink>
        )}
        <NavLink to="/admin/hisobot" className={link}>
          <BarChart3 size={19} aria-hidden />
          Kunlik hisobot
        </NavLink>
        <NavLink to="/admin/tarix" className={link}>
          <History size={19} aria-hidden />
          Tarix
        </NavLink>
        {user?.role === 'owner' && (
          <NavLink to="/admin/xodimlar" className={link}>
            <Users size={19} aria-hidden />
            Xodimlar
          </NavLink>
        )}
        {user?.role === 'owner' && (
          <NavLink to="/admin/sozlamalar" className={link}>
            <Settings size={19} aria-hidden />
            Sozlamalar
          </NavLink>
        )}
        <div className="me">
          <div className="avatar">{user?.name[0]}</div>
          <div className="grow small">
            <div className="b">{user?.name}</div>
            {user && ROLE[user.role] !== user.name && <div className="muted">{ROLE[user.role]}</div>}
          </div>
          <button type="button" className="icon-btn ghost" onClick={signOut} aria-label="Chiqish">
            <LogOut size={17} />
          </button>
        </div>
      </nav>
      <main className="admin-main">
        <OverdueReminders />
        <Outlet />
      </main>
    </div>
  );
}

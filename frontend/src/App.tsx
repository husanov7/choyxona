import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth, type Role } from './auth';
import { AdminLayout } from './components/AdminLayout';
import { Bill } from './pages/admin/Bill';
import { Bills } from './pages/admin/Bills';
import { Board } from './pages/admin/Board';
import { BookingPage } from './pages/admin/BookingPage';
import { Calls } from './pages/admin/Calls';
import { Daftar, DaftarIndex } from './pages/admin/Daftar';
import { History } from './pages/admin/History';
import { NewBooking } from './pages/admin/NewBooking';
import { Prices } from './pages/admin/Prices';
import { Report } from './pages/admin/Report';
import { SettingsPage } from './pages/admin/SettingsPage';
import { Staff } from './pages/admin/Staff';
import { Login } from './pages/Login';
import { PublicBill } from './pages/public/PublicBill';
import { PublicBooking } from './pages/public/PublicBooking';
import { WaiterDaftar } from './pages/waiter/WaiterDaftar';
import { WaiterRooms } from './pages/waiter/WaiterRooms';

function Guard({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return null;
  if (!user) return <Navigate to="/kirish" replace state={{ from: loc.pathname }} />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function Home() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Navigate to="/kirish" replace />;
  return <Navigate to={user.role === 'waiter' ? '/ofitsiant' : '/admin'} replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/kirish" element={<Login />} />

      <Route
        path="/admin"
        element={
          <Guard roles={['owner', 'admin']}>
            <AdminLayout />
          </Guard>
        }
      >
        <Route index element={<Board />} />
        <Route path="bron/yangi" element={<NewBooking />} />
        <Route path="bron/:id" element={<BookingPage />} />
        <Route path="ovqat" element={<Calls />} />
        <Route path="daftar" element={<DaftarIndex />} />
        <Route path="daftar/:id" element={<Daftar />} />
        <Route path="hisoblar" element={<Bills />} />
        <Route path="hisob/:id" element={<Bill />} />
        <Route path="hisobot" element={<Report />} />
        <Route path="tarix" element={<History />} />
        <Route path="menyu" element={<Guard roles={['owner']}><Prices /></Guard>} />
        <Route path="xodimlar" element={<Guard roles={['owner']}><Staff /></Guard>} />
        <Route path="sozlamalar" element={<Guard roles={['owner']}><SettingsPage /></Guard>} />
      </Route>

      <Route path="/ofitsiant" element={<Guard roles={['waiter', 'admin', 'owner']}><WaiterRooms /></Guard>} />
      <Route path="/ofitsiant/:id" element={<Guard roles={['waiter', 'admin', 'owner']}><WaiterDaftar /></Guard>} />

      <Route path="/bron" element={<PublicBooking />} />
      <Route path="/hisob/:token" element={<PublicBill />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

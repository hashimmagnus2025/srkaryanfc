import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import { PageLoader } from './components/ui.jsx';
import Login, { ForgotPassword, ResetPassword } from './pages/Login.jsx';

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Branches = lazy(() => import('./pages/Branches.jsx'));
const Users = lazy(() => import('./pages/Users.jsx'));
const Events = lazy(() => import('./pages/Events.jsx'));
const Packages = lazy(() => import('./pages/Packages.jsx'));
const Members = lazy(() => import('./pages/Members.jsx'));
const Bookings = lazy(() => import('./pages/Bookings.jsx'));
const BookingDetails = lazy(() => import('./pages/BookingDetails.jsx'));
const Payments = lazy(() => import('./pages/Payments.jsx'));
const Expenses = lazy(() => import('./pages/Expenses.jsx'));
const Inventory = lazy(() => import('./pages/Inventory.jsx'));
const Vendors = lazy(() => import('./pages/Vendors.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const AuditLogs = lazy(() => import('./pages/AuditLogs.jsx'));
const SettingsPage = lazy(() => import('./pages/Settings.jsx'));
const PublicRegister = lazy(() => import('./pages/PublicRegister.jsx'));

function Guard({ perm, children }) {
  const { can } = useAuth();
  if (perm && !can(perm)) return <div className="card p-10 text-center text-muted">You do not have access to this page.</div>;
  return children;
}
function RequireAuth() {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <Layout />;
}
const G = (perm, el) => <Guard perm={perm}>{el}</Guard>;

export default function App() {
  const { user, loading } = useAuth();
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/register/:branchSlug/:eventSlug" element={<PublicRegister />} />
        <Route path="/login" element={loading ? <PageLoader /> : user ? <Navigate to="/" replace /> : <Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<RequireAuth />}>
          <Route index element={G('dashboard:read', <Dashboard />)} />
          <Route path="branches" element={G('branch:update', <Branches />)} />
          <Route path="users" element={G('user:read', <Users />)} />
          <Route path="events" element={G('event:read', <Events />)} />
          <Route path="packages" element={G('package:read', <Packages />)} />
          <Route path="members" element={G('member:read', <Members />)} />
          <Route path="bookings" element={G('booking:read', <Bookings />)} />
          <Route path="bookings/:id" element={G('booking:read', <BookingDetails />)} />
          <Route path="payments" element={G('payment:read', <Payments />)} />
          <Route path="expenses" element={G('expense:read', <Expenses />)} />
          <Route path="inventory" element={G('inventory:read', <Inventory />)} />
          <Route path="vendors" element={G('vendor:read', <Vendors />)} />
          <Route path="reports" element={G('report:ops', <Reports />)} />
          <Route path="audit-logs" element={G('audit:read', <AuditLogs />)} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

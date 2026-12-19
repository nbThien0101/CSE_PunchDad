import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import Layout from './components/Layout/Layout';
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SessionDetail = lazy(() => import('./pages/SessionDetail'));
const CreateSession = lazy(() => import('./pages/CreateSession'));
const Profile = lazy(() => import('./pages/Profile'));
const Members = lazy(() => import('./pages/Members'));
const FeedbackAdmin = lazy(() => import('./pages/FeedbackAdmin'));
const PaymentDashboard = lazy(() => import('./pages/PaymentDashboard'));

function AppShellRoute({ children }) {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p>Đang tải...</p>
      </div>
    );
  }

  return children;
}

function AdminRoute({ children }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function GuestRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
      </div>
    );
  }
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function App() {
  return (
    <BrowserRouter>
      <NotificationProvider>
        <Suspense fallback={<div className="loading-screen"><div className="spinner" /><p>Đang tải giao diện…</p></div>}>
          <Routes>
            {/* Auth routes */}
            <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
            <Route path="/register" element={<GuestRoute><Register /></GuestRoute>} />
            <Route path="/forgot-password" element={<GuestRoute><ForgotPassword /></GuestRoute>} />

            {/* App shell (supports read-only Guest mode and Club Members) */}
            <Route element={<AppShellRoute><Layout /></AppShellRoute>}>
              <Route index element={<Dashboard />} />
              <Route path="/sessions/:id" element={<SessionDetail />} />
              <Route
                path="/sessions/new"
                element={<AdminRoute><CreateSession /></AdminRoute>}
              />
              <Route path="/profile" element={<Profile />} />
              <Route path="/members" element={<Members />} />
              <Route path="/payments" element={<PaymentDashboard />} />
              <Route path="/feedback" element={<AdminRoute><FeedbackAdmin /></AdminRoute>} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </NotificationProvider>
    </BrowserRouter>
  );
}

export default App;

import { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import SuperadminPage from './pages/SuperadminPage';
import GymAdminPage from './pages/GymAdminPage';
import ClientPortalPage from './pages/ClientPortalPage';

function AppRouter() {
  const { user, loading } = useAuth();
  const [showLogin, setShowLogin] = useState(false);

  if (loading) {
    return (
      <div className="login-wrap">
        <div className="panel">Cargando TITAN SPORT...</div>
      </div>
    );
  }

  if (!user) {
    if (showLogin) return <LoginPage onBack={() => setShowLogin(false)} />;
    return <LandingPage onLogin={() => setShowLogin(true)} onRegisterGym={() => setShowLogin(true)} />;
  }
  if (user.role === 'superadmin') return <SuperadminPage />;
  if (user.role === 'client') return <ClientPortalPage />;
  return <GymAdminPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}

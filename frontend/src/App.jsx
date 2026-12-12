import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { GuestProvider } from './context/GuestContext.jsx';
import { Navbar } from './components/common/Navbar.jsx';
import { ProtectedRoute } from './components/common/ProtectedRoute.jsx';
import { ServerWakeBanner } from './components/common/ServerWakeBanner.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { LoginPage } from './pages/couple/LoginPage.jsx';
import { RegisterPage } from './pages/couple/RegisterPage.jsx';
import { CoupleDashboardPage } from './pages/couple/CoupleDashboardPage.jsx';
import { WeddingWorkspacePage } from './pages/couple/WeddingWorkspacePage.jsx';
import { PartnerAcceptPage } from './pages/couple/PartnerAcceptPage.jsx';
import { InviteJoinPage } from './pages/guest/InviteJoinPage.jsx';
import { GuestWeddingPage } from './pages/guest/GuestWeddingPage.jsx';

export const App = () => {
  return (
    <AuthProvider>
      <GuestProvider>
        <BrowserRouter>
          <Navbar />
          <ServerWakeBanner />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/wedding/:code" element={<InviteJoinPage />} />
            <Route path="/partner-invite/:code" element={<PartnerAcceptPage />} />
            <Route path="/guest/weddings/:weddingId" element={<GuestWeddingPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <CoupleDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/weddings/:weddingId"
              element={
                <ProtectedRoute>
                  <WeddingWorkspacePage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </GuestProvider>
    </AuthProvider>
  );
};

export default App;

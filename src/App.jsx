import { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { initTheme } from './theme';

// Route guards 
import ProtectedRoute from './routes/ProtectedRoute.jsx';
import RoleRoute from './routes/RoleRoute.jsx';
import DashboardRedirect from './routes/DashboardRedirect.jsx';

// Adrien's pages — kept and adapted to useAuth() 
// These replace Mo's pages/auth/Login.jsx, pages/auth/Register.jsx and
// pages/Home.jsx, which are deleted in the follow-up after PR #4 merges.
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import ExerciseLibrary from './pages/ExerciseLibrary';
import CheckoutPage from './pages/CheckoutPage';

// Role-specific dashboards 
import AthleteDashboard from './pages/dashboards/AthleteDashboard.jsx';
import CoachDashboard from './pages/dashboards/CoachDashboard.jsx';
import AdminDashboard from './pages/dashboards/AdminDashboard.jsx';

// Shared layout 
import DashboardLayout from './layouts/DashboardLayout.jsx';

// Training pages
import AthleteToday from './pages/AthleteToday.jsx';
import AthleteHistory from './pages/AthleteHistory.jsx';
import CoachAthletes from './pages/CoachAthletes.jsx';
import ProgramBuilder from './pages/ProgramBuilder.jsx';
import Schedule from './pages/Schedule.jsx';

// General pages 
import Profile from './pages/Profile.jsx';
import Unauthorized from './pages/Unauthorized.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  // Apply the saved theme (light / dark / system) on load.
  useEffect(() => {
    initTheme();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        {/* Public routes */}
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/unauthorized" element={<Unauthorized />} />

        {/* Authentication required */}
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardRedirect />} />

          {/* Checkout page — behind login, outside the dashboard layout 
          (it has its own Nav). */}
          <Route path="/checkout" element={<CheckoutPage />} />

          {/* Shared authenticated layout */}
          <Route element={<DashboardLayout />}>
            <Route path="/profile" element={<Profile />} />

            {/* Exercise library — behind login, outside the dashboard
              layout (it has its own Nav). */}
          <Route path="/exercises" element={<ExerciseLibrary />} />

            {/* Athlete-only routes */}
            <Route element={<RoleRoute allowedRoles={['athlete']} />}>
              <Route
                path="/athlete/dashboard"
                element={<AthleteDashboard />}
              />
              <Route path="/athlete/today" element={<AthleteToday />} />
              <Route path="/athlete/history" element={<AthleteHistory />} />
            </Route>

            {/* Coach-only routes */}
            <Route element={<RoleRoute allowedRoles={['coach']} />}>
              <Route
                path="/coach/dashboard"
                element={<CoachDashboard />}
              />
              <Route path="/coach/athletes" element={<CoachAthletes />} />
              <Route path="/coach/programs" element={<ProgramBuilder />} />
            </Route>

            {/* Shared by athletes and coaches */}
            <Route element={<RoleRoute allowedRoles={['athlete', 'coach']} />}>
              <Route path="/schedule" element={<Schedule />} />
            </Route>

            {/* Admin-only routes */}
            <Route element={<RoleRoute allowedRoles={['admin']} />}>
              <Route
                path="/admin/dashboard"
                element={<AdminDashboard />}
              />
            </Route>
          </Route>
        </Route>

        {/* Fallback route */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

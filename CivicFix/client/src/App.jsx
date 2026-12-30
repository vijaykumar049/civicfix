import React, { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import ForcePasswordChangePage from './pages/ForcePasswordChangePage';

const Dashboard = lazy(() => import('./pages/CitizenDashboard'));
const Report = lazy(() => import('./pages/ReportIssuePage'));
const Track = lazy(() => import('./pages/TrackComplaintPage'));
const MapPage = lazy(() => import('./pages/LiveMapPage'));
const Community = lazy(() => import('./pages/CommunityPage'));
const Transparency = lazy(() => import('./pages/TransparencyPage'));
const Admin = lazy(() => import('./pages/AdminDashboard'));
const Review = lazy(() => import('./pages/VerificationQueuePage'));
const Officer = lazy(() => import('./pages/OfficerDashboard'));
const Worker = lazy(() => import('./pages/WorkerDashboard'));
const Profile = lazy(() => import('./pages/ProfilePage'));
const home = { citizen: '/dashboard', admin: '/admin', officer: '/officer', worker: '/worker' };
const titles = {
  login: 'signIn', signup: 'createAccount', 'forgot-password': 'forgotPassword', dashboard: 'navDashboard',
  map: 'navMap', report: 'navReport', track: 'quickTrackBtn', community: 'navCommunity', profile: 'profile',
  transparency: 'navTransparency', admin: 'portalAdmin', worker: 'portalWorker', officer: 'portalOfficer',
};
function Loading() { return <div className="loading-bar" role="progressbar" aria-label="CivicFix" />; }
function Site() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const path = location.pathname;
  const { t } = useLanguage();
  useEffect(() => {
    const key = path === '/admin/verification-queue' ? 'portalVerification' : titles[path.split('/')[1]];
    document.title = key && typeof key === 'string' ? t(key) + ' | CivicFix' : 'CivicFix';
  }, [path, t]);
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  if (loading) return <Loading />;
  if (!user) {
    const role = path.split('/')[1];
    const destination = ['admin', 'worker', 'officer'].includes(role) ? '/login/' + role : '/login';
    return <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/login/:role" element={<LoginPage />} />
      <Route path="/signup" element={<LoginPage signup />} />
      <Route path="/forgot-password" element={<LoginPage recovery />} />
      <Route path="*" element={<Navigate to={destination} replace state={{ from: path + location.search }} />} />
    </Routes>;
  }
  if (user.mustChangePassword) {
    return <ForcePasswordChangePage />;
  }
  const dashboard = home[user.role];
  const back = location.state?.from;
  const permitted = typeof back === 'string' && /^\/(map|report|track|community|profile|transparency|admin|worker|officer)(\/|\?|$)/.test(back);
  const landing = permitted ? back : dashboard;
  return <Layout><Suspense fallback={<Loading />}><Routes>
    {user.role === 'citizen' && <>
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/report" element={<Report />} />
    </>}
    {user.role === 'officer' && <Route path="/officer" element={<Officer />} />}
    {user.role === 'worker' && <Route path="/worker" element={<Worker />} />}
    {user.role === 'admin' && <>
      <Route path="/admin" element={<Admin />} />
      <Route path="/admin/verification-queue" element={<Review />} />
    </>}
    <Route path="/map" element={<MapPage />} />
    <Route path="/track/:id?" element={<Track />} />
    <Route path="/community" element={<Community />} />
    <Route path="/transparency" element={<Transparency />} />
    <Route path="/profile" element={<Profile />} />
    <Route path="/login/*" element={<Navigate to={landing} replace />} />
    <Route path="/signup" element={<Navigate to={landing} replace />} />
    <Route path="*" element={<Navigate to={dashboard} replace />} />
  </Routes></Suspense></Layout>;
}
export default function App() {
  useEffect(() => { navigator.serviceWorker?.register('/sw.js').catch(() => {}); }, []);
  return <ThemeProvider><LanguageProvider><AuthProvider><BrowserRouter><Site /></BrowserRouter></AuthProvider></LanguageProvider></ThemeProvider>;
}

import { useState } from 'react';
import { UserInfo } from './lib/api';
import { ToastProvider } from './components/Toast';
import { Layout, AdminNavKey } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { CoursesPage } from './pages/CoursesPage';
import { QuestionBankPage } from './pages/QuestionBankPage';
import { AssessmentsPage } from './pages/AssessmentsPage';
import { EvaluationPage } from './pages/EvaluationPage';
import { StudentsPage } from './pages/StudentsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { MastersPage } from './pages/MastersPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const [user, setUser] = useState<UserInfo | null>(() => {
    const raw = localStorage.getItem('lms_admin_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [activeNav, setActiveNav] = useState<AdminNavKey>('dashboard');

  function handleLogin(token: string, u: UserInfo) {
    localStorage.setItem('lms_admin_token', token);
    localStorage.setItem('lms_admin_user', JSON.stringify(u));
    setUser(u);
  }

  function handleLogout() {
    localStorage.removeItem('lms_admin_token');
    localStorage.removeItem('lms_admin_user');
    setUser(null);
  }

  return (
    <ToastProvider>
      {!user ? (
        <LoginPage onLogin={handleLogin} />
      ) : (
        <Layout user={user} activeNav={activeNav} onNavigate={setActiveNav} onLogout={handleLogout}>
          {activeNav === 'dashboard' && <DashboardPage />}
          {activeNav === 'courses' && <CoursesPage />}
          {activeNav === 'questions' && <QuestionBankPage />}
          {activeNav === 'assessments' && <AssessmentsPage />}
          {activeNav === 'evaluation' && <EvaluationPage />}
          {activeNav === 'students' && <StudentsPage />}
          {activeNav === 'analytics' && <AnalyticsPage />}
          {activeNav === 'masters' && <MastersPage />}
          {activeNav === 'settings' && (
            <SettingsPage
              user={user}
              onUserUpdate={(u) => {
                localStorage.setItem('lms_admin_user', JSON.stringify(u));
                setUser(u);
              }}
            />
          )}
        </Layout>
      )}
    </ToastProvider>
  );
}

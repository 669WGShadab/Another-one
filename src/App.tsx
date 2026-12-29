import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { db, ensureDatabaseReady } from './core/db';
import { nowISO } from './core/domain/time';
import { AppShell } from './shell/AppShell';
import { DashboardPage } from './features/DashboardPage';
import { AcademicsPage } from './features/AcademicsPage';
import { SubjectDetailPage } from './features/SubjectDetailPage';
import { TopicDetailPage } from './features/TopicDetailPage';
import { ResourcesPage } from './features/ResourcesPage';
import { PlannerPage } from './features/PlannerPage';
import { SessionsPage } from './features/SessionsPage';
import { ReadingPage } from './features/ReadingPage';
import { RevisionPage } from './features/RevisionPage';
import { PracticePage } from './features/PracticePage';
import { ExamsPage } from './features/ExamsPage';
import { FlashcardsPage, GoalsPage, NotesPage } from './features/KnowledgePage';
import { AnalyticsPage } from './features/AnalyticsPage';
import { BackupPage, RemindersPage, SettingsPage } from './features/RemindersSettingsPage';

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('studyos-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function StudyOSRoutes() {
  const settings = useLiveQuery(() => db.userSettings.get('default'));
  const [fallbackTheme, setFallbackTheme] = useState<'light' | 'dark'>(getInitialTheme);

  const theme = settings?.theme ?? fallbackTheme;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('studyos-theme', theme);
    } catch {
      // preference only
    }
  }, [theme]);

  const handleToggleTheme = async () => {
    const next: 'light' | 'dark' = theme === 'dark' ? 'light' : 'dark';
    setFallbackTheme(next);
    if (settings) {
      await db.userSettings.update('default', { theme: next, updatedAt: nowISO() });
    }
  };

  return (
    <AppShell theme={theme} onToggleTheme={handleToggleTheme}>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/academics" element={<AcademicsPage />} />
        <Route path="/academics/:subjectId" element={<SubjectDetailPage />} />
        <Route path="/topics/:topicId" element={<TopicDetailPage />} />
        <Route path="/resources" element={<ResourcesPage />} />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/sessions" element={<SessionsPage />} />
        <Route path="/reading" element={<ReadingPage />} />
        <Route path="/revision" element={<RevisionPage />} />
        <Route path="/flashcards" element={<FlashcardsPage />} />
        <Route path="/notes" element={<NotesPage />} />
        <Route path="/practice" element={<PracticePage />} />
        <Route path="/exams" element={<ExamsPage />} />
        <Route path="/goals" element={<GoalsPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/reminders" element={<RemindersPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/backup" element={<BackupPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState('');

  useEffect(() => {
    let active = true;
    ensureDatabaseReady()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((err) => {
        if (active) {
          setBootError(err instanceof Error ? err.message : 'Unable to open local database.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--text)]">
        <div className="max-w-md w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-2">
          <h1 className="text-lg font-bold">Could not open StudyOS database</h1>
          <p className="text-sm text-[var(--muted)]">{bootError}</p>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--muted)] text-sm">
        Loading StudyOS…
      </div>
    );
  }

  return (
    <BrowserRouter>
      <StudyOSRoutes />
    </BrowserRouter>
  );
}

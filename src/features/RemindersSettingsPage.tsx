import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Bell, Check, Database, Download, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { ALL_DB_TABLES, db } from '../core/db';
import {
  detectLegacyLocalStorage,
  downloadBackupJSON,
  exportTableCSV,
  importLegacyPrototypeJSON,
  restoreBackupAtomic,
  validateBackupJSON,
} from '../core/services/backup';
import { generateId, nowISO, toLocalDateTimeInput } from '../core/domain/time';
import type { Reminder, StudyOSBackup, UserSettings } from '../core/types';
import {
  btnPrimary,
  btnSecondary,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  panelCls,
  TabBar,
} from '../shared/ui';

export function RemindersPage() {
  const reminders = useLiveQuery(() => db.reminders.orderBy('scheduledAt').toArray(), []) ?? [];
  const [statusFilter, setStatusFilter] = useState<'all' | Reminder['status']>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [type, setType] = useState<Reminder['reminderType']>('study');
  const [status, setStatus] = useState<Reminder['status']>('pending');
  const [scheduledAt, setScheduledAt] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000).toISOString())
  );
  const [deleteTarget, setDeleteTarget] = useState<Reminder | null>(null);
  const [permState, setPermState] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const filtered = useMemo(
    () =>
      statusFilter === 'all'
        ? reminders
        : reminders.filter((r) => r.status === statusFilter),
    [reminders, statusFilter]
  );

  const requestPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const res = await Notification.requestPermission();
      setPermState(res);
    } catch {
      setPermState('denied');
    }
  };

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDesc('');
    setType('study');
    setStatus('pending');
    setScheduledAt(toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000).toISOString()));
    setModalOpen(true);
  };

  const openEdit = (rem: Reminder) => {
    setEditing(rem);
    setTitle(rem.title);
    setDesc(rem.description);
    setType(rem.reminderType);
    setStatus(rem.status);
    setScheduledAt(toLocalDateTimeInput(rem.scheduledAt));
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const dt = new Date(scheduledAt);
    if (Number.isNaN(dt.getTime())) return;
    const now = nowISO();
    if (editing) {
      await db.reminders.update(editing.id, {
        title: title.trim(),
        description: desc.trim(),
        reminderType: type,
        status,
        scheduledAt: dt.toISOString(),
        updatedAt: now,
      });
    } else {
      await db.reminders.add({
        id: generateId(),
        title: title.trim(),
        description: desc.trim(),
        reminderType: type,
        scheduledAt: dt.toISOString(),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });
    }
    setModalOpen(false);
    setEditing(null);
  };

  const pendingCount = reminders.filter((r) => r.status === 'pending').length;
  const doneCount = reminders.filter((r) => r.status === 'done').length;
  const dismissedCount = reminders.filter((r) => r.status === 'dismissed').length;

  return (
    <div>
      <PageHeader
        title="Reminders"
        subtitle="Keep track of upcoming study, revision, and exam reminders stored locally."
        actions={
          <button type="button" onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Add reminder
          </button>
        }
      />

      <div className={`${panelCls} p-4 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div className="flex items-center gap-2.5 text-sm text-[var(--muted)]">
          <Bell className="w-4 h-4 shrink-0" />
          <span>
            Browser notifications:{' '}
            <strong className="text-[var(--text)] capitalize">{permState}</strong>. Note: web
            apps cannot send background alarms while the browser is closed.
          </span>
        </div>
        {permState === 'default' && (
          <button type="button" onClick={requestPermission} className={btnSecondary}>
            Request permission
          </button>
        )}
      </div>

      <TabBar
        value={statusFilter}
        onChange={setStatusFilter}
        tabs={[
          { id: 'all', label: `All (${reminders.length})` },
          { id: 'pending', label: `Pending (${pendingCount})` },
          { id: 'done', label: `Done (${doneCount})` },
          { id: 'dismissed', label: `Dismissed (${dismissedCount})` },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          title={reminders.length === 0 ? 'No reminders created' : 'No reminders in this status'}
          description={
            reminders.length === 0
              ? 'Add reminders for assignments, exams, or revision blocks.'
              : 'Switch status tabs or add a new reminder.'
          }
          action={
            reminders.length === 0 ? (
              <button type="button" onClick={openCreate} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add reminder
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`${panelCls} divide-y divide-[var(--border)]`}>
          {filtered.map((rem) => {
            const isPast = rem.status === 'pending' && new Date(rem.scheduledAt).getTime() < Date.now();
            return (
              <div key={rem.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className={`text-sm font-medium ${
                      rem.status !== 'pending'
                        ? 'line-through text-[var(--muted)]'
                        : 'text-[var(--text)]'
                    }`}
                  >
                    {rem.title}
                  </p>
                  <p className={`text-xs mt-0.5 ${isPast ? 'text-[var(--danger)]' : 'text-[var(--muted)]'}`}>
                    {new Date(rem.scheduledAt).toLocaleString()} · {rem.reminderType} · {rem.status}
                    {isPast ? ' (overdue)' : ''}
                  </p>
                  {rem.description && (
                    <p className="text-xs text-[var(--muted)] mt-1 whitespace-pre-wrap">
                      {rem.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      db.reminders.update(rem.id, {
                        status: rem.status === 'done' ? 'pending' : 'done',
                        updatedAt: nowISO(),
                      })
                    }
                    className={btnSecondary}
                  >
                    <Check className="w-3.5 h-3.5" />
                    {rem.status === 'done' ? 'Reopen' : 'Done'}
                  </button>
                  {rem.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() =>
                        db.reminders.update(rem.id, {
                          status: 'dismissed',
                          updatedAt: nowISO(),
                        })
                      }
                      aria-label="Dismiss reminder"
                      className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(rem)}
                    aria-label="Edit reminder"
                    className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(rem)}
                    aria-label="Delete reminder"
                    className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit reminder' : 'Add reminder'}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className={labelCls}>Title</label>
            <input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as Reminder['reminderType'])}
                className={inputCls}
              >
                <option value="study">Study</option>
                <option value="assignment">Assignment</option>
                <option value="revision">Revision</option>
                <option value="exam">Exam</option>
                <option value="reading">Reading</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>When</label>
              <input
                type="datetime-local"
                required
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          {editing && (
            <div>
              <label className={labelCls}>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Reminder['status'])}
                className={inputCls}
              >
                <option value="pending">Pending</option>
                <option value="done">Done</option>
                <option value="dismissed">Dismissed</option>
              </select>
            </div>
          )}
          <div>
            <label className={labelCls}>Description (optional)</label>
            <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
              }}
              className={btnSecondary}
            >
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Save changes' : 'Save reminder'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete reminder?"
        message={deleteTarget ? `Delete “${deleteTarget.title}”?` : ''}
        onConfirm={() => {
          if (deleteTarget) db.reminders.delete(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function SettingsPage() {
  const settings = useLiveQuery(() => db.userSettings.get('default'));
  const [savedMsg, setSavedMsg] = useState('');

  const update = async (patch: Partial<UserSettings>) => {
    if (!settings) return;
    await db.userSettings.update('default', { ...patch, updatedAt: nowISO() });
    setSavedMsg('Preferences saved.');
    setTimeout(() => setSavedMsg(''), 2000);
  };

  if (!settings) return null;

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Customize theme, calendar week start, daily study goal, and display formats."
      />

      <div className={`${panelCls} p-5 sm:p-6 max-w-2xl space-y-5`}>
        {savedMsg && (
          <p role="status" className="text-xs font-medium text-[var(--success)]">
            {savedMsg}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Theme</label>
            <select
              value={settings.theme}
              onChange={(e) => update({ theme: e.target.value as 'light' | 'dark' })}
              className={inputCls}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Week starts on</label>
            <select
              value={settings.weekStartsOn}
              onChange={(e) =>
                update({ weekStartsOn: e.target.value as UserSettings['weekStartsOn'] })
              }
              className={inputCls}
            >
              <option value="saturday">Saturday</option>
              <option value="sunday">Sunday</option>
              <option value="monday">Monday</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Date format</label>
            <select
              value={settings.dateFormat}
              onChange={(e) =>
                update({ dateFormat: e.target.value as UserSettings['dateFormat'] })
              }
              className={inputCls}
            >
              <option value="MMM D, YYYY">MMM D, YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Time format</label>
            <select
              value={settings.timeFormat}
              onChange={(e) =>
                update({ timeFormat: e.target.value as UserSettings['timeFormat'] })
              }
              className={inputCls}
            >
              <option value="12h">12-hour</option>
              <option value="24h">24-hour</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Daily study goal (minutes)</label>
            <input
              type="number"
              min={15}
              max={960}
              value={settings.defaultDailyGoalMinutes}
              onChange={(e) =>
                update({ defaultDailyGoalMinutes: Math.max(15, Number(e.target.value) || 180) })
              }
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className={labelCls}>Default subjects view</label>
            <select
              value={settings.subjectsView}
              onChange={(e) => update({ subjectsView: e.target.value as 'grid' | 'list' })}
              className={inputCls}
            >
              <option value="grid">Grid</option>
              <option value="list">List</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Timezone</label>
            <input
              value={settings.timezone}
              onChange={(e) => update({ timezone: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notificationsEnabled}
                onChange={(e) => update({ notificationsEnabled: e.target.checked })}
              />
              Enable in-app reminders preference
            </label>
          </div>
        </div>

        <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--muted)]">
            All StudyOS data lives strictly inside your browser&apos;s IndexedDB database.
          </p>
          <Link to="/backup" className={btnSecondary}>
            Open Backup &amp; Restore
          </Link>
        </div>
      </div>
    </div>
  );
}

export function BackupPage() {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingRestore, setPendingRestore] = useState<{
    backup: StudyOSBackup;
    summary: Record<string, number>;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Paste Legacy Prototype JSON
  const [legacySubjectsJson, setLegacySubjectsJson] = useState('');
  const [legacyWorkJson, setLegacyWorkJson] = useState('');

  // Inspector filter
  const [showEmptyTables, setShowEmptyTables] = useState(true);

  const legacyInfo = useMemo(() => detectLegacyLocalStorage(), []);

  const tableCounts = useLiveQuery(async () => {
    const entries = await Promise.all(
      ALL_DB_TABLES.map(async (name) => ({
        name,
        count: await db.table(name).count(),
      }))
    );
    return entries;
  }, []) ?? [];

  const totalRecords = useMemo(
    () => tableCounts.reduce((acc, row) => acc + row.count, 0),
    [tableCounts]
  );

  const visibleTables = useMemo(
    () => (showEmptyTables ? tableCounts : tableCounts.filter((t) => t.count > 0)),
    [tableCounts, showEmptyTables]
  );

  const handleExport = async () => {
    setError('');
    await downloadBackupJSON();
    setNotice('Full JSON backup downloaded.');
  };

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    setError('');
    setNotice('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validated = validateBackupJSON(text);
      setPendingRestore(validated);
      setConfirmOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not validate backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    try {
      await restoreBackupAtomic(pendingRestore.backup);
      setNotice('Backup restored atomically across all StudyOS tables.');
      setPendingRestore(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    }
  };

  const handleImportLegacyLocal = async () => {
    setError('');
    try {
      const rawSub = localStorage.getItem('studyos-subjects') ?? localStorage.getItem('studyos_subjects');
      const rawWork = localStorage.getItem('studyos-work') ?? localStorage.getItem('studyos_work');
      const report = await importLegacyPrototypeJSON(
        rawSub ? JSON.parse(rawSub) : [],
        rawWork ? JSON.parse(rawWork) : {}
      );
      setNotice(
        `Imported ${report.importedSubjects} subjects, ${report.importedTopics} topics, ${report.importedTasks} tasks, and ${report.importedItems} study items from legacy localStorage.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Legacy import failed.');
    }
  };

  const handleImportPastedLegacy = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!legacySubjectsJson.trim() && !legacyWorkJson.trim()) {
      setError('Paste JSON for studyos-subjects and/or studyos-work before importing.');
      return;
    }
    try {
      const parsedSubjects = legacySubjectsJson.trim() ? JSON.parse(legacySubjectsJson) : [];
      const parsedWork = legacyWorkJson.trim() ? JSON.parse(legacyWorkJson) : {};
      const report = await importLegacyPrototypeJSON(parsedSubjects, parsedWork);
      setNotice(
        `Imported ${report.importedSubjects} subjects, ${report.importedTopics} topics, ${report.importedTasks} tasks, and ${report.importedItems} study items from pasted legacy JSON.`
      );
      setLegacySubjectsJson('');
      setLegacyWorkJson('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON in pasted legacy data.');
    }
  };

  const lastExport = (() => {
    try {
      return localStorage.getItem('studyos-last-export');
    } catch {
      return null;
    }
  })();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Backup & Restore"
        subtitle="Export or restore your entire StudyOS V1 database safely with Zod validation and atomic IndexedDB transactions."
      />

      <ErrorBanner message={error} />
      {notice && (
        <div
          role="status"
          className="rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] px-4 py-3 text-sm"
        >
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className={`${panelCls} p-5 space-y-3`}>
          <h2 className="text-base font-semibold text-[var(--text)]">Export full backup</h2>
          <p className="text-sm text-[var(--muted)]">
            Downloads a versioned JSON snapshot containing all {ALL_DB_TABLES.length} local tables
            including progress history, revision records, sessions, resources, notes, and settings.
          </p>
          {lastExport && (
            <p className="text-xs text-[var(--muted)]">
              Last export: {new Date(lastExport).toLocaleString()}
            </p>
          )}
          <div className="pt-1">
            <button type="button" onClick={handleExport} className={btnPrimary}>
              <Download className="w-4 h-4" />
              Download JSON backup
            </button>
          </div>
        </div>

        <div className={`${panelCls} p-5 space-y-3`}>
          <h2 className="text-base font-semibold text-[var(--text)]">Restore from backup</h2>
          <p className="text-sm text-[var(--muted)]">
            Every uploaded JSON file is validated before replacing existing records inside a single
            atomic transaction.
          </p>
          <div className="pt-1">
            <label className={`${btnSecondary} cursor-pointer`}>
              <Upload className="w-4 h-4" />
              Choose backup JSON
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleFileSelect}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      </div>

      <div className={`${panelCls} p-5 space-y-4`}>
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">Legacy prototype migration</h2>
          <p className="text-sm text-[var(--muted)] mt-1">
            {legacyInfo.found
              ? `Detected legacy StudyOS data in this browser: ${legacyInfo.subjectCount} subjects, ${legacyInfo.taskCount} tasks, ${legacyInfo.sessionCount} sessions, ${legacyInfo.itemCount} items.`
              : 'No legacy prototype data detected on this browser origin. You can paste your old localStorage values below to migrate across origins.'}
          </p>
        </div>

        {legacyInfo.found && (
          <div>
            <button type="button" onClick={handleImportLegacyLocal} className={btnSecondary}>
              Import detected legacy data
            </button>
          </div>
        )}

        <form onSubmit={handleImportPastedLegacy} className="space-y-3 pt-3 border-t border-[var(--border)]">
          <p className="text-xs font-medium text-[var(--text)]">
            Paste legacy JSON directly (optional)
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>studyos-subjects JSON array</label>
              <textarea
                rows={4}
                value={legacySubjectsJson}
                onChange={(e) => setLegacySubjectsJson(e.target.value)}
                placeholder='[{"id":"1","name":"Physics","chapters":[]}]'
                className={`${inputCls} font-mono text-xs`}
              />
            </div>
            <div>
              <label className={labelCls}>studyos-work JSON object</label>
              <textarea
                rows={4}
                value={legacyWorkJson}
                onChange={(e) => setLegacyWorkJson(e.target.value)}
                placeholder='{"tasks":[],"sessions":[],"items":[]}'
                className={`${inputCls} font-mono text-xs`}
              />
            </div>
          </div>
          <button type="submit" className={btnSecondary}>
            <Upload className="w-3.5 h-3.5" />
            Import pasted legacy JSON
          </button>
        </form>
      </div>

      <div className={`${panelCls} p-5`}>
        <h2 className="text-base font-semibold text-[var(--text)] mb-3">Quick CSV exports</h2>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['subjects', 'Subjects CSV'],
              ['topics', 'Topics CSV'],
              ['studySessions', 'Study sessions CSV'],
              ['studySessionSegments', 'Segments CSV'],
              ['readingSessions', 'Reading logs CSV'],
              ['revisionResults', 'Revision history CSV'],
              ['questionAttempts', 'Question attempts CSV'],
            ] as const
          ).map(([table, label]) => (
            <button key={table} type="button" onClick={() => exportTableCSV(table)} className={btnSecondary}>
              <Download className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Database Inspector */}
      <div className={`${panelCls} p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--accent-text)]" />
            <h2 className="text-base font-semibold text-[var(--text)]">
              Live database inspector
            </h2>
            <span className="text-xs font-mono tabular-nums text-[var(--muted)]">
              ({totalRecords} records across {ALL_DB_TABLES.length} tables)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowEmptyTables((v) => !v)}
            className="text-xs font-medium text-[var(--accent-text)] hover:underline"
          >
            {showEmptyTables ? 'Hide empty tables' : 'Show all 34 tables'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {visibleTables.map((row) => (
            <div
              key={row.name}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]"
            >
              <span className="text-xs font-mono text-[var(--muted)] truncate" title={row.name}>
                {row.name}
              </span>
              <span
                className={`text-xs font-mono tabular-nums font-semibold ${
                  row.count > 0 ? 'text-[var(--text)]' : 'text-[var(--muted)]'
                }`}
              >
                {row.count}
              </span>
            </div>
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Restore backup?"
        message={
          pendingRestore
            ? `Replace current database with ${pendingRestore.summary.subjects} subjects, ${pendingRestore.summary.topics} topics, ${pendingRestore.summary.resources} resources, ${pendingRestore.summary.sessions} sessions, ${pendingRestore.summary.tasks} tasks, ${pendingRestore.summary.notes} notes, and ${pendingRestore.summary.flashcards} flashcards?`
            : ''
        }
        confirmLabel="Restore backup"
        danger={false}
        onConfirm={handleConfirmRestore}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  );
}

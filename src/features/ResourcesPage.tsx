import { FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Link2,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { db } from '../core/db';
import { resourceInputSchema } from '../core/schemas';
import { updateResourceProgressWithSuggestion } from '../core/services/studyActions';
import { formatDurationShort, generateId, nowISO } from '../core/domain/time';
import type {
  Resource,
  ResourceItem,
  ResourceItemType,
  ResourceStatus,
  ResourceTrackingMethod,
  ResourceType,
  TopicResource,
} from '../core/types';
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
  ProgressBar,
} from '../shared/ui';

const RESOURCE_TYPES: { value: ResourceType; label: string }[] = [
  { value: 'Course', label: 'Course' },
  { value: 'Class', label: 'Class / Coaching' },
  { value: 'YouTubeChannel', label: 'YouTube Channel' },
  { value: 'YouTubePlaylist', label: 'YouTube Playlist' },
  { value: 'Video', label: 'Video' },
  { value: 'Textbook', label: 'Textbook' },
  { value: 'ReferenceBook', label: 'Reference Book' },
  { value: 'PDF', label: 'PDF / Handout' },
  { value: 'Website', label: 'Website' },
  { value: 'Article', label: 'Article' },
  { value: 'LectureNotes', label: 'Lecture Notes' },
  { value: 'Other', label: 'Other' },
];

const TRACKING_METHODS: { value: ResourceTrackingMethod; label: string }[] = [
  { value: 'ItemBased', label: 'Item-based (checklist)' },
  { value: 'PageBased', label: 'Page-based' },
  { value: 'DurationBased', label: 'Duration-based (minutes)' },
  { value: 'PercentageBased', label: 'Percentage (0–100%)' },
  { value: 'Manual', label: 'Manual status only' },
];

const ITEM_TYPES: ResourceItemType[] = ['Module', 'Lesson', 'Video', 'Chapter', 'Section', 'Item'];

const STATUS_LABELS: Record<ResourceStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
  paused: 'Paused',
  archived: 'Archived',
};

function resourceTypeLabel(type: ResourceType): string {
  return RESOURCE_TYPES.find((t) => t.value === type)?.label ?? type;
}

function trackingLabel(method: ResourceTrackingMethod): string {
  return TRACKING_METHODS.find((m) => m.value === method)?.label ?? method;
}

export function ResourcesPage() {
  const resources = useLiveQuery(() => db.resources.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const items = useLiveQuery(() => db.resourceItems.toArray(), []) ?? [];
  const progressRows = useLiveQuery(() => db.resourceProgress.toArray(), []) ?? [];
  const topicLinks = useLiveQuery(() => db.topicResources.toArray(), []) ?? [];
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ResourceType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ResourceStatus>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'rating' | 'progress'>('updated');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Add / Edit resource modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Resource | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formType, setFormType] = useState<ResourceType>('Textbook');
  const [formTracking, setFormTracking] = useState<ResourceTrackingMethod>('PageBased');
  const [formTotalUnits, setFormTotalUnits] = useState('');
  const [formProvider, setFormProvider] = useState('');
  const [formAuthor, setFormAuthor] = useState('');
  const [formPublisher, setFormPublisher] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formStartDate, setFormStartDate] = useState('');
  const [formCompletionDate, setFormCompletionDate] = useState('');
  const [formRating, setFormRating] = useState('0');
  const [formDescription, setFormDescription] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formStatus, setFormStatus] = useState<ResourceStatus>('not_started');
  const [formError, setFormError] = useState('');

  // Quick progress modal
  const [progressTarget, setProgressTarget] = useState<Resource | null>(null);
  const [progValue, setProgValue] = useState('0');
  const [progStatus, setProgStatus] = useState<'not_started' | 'in_progress' | 'completed'>('in_progress');
  const [progNotes, setProgNotes] = useState('');

  // Inline item creation + edit modal
  const [newItemTitle, setNewItemTitle] = useState<Record<string, string>>({});
  const [newItemType, setNewItemType] = useState<Record<string, ResourceItemType>>({});
  const [editingItem, setEditingItem] = useState<ResourceItem | null>(null);
  const [itTitle, setItTitle] = useState('');
  const [itType, setItType] = useState<ResourceItemType>('Lesson');
  const [itStatus, setItStatus] = useState<ResourceItem['status']>('not_started');
  const [itEstMin, setItEstMin] = useState('');
  const [itPageStart, setItPageStart] = useState('');
  const [itPageEnd, setItPageEnd] = useState('');
  const [itUrl, setItUrl] = useState('');

  // Link topic modal
  const [linkTarget, setLinkTarget] = useState<Resource | null>(null);
  const [linkSubjectId, setLinkSubjectId] = useState('');
  const [linkTopicId, setLinkTopicId] = useState('');
  const [linkRelType, setLinkRelType] = useState<TopicResource['relationshipType']>('primary');
  const [linkNotes, setLinkNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Resource | null>(null);

  const itemsByResource = useMemo(() => {
    const map = new Map<string, ResourceItem[]>();
    for (const item of items) {
      const list = map.get(item.resourceId) ?? [];
      list.push(item);
      map.set(item.resourceId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return map;
  }, [items]);

  const progressRowByResource = useMemo(() => {
    const map = new Map<string, (typeof progressRows)[number]>();
    for (const p of progressRows) {
      if (!p.resourceItemId) map.set(p.resourceId, p);
    }
    return map;
  }, [progressRows]);

  const linksByResource = useMemo(() => {
    const map = new Map<string, TopicResource[]>();
    for (const link of topicLinks) {
      const list = map.get(link.resourceId) ?? [];
      list.push(link);
      map.set(link.resourceId, list);
    }
    return map;
  }, [topicLinks]);

  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const resourcePct = (r: Resource) => {
    if (r.trackingMethod === 'ItemBased') {
      const list = itemsByResource.get(r.id) ?? [];
      if (!list.length) return 0;
      return Math.round((list.filter((i) => i.status === 'completed').length / list.length) * 100);
    }
    const val = progressRowByResource.get(r.id)?.progressValue ?? 0;
    if (r.trackingMethod === 'PercentageBased') return Math.min(100, Math.round(val));
    if (r.totalUnits && r.totalUnits > 0) return Math.min(100, Math.round((val / r.totalUnits) * 100));
    return r.status === 'completed' ? 100 : 0;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = resources.filter((r) => {
      if (typeFilter !== 'all' && r.resourceType !== typeFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (
        q &&
        !`${r.title} ${r.author} ${r.provider} ${r.publisher ?? ''} ${r.description}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
    if (sortBy === 'title') return [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sortBy === 'rating') return [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    if (sortBy === 'progress') return [...list].sort((a, b) => resourcePct(b) - resourcePct(a));
    return list;
  }, [resources, search, typeFilter, statusFilter, sortBy, itemsByResource, progressRowByResource]);

  const openCreate = () => {
    setEditing(null);
    setFormTitle('');
    setFormType('Textbook');
    setFormTracking('PageBased');
    setFormTotalUnits('');
    setFormProvider('');
    setFormAuthor('');
    setFormPublisher('');
    setFormUrl('');
    setFormStartDate('');
    setFormCompletionDate('');
    setFormRating('0');
    setFormDescription('');
    setFormNotes('');
    setFormStatus('not_started');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (r: Resource) => {
    setEditing(r);
    setFormTitle(r.title);
    setFormType(r.resourceType);
    setFormTracking(r.trackingMethod);
    setFormTotalUnits(r.totalUnits !== undefined ? String(r.totalUnits) : '');
    setFormProvider(r.provider);
    setFormAuthor(r.author);
    setFormPublisher(r.publisher ?? '');
    setFormUrl(r.url ?? '');
    setFormStartDate(r.startDate ?? '');
    setFormCompletionDate(r.completionDate ?? '');
    setFormRating(String(r.rating ?? 0));
    setFormDescription(r.description);
    setFormNotes(r.notes);
    setFormStatus(r.status);
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveResource = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const parsedUnits = formTotalUnits.trim() === '' ? undefined : Number(formTotalUnits);
    const parsed = resourceInputSchema.safeParse({
      title: formTitle,
      resourceType: formType,
      description: formDescription,
      provider: formProvider,
      author: formAuthor,
      url: formUrl.trim() || undefined,
      trackingMethod: formTracking,
      totalUnits:
        formTracking === 'PercentageBased'
          ? 100
          : parsedUnits !== undefined && Number.isFinite(parsedUnits)
          ? parsedUnits
          : undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check resource details.');
      return;
    }

    const ratingNum = Number(formRating);
    const extra = {
      publisher: formPublisher.trim() || undefined,
      startDate: formStartDate || undefined,
      completionDate: formCompletionDate || undefined,
      rating: ratingNum >= 1 && ratingNum <= 5 ? ratingNum : undefined,
      notes: formNotes.trim(),
      status: formStatus,
    };

    const now = nowISO();
    if (editing) {
      await db.resources.update(editing.id, {
        ...parsed.data,
        ...extra,
        updatedAt: now,
      });
    } else {
      await db.resources.add({
        id: generateId(),
        title: parsed.data.title,
        resourceType: parsed.data.resourceType,
        description: parsed.data.description,
        provider: parsed.data.provider,
        author: parsed.data.author,
        url: parsed.data.url,
        trackingMethod: parsed.data.trackingMethod,
        totalUnits: parsed.data.totalUnits,
        ...extra,
        createdAt: now,
        updatedAt: now,
      });
    }
    setModalOpen(false);
  };

  const handleDeleteResource = async (r: Resource) => {
    await db.transaction(
      'rw',
      [db.resources, db.resourceItems, db.resourceProgress, db.topicResources],
      async () => {
        await db.resourceItems.where('resourceId').equals(r.id).delete();
        await db.resourceProgress.where('resourceId').equals(r.id).delete();
        await db.topicResources.where('resourceId').equals(r.id).delete();
        await db.resources.delete(r.id);
      }
    );
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAddItem = async (resource: Resource) => {
    const title = (newItemTitle[resource.id] ?? '').trim();
    if (!title) return;
    const existing = itemsByResource.get(resource.id) ?? [];
    const now = nowISO();
    await db.resourceItems.add({
      id: generateId(),
      resourceId: resource.id,
      title,
      itemType: newItemType[resource.id] ?? 'Lesson',
      sortOrder: existing.length,
      status: 'not_started',
      createdAt: now,
      updatedAt: now,
    });
    setNewItemTitle((prev) => ({ ...prev, [resource.id]: '' }));

    if (resource.trackingMethod === 'ItemBased') {
      const done = existing.filter((it) => it.status === 'completed').length;
      const total = existing.length + 1;
      await updateResourceProgressWithSuggestion(
        resource.id,
        done,
        done === 0 ? 'not_started' : done >= total ? 'completed' : 'in_progress',
        total
      );
    }
  };

  const openEditItem = (item: ResourceItem) => {
    setEditingItem(item);
    setItTitle(item.title);
    setItType(item.itemType);
    setItStatus(item.status);
    setItEstMin(
      item.estimatedDurationSeconds ? String(Math.round(item.estimatedDurationSeconds / 60)) : ''
    );
    setItPageStart(item.pageStart !== undefined ? String(item.pageStart) : '');
    setItPageEnd(item.pageEnd !== undefined ? String(item.pageEnd) : '');
    setItUrl(item.url ?? '');
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingItem || !itTitle.trim()) return;
    const est = Number(itEstMin);
    await db.resourceItems.update(editingItem.id, {
      title: itTitle.trim(),
      itemType: itType,
      status: itStatus,
      estimatedDurationSeconds: Number.isFinite(est) && est > 0 ? Math.round(est * 60) : undefined,
      pageStart: itPageStart !== '' ? Number(itPageStart) : undefined,
      pageEnd: itPageEnd !== '' ? Number(itPageEnd) : undefined,
      url: itUrl.trim() || undefined,
      updatedAt: nowISO(),
    });
    const resource = resources.find((r) => r.id === editingItem.resourceId);
    if (resource && resource.trackingMethod === 'ItemBased') {
      const list = itemsByResource.get(resource.id) ?? [];
      const done = list.reduce(
        (acc, it) => acc + ((it.id === editingItem.id ? itStatus : it.status) === 'completed' ? 1 : 0),
        0
      );
      await updateResourceProgressWithSuggestion(
        resource.id,
        done,
        done === 0 ? 'not_started' : done >= list.length ? 'completed' : 'in_progress',
        list.length
      );
    }
    setEditingItem(null);
  };

  const handleToggleItemStatus = async (resource: Resource, item: ResourceItem) => {
    const nextStatus = item.status === 'completed' ? 'not_started' : 'completed';
    await db.resourceItems.update(item.id, { status: nextStatus, updatedAt: nowISO() });
    if (resource.trackingMethod === 'ItemBased') {
      const list = itemsByResource.get(resource.id) ?? [];
      const done = list.reduce(
        (acc, it) => acc + ((it.id === item.id ? nextStatus : it.status) === 'completed' ? 1 : 0),
        0
      );
      const total = list.length;
      await updateResourceProgressWithSuggestion(
        resource.id,
        done,
        done === 0 ? 'not_started' : done >= total ? 'completed' : 'in_progress',
        total
      );
    }
  };

  const handleDeleteItem = async (resource: Resource, itemId: string) => {
    await db.resourceItems.delete(itemId);
    if (resource.trackingMethod === 'ItemBased') {
      const remaining = (itemsByResource.get(resource.id) ?? []).filter((it) => it.id !== itemId);
      const done = remaining.filter((it) => it.status === 'completed').length;
      await updateResourceProgressWithSuggestion(
        resource.id,
        done,
        remaining.length === 0 || done === 0
          ? 'not_started'
          : done >= remaining.length
          ? 'completed'
          : 'in_progress',
        remaining.length
      );
    }
  };

  const openProgressModal = (r: Resource) => {
    const pRow = progressRowByResource.get(r.id);
    setProgressTarget(r);
    setProgValue(String(pRow?.progressValue ?? 0));
    setProgNotes(pRow?.notes ?? '');
    setProgStatus(
      r.status === 'completed'
        ? 'completed'
        : r.status === 'in_progress'
        ? 'in_progress'
        : 'not_started'
    );
  };

  const handleSaveProgress = async (e: FormEvent) => {
    e.preventDefault();
    if (!progressTarget) return;
    const rawVal = Math.max(0, Number(progValue) || 0);
    const total = progressTarget.trackingMethod === 'PercentageBased' ? 100 : progressTarget.totalUnits;
    const clamped = total && total > 0 ? Math.min(total, rawVal) : rawVal;
    const derivedStatus =
      progressTarget.trackingMethod === 'Manual'
        ? progStatus
        : total && clamped >= total
        ? 'completed'
        : clamped > 0
        ? 'in_progress'
        : progStatus;
    await updateResourceProgressWithSuggestion(progressTarget.id, clamped, derivedStatus, total);
    const existing = progressRowByResource.get(progressTarget.id);
    if (existing) {
      await db.resourceProgress.update(existing.id, { notes: progNotes.trim(), updatedAt: nowISO() });
    }
    setProgressTarget(null);
  };

  const openLinkModal = (r: Resource) => {
    setLinkTarget(r);
    const firstSub = subjects[0]?.id ?? '';
    setLinkSubjectId(firstSub);
    const firstTopic = topics.find((t) => t.subjectId === firstSub)?.id ?? '';
    setLinkTopicId(firstTopic);
    setLinkRelType('primary');
    setLinkNotes('');
  };

  const handleLinkTopic = async (e: FormEvent) => {
    e.preventDefault();
    if (!linkTarget || !linkTopicId) return;
    const exists = (linksByResource.get(linkTarget.id) ?? []).some(
      (l) => l.topicId === linkTopicId
    );
    if (!exists) {
      await db.topicResources.add({
        id: generateId(),
        topicId: linkTopicId,
        resourceId: linkTarget.id,
        relationshipType: linkRelType,
        notes: linkNotes.trim(),
        createdAt: nowISO(),
      });
    }
    setLinkTarget(null);
  };

  const linkableTopics = topics.filter((t) => !linkSubjectId || t.subjectId === linkSubjectId);

  return (
    <div>
      <PageHeader
        title="Resources"
        subtitle="Track courses, playlists, textbooks, PDFs, and lecture notes independently with full metadata, ratings, and item checklists."
        actions={
          <button type="button" onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Add resource
          </button>
        }
      />

      {/* Filter & sort bar */}
      <div className="flex flex-col lg:flex-row gap-2.5 mb-5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by title, author, publisher, or provider"
          className={`${inputCls} flex-1 lg:max-w-sm`}
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | ResourceType)}
          aria-label="Filter by resource type"
          className={`${inputCls} lg:w-44`}
        >
          <option value="all">All types</option>
          {RESOURCE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ResourceStatus)}
          aria-label="Filter by resource status"
          className={`${inputCls} lg:w-40`}
        >
          <option value="all">All statuses</option>
          {(Object.keys(STATUS_LABELS) as ResourceStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          aria-label="Sort resources"
          className={`${inputCls} lg:w-40`}
        >
          <option value="updated">Recently updated</option>
          <option value="title">Title A–Z</option>
          <option value="progress">Highest progress</option>
          <option value="rating">Highest rating</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={resources.length === 0 ? 'No resources added yet' : 'No matching resources'}
          description={
            resources.length === 0
              ? 'Add a textbook, YouTube playlist, course, or PDF to track its progress and connect it to any topic.'
              : 'Adjust your search or filters to see other resources.'
          }
          action={
            resources.length === 0 ? (
              <button type="button" onClick={openCreate} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add first resource
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`${panelCls} divide-y divide-[var(--border)]`}>
          {filtered.map((r) => {
            const expanded = expandedIds.has(r.id);
            const rItems = itemsByResource.get(r.id) ?? [];
            const rLinks = linksByResource.get(r.id) ?? [];
            const pRow = progressRowByResource.get(r.id);
            const completedItems = rItems.filter((it) => it.status === 'completed').length;
            const currentVal =
              r.trackingMethod === 'ItemBased' ? completedItems : pRow?.progressValue ?? 0;
            const maxVal =
              r.trackingMethod === 'ItemBased'
                ? rItems.length
                : r.trackingMethod === 'PercentageBased'
                ? 100
                : r.totalUnits ?? 0;

            return (
              <div key={r.id} className="p-4 sm:p-5">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => toggleExpand(r.id)}
                        aria-expanded={expanded}
                        aria-label={expanded ? 'Collapse resource details' : 'Expand resource details'}
                        className="mt-0.5 p-1 -ml-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                      >
                        {expanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h2 className="text-[15px] font-semibold text-[var(--text)] break-words">
                            {r.title}
                          </h2>
                          {r.rating ? (
                            <span className="inline-flex items-center gap-0.5 text-xs text-amber-500 font-mono">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              {r.rating}/5
                            </span>
                          ) : null}
                          {r.url && /^https?:\/\//i.test(r.url) && (
                            <a
                              href={r.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 text-xs"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Open
                            </a>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">
                          {resourceTypeLabel(r.resourceType)}
                          {r.author ? ` · ${r.author}` : ''}
                          {r.publisher ? ` · ${r.publisher}` : ''}
                          {r.provider ? ` · ${r.provider}` : ''}
                          {' · '}
                          {STATUS_LABELS[r.status]}
                          {' · '}
                          {trackingLabel(r.trackingMethod)}
                        </p>
                      </div>
                    </div>

                    {r.trackingMethod !== 'Manual' && (
                      <div className="mt-3 pl-6 max-w-md">
                        <ProgressBar
                          label="Progress"
                          value={currentVal}
                          max={maxVal}
                          rightText={
                            r.trackingMethod === 'PercentageBased'
                              ? `${Math.round(currentVal)}%`
                              : maxVal > 0
                              ? `${currentVal} / ${maxVal}`
                              : `${currentVal}`
                          }
                        />
                      </div>
                    )}

                    {rLinks.length > 0 && (
                      <p className="mt-2.5 pl-6 text-xs text-[var(--muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>Linked topics:</span>
                        {rLinks.map((lk) => {
                          const t = topicMap.get(lk.topicId);
                          if (!t) return null;
                          const s = subjectMap.get(t.subjectId);
                          return (
                            <Link
                              key={lk.id}
                              to={`/topics/${t.id}`}
                              className="text-[var(--accent-text)] hover:underline"
                            >
                              {s ? `${s.shortName || s.name}: ` : ''}
                              {t.title}
                            </Link>
                          );
                        })}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pl-6 lg:pl-0 shrink-0">
                    {r.trackingMethod !== 'ItemBased' && (
                      <button
                        type="button"
                        onClick={() => openProgressModal(r)}
                        className={btnSecondary}
                      >
                        Update progress
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openLinkModal(r)}
                      className={btnSecondary}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Link topic
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      aria-label={`Edit ${r.title}`}
                      className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(r)}
                      aria-label={`Delete ${r.title}`}
                      className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-4 pl-6 pt-4 border-t border-[var(--border)] space-y-5">
                    <div className="text-xs text-[var(--muted)] space-y-1 max-w-2xl">
                      {(r.startDate || r.completionDate || pRow?.lastAccessedAt) && (
                        <p className="font-mono tabular-nums">
                          {r.startDate ? `Started: ${r.startDate}` : ''}
                          {r.completionDate ? ` · Completed: ${r.completionDate}` : ''}
                          {pRow?.lastAccessedAt
                            ? ` · Last accessed: ${new Date(pRow.lastAccessedAt).toLocaleDateString()}`
                            : ''}
                        </p>
                      )}
                      {r.description && <p className="text-sm">{r.description}</p>}
                      {r.notes && <p className="whitespace-pre-wrap">Notes: {r.notes}</p>}
                      {pRow?.notes && <p className="whitespace-pre-wrap">Progress notes: {pRow.notes}</p>}
                    </div>

                    {/* Resource items / checklist */}
                    <div>
                      <h3 className="text-xs font-semibold text-[var(--text)] mb-2">
                        Resource structure / items ({completedItems}/{rItems.length} completed)
                      </h3>
                      {rItems.length > 0 && (
                        <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)] mb-3">
                          {rItems.map((it) => (
                            <li
                              key={it.id}
                              className="py-2 flex items-center justify-between gap-3"
                            >
                              <button
                                type="button"
                                onClick={() => handleToggleItemStatus(r, it)}
                                className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                              >
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    it.status === 'completed'
                                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                      : 'border-[var(--border)] bg-[var(--surface)]'
                                  }`}
                                >
                                  {it.status === 'completed' && <Check className="w-3 h-3" />}
                                </span>
                                <span
                                  className={`text-sm truncate ${
                                    it.status === 'completed'
                                      ? 'line-through text-[var(--muted)]'
                                      : 'text-[var(--text)]'
                                  }`}
                                >
                                  {it.title}
                                </span>
                                <span className="text-xs text-[var(--muted)] shrink-0">
                                  · {it.itemType}
                                  {it.estimatedDurationSeconds
                                    ? ` · ${formatDurationShort(it.estimatedDurationSeconds)}`
                                    : ''}
                                  {it.pageStart !== undefined || it.pageEnd !== undefined
                                    ? ` · pp. ${it.pageStart ?? '?'}–${it.pageEnd ?? '?'}`
                                    : ''}
                                </span>
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditItem(it)}
                                  aria-label={`Edit ${it.title}`}
                                  className="p-1 text-[var(--muted)] hover:text-[var(--text)]"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(r, it.id)}
                                  aria-label={`Remove ${it.title}`}
                                  className="p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2 max-w-xl">
                        <input
                          value={newItemTitle[r.id] ?? ''}
                          onChange={(e) =>
                            setNewItemTitle((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddItem(r);
                            }
                          }}
                          placeholder="Add chapter, module, video, or section"
                          className={inputCls}
                        />
                        <select
                          value={newItemType[r.id] ?? 'Lesson'}
                          onChange={(e) =>
                            setNewItemType((prev) => ({
                              ...prev,
                              [r.id]: e.target.value as ResourceItemType,
                            }))
                          }
                          aria-label="Item type"
                          className={`${inputCls} sm:w-32`}
                        >
                          {ITEM_TYPES.map((it) => (
                            <option key={it} value={it}>
                              {it}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleAddItem(r)}
                          className={btnSecondary}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add item
                        </button>
                      </div>
                    </div>

                    {rLinks.length > 0 && (
                      <div>
                        <h3 className="text-xs font-semibold text-[var(--text)] mb-2">
                          Manage topic links
                        </h3>
                        <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                          {rLinks.map((lk) => {
                            const t = topicMap.get(lk.topicId);
                            const s = t ? subjectMap.get(t.subjectId) : undefined;
                            return (
                              <li
                                key={lk.id}
                                className="py-1.5 flex items-center justify-between gap-2 text-sm"
                              >
                                <span className="truncate text-[var(--text)]">
                                  {t ? (
                                    <Link to={`/topics/${t.id}`} className="hover:underline">
                                      {s ? `${s.name} — ` : ''}
                                      {t.title}
                                    </Link>
                                  ) : (
                                    'Removed topic'
                                  )}{' '}
                                  <span className="text-xs text-[var(--muted)]">
                                    · {lk.relationshipType}
                                    {lk.notes ? ` · ${lk.notes}` : ''}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => db.topicResources.delete(lk.id)}
                                  className="text-xs text-[var(--danger)] hover:underline whitespace-nowrap"
                                >
                                  Unlink
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Resource Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit resource' : 'Add resource'}
        description="Resources are stored once and can link to multiple topics."
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveResource} className="space-y-3.5">
          <ErrorBanner message={formError} />
          <div>
            <label className={labelCls}>Title</label>
            <input required autoFocus value={formTitle} onChange={(e) => setFormTitle(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Resource type</label>
              <select value={formType} onChange={(e) => setFormType(e.target.value as ResourceType)} className={inputCls}>
                {RESOURCE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Tracking method</label>
              <select value={formTracking} onChange={(e) => setFormTracking(e.target.value as ResourceTrackingMethod)} className={inputCls}>
                {TRACKING_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Status</label>
              <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as ResourceStatus)} className={inputCls}>
                {(Object.keys(STATUS_LABELS) as ResourceStatus[]).map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Rating (1–5)</label>
              <select value={formRating} onChange={(e) => setFormRating(e.target.value)} className={inputCls}>
                <option value="0">Unrated</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n} star{n === 1 ? '' : 's'}</option>
                ))}
              </select>
            </div>
            {(formTracking === 'PageBased' || formTracking === 'DurationBased') && (
              <div>
                <label className={labelCls}>{formTracking === 'PageBased' ? 'Total pages' : 'Total minutes'}</label>
                <input type="number" min={1} value={formTotalUnits} onChange={(e) => setFormTotalUnits(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Author / Instructor</label>
              <input value={formAuthor} onChange={(e) => setFormAuthor(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Publisher</label>
              <input value={formPublisher} onChange={(e) => setFormPublisher(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Provider / Platform</label>
              <input value={formProvider} onChange={(e) => setFormProvider(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Start date</label>
              <input type="date" value={formStartDate} onChange={(e) => setFormStartDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Completion date</label>
              <input type="date" value={formCompletionDate} onChange={(e) => setFormCompletionDate(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>URL (http:// or https://)</label>
            <input type="url" value={formUrl} onChange={(e) => setFormUrl(e.target.value)} placeholder="https://..." className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <input value={formDescription} onChange={(e) => setFormDescription(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Notes</label>
            <textarea rows={2} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editing ? 'Save changes' : 'Add resource'}</button>
          </div>
        </form>
      </Modal>

      {/* Edit Resource Item Modal */}
      <Modal open={!!editingItem} title="Edit resource item" onClose={() => setEditingItem(null)}>
        {editingItem && (
          <form onSubmit={handleSaveItem} className="space-y-3.5">
            <div>
              <label className={labelCls}>Title</label>
              <input required value={itTitle} onChange={(e) => setItTitle(e.target.value)} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls}>Item type</label>
                <select value={itType} onChange={(e) => setItType(e.target.value as ResourceItemType)} className={inputCls}>
                  {ITEM_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Status</label>
                <select value={itStatus} onChange={(e) => setItStatus(e.target.value as ResourceItem['status'])} className={inputCls}>
                  <option value="not_started">Not started</option>
                  <option value="in_progress">In progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Est. minutes</label>
                <input type="number" min={0} value={itEstMin} onChange={(e) => setItEstMin(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Page start</label>
                <input type="number" min={0} value={itPageStart} onChange={(e) => setItPageStart(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
              <div>
                <label className={labelCls}>Page end</label>
                <input type="number" min={0} value={itPageEnd} onChange={(e) => setItPageEnd(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Direct URL (optional)</label>
              <input type="url" value={itUrl} onChange={(e) => setItUrl(e.target.value)} placeholder="https://..." className={inputCls} />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingItem(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save item</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Update Progress Modal */}
      <Modal
        open={!!progressTarget}
        title={progressTarget ? `Update progress — ${progressTarget.title}` : 'Update progress'}
        description="May suggest Coverage on linked topics. Never auto-marks Mastery."
        onClose={() => setProgressTarget(null)}
        maxWidth="max-w-md"
      >
        {progressTarget && (
          <form onSubmit={handleSaveProgress} className="space-y-3.5">
            {progressTarget.trackingMethod !== 'Manual' && (
              <div>
                <label className={labelCls}>
                  {progressTarget.trackingMethod === 'PageBased'
                    ? `Current page${progressTarget.totalUnits ? ` (of ${progressTarget.totalUnits})` : ''}`
                    : progressTarget.trackingMethod === 'DurationBased'
                    ? `Minutes completed${progressTarget.totalUnits ? ` (of ${progressTarget.totalUnits})` : ''}`
                    : 'Percentage (0–100)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={progressTarget.trackingMethod === 'PercentageBased' ? 100 : progressTarget.totalUnits || undefined}
                  value={progValue}
                  onChange={(e) => setProgValue(e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
            )}
            <div>
              <label className={labelCls}>Status</label>
              <select value={progStatus} onChange={(e) => setProgStatus(e.target.value as typeof progStatus)} className={inputCls}>
                <option value="not_started">Not started</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Progress notes</label>
              <textarea rows={2} value={progNotes} onChange={(e) => setProgNotes(e.target.value)} className={inputCls} />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setProgressTarget(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save progress</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Link Topic Modal */}
      <Modal open={!!linkTarget} title="Link resource to topic" description={linkTarget?.title} onClose={() => setLinkTarget(null)} maxWidth="max-w-md">
        {topics.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Create a subject and topic first under My subjects.</p>
        ) : (
          <form onSubmit={handleLinkTopic} className="space-y-3.5">
            <div>
              <label className={labelCls}>Subject</label>
              <select
                value={linkSubjectId}
                onChange={(e) => {
                  const nextSub = e.target.value;
                  setLinkSubjectId(nextSub);
                  const first = topics.find((t) => !nextSub || t.subjectId === nextSub);
                  setLinkTopicId(first?.id ?? '');
                }}
                className={inputCls}
              >
                <option value="">All subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Topic</label>
              <select required value={linkTopicId} onChange={(e) => setLinkTopicId(e.target.value)} className={inputCls}>
                <option value="">Select topic</option>
                {linkableTopics.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Relationship</label>
              <select value={linkRelType} onChange={(e) => setLinkRelType(e.target.value as TopicResource['relationshipType'])} className={inputCls}>
                <option value="primary">Primary</option>
                <option value="supplementary">Supplementary</option>
                <option value="reference">Reference</option>
                <option value="practice">Practice</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Link notes (e.g., pages or video timestamps)</label>
              <input value={linkNotes} onChange={(e) => setLinkNotes(e.target.value)} className={inputCls} />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setLinkTarget(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Link topic</button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete resource?"
        message={deleteTarget ? `Delete “${deleteTarget.title}”, its items, progress, and topic links?` : ''}
        onConfirm={() => {
          if (deleteTarget) handleDeleteResource(deleteTarget);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

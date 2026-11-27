import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  Globe,
  MessageSquare,
  Printer,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { downloadMarkdown, printCurrentReport } from '../utils/exportUtils.ts';
import { RESEARCH_LIFECYCLE_STATUSES, classifyLicenseCategory } from '../utils/licenseUtils.ts';
import type {
  ResearchStatus,
  WorkspaceCommentRecord,
  WorkspaceDecision,
  WorkspaceQuestion,
} from '../types/repoverse.ts';

export function CollectionsView() {
  const { user, authFetch, signInWithGoogle } = useAuth();
  const {
    collections,
    collectionItems,
    catalogRepos,
    createCollection,
    updateCollectionDetails,
    updateCollectionItem,
    deleteCollectionItem,
    deleteCollection,
    openRepository,
    openInReadingWorkspace,
    addToRemixLab,
    applySavedSearch,
    notify,
  } = useWorkspace();

  const [selectedColId, setSelectedColId] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [findingsDraft, setFindingsDraft] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [decisionTitle, setDecisionTitle] = useState('');
  const [decisionBody, setDecisionBody] = useState('');
  const [decisionRationale, setDecisionRationale] = useState('');
  const [copiedShare, setCopiedShare] = useState(false);
  const [comments, setComments] = useState<WorkspaceCommentRecord[]>([]);
  const [commentDraft, setCommentDraft] = useState('');

  const repoMap = useMemo(() => new Map(catalogRepos.map((r) => [r.fullName, r])), [catalogRepos]);

  const filteredItems = useMemo(() => {
    return collectionItems.filter((item) => {
      if (selectedColId !== 'all' && item.collectionId !== selectedColId) return false;
      if (statusFilter !== 'all' && item.researchStatus !== statusFilter) return false;
      if (favoritesOnly && !item.isFavorite) return false;
      return true;
    });
  }, [collectionItems, selectedColId, statusFilter, favoritesOnly]);

  const activeCollection = useMemo(
    () => (selectedColId === 'all' ? null : collections.find((c) => c.id === selectedColId) ?? null),
    [collections, selectedColId]
  );

  useEffect(() => {
    setFindingsDraft(activeCollection?.findingsMarkdown ?? '');
    if (!activeCollection || !user) {
      setComments([]);
      return;
    }
    authFetch(`/api/comments/collection/${activeCollection.id}`)
      .then((r) => (r.ok ? r.json() : { comments: [] }))
      .then((d) => setComments(d.comments ?? []))
      .catch(() => setComments([]));
  }, [activeCollection, user, authFetch]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await createCollection(newName.trim(), newDesc.trim());
    if (created) {
      setNewName('');
      setNewDesc('');
      setSelectedColId(created.id);
    }
  };

  const handleSaveFindings = async () => {
    if (!activeCollection) return;
    const updated = await updateCollectionDetails(activeCollection.id, {
      findingsMarkdown: findingsDraft,
    });
    if (updated) notify('Saved workspace findings.', 'success');
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCollection || !newQuestion.trim()) return;
    const next: WorkspaceQuestion[] = [
      ...(activeCollection.questions ?? []),
      {
        id: `${Date.now()}`,
        question: newQuestion.trim(),
        status: 'open',
        createdAt: new Date().toISOString(),
      },
    ];
    const updated = await updateCollectionDetails(activeCollection.id, { questions: next });
    if (updated) setNewQuestion('');
  };

  const handleAnswerQuestion = async (qId: string, answer: string) => {
    if (!activeCollection) return;
    const next = (activeCollection.questions ?? []).map((q) =>
      q.id === qId
        ? { ...q, answer, status: (answer.trim() ? 'answered' : 'open') as 'open' | 'answered' }
        : q
    );
    await updateCollectionDetails(activeCollection.id, { questions: next });
  };

  const handleDeleteQuestion = async (qId: string) => {
    if (!activeCollection) return;
    const next = (activeCollection.questions ?? []).filter((q) => q.id !== qId);
    await updateCollectionDetails(activeCollection.id, { questions: next });
  };

  const handleAddDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCollection || !decisionTitle.trim() || !decisionBody.trim()) return;
    const next: WorkspaceDecision[] = [
      ...(activeCollection.decisions ?? []),
      {
        id: `${Date.now()}`,
        title: decisionTitle.trim(),
        decision: decisionBody.trim(),
        rationale: decisionRationale.trim(),
        relatedRepos: filteredItems.slice(0, 5).map((i) => i.repoFullName),
        createdAt: new Date().toISOString(),
      },
    ];
    const updated = await updateCollectionDetails(activeCollection.id, { decisions: next });
    if (updated) {
      setDecisionTitle('');
      setDecisionBody('');
      setDecisionRationale('');
    }
  };

  const handleDeleteSavedSearch = async (searchId: string) => {
    if (!activeCollection) return;
    const next = (activeCollection.savedSearches ?? []).filter((s) => s.id !== searchId);
    await updateCollectionDetails(activeCollection.id, { savedSearches: next });
  };

  const handleToggleShare = async () => {
    if (!activeCollection) return;
    const updated = await updateCollectionDetails(activeCollection.id, {
      isPublic: !activeCollection.isPublic,
    });
    if (updated) {
      notify(
        updated.isPublic ? 'Enabled public read-only link.' : 'Collection is now private.',
        'success'
      );
    }
  };

  const handleCopyShareUrl = async () => {
    if (!activeCollection?.shareToken) return;
    const url = `${window.location.origin}/?share=col:${activeCollection.shareToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      notify('Copied read-only collection URL.', 'success');
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      notify(url);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCollection || !commentDraft.trim()) return;
    const res = await authFetch('/api/comments', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'collection',
        targetId: activeCollection.id,
        content: commentDraft.trim(),
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setComments((prev) => [d.comment, ...prev]);
      setCommentDraft('');
    }
  };

  const handleExportMarkdown = () => {
    const title = activeCollection ? activeCollection.name : 'All RepoVerse Research Collections';
    const lines = [
      `# ${title}`,
      activeCollection?.description ? `\n${activeCollection.description}\n` : '',
      `Exported from RepoVerse · ${filteredItems.length} repositories`,
      activeCollection?.findingsMarkdown
        ? `\n## Research Findings\n${activeCollection.findingsMarkdown}\n`
        : '',
      activeCollection?.questions?.length
        ? `\n## Open & Answered Questions\n${activeCollection.questions
            .map((q) => `- **[${q.status}]** ${q.question}${q.answer ? ` — ${q.answer}` : ''}`)
            .join('\n')}\n`
        : '',
      activeCollection?.decisions?.length
        ? `\n## Engineering Decisions\n${activeCollection.decisions
            .map((d) => `- **${d.title}:** ${d.decision}${d.rationale ? ` (${d.rationale})` : ''}`)
            .join('\n')}\n`
        : '',
      '',
      ...filteredItems.map((item) => {
        const repo = repoMap.get(item.repoFullName);
        const lic = repo
          ? classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus)
          : null;
        return [
          `## ${item.repoFullName}`,
          `- **Research Stage:** ${item.researchStatus}${item.isFavorite ? ' · Starred' : ''}`,
          `- **Reading Progress:** ${item.readingProgress}%`,
          repo ? `- **Licence:** ${repo.spdxId || lic?.category || 'Unknown'} (${lic?.category}) · **Stars:** ${repo.stars}` : '',
          item.tags?.length ? `- **Tags:** ${item.tags.join(', ')}` : '',
          item.notes ? `- **Notes:** ${item.notes}` : '',
          '',
        ]
          .filter(Boolean)
          .join('\n');
      }),
    ]
      .filter(Boolean)
      .join('\n');
    downloadMarkdown(`repoverse-collection-${Date.now()}.md`, lines);
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-8 max-w-xl space-y-4">
        <p className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B]">
          Personal Research Library
        </p>
        <h1 className="font-editorial text-2xl font-semibold">Sign in to persist Collections</h1>
        <p className="text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
          Organize discovered repositories by topic or project goal, track your 6-stage research lifecycle
          (Discover → Investigate → Evaluate → Experiment → Decide → Build), record engineering decisions, and export Markdown or PDF research briefs.
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="px-4 py-2.5 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110]"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B] mb-1">
            Personal Research Workbench
          </p>
          <h1 className="font-editorial text-3xl font-semibold">Collections</h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
            {activeCollection?.description ||
              'Track evaluation status across the 6-stage lifecycle (Discover → Investigate → Evaluate → Experiment → Decide → Build).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309]"
          >
            <Download className="w-3.5 h-3.5" />
            Export Markdown
          </button>
          <button
            type="button"
            onClick={printCurrentReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309]"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 items-start">
        {/* Left Collection List + Create Form */}
        <div className="space-y-4 no-print">
          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-3 space-y-1">
            <button
              type="button"
              onClick={() => setSelectedColId('all')}
              className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg ${
                selectedColId === 'all'
                  ? 'bg-[#F2EFE9] dark:bg-[#24211E] font-semibold text-[#B45309] dark:text-[#F59E0B]'
                  : 'text-[#57534E] dark:text-[#A8A29E]'
              }`}
            >
              <span>All Saved Repositories</span>
              <span className="font-mono tabular-nums">{collectionItems.length}</span>
            </button>
            {collections.map((c) => {
              const count = collectionItems.filter((i) => i.collectionId === c.id).length;
              return (
                <div key={c.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedColId(c.id)}
                    className={`flex-1 flex items-center justify-between px-3 py-2 text-xs rounded-lg text-left ${
                      selectedColId === c.id
                        ? 'bg-[#F2EFE9] dark:bg-[#24211E] font-semibold text-[#B45309] dark:text-[#F59E0B]'
                        : 'text-[#57534E] dark:text-[#A8A29E]'
                    }`}
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="font-mono tabular-nums">{count}</span>
                  </button>
                  {collections.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteCollection(c.id)}
                      aria-label={`Delete collection ${c.name}`}
                      className="p-1.5 text-[#78716C] hover:text-[#B45309]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 space-y-3"
          >
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <BookmarkPlus className="w-3.5 h-3.5 text-[#B45309] dark:text-[#F59E0B]" />
              New Collection
            </div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Collection title"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Topic or project goal scope"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
            />
            <button
              type="submit"
              className="w-full py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110]"
            >
              Create Collection
            </button>
          </form>
        </div>

        {/* Right Item Management + Active Research Workbench */}
        <div className="min-w-0 space-y-5">
          {activeCollection && (
            <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B]">
                    Workspace Brief &amp; Sharing
                  </p>
                  <h2 className="font-semibold text-base">{activeCollection.name}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 no-print">
                  <button
                    type="button"
                    onClick={handleToggleShare}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border ${
                      activeCollection.isPublic
                        ? 'border-[#15803D] dark:border-[#34D399] text-[#15803D] dark:text-[#34D399]'
                        : 'border-[#E5E0D8] dark:border-[#2E2A26] text-[#57534E] dark:text-[#A8A29E]'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {activeCollection.isPublic ? 'Public Link Enabled' : 'Private (Share Link)'}
                  </button>
                  {activeCollection.isPublic && activeCollection.shareToken && (
                    <button
                      type="button"
                      onClick={handleCopyShareUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F2EFE9] dark:bg-[#24211E]"
                    >
                      {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedShare ? 'Copied URL' : 'Copy Share URL'}
                    </button>
                  )}
                </div>
              </div>

              {/* Findings Markdown */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold">Research Findings (Markdown)</label>
                  <button
                    type="button"
                    onClick={handleSaveFindings}
                    className="px-2.5 py-1 rounded-md bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] font-medium no-print"
                  >
                    Save Findings
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={findingsDraft}
                  onChange={(e) => setFindingsDraft(e.target.value)}
                  placeholder="Summarize findings, benchmark numbers, and architecture trade-offs in Markdown..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                />
              </div>

              {/* Open Questions & Engineering Decisions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <div className="font-semibold">Open Questions ({activeCollection.questions?.length ?? 0})</div>
                  <form onSubmit={handleAddQuestion} className="flex gap-1.5 no-print">
                    <input
                      type="text"
                      value={newQuestion}
                      onChange={(e) => setNewQuestion(e.target.value)}
                      placeholder="Log an open technical question..."
                      className="flex-1 px-2.5 py-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] font-medium"
                    >
                      Add
                    </button>
                  </form>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {(activeCollection.questions ?? []).map((q) => (
                      <div
                        key={q.id}
                        className="p-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium">
                            [{q.status}] {q.question}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q.id)}
                            className="text-[11px] text-[#78716C] hover:text-[#B45309] no-print"
                          >
                            Remove
                          </button>
                        </div>
                        <input
                          type="text"
                          defaultValue={q.answer ?? ''}
                          onBlur={(e) => {
                            if (e.target.value !== (q.answer ?? '')) {
                              handleAnswerQuestion(q.id, e.target.value);
                            }
                          }}
                          placeholder="Record answer (saves on blur)..."
                          className="w-full px-2 py-1 text-[11px] rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold">Engineering Decisions ({activeCollection.decisions?.length ?? 0})</div>
                  <form onSubmit={handleAddDecision} className="space-y-1.5 no-print">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={decisionTitle}
                        onChange={(e) => setDecisionTitle(e.target.value)}
                        placeholder="Decision topic (e.g. Vector Store)"
                        className="flex-1 px-2.5 py-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] font-medium"
                      >
                        Record
                      </button>
                    </div>
                    <input
                      type="text"
                      value={decisionBody}
                      onChange={(e) => setDecisionBody(e.target.value)}
                      placeholder="Chosen option & boundary..."
                      className="w-full px-2.5 py-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                    />
                    <input
                      type="text"
                      value={decisionRationale}
                      onChange={(e) => setDecisionRationale(e.target.value)}
                      placeholder="Rationale (licensing, latency, ops cost)..."
                      className="w-full px-2.5 py-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                    />
                  </form>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {(activeCollection.decisions ?? []).map((d) => (
                      <div
                        key={d.id}
                        className="p-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] space-y-0.5"
                      >
                        <div className="font-semibold">
                          {d.title}: {d.decision}
                        </div>
                        {d.rationale && (
                          <div className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">{d.rationale}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Saved Searches & Annotations */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-3 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
                <div className="space-y-2">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-[#B45309] dark:text-[#F59E0B]" />
                    Saved Searches ({activeCollection.savedSearches?.length ?? 0})
                  </div>
                  {!activeCollection.savedSearches?.length ? (
                    <p className="text-[#57534E] dark:text-[#A8A29E]">
                      Save a search query from the Search view to re-run it from this collection.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {activeCollection.savedSearches.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                        >
                          <button
                            type="button"
                            onClick={() => applySavedSearch(entry)}
                            className="font-mono text-[11px] text-left hover:text-[#B45309] truncate"
                          >
                            {entry.label || entry.query}
                          </button>
                          <div className="flex items-center gap-2 shrink-0 no-print">
                            <button
                              type="button"
                              onClick={() => applySavedSearch(entry)}
                              className="text-[11px] font-medium text-[#B45309] dark:text-[#F59E0B]"
                            >
                              Run
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedSearch(entry.id)}
                              className="text-[11px] text-[#78716C]"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 no-print">
                  <div className="font-semibold flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#B45309] dark:text-[#F59E0B]" />
                    Workspace Annotations ({comments.length})
                  </div>
                  <form onSubmit={handlePostComment} className="flex gap-1.5">
                    <input
                      type="text"
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      placeholder="Add research comment..."
                      className="flex-1 px-2.5 py-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] font-medium"
                    >
                      Post
                    </button>
                  </form>
                  {comments.length > 0 && (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {comments.map((c) => (
                        <div
                          key={c.id}
                          className="p-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                        >
                          <span className="font-semibold">{c.authorName}: </span>
                          <span>{c.content}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by research stage"
              className="w-full sm:w-auto px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
            >
              <option value="all">All pipeline stages</option>
              {RESEARCH_LIFECYCLE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setFavoritesOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border ${
                favoritesOnly
                  ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E] font-medium'
                  : 'border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              Starred only
            </button>
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-8 text-sm text-[#57534E] dark:text-[#A8A29E]">
              No repositories match the selected collection or pipeline stage. Save repositories from Discover, Search, or Library to track them here.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const repo = repoMap.get(item.repoFullName);
                const lic = repo
                  ? classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus)
                  : null;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <button
                          type="button"
                          onClick={() => openRepository(item.repoFullName)}
                          className="font-mono text-base font-semibold hover:text-[#B45309] dark:hover:text-[#F59E0B]"
                        >
                          {item.repoFullName}
                        </button>
                        {repo && (
                          <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-0.5">
                            {repo.primaryCategory} · {repo.primaryLanguage || 'Unknown'} ·{' '}
                            {repo.spdxId || lic?.category} ({lic?.category})
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 no-print">
                        <button
                          type="button"
                          onClick={() => updateCollectionItem(item.id, { isFavorite: !item.isFavorite })}
                          className={`p-1.5 rounded-md border ${
                            item.isFavorite
                              ? 'border-[#B45309] text-[#B45309] dark:text-[#F59E0B]'
                              : 'border-[#E5E0D8] dark:border-[#2E2A26] text-[#78716C]'
                          }`}
                          title="Toggle starred"
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCollectionItem(item.id)}
                          className="p-1.5 text-[#78716C] hover:text-[#B45309]"
                          title="Remove from collection"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* 1-Click 5-Stage Research Pipeline */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 no-print">
                      {RESEARCH_LIFECYCLE_STATUSES.map((stage: ResearchStatus) => {
                        const active = item.researchStatus === stage;
                        return (
                          <button
                            key={stage}
                            type="button"
                            onClick={() => updateCollectionItem(item.id, { researchStatus: stage })}
                            className={`px-2.5 py-1 text-[11px] rounded-md border transition-colors ${
                              active
                                ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E] font-semibold text-[#B45309] dark:text-[#F59E0B]'
                                : 'border-[#E5E0D8] dark:border-[#2E2A26] text-[#57534E] dark:text-[#A8A29E] hover:border-[#B45309]/60'
                            }`}
                          >
                            {stage}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[#57534E] dark:text-[#A8A29E] mb-1">
                          Reading Progress ({item.readingProgress}%)
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={10}
                          value={item.readingProgress}
                          onChange={(e) =>
                            updateCollectionItem(item.id, { readingProgress: Number(e.target.value) })
                          }
                          className="w-full accent-[#B45309]"
                        />
                      </div>

                      <div>
                        <label className="block text-[#57534E] dark:text-[#A8A29E] mb-1">
                          Tags (comma-separated)
                        </label>
                        <input
                          type="text"
                          defaultValue={(item.tags ?? []).join(', ')}
                          onBlur={(e) => {
                            const tags = e.target.value
                              .split(',')
                              .map((t) => t.trim())
                              .filter(Boolean);
                            updateCollectionItem(item.id, { tags });
                          }}
                          placeholder="e.g., local-ai, candidate, verified"
                          className="w-full px-2.5 py-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                        />
                      </div>
                    </div>

                    <div>
                      <textarea
                        rows={2}
                        defaultValue={item.notes}
                        onBlur={(e) => updateCollectionItem(item.id, { notes: e.target.value })}
                        placeholder="Quick evaluation notes (auto-saves on blur)..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs no-print">
                      <button
                        type="button"
                        onClick={() => openInReadingWorkspace(item.repoFullName)}
                        className="font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline"
                      >
                        Open Reading Notebook →
                      </button>
                      <button
                        type="button"
                        onClick={() => addToRemixLab(item.repoFullName)}
                        className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                      >
                        + Add to Remix Lab
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

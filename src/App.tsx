/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { WorkspaceProvider, useWorkspace } from './contexts/WorkspaceContext.tsx';
import { LayoutShell } from './components/LayoutShell.tsx';
import { DiscoverView } from './components/DiscoverView.tsx';
import { CategoriesView } from './components/CategoriesView.tsx';
import { SearchView } from './components/SearchView.tsx';
import { LibraryView } from './components/LibraryView.tsx';
import { CollectionsView } from './components/CollectionsView.tsx';
import { CompareView } from './components/CompareView.tsx';
import { RemixLabView } from './components/RemixLabView.tsx';
import { OpportunityRadarView } from './components/OpportunityRadarView.tsx';
import { ReadingWorkspaceView } from './components/ReadingWorkspaceView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { RepoDetailView } from './components/RepoDetailView.tsx';
import { SafeMarkdown } from './components/SafeMarkdown.tsx';
import type {
  CollectionItemRecord,
  CollectionRecord,
  RemixRecord,
  WorkspaceCommentRecord,
} from './types/repoverse.ts';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAF8F4] dark:bg-[#121110] text-[#1C1917] dark:text-[#F5F2EB] p-6">
          <div className="max-w-md rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-3">
            <h1 className="font-editorial text-xl font-semibold">Workspace Recovery</h1>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110]"
            >
              Reload RepoVerse
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function SharedPublicView({ shareParam, onExit }: { shareParam: string; onExit: () => void }) {
  const { user, authFetch, signInWithGoogle } = useAuth();
  const { openRepository } = useWorkspace();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [collectionData, setCollectionData] = useState<{
    collection: CollectionRecord;
    items: CollectionItemRecord[];
  } | null>(null);
  const [remixData, setRemixData] = useState<RemixRecord | null>(null);
  const [comments, setComments] = useState<WorkspaceCommentRecord[]>([]);
  const [commentText, setCommentText] = useState('');
  const [posting, setPosting] = useState(false);

  const isRemix = shareParam.startsWith('remix:');
  const token = shareParam.replace(/^(col:|remix:)/, '').trim();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const url = isRemix
      ? `/api/shared/remix/${encodeURIComponent(token)}`
      : `/api/shared/collection/${encodeURIComponent(token)}`;
    fetch(url)
      .then(async (res) => {
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Shared workspace unavailable.');
        return d;
      })
      .then((d) => {
        if (!active) return;
        if (isRemix) {
          setRemixData(d.remix);
          setCollectionData(null);
        } else {
          setCollectionData({ collection: d.collection, items: d.items ?? [] });
          setRemixData(null);
        }
        setComments(d.comments ?? []);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Shared link is private or invalid.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isRemix, token]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !user) return;
    const targetId = isRemix ? remixData?.id : collectionData?.collection.id;
    if (!targetId) return;
    setPosting(true);
    try {
      const res = await authFetch('/api/comments', {
        method: 'POST',
        body: JSON.stringify({
          targetType: isRemix ? 'remix' : 'collection',
          targetId,
          content: commentText.trim(),
        }),
      });
      if (res.ok) {
        const d = await res.json();
        setComments((prev) => [d.comment, ...prev]);
        setCommentText('');
      }
    } finally {
      setPosting(false);
    }
  };

  if (loading) {
    return <div className="py-10 text-sm text-[#57534E] dark:text-[#A8A29E]">Loading shared workspace...</div>;
  }

  if (error) {
    return (
      <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-8 space-y-4 max-w-xl">
        <h1 className="text-xl font-semibold">Shared Research Unavailable</h1>
        <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">{error}</p>
        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110]"
        >
          Return to RepoVerse
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#15803D] dark:text-[#34D399]">
            Public Read-Only Shared {isRemix ? 'Remix Blueprint' : 'Research Workspace'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold mt-1">
            {isRemix ? remixData?.title : collectionData?.collection.name}
          </h1>
          {!isRemix && collectionData?.collection.description && (
            <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
              {collectionData.collection.description}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onExit}
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309]"
        >
          Exit Shared View
        </button>
      </div>

      {collectionData && (
        <div className="space-y-6">
          {collectionData.collection.findingsMarkdown && (
            <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-3">
              <h2 className="text-lg font-semibold">Research Findings</h2>
              <SafeMarkdown markdown={collectionData.collection.findingsMarkdown} />
            </section>
          )}

          {(collectionData.collection.decisions?.length ?? 0) > 0 && (
            <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-3">
              <h2 className="text-lg font-semibold">Engineering Decisions</h2>
              <div className="space-y-2.5 text-xs">
                {collectionData.collection.decisions?.map((d) => (
                  <div key={d.id} className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26]">
                    <div className="font-semibold">{d.title}: {d.decision}</div>
                    {d.rationale && <p className="text-[#57534E] dark:text-[#A8A29E] mt-1">{d.rationale}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-3">
            <h2 className="text-lg font-semibold">Tracked Repositories ({collectionData.items.length})</h2>
            <div className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26] text-xs">
              {collectionData.items.map((item) => (
                <div key={item.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        onExit();
                        openRepository(item.repoFullName);
                      }}
                      className="font-mono font-semibold text-[#B45309] dark:text-[#F59E0B] hover:underline"
                    >
                      {item.repoFullName}
                    </button>
                    {item.notes && <p className="text-[#57534E] dark:text-[#A8A29E]">{item.notes}</p>}
                  </div>
                  <span className="font-mono text-[#57534E] dark:text-[#A8A29E]">{item.researchStatus}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {remixData && (
        <div className="space-y-6">
          {remixData.specification && (
            <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-4 text-xs">
              <h2 className="text-lg font-semibold">{remixData.specification.projectName}</h2>
              <p className="text-sm leading-relaxed">{remixData.specification.productConcept}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div>
                  <div className="font-semibold mb-1">Proposed Architecture</div>
                  <p className="text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                    {remixData.specification.proposedSystemArchitecture}
                  </p>
                </div>
                <div>
                  <div className="font-semibold mb-1">Repository Roles</div>
                  <ul className="space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                    {remixData.specification.roleOfEachRepository.map((r) => (
                      <li key={r.repoFullName}>
                        <span className="font-mono font-semibold">{r.repoFullName}:</span> {r.role}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          )}
          {remixData.feasibility && (
            <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-2 text-xs">
              <div className="font-semibold text-[#B45309] dark:text-[#F59E0B]">
                Feasibility Verdict: {remixData.feasibility.overallVerdict}
              </div>
              <p className="text-[#57534E] dark:text-[#A8A29E] leading-relaxed">{remixData.feasibility.summary}</p>
            </section>
          )}
        </div>
      )}

      {/* Annotations / Comments */}
      <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-4 text-xs">
        <h2 className="text-lg font-semibold">Research Annotations ({comments.length})</h2>
        {user ? (
          <form onSubmit={handleAddComment} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add an engineering review note or annotation..."
              className="flex-1 px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
            />
            <button
              type="submit"
              disabled={posting || !commentText.trim()}
              className="px-4 py-2 rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] font-medium disabled:opacity-50"
            >
              {posting ? 'Posting...' : 'Post Annotation'}
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#FAF8F4] dark:bg-[#121110] border border-[#E5E0D8] dark:border-[#2E2A26]">
            <span className="text-[#57534E] dark:text-[#A8A29E]">Sign in with Google to leave an annotation.</span>
            <button type="button" onClick={signInWithGoogle} className="font-medium text-[#B45309] underline">
              Sign in
            </button>
          </div>
        )}
        <div className="space-y-2">
          {comments.map((c) => (
            <div key={c.id} className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26]">
              <div className="font-semibold">{c.authorName}</div>
              <p className="text-[#57534E] dark:text-[#A8A29E] mt-0.5">{c.content}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function RepoVerseRouter() {
  const { activeNav, selectedRepoFullName } = useWorkspace();
  const [shareParam, setShareParam] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('share');
  });

  if (shareParam) {
    return (
      <SharedPublicView
        shareParam={shareParam}
        onExit={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('share');
          window.history.replaceState({}, '', url.toString());
          setShareParam(null);
        }}
      />
    );
  }

  if (selectedRepoFullName) {
    return <RepoDetailView fullName={selectedRepoFullName} />;
  }

  switch (activeNav) {
    case 'discover':
      return <DiscoverView />;
    case 'categories':
      return <CategoriesView />;
    case 'search':
      return <SearchView />;
    case 'library':
      return <LibraryView />;
    case 'collections':
      return <CollectionsView />;
    case 'compare':
      return <CompareView />;
    case 'remix':
      return <RemixLabView />;
    case 'radar':
      return <OpportunityRadarView />;
    case 'reading':
      return <ReadingWorkspaceView />;
    case 'settings':
      return <SettingsView />;
    default:
      return <DiscoverView />;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <WorkspaceProvider>
            <LayoutShell>
              <RepoVerseRouter />
            </LayoutShell>
          </WorkspaceProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

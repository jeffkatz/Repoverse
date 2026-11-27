import React, { useEffect, useState } from 'react';
import { ArrowRight, LayoutGrid, List, RefreshCw, Shuffle } from 'lucide-react';
import { ALL_45_CATEGORIES } from '../data/categories.ts';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import type { DiscoveryMode, RepositoryRecord } from '../types/repoverse.ts';
import { RepoCard } from './RepoCard.tsx';
import { formatCompactNumber, formatShortDate } from '../utils/exportUtils.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';

type LensId = DiscoveryMode | 'recently-added';

const DISCOVERY_LENSES: Array<{ id: LensId; label: string; rationale: string }> = [
  {
    id: 'trending',
    label: 'Trending',
    rationale: 'Active high-momentum systems frequently composed in modern software stacks.',
  },
  {
    id: 'recently-updated',
    label: 'Recently Updated',
    rationale: 'Ordered strictly by latest repository update timestamp.',
  },
  {
    id: 'hidden-gems',
    label: 'Low-Visibility Gems',
    rationale: 'Under 5,000 stars or under-explored specialized projects worth deeper inspection.',
  },
  {
    id: 'recently-added',
    label: 'Recently Added',
    rationale: 'Most recently indexed or synced into RepoVerse from GitHub.',
  },
  {
    id: 'developer-essentials',
    label: 'Developer Essentials',
    rationale: 'Core compilers, runtimes, databases, and CLI utilities.',
  },
  {
    id: 'ai-agents',
    label: 'AI & Agents',
    rationale: 'Local inference engines, structured extraction, and agent workflows.',
  },
  {
    id: 'creative-tech',
    label: 'Creative Technology',
    rationale: 'Visual design, 3D engines, shaders, audio, and creative coding tools.',
  },
  {
    id: 'infrastructure',
    label: 'Infrastructure',
    rationale: 'Self-hosted platforms, networking, observability, and storage.',
  },
  {
    id: 'experimental',
    label: 'Experimental',
    rationale: 'Emerging architectures, novel languages, and research prototypes.',
  },
];

export function DiscoverView() {
  const {
    setActiveNav,
    openRepository,
    setSaveModalRepo,
    addToRemixLab,
    rouletteExclusions,
    addRouletteExclusion,
    clearRouletteExclusions,
    viewedRepoNames,
  } = useWorkspace();

  const [featured, setFeatured] = useState<RepositoryRecord[]>([]);
  const [feedLens, setFeedLens] = useState<LensId>('trending');
  const [feedRepos, setFeedRepos] = useState<RepositoryRecord[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Compact Random Discovery state
  const [rouletteCategory, setRouletteCategory] = useState('');
  const [excludeViewed, setExcludeViewed] = useState(true);
  const [rouletteRepo, setRouletteRepo] = useState<RepositoryRecord | null>(null);
  const [rouletteSpinning, setRouletteSpinning] = useState(false);
  const [rouletteError, setRouletteError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/repositories?featured=true&limit=6&sort=stars')
      .then((r) => r.json())
      .then((d) => setFeatured(d.items ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setFeedLoading(true);
    const url =
      feedLens === 'recently-added'
        ? '/api/repositories?sort=added&limit=9'
        : `/api/repositories?mode=${encodeURIComponent(feedLens)}&limit=9`;

    fetch(url)
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        setFeedRepos(d.items ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setFeedLoading(false);
      });

    return () => {
      active = false;
    };
  }, [feedLens]);

  const spinRoulette = async () => {
    setRouletteSpinning(true);
    setRouletteError(null);
    try {
      const excludes = excludeViewed
        ? Array.from(new Set([...rouletteExclusions, ...viewedRepoNames]))
        : [];
      const params = new URLSearchParams();
      if (rouletteCategory) params.set('category', rouletteCategory);
      if (excludes.length > 0) params.set('exclude', excludes.join(','));

      const res = await fetch(`/api/repositories/random?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Could not draw a repository.');
      }
      const data = await res.json();
      if (data.repository) {
        setRouletteRepo(data.repository);
        addRouletteExclusion(data.repository.fullName);
      }
    } catch (err: any) {
      setRouletteError(err?.message || 'Random discovery failed.');
    } finally {
      setRouletteSpinning(false);
    }
  };

  useEffect(() => {
    spinRoulette();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentLensMeta = DISCOVERY_LENSES.find((l) => l.id === feedLens);

  return (
    <div className="space-y-10">
      {/* Focused Editorial Masthead */}
      <section className="pb-6 border-b border-[#E5E0D8] dark:border-[#2E2A26] flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2.5 max-w-2xl">
          <p className="text-xs font-medium tracking-wider uppercase text-[#B45309] dark:text-[#F59E0B]">
            Open-Source Research &amp; Engineering Atlas
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight leading-[1.15]">
            Explore. Understand. Combine. Build.
          </h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
            Examine verified repository metadata, inspect licensing obligations, compare technical capabilities, and
            compose real software architectures in the Remix Lab.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveNav('search')}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309] transition-colors whitespace-nowrap"
          >
            Search Library &amp; GitHub
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('categories')}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309] transition-colors whitespace-nowrap"
          >
            Explore 45 Categories
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('remix')}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110] hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            Open Remix Lab
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Featured Repositories with Explicit Rationale */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-editorial text-2xl font-semibold">Featured Repositories</h2>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-1">
              Selection rationale: high-clarity open-source systems across distinct categories with strong architectural composability.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('library')}
            className="text-xs font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline whitespace-nowrap shrink-0"
          >
            Browse full repository library →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {featured.map((repo) => (
            <RepoCard key={repo.fullName} repo={repo} />
          ))}
        </div>
      </section>

      {/* Discovery Lens Feed with Grid / Table View Toggle */}
      <section className="space-y-4 pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-editorial text-2xl font-semibold">Discovery Lenses</h2>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-1">
              {currentLensMeta?.rationale}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9] dark:bg-[#1C1A18]">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Card grid view"
              className={`px-2.5 py-1 text-xs rounded-md inline-flex items-center gap-1 ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB] font-medium'
                  : 'text-[#57534E] dark:text-[#A8A29E]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Dense table view"
              className={`px-2.5 py-1 text-xs rounded-md inline-flex items-center gap-1 ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB] font-medium'
                  : 'text-[#57534E] dark:text-[#A8A29E]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Table
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9] dark:bg-[#1C1A18]">
          {DISCOVERY_LENSES.map((lens) => (
            <button
              key={lens.id}
              type="button"
              onClick={() => setFeedLens(lens.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                feedLens === lens.id
                  ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]'
                  : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
              }`}
            >
              {lens.label}
            </button>
          ))}
        </div>

        {feedLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] animate-pulse"
              />
            ))}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {feedRepos.map((repo) => (
              <RepoCard key={repo.fullName} repo={repo} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#161412] text-[#57534E] dark:text-[#A8A29E]">
                  <th className="px-4 py-2.5 font-semibold">Repository</th>
                  <th className="px-4 py-2.5 font-semibold">Category</th>
                  <th className="px-4 py-2.5 font-semibold">Language</th>
                  <th className="px-4 py-2.5 font-semibold">Stars</th>
                  <th className="px-4 py-2.5 font-semibold">Licence</th>
                  <th className="px-4 py-2.5 font-semibold">Updated</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                {feedRepos.map((repo) => {
                  const lic = classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus);
                  return (
                    <tr key={repo.fullName} className="hover:bg-[#FAF8F4] dark:hover:bg-[#161412]">
                      <td className="px-4 py-3 max-w-xs">
                        <button
                          type="button"
                          onClick={() => openRepository(repo.fullName)}
                          className="font-mono font-semibold text-[#1C1917] dark:text-[#F5F2EB] hover:text-[#B45309] dark:hover:text-[#F59E0B] text-left"
                        >
                          {repo.fullName}
                        </button>
                        <p className="text-[#57534E] dark:text-[#A8A29E] truncate mt-0.5">
                          {repo.editorialSummary || repo.description}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{repo.primaryCategory}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{repo.primaryLanguage ?? '—'}</td>
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                        {formatCompactNumber(repo.stars)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {repo.spdxId || lic.category}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                        {repo.lastUpdatedAt ? formatShortDate(repo.lastUpdatedAt) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openRepository(repo.fullName)}
                          className="text-[#B45309] dark:text-[#F59E0B] hover:underline font-medium"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => addToRemixLab(repo.fullName)}
                          className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                        >
                          + Remix
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Compact Random Discovery Utility */}
      <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
          <div>
            <h2 className="font-editorial text-lg font-semibold">Random Discovery</h2>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Draw an unvisited repository from the catalog without popularity bias.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={rouletteCategory}
              onChange={(e) => setRouletteCategory(e.target.value)}
              aria-label="Filter random discovery by category"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
            >
              <option value="">All 45 Categories</option>
              {ALL_45_CATEGORIES.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-[#57534E] dark:text-[#A8A29E] cursor-pointer">
              <input
                type="checkbox"
                checked={excludeViewed}
                onChange={(e) => setExcludeViewed(e.target.checked)}
                className="accent-[#B45309]"
              />
              Exclude viewed ({rouletteExclusions.length})
            </label>

            {rouletteExclusions.length > 0 && (
              <button
                type="button"
                onClick={clearRouletteExclusions}
                className="text-xs text-[#57534E] dark:text-[#A8A29E] hover:underline"
              >
                Reset
              </button>
            )}

            <button
              type="button"
              onClick={spinRoulette}
              disabled={rouletteSpinning}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {rouletteSpinning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Shuffle className="w-3.5 h-3.5" />}
              Reveal Another
            </button>
          </div>
        </div>

        {rouletteError && <p className="text-xs text-[#B45309] dark:text-[#F59E0B]">{rouletteError}</p>}

        {rouletteRepo && (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
                <span className="font-medium text-[#B45309] dark:text-[#F59E0B]">{rouletteRepo.primaryCategory}</span>
                <span>·</span>
                <span className="font-mono">{rouletteRepo.primaryLanguage ?? 'Unknown'}</span>
                <span>·</span>
                <span className="font-mono tabular-nums">{formatCompactNumber(rouletteRepo.stars)} stars</span>
                <span>·</span>
                <span>
                  {classifyLicenseCategory(rouletteRepo.spdxId, rouletteRepo.licenseName, rouletteRepo.licenseStatus).category}
                </span>
              </div>
              <button
                type="button"
                onClick={() => openRepository(rouletteRepo.fullName)}
                className="font-editorial text-xl font-semibold hover:text-[#B45309] dark:hover:text-[#F59E0B] transition-colors text-left"
              >
                {rouletteRepo.fullName}
              </button>
              <p className="text-sm text-[#1C1917]/90 dark:text-[#F5F2EB]/90">
                {rouletteRepo.editorialSummary}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openRepository(rouletteRepo.fullName)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110]"
              >
                Inspect Repo
              </button>
              <button
                type="button"
                onClick={() => addToRemixLab(rouletteRepo.fullName)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] hover:bg-[#F2EFE9] dark:hover:bg-[#24211E]"
              >
                + Remix Lab
              </button>
              <button
                type="button"
                onClick={() => setSaveModalRepo(rouletteRepo.fullName)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] hover:bg-[#F2EFE9] dark:hover:bg-[#24211E]"
              >
                Save
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

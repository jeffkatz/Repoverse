import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Globe, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { ALL_45_CATEGORIES } from '../data/categories.ts';
import { NATURAL_LANGUAGE_SEARCH_EXAMPLES } from '../data/recipes.ts';
import { DEFAULT_SEARCH_FILTERS, useWorkspace } from '../contexts/WorkspaceContext.tsx';
import type { RepositoryRecord } from '../types/repoverse.ts';
import { RepoCard } from './RepoCard.tsx';
import { formatCompactNumber, sanitizeExternalUrl } from '../utils/exportUtils.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';

const PAGE_SIZE = 24;

export function SearchView() {
  const {
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    capabilityFilter,
    setCapabilityFilter,
    searchFilters,
    setSearchFilters,
    resetSearchState,
    openRepository,
    refreshCatalog,
    collections,
    updateCollectionDetails,
    notify,
  } = useWorkspace();

  const [localInput, setLocalInput] = useState(searchQuery);
  const [results, setResults] = useState<RepositoryRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [cachedReadmeCount, setCachedReadmeCount] = useState(0);
  const [parsedRules, setParsedRules] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  // Live GitHub Search state
  const [ghItems, setGhItems] = useState<any[]>([]);
  const [ghLoading, setGhLoading] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [importingRepo, setImportingRepo] = useState<string | null>(null);

  useEffect(() => {
    setLocalInput(searchQuery);
  }, [searchQuery]);

  // 300ms debounce when typing in library search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localInput !== searchQuery) {
        setSearchQuery(localInput);
        setSearchFilters((prev) => ({ ...prev, page: 1 }));
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [localInput, searchQuery, setSearchQuery, setSearchFilters]);

  const updateFilter = <K extends keyof typeof searchFilters>(key: K, value: (typeof searchFilters)[K]) => {
    setSearchFilters((prev) => ({ ...prev, [key]: value, page: key === 'page' ? (value as number) : 1 }));
  };

  useEffect(() => {
    if (searchFilters.mode !== 'library') return;
    let active = true;
    setLoading(true);

    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      page: String(searchFilters.page),
      sort: searchFilters.sort,
      nl: String(searchFilters.nlEnabled),
    });

    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (categoryFilter) params.set('category', categoryFilter);
    if (capabilityFilter) params.set('capability', capabilityFilter);
    if (searchFilters.language) params.set('language', searchFilters.language);
    if (searchFilters.license) params.set('license', searchFilters.license);
    if (searchFilters.maturity) params.set('maturity', searchFilters.maturity);
    if (searchFilters.selfHostable) params.set('selfHostable', searchFilters.selfHostable);
    if (searchFilters.commercialFriendly) params.set('commercialFriendly', searchFilters.commercialFriendly);
    if (searchFilters.archived) params.set('archived', searchFilters.archived);
    if (searchFilters.minStars) params.set('minStars', searchFilters.minStars);

    fetch(`/api/repositories?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        setResults(d.items ?? []);
        setTotal(d.total ?? 0);
        setCachedReadmeCount(d.cachedReadmeCount ?? 0);
        setParsedRules(d.parsedFilters?.appliedRules ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    searchFilters,
    searchQuery,
    categoryFilter,
    capabilityFilter,
  ]);

  const runLiveGitHubSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = localInput.trim();
    if (q !== searchQuery) setSearchQuery(q);
    if (!q) return;
    setGhLoading(true);
    setGhError(null);
    try {
      const res = await fetch(`/api/github/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'GitHub search failed.');
      setGhItems(data.items ?? []);
    } catch (err: any) {
      setGhError(err?.message || 'GitHub search failed.');
    } finally {
      setGhLoading(false);
    }
  };

  useEffect(() => {
    if (searchFilters.mode === 'github' && localInput.trim() && ghItems.length === 0) {
      runLiveGitHubSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchFilters.mode]);

  const handleImportGitHubRepo = async (fullName: string) => {
    setImportingRepo(fullName);
    try {
      const res = await fetch('/api/github/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, forceRefresh: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      await refreshCatalog();
      notify(`Imported ${fullName} into RepoVerse library.`, 'success');
      openRepository(data.repository.fullName);
    } catch (err: any) {
      notify(err?.message || 'Could not import repository.', 'warning');
    } finally {
      setImportingRepo(null);
    }
  };

  const activeFilters: Array<{ label: string; clear: () => void }> = [];
  if (categoryFilter) activeFilters.push({ label: `Category: ${categoryFilter}`, clear: () => setCategoryFilter('') });
  if (capabilityFilter) activeFilters.push({ label: `Capability: ${capabilityFilter}`, clear: () => setCapabilityFilter('') });
  if (searchFilters.language) activeFilters.push({ label: `Language: ${searchFilters.language}`, clear: () => updateFilter('language', '') });
  if (searchFilters.license) activeFilters.push({ label: `Licence: ${searchFilters.license}`, clear: () => updateFilter('license', '') });
  if (searchFilters.maturity) activeFilters.push({ label: `Maturity: ${searchFilters.maturity}`, clear: () => updateFilter('maturity', '') });
  if (searchFilters.selfHostable) activeFilters.push({ label: `Self-hostable: ${searchFilters.selfHostable}`, clear: () => updateFilter('selfHostable', '') });
  if (searchFilters.commercialFriendly) activeFilters.push({ label: `Commercial OK: ${searchFilters.commercialFriendly}`, clear: () => updateFilter('commercialFriendly', '') });
  if (searchFilters.archived === '') activeFilters.push({ label: 'Including archived', clear: () => updateFilter('archived', 'false') });
  if (searchFilters.archived === 'true') activeFilters.push({ label: 'Archived only', clear: () => updateFilter('archived', 'false') });
  if (searchFilters.minStars) activeFilters.push({ label: `Min stars: ${searchFilters.minStars}`, clear: () => updateFilter('minStars', '') });

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startItem = total === 0 ? 0 : (searchFilters.page - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(total, searchFilters.page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <h1 className="font-editorial text-3xl font-semibold">Repository Search</h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
            Query indexed repository metadata, cached READMEs, or search the live GitHub REST API directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9] dark:bg-[#1C1A18] max-w-full">
          <button
            type="button"
            onClick={() => updateFilter('mode', 'library')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              searchFilters.mode === 'library'
                ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]'
                : 'text-[#57534E] dark:text-[#A8A29E]'
            }`}
          >
            Indexed Library ({total})
          </button>
          <button
            type="button"
            onClick={() => updateFilter('mode', 'github')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              searchFilters.mode === 'github'
                ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]'
                : 'text-[#57534E] dark:text-[#A8A29E]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Live GitHub API
          </button>
        </div>
      </div>

      {/* Main Search Input */}
      <form
        onSubmit={
          searchFilters.mode === 'github'
            ? runLiveGitHubSearch
            : (e) => {
                e.preventDefault();
                setSearchQuery(localInput);
                setSearchFilters((prev) => ({ ...prev, page: 1 }));
              }
        }
        className="flex flex-wrap gap-3"
      >
        <div className="relative flex-1 w-full sm:w-auto sm:min-w-[240px]">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={localInput}
            onChange={(e) => setLocalInput(e.target.value)}
            placeholder="Search repositories, capabilities, languages, or cached README terms..."
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] focus:outline-none focus:border-[#B45309]"
          />
        </div>
        {searchFilters.mode === 'github' && (
          <button
            type="submit"
            disabled={ghLoading}
            className="w-full sm:w-auto px-5 py-2.5 text-xs font-medium rounded-xl bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110]"
          >
            {ghLoading ? 'Querying GitHub...' : 'Query GitHub API'}
          </button>
        )}
        {searchFilters.mode === 'library' && collections.length > 0 && (localInput.trim() || categoryFilter) && (
          <button
            type="button"
            onClick={async () => {
              const target = collections[0];
              const entry = {
                id: `${Date.now()}`,
                label: localInput.trim() || `Category: ${categoryFilter}`,
                query: localInput.trim(),
                filters: searchFilters,
                createdAt: new Date().toISOString(),
              };
              const next = [entry, ...(target.savedSearches ?? [])].slice(0, 20);
              const updated = await updateCollectionDetails(target.id, { savedSearches: next });
              if (updated) notify(`Saved search to "${target.name}".`, 'success');
            }}
            className="w-full sm:w-auto px-4 py-2.5 text-xs font-medium rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309] whitespace-nowrap"
          >
            Save Search to Workspace
          </button>
        )}
      </form>

      {/* Query Scope Note */}
      {searchFilters.mode === 'library' && searchQuery.trim() && (
        <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">
          Matching across repository titles, summaries, topics, capabilities
          {cachedReadmeCount > 0 ? `, and ${cachedReadmeCount} cached README documents.` : '.'}
        </p>
      )}

      {/* Natural Language Examples */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
          Sample natural-language queries:
        </p>
        <div className="flex flex-wrap gap-2">
          {NATURAL_LANGUAGE_SEARCH_EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setSearchFilters((prev) => ({ ...prev, mode: 'library', page: 1 }));
                setLocalInput(example);
                setSearchQuery(example);
              }}
              className="px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309] text-left transition-colors"
            >
              {example}
            </button>
          ))}
        </div>
      </div>

      {searchFilters.mode === 'library' && (
        <>
          {/* Technical Filter Matrix */}
          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Technical Filters
              </span>
              <label className="inline-flex items-center gap-2 text-xs text-[#57534E] dark:text-[#A8A29E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={searchFilters.nlEnabled}
                  onChange={(e) => updateFilter('nlEnabled', e.target.checked)}
                  className="accent-[#B45309]"
                />
                Parse natural-language constraints
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  updateFilter('page', 1);
                }}
                aria-label="Filter by category"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="">All Categories</option>
                {ALL_45_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={searchFilters.language}
                onChange={(e) => updateFilter('language', e.target.value)}
                aria-label="Filter by programming language"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="">Any Language</option>
                {['TypeScript', 'JavaScript', 'Python', 'Rust', 'Go', 'C++', 'C', 'Zig', 'Clojure', 'Ruby', 'Java', 'Elixir', 'Haskell'].map(
                  (l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  )
                )}
              </select>

              <select
                value={searchFilters.license}
                onChange={(e) => updateFilter('license', e.target.value)}
                aria-label="Filter by SPDX licence"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="">Any Licence</option>
                <option value="MIT">MIT</option>
                <option value="Apache-2.0">Apache-2.0</option>
                <option value="BSD">BSD</option>
                <option value="MPL-2.0">MPL-2.0</option>
                <option value="GPL">GPL</option>
                <option value="AGPL">AGPL</option>
                <option value="BSL">BSL / Custom</option>
              </select>

              <select
                value={searchFilters.maturity}
                onChange={(e) => updateFilter('maturity', e.target.value)}
                aria-label="Filter by maturity"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="">Any Maturity</option>
                <option value="mature">Mature</option>
                <option value="established">Established</option>
                <option value="emerging">Emerging</option>
                <option value="experimental">Experimental</option>
              </select>

              <select
                value={searchFilters.selfHostable}
                onChange={(e) => updateFilter('selfHostable', e.target.value)}
                aria-label="Filter by self-hosting capability"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="">Self-Hosting: Any</option>
                <option value="true">Self-Hostable Only</option>
              </select>

              <select
                value={searchFilters.commercialFriendly}
                onChange={(e) => updateFilter('commercialFriendly', e.target.value)}
                aria-label="Filter by commercial suitability"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="">Licence Suitability: Any</option>
                <option value="true">Permissive / Weak Copyleft Only</option>
                <option value="false">Copyleft / Custom / Review Required</option>
              </select>

              <select
                value={searchFilters.archived}
                onChange={(e) => updateFilter('archived', e.target.value)}
                aria-label="Filter by archive status"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="false">Active Repositories</option>
                <option value="">Include Archived</option>
                <option value="true">Archived Only</option>
              </select>

              <select
                value={searchFilters.minStars}
                onChange={(e) => updateFilter('minStars', e.target.value)}
                aria-label="Minimum stars"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="">Stars: Any</option>
                <option value="1000">1,000+ stars</option>
                <option value="10000">10,000+ stars</option>
                <option value="50000">50,000+ stars</option>
              </select>

              <select
                value={searchFilters.sort}
                onChange={(e) => updateFilter('sort', e.target.value)}
                aria-label="Sort results"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="relevance">Sort: Relevance</option>
                <option value="stars">Sort: Stars</option>
                <option value="updated">Sort: Recent Activity</option>
                <option value="added">Sort: Recently Added</option>
                <option value="alpha">Sort: Alphabetical</option>
              </select>
            </div>

            {/* Active Filters + Parsed NL Rules */}
            {(activeFilters.length > 0 || parsedRules.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
                <span className="text-xs text-[#78716C]">Active filters:</span>
                {parsedRules.map((rule) => (
                  <button
                    key={rule}
                    type="button"
                    onClick={() => updateFilter('nlEnabled', false)}
                    title="Click to disable natural-language filter parsing"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-[#F2EFE9] dark:bg-[#24211E] text-[#B45309] dark:text-[#F59E0B]"
                  >
                    <span>NL · {rule}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
                {activeFilters.map((f) => (
                  <button
                    key={f.label}
                    type="button"
                    onClick={f.clear}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309]"
                  >
                    <span>{f.label}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setLocalInput('');
                    resetSearchState();
                    setSearchFilters(DEFAULT_SEARCH_FILTERS);
                  }}
                  className="text-xs text-[#57534E] hover:underline ml-1"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-52 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] animate-pulse"
                />
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-10 text-center space-y-3">
              <p className="font-editorial text-lg font-medium">No indexed repositories matched those filters.</p>
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                Adjust active filters or query the live GitHub REST API directly.
              </p>
              <button
                type="button"
                onClick={() => updateFilter('mode', 'github')}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#B45309] text-white"
              >
                Search Live on GitHub
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between text-xs text-[#57534E] dark:text-[#A8A29E]">
                <span className="font-mono tabular-nums">
                  Showing {startItem}–{endItem} of {total} repositories
                </span>
                <span className="font-mono tabular-nums">
                  Page {searchFilters.page} of {totalPages}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {results.map((repo) => (
                  <RepoCard key={repo.fullName} repo={repo} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
                  <button
                    type="button"
                    disabled={searchFilters.page <= 1}
                    onClick={() => updateFilter('page', searchFilters.page - 1)}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] disabled:opacity-40 inline-flex items-center gap-1.5"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Previous
                  </button>
                  <span className="text-xs font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                    Page {searchFilters.page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={searchFilters.page >= totalPages}
                    onClick={() => updateFilter('page', searchFilters.page + 1)}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] disabled:opacity-40 inline-flex items-center gap-1.5"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Live GitHub Search Panel */}
      {searchFilters.mode === 'github' && (
        <div className="space-y-4">
          {ghError && (
            <div className="p-4 rounded-xl border border-[#B45309]/40 bg-white dark:bg-[#1C1A18] text-xs text-[#B45309] dark:text-[#F59E0B]">
              {ghError}
            </div>
          )}
          {ghItems.length === 0 && !ghLoading && !ghError && (
            <div className="p-8 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-center text-sm text-[#57534E]">
              Enter any technical topic or repository name above and click Query GitHub API to discover and import live repositories.
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ghItems.map((item) => {
              const safeUrl = sanitizeExternalUrl(item.repoUrl);
              const lic = classifyLicenseCategory(item.spdxId, item.licenseName, item.licenseStatus);
              return (
                <div
                  key={item.githubId}
                  className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-editorial text-lg font-semibold">{item.fullName}</h3>
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-[#57534E] dark:text-[#A8A29E] font-mono tabular-nums">
                      {item.primaryLanguage ?? 'Unknown'} · {formatCompactNumber(item.stars)} stars ·{' '}
                      {item.spdxId || lic.category} ({lic.category})
                    </p>
                    <p className="text-sm text-[#1C1917]/90 dark:text-[#F5F2EB]/90 line-clamp-2">{item.description}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleImportGitHubRepo(item.fullName)}
                    disabled={importingRepo === item.fullName}
                    className="self-start px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {importingRepo === item.fullName ? 'Importing...' : 'Import & Inspect in RepoVerse'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

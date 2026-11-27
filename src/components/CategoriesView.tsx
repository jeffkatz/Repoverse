import React, { useEffect, useMemo, useState } from 'react';
import { List, Network, Search, Sparkles } from 'lucide-react';
import { ALL_45_CATEGORIES } from '../data/categories.ts';
import { CAPABILITY_PRESETS } from '../data/recipes.ts';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import type { RelationshipDimension, RelationshipProvenance, RepositoryRecord } from '../types/repoverse.ts';
import { RepoCard } from './RepoCard.tsx';
import { formatCompactNumber } from '../utils/exportUtils.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';

interface CategoryStat {
  id: string;
  name: string;
  cluster: string;
  summary: string;
  count: number;
}

interface RelationshipMatch {
  repo: RepositoryRecord;
  dimensions: Exclude<RelationshipDimension, 'all'>[];
  reasons: string[];
  score: number;
  provenance?: RelationshipProvenance;
}

const CLUSTER_COLORS: Record<string, string> = {
  'Intelligence & Data': '#B45309',
  'Creation & Media': '#0F766E',
  'Engineering & Systems': '#1D4ED8',
  'Business & Productivity': '#7C2D12',
  'Frontier & Domain': '#15803D',
};

const DIMENSION_LABELS: Record<RelationshipDimension, string> = {
  all: 'All dimensions',
  shared_language: 'Shared language',
  similar_functionality: 'Similar functionality',
  shared_dependencies: 'Shared dependencies',
  related_categories: 'Related categories',
  similar_architecture: 'Similar architecture',
  complementary_capabilities: 'Complementary capabilities',
  existing_integrations: 'Existing integrations',
};

export function CategoriesView() {
  const {
    catalogRepos,
    openRepository,
    setCategoryFilter,
    setCapabilityFilter,
    setActiveNav,
    addToRemixLab,
  } = useWorkspace();

  const [tab, setTab] = useState<'categories' | 'capabilities' | 'relationships'>('categories');
  const [categories, setCategories] = useState<CategoryStat[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedCapability, setSelectedCapability] = useState<string>('');
  const [filteredRepos, setFilteredRepos] = useState<RepositoryRecord[]>([]);

  // Custom problem/capability search inside Capability Explorer
  const [capabilityNeed, setCapabilityNeed] = useState('');

  // Relationship Explorer state (7 dimensions + List/Graph view + Provenance + Zoom)
  const [focalRepoName, setFocalRepoName] = useState<string>('ollama/ollama');
  const [dimension, setDimension] = useState<RelationshipDimension>('all');
  const [provenanceFilter, setProvenanceFilter] = useState<'all' | RelationshipProvenance>('all');
  const [relSearch, setRelSearch] = useState('');
  const [graphZoom, setGraphZoom] = useState(1);
  const [relViewMode, setRelViewMode] = useState<'list' | 'graph'>('list');
  const [relLoading, setRelLoading] = useState(false);
  const [focalRepo, setFocalRepo] = useState<RepositoryRecord | null>(null);
  const [relationships, setRelationships] = useState<RelationshipMatch[]>([]);
  const [hoveredRelRepo, setHoveredRelRepo] = useState<RelationshipMatch | null>(null);

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((d) => setCategories(d.categories ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedCategory && !selectedCapability) {
      setFilteredRepos([]);
      return;
    }
    const params = new URLSearchParams({ limit: '50' });
    if (selectedCategory) params.set('category', selectedCategory);
    if (selectedCapability) params.set('capability', selectedCapability);
    fetch(`/api/repositories?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setFilteredRepos(d.items ?? []))
      .catch(() => {});
  }, [selectedCategory, selectedCapability]);

  useEffect(() => {
    if (tab !== 'relationships' || !focalRepoName) return;
    const [owner, name] = focalRepoName.split('/');
    if (!owner || !name) return;

    let active = true;
    setRelLoading(true);
    fetch(
      `/api/repositories/relationships/${encodeURIComponent(owner)}/${encodeURIComponent(name)}?dimension=${encodeURIComponent(dimension)}`
    )
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        setFocalRepo(d.repository ?? null);
        setRelationships(d.relationships ?? []);
        setHoveredRelRepo(null);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setRelLoading(false);
      });

    return () => {
      active = false;
    };
  }, [tab, focalRepoName, dimension]);

  const clusters = useMemo(() => {
    const groups = new Map<string, CategoryStat[]>();
    const source = categories.length ? categories : ALL_45_CATEGORIES.map((c) => ({ ...c, count: 0 }));
    for (const c of source) {
      const list = groups.get(c.cluster) ?? [];
      list.push(c);
      groups.set(c.cluster, list);
    }
    return Array.from(groups.entries());
  }, [categories]);

  // Free-text capability matching with explicit supporting evidence
  const customCapabilityMatches = useMemo(() => {
    const q = capabilityNeed.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter((t) => t.length > 2);
    if (tokens.length === 0) return [];

    return catalogRepos
      .map((repo) => {
        const evidence: string[] = [];
        let score = 0;

        const capHits = repo.capabilities.filter((c) =>
          tokens.some((t) => c.toLowerCase().includes(t))
        );
        if (capHits.length > 0) {
          score += capHits.length * 4;
          evidence.push(`Matched capabilities: ${capHits.join(', ')}`);
        }

        const catHits = repo.categories.filter((c) =>
          tokens.some((t) => c.toLowerCase().includes(t))
        );
        if (catHits.length > 0) {
          score += catHits.length * 3;
          evidence.push(`Categories: ${catHits.join(', ')}`);
        }

        const stackHits = repo.repoDna.techStack.filter((s) =>
          tokens.some((t) => s.toLowerCase().includes(t))
        );
        if (stackHits.length > 0) {
          score += stackHits.length * 3;
          evidence.push(`Stack: ${stackHits.join(', ')}`);
        }

        const hay = `${repo.editorialSummary} ${repo.description} ${repo.whyInteresting}`.toLowerCase();
        const textHits = tokens.filter((t) => hay.includes(t));
        if (textHits.length > 0) {
          score += textHits.length * 2;
          evidence.push(`Summary terms: ${textHits.join(', ')}`);
        }

        return { repo, evidence, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || b.repo.stars - a.repo.stars)
      .slice(0, 12);
  }, [capabilityNeed, catalogRepos]);

  const visibleRelationships = useMemo(() => {
    const q = relSearch.trim().toLowerCase();
    return relationships.filter((rel) => {
      const prov = rel.provenance ?? 'inferred';
      if (provenanceFilter !== 'all' && prov !== provenanceFilter) return false;
      if (q) {
        const hay = `${rel.repo.fullName} ${rel.repo.primaryCategory} ${rel.reasons.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [relationships, provenanceFilter, relSearch]);

  // Relationship graph coordinates centered around focalRepo
  const relationshipGraphNodes = useMemo(() => {
    const cx = 420;
    const cy = 240;
    const count = visibleRelationships.length;
    const catToCluster = new Map(ALL_45_CATEGORIES.map((c) => [c.name, c.cluster]));

    return visibleRelationships.map((rel, idx) => {
      const angle = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
      const radius = (155 + (idx % 2) * 42) * graphZoom;
      const cluster = catToCluster.get(rel.repo.primaryCategory) ?? 'Engineering & Systems';
      return {
        rel,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
        color: CLUSTER_COLORS[cluster] || '#57534E',
      };
    });
  }, [visibleRelationships, graphZoom]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <h1 className="font-editorial text-3xl font-semibold">Categories, Capabilities &amp; Relationships</h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
            Browse 45 technical domains, match repositories to concrete product capabilities, or trace 7-dimensional repository relationships.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9] dark:bg-[#1C1A18] max-w-full">
          <button
            type="button"
            onClick={() => setTab('categories')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'categories'
                ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]'
                : 'text-[#57534E] dark:text-[#A8A29E]'
            }`}
          >
            45 Categories
          </button>
          <button
            type="button"
            onClick={() => setTab('capabilities')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'capabilities'
                ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]'
                : 'text-[#57534E] dark:text-[#A8A29E]'
            }`}
          >
            Capability Explorer
          </button>
          <button
            type="button"
            onClick={() => setTab('relationships')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'relationships'
                ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]'
                : 'text-[#57534E] dark:text-[#A8A29E]'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            Relationship Explorer
          </button>
        </div>
      </div>

      {/* Tab 1: 45 Categories */}
      {tab === 'categories' && (
        <div className="space-y-8">
          {clusters.map(([clusterName, items]) => (
            <section key={clusterName} className="space-y-3">
              <h2 className="font-editorial text-xl font-semibold">{clusterName}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {items.map((cat) => {
                  const active = selectedCategory === cat.name;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCapability('');
                        setSelectedCategory(active ? '' : cat.name);
                      }}
                      className={`text-left p-4 rounded-xl border transition-colors ${
                        active
                          ? 'border-[#B45309] dark:border-[#F59E0B] bg-white dark:bg-[#1C1A18]'
                          : 'border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309]/50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-sm">{cat.name}</span>
                        <span className="font-mono text-xs tabular-nums text-[#78716C] dark:text-[#A8A29E]">
                          {cat.count}
                        </span>
                      </div>
                      <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-1 line-clamp-2">
                        {cat.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Tab 2: Capability Explorer (Presets + Custom Free-Text Problem Matching) */}
      {tab === 'capabilities' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-3">
            <label htmlFor="capability-need-input" className="block text-xs font-semibold">
              Describe what you need to build or accomplish
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="capability-need-input"
                type="search"
                value={capabilityNeed}
                onChange={(e) => {
                  setCapabilityNeed(e.target.value);
                  if (e.target.value.trim()) {
                    setSelectedCategory('');
                    setSelectedCapability('');
                  }
                }}
                placeholder="e.g., I need a visual workflow editor, or embedded SQL engine for parquet analytics..."
                className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              />
            </div>
          </div>

          {capabilityNeed.trim() ? (
            <div className="space-y-4">
              <h2 className="font-editorial text-xl font-semibold">
                Matched Repositories &amp; Evidence ({customCapabilityMatches.length})
              </h2>
              {customCapabilityMatches.length === 0 ? (
                <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
                  No indexed repositories matched those terms. Try broader technical keywords or presets below.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {customCapabilityMatches.map(({ repo, evidence }) => {
                    const lic = classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus);
                    return (
                      <div
                        key={repo.fullName}
                        className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <button
                              type="button"
                              onClick={() => openRepository(repo.fullName)}
                              className="font-mono text-sm font-semibold hover:text-[#B45309] dark:hover:text-[#F59E0B] text-left"
                            >
                              {repo.fullName}
                            </button>
                            <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-0.5">
                              {repo.primaryCategory} · {repo.primaryLanguage ?? 'Unknown'} · {lic.category}
                            </p>
                          </div>
                          <span className="font-mono text-xs tabular-nums text-[#78716C]">
                            {formatCompactNumber(repo.stars)} stars
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-[#1C1917]/90 dark:text-[#F5F2EB]/90">
                          {repo.editorialSummary}
                        </p>
                        <div className="text-[11px] text-[#57534E] dark:text-[#A8A29E] pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26] space-y-0.5">
                          {evidence.map((ev, i) => (
                            <p key={i}>· {ev}</p>
                          ))}
                        </div>
                        <div className="flex gap-3 pt-1 text-xs">
                          <button
                            type="button"
                            onClick={() => openRepository(repo.fullName)}
                            className="font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline"
                          >
                            Inspect Repo →
                          </button>
                          <button
                            type="button"
                            onClick={() => addToRemixLab(repo.fullName)}
                            className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                          >
                            + Remix Lab
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {CAPABILITY_PRESETS.map((cap) => {
                const active = selectedCapability === cap.capability;
                return (
                  <button
                    key={cap.capability}
                    type="button"
                    onClick={() => {
                      setSelectedCategory('');
                      setSelectedCapability(active ? '' : cap.capability);
                    }}
                    className={`text-left p-5 rounded-xl border transition-colors ${
                      active
                        ? 'border-[#B45309] dark:border-[#F59E0B] bg-white dark:bg-[#1C1A18]'
                        : 'border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309]/50'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B] mb-2" />
                    <h3 className="font-semibold text-sm">{cap.label}</h3>
                    <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-1.5 leading-relaxed">{cap.hint}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Filtered Results Drawer/Section for Category or Preset Capability */}
      {(selectedCategory || selectedCapability) && tab !== 'relationships' && !capabilityNeed.trim() && (
        <section className="space-y-4 pt-6 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-editorial text-xl font-semibold">
              {selectedCategory ? `Category: ${selectedCategory}` : `Capability: ${selectedCapability}`}
              <span className="ml-2 font-mono text-sm text-[#78716C] tabular-nums">
                ({filteredRepos.length})
              </span>
            </h2>
            <button
              type="button"
              onClick={() => {
                setCategoryFilter(selectedCategory);
                setCapabilityFilter(selectedCapability);
                setActiveNav('search');
              }}
              className="text-xs font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline"
            >
              Refine in Search →
            </button>
          </div>
          {filteredRepos.length === 0 ? (
            <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
              No repositories indexed under this filter yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredRepos.map((r) => (
                <RepoCard key={r.fullName} repo={r} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: 7-Dimension Relationship Explorer */}
      {tab === 'relationships' && (
        <section className="space-y-5">
          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="focal-repo-select" className="text-xs font-semibold text-[#57534E] dark:text-[#A8A29E]">
                  Focal Repo:
                </label>
                <select
                  id="focal-repo-select"
                  value={focalRepoName}
                  onChange={(e) => setFocalRepoName(e.target.value)}
                  className="w-full sm:w-auto px-3 py-1.5 text-xs font-mono rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                >
                  {catalogRepos.map((r) => (
                    <option key={r.fullName} value={r.fullName}>
                      {r.fullName} ({r.primaryCategory})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="rel-dim-select" className="text-xs font-semibold text-[#57534E] dark:text-[#A8A29E]">
                  Dimension:
                </label>
                <select
                  id="rel-dim-select"
                  value={dimension}
                  onChange={(e) => setDimension(e.target.value as RelationshipDimension)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                >
                  {(Object.keys(DIMENSION_LABELS) as RelationshipDimension[]).map((dim) => (
                    <option key={dim} value={dim}>
                      {DIMENSION_LABELS[dim]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="rel-prov-select" className="text-xs font-semibold text-[#57534E] dark:text-[#A8A29E]">
                  Provenance:
                </label>
                <select
                  id="rel-prov-select"
                  value={provenanceFilter}
                  onChange={(e) => setProvenanceFilter(e.target.value as 'all' | RelationshipProvenance)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                >
                  <option value="all">Observed &amp; Inferred</option>
                  <option value="observed">Observed only</option>
                  <option value="inferred">Inferred only</option>
                </select>
              </div>

              <input
                type="search"
                value={relSearch}
                onChange={(e) => setRelSearch(e.target.value)}
                placeholder="Filter connected repos..."
                aria-label="Filter connected repositories"
                className="w-full sm:w-44 px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9] dark:bg-[#121110]">
              <button
                type="button"
                onClick={() => setRelViewMode('list')}
                className={`px-2.5 py-1 text-xs rounded-md inline-flex items-center gap-1 ${
                  relViewMode === 'list'
                    ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB] font-medium'
                    : 'text-[#57534E] dark:text-[#A8A29E]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                List View
              </button>
              <button
                type="button"
                onClick={() => setRelViewMode('graph')}
                className={`px-2.5 py-1 text-xs rounded-md inline-flex items-center gap-1 ${
                  relViewMode === 'graph'
                    ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB] font-medium'
                    : 'text-[#57534E] dark:text-[#A8A29E]'
                }`}
              >
                <Network className="w-3.5 h-3.5" />
                Graph View
              </button>
            </div>
          </div>

          {focalRepo && (
            <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#1C1A18] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-mono font-semibold text-sm">{focalRepo.fullName}</span>
                <span className="ml-2 text-[#57534E] dark:text-[#A8A29E]">
                  {focalRepo.primaryCategory} · {focalRepo.primaryLanguage ?? 'Unknown'}
                </span>
                <p className="text-[#57534E] dark:text-[#A8A29E] mt-1">{focalRepo.editorialSummary}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openRepository(focalRepo.fullName)}
                  className="px-3 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#121110] font-medium"
                >
                  Inspect Repo
                </button>
                <button
                  type="button"
                  onClick={() => addToRemixLab(focalRepo.fullName)}
                  className="px-3 py-1.5 rounded-lg bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110] font-medium"
                >
                  + Remix Lab
                </button>
              </div>
            </div>
          )}

          {relLoading ? (
            <p className="text-xs text-[#57534E]">Computing multi-dimensional relationships...</p>
          ) : visibleRelationships.length === 0 ? (
            <div className="p-8 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-center text-sm text-[#57534E]">
              No repositories matched the selected filters for {focalRepoName}. Switch provenance or clear filters.
            </div>
          ) : relViewMode === 'list' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleRelationships.map((match) => (
                <div
                  key={match.repo.fullName}
                  className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openRepository(match.repo.fullName)}
                        className="font-mono text-sm font-semibold hover:text-[#B45309] dark:hover:text-[#F59E0B] text-left"
                      >
                        {match.repo.fullName}
                      </button>
                      <span className="font-mono text-xs tabular-nums text-[#78716C]">
                        {formatCompactNumber(match.repo.stars)} stars · {match.provenance ?? 'inferred'}
                      </span>
                    </div>
                    <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">
                      {match.dimensions.map((d) => DIMENSION_LABELS[d]).join(' · ')}
                    </p>
                    <ul className="text-xs text-[#57534E] dark:text-[#A8A29E] space-y-0.5">
                      {match.reasons.map((r, idx) => (
                        <li key={idx}>· {r}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26] text-xs">
                    <button
                      type="button"
                      onClick={() => openRepository(match.repo.fullName)}
                      className="font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline"
                    >
                      Inspect Repo →
                    </button>
                    <button
                      type="button"
                      onClick={() => setFocalRepoName(match.repo.fullName)}
                      className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                    >
                      Pivot Focus
                    </button>
                    <button
                      type="button"
                      onClick={() => addToRemixLab(match.repo.fullName)}
                      className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                    >
                      + Remix Lab
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] overflow-hidden">
                <div className="px-4 py-2 border-b border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-between text-xs">
                  <span className="text-[#57534E] dark:text-[#A8A29E]">
                    Solid links = observed · Dashed links = inferred
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setGraphZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                      className="px-2 py-0.5 rounded border border-[#E5E0D8] dark:border-[#2E2A26]"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => setGraphZoom(1)}
                      className="px-2 py-0.5 rounded border border-[#E5E0D8] dark:border-[#2E2A26] font-mono"
                    >
                      {Math.round(graphZoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => setGraphZoom((z) => Math.min(1.4, Number((z + 0.15).toFixed(2))))}
                      className="px-2 py-0.5 rounded border border-[#E5E0D8] dark:border-[#2E2A26]"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <svg viewBox="0 0 840 480" className="w-full min-w-[520px] h-[340px] sm:h-[440px] select-none">
                    {relationshipGraphNodes.map((n) => {
                      const active = hoveredRelRepo?.repo.fullName === n.rel.repo.fullName;
                      const isObserved = n.rel.provenance === 'observed';
                      return (
                        <g key={n.rel.repo.fullName}>
                          <line
                            x1={420}
                            y1={240}
                            x2={n.x}
                            y2={n.y}
                            stroke={active ? '#B45309' : '#D6CEBE'}
                            strokeWidth={active ? 2 : 1.2}
                            strokeDasharray={isObserved ? undefined : '4 3'}
                            strokeOpacity={active ? 1 : 0.6}
                          />
                        <g
                          onClick={() => setHoveredRelRepo(n.rel)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={n.x}
                            cy={n.y}
                            r={active ? 9 : 6.5}
                            fill={n.color}
                            stroke="#FFFFFF"
                            strokeWidth={1.5}
                          />
                          <text
                            x={n.x + 10}
                            y={n.y + 3}
                            fontSize="10"
                            className="fill-[#1C1917] dark:fill-[#F5F2EB] font-mono"
                          >
                            {n.rel.repo.name}
                          </text>
                        </g>
                      </g>
                    );
                  })}

                  {/* Focal center node */}
                  <g>
                    <circle cx={420} cy={240} r={12} fill="#B45309" stroke="#FFFFFF" strokeWidth={2} />
                    <text
                      x={420}
                      y={264}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      className="fill-[#1C1917] dark:fill-[#F5F2EB] font-mono"
                    >
                      {focalRepo?.name || focalRepoName}
                    </text>
                  </g>
                </svg>
                </div>
              </div>

              <div className="lg:col-span-4 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-3">
                {hoveredRelRepo ? (
                  <>
                    <div className="space-y-1">
                      <p className="text-xs font-mono text-[#78716C]">{hoveredRelRepo.repo.owner} /</p>
                      <h3 className="font-editorial text-xl font-semibold">{hoveredRelRepo.repo.name}</h3>
                      <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                        {hoveredRelRepo.dimensions.map((d) => DIMENSION_LABELS[d]).join(' · ')}
                      </p>
                    </div>
                    <p className="text-xs leading-relaxed">{hoveredRelRepo.repo.editorialSummary}</p>
                    <ul className="text-xs text-[#57534E] dark:text-[#A8A29E] space-y-1 pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
                      {hoveredRelRepo.reasons.map((r, i) => (
                        <li key={i}>· {r}</li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => openRepository(hoveredRelRepo.repo.fullName)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110]"
                      >
                        Inspect Repo
                      </button>
                      <button
                        type="button"
                        onClick={() => addToRemixLab(hoveredRelRepo.repo.fullName)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26]"
                      >
                        + Remix Lab
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E] py-6 text-center">
                    Click any connected node in the radial graph to inspect shared evidence and actions.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

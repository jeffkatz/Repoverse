import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Filter, LayoutGrid, List, RefreshCw, ShieldAlert } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { RepoCard } from './RepoCard.tsx';
import { formatCompactNumber, formatShortDate, sanitizeExternalUrl } from '../utils/exportUtils.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';
import type { LicenseCategory, RepositoryRecord } from '../types/repoverse.ts';

type LibraryTab = 'directory' | 'health' | 'license';

export function LibraryView() {
  const { catalogRepos, refreshCatalog, openRepository, toggleCompareRepo, compareRepoNames, setSaveModalRepo, notify } =
    useWorkspace();

  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [tab, setTab] = useState<LibraryTab>('directory');
  const [filterText, setFilterText] = useState('');
  const [licenseFilter, setLicenseFilter] = useState<'all' | LicenseCategory>('all');
  const [healthFilter, setHealthFilter] = useState<'all' | 'archived' | 'no_readme' | 'high_issues'>('all');
  const [importSlug, setImportSlug] = useState('');
  const [importing, setImporting] = useState(false);

  const filteredRepos = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return catalogRepos.filter((r) => {
      if (q) {
        const hay = `${r.fullName} ${r.primaryCategory} ${r.primaryLanguage ?? ''} ${r.spdxId ?? ''} ${r.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (licenseFilter !== 'all') {
        const cat = classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus).category;
        if (cat !== licenseFilter) return false;
      }
      if (healthFilter === 'archived' && !r.archived) return false;
      if (healthFilter === 'no_readme' && r.readmeAvailable) return false;
      if (healthFilter === 'high_issues' && r.openIssues < 250) return false;
      return true;
    });
  }, [catalogRepos, filterText, licenseFilter, healthFilter]);

  const stats = useMemo(() => {
    let copyleft = 0;
    let reviewRequired = 0;
    let archived = 0;
    for (const r of catalogRepos) {
      const assessed = classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus);
      if (assessed.category === 'Copyleft') copyleft += 1;
      if (assessed.requiresLegalReview) reviewRequired += 1;
      if (r.archived) archived += 1;
    }
    return { total: catalogRepos.length, copyleft, reviewRequired, archived };
  }, [catalogRepos]);

  const handleImportRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = importSlug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    if (!cleaned.includes('/')) {
      notify('Enter an owner/repo slug or GitHub URL (e.g., vercel/ai).', 'warning');
      return;
    }
    setImporting(true);
    try {
      const res = await fetch('/api/github/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: cleaned, forceRefresh: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'Could not import repository from GitHub.', 'warning');
        return;
      }
      await refreshCatalog();
      setImportSlug('');
      notify(`Synced ${data.repository?.fullName ?? cleaned} from GitHub.`, 'success');
      if (data.repository?.fullName) {
        openRepository(data.repository.fullName);
      }
    } catch {
      notify('Network error while importing repository from GitHub.', 'warning');
    } finally {
      setImporting(false);
    }
  };

  const renderLicenseAudit = (repo: RepositoryRecord) => {
    const assessed = classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus);
    if (assessed.category === 'No licence detected' || assessed.category === 'Unknown') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309] dark:text-[#F59E0B]">
          <ShieldAlert className="w-3.5 h-3.5" />
          {assessed.category}
        </span>
      );
    }
    if (assessed.requiresLegalReview) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309] dark:text-[#F59E0B]">
          <AlertTriangle className="w-3.5 h-3.5" />
          {repo.spdxId || repo.licenseName || assessed.category} · {assessed.category}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs text-[#15803D] dark:text-[#34D399]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        {repo.spdxId || repo.licenseName || 'Permissive'} · {assessed.category}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B] mb-1">
            Repository Directory &amp; Audits
          </p>
          <h1 className="font-editorial text-3xl font-semibold">Repository Library</h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
            Browse all {stats.total} indexed public GitHub repositories, inspect maintenance health signals, and review licence classifications.
          </p>
        </div>

        {/* Add live repo from GitHub */}
        <form onSubmit={handleImportRepo} className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full md:w-auto shrink-0">
          <input
            type="text"
            value={importSlug}
            onChange={(e) => setImportSlug(e.target.value)}
            placeholder="Import owner/repo from GitHub"
            className="w-full sm:w-56 px-3 py-2 text-xs font-mono rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] focus:outline-none focus:border-[#B45309]"
          />
          <button
            type="submit"
            disabled={importing}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${importing ? 'animate-spin' : ''}`} />
            {importing ? 'Syncing...' : 'Sync GitHub Repo'}
          </button>
        </form>
      </div>

      {/* Mode Switcher + Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-1 max-w-full">
          {(
            [
              { id: 'directory', label: 'Full Directory' },
              { id: 'health', label: 'Health Signals' },
              { id: 'license', label: 'Licence Scanner' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[#F2EFE9] dark:bg-[#24211E] text-[#B45309] dark:text-[#F59E0B]'
                  : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none">
            <Filter className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-2.5 pointer-events-none" />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter library..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] w-full sm:w-48"
            />
          </div>

          {tab === 'license' && (
            <select
              value={licenseFilter}
              onChange={(e) => setLicenseFilter(e.target.value as any)}
              aria-label="Filter by licence category"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
            >
              <option value="all">All licence categories ({stats.total})</option>
              <option value="Permissive">Permissive</option>
              <option value="Weak copyleft">Weak copyleft</option>
              <option value="Copyleft">Copyleft (GPL / AGPL / SSPL)</option>
              <option value="Custom">Custom / Source-available</option>
              <option value="No licence detected">No licence detected</option>
              <option value="Unknown">Unknown</option>
            </select>
          )}

          {tab === 'health' && (
            <select
              value={healthFilter}
              onChange={(e) => setHealthFilter(e.target.value as any)}
              aria-label="Filter by repository health state"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
            >
              <option value="all">All health states</option>
              <option value="archived">Archived ({stats.archived})</option>
              <option value="high_issues">250+ open issues</option>
              <option value="no_readme">README not flagged</option>
            </select>
          )}

          {tab === 'directory' && (
            <div className="inline-flex rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded ${viewMode === 'table' ? 'bg-[#F2EFE9] dark:bg-[#24211E]' : ''}`}
                title="Dense table view"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-[#F2EFE9] dark:bg-[#24211E]' : ''}`}
                title="Card grid view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Audit Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]">
          <div className="text-xs text-[#57534E] dark:text-[#A8A29E]">Indexed Repositories</div>
          <div className="font-mono text-xl font-semibold tabular-nums mt-1">{stats.total}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]">
          <div className="text-xs text-[#57534E] dark:text-[#A8A29E]">Matching Filter</div>
          <div className="font-mono text-xl font-semibold tabular-nums mt-1">{filteredRepos.length}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]">
          <div className="text-xs text-[#57534E] dark:text-[#A8A29E]">Copyleft (GPL/AGPL)</div>
          <div className="font-mono text-xl font-semibold tabular-nums mt-1 text-[#B45309] dark:text-[#F59E0B]">
            {stats.copyleft}
          </div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]">
          <div className="text-xs text-[#57534E] dark:text-[#A8A29E]">Review Required</div>
          <div className="font-mono text-xl font-semibold tabular-nums mt-1">{stats.reviewRequired}</div>
        </div>
      </div>

      {/* Content Display */}
      {tab === 'directory' && viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRepos.map((repo) => (
            <RepoCard key={repo.fullName} repo={repo} />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9]/70 dark:bg-[#24211E]/70 text-[#57534E] dark:text-[#A8A29E]">
                <th className="px-4 py-3 font-semibold">Repository</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Language</th>
                <th className="px-4 py-3 font-semibold text-right">Stars</th>
                {tab === 'health' ? (
                  <>
                    <th className="px-4 py-3 font-semibold text-right">Open Issues</th>
                    <th className="px-4 py-3 font-semibold">Status &amp; Push</th>
                  </>
                ) : tab === 'license' ? (
                  <>
                    <th className="px-4 py-3 font-semibold">Licence Classification</th>
                    <th className="px-4 py-3 font-semibold">Legal Review Guidance</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3 font-semibold">Licence</th>
                    <th className="px-4 py-3 font-semibold">Updated</th>
                  </>
                )}
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
              {filteredRepos.map((repo) => {
                const safeUrl = sanitizeExternalUrl(repo.repoUrl);
                const compared = compareRepoNames.includes(repo.fullName);
                const assessed = classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus);
                return (
                  <tr key={repo.fullName} className="hover:bg-[#FAF8F4] dark:hover:bg-[#161412]">
                    <td className="px-4 py-3 max-w-[260px]">
                      <button
                        type="button"
                        onClick={() => openRepository(repo.fullName)}
                        className="text-left group"
                      >
                        <div className="font-mono font-semibold text-[#1C1917] dark:text-[#F5F2EB] group-hover:text-[#B45309] dark:group-hover:text-[#F59E0B] truncate">
                          {repo.fullName}
                        </div>
                        <div className="text-[11px] text-[#57534E] dark:text-[#A8A29E] truncate">
                          {repo.description}
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-[#57534E] dark:text-[#A8A29E] whitespace-nowrap">
                      {repo.primaryCategory}
                    </td>
                    <td className="px-4 py-3 font-mono whitespace-nowrap">
                      {repo.primaryLanguage || 'Unknown'}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {formatCompactNumber(repo.stars)}
                    </td>

                    {tab === 'health' ? (
                      <>
                        <td className="px-4 py-3 font-mono tabular-nums text-right whitespace-nowrap">
                          {repo.openIssues.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span>{repo.archived ? 'Archived' : 'Active'}</span>
                          <span className="mx-1.5">·</span>
                          <span className="font-mono">{formatShortDate(repo.lastUpdatedAt)}</span>
                          <span className="mx-1.5">·</span>
                          <span>{repo.readmeAvailable ? 'README' : 'No README'}</span>
                        </td>
                      </>
                    ) : tab === 'license' ? (
                      <>
                        <td className="px-4 py-3 whitespace-nowrap">{renderLicenseAudit(repo)}</td>
                        <td className="px-4 py-3 text-[#57534E] dark:text-[#A8A29E] max-w-xs">
                          {assessed.summary}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3 whitespace-nowrap">{renderLicenseAudit(repo)}</td>
                        <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-[#57534E] dark:text-[#A8A29E]">
                          {formatShortDate(repo.lastUpdatedAt)}
                        </td>
                      </>
                    )}

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleCompareRepo(repo.fullName)}
                          className={`text-[11px] font-medium hover:underline ${
                            compared ? 'text-[#B45309] dark:text-[#F59E0B]' : 'text-[#57534E] dark:text-[#A8A29E]'
                          }`}
                        >
                          {compared ? 'Compared' : 'Compare'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSaveModalRepo(repo.fullName)}
                          className="text-[11px] font-medium text-[#15803D] dark:text-[#34D399] hover:underline"
                        >
                          Save
                        </button>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
                            aria-label={`Open ${repo.fullName} on GitHub`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

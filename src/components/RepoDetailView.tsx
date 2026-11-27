import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileCode2,
  Folder,
  FolderKanban,
  GitBranch,
  GitCompare,
  Radar,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { useTheme } from '../contexts/ThemeContext.tsx';
import { HighlightedCode, SafeMarkdown, extractMarkdownToc } from './SafeMarkdown.tsx';
import { formatCompactNumber, formatShortDate, sanitizeExternalUrl } from '../utils/exportUtils.ts';
import { callCustomLocalAiEndpoint } from '../utils/customAiClient.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';
import type { ConnectionType, RepositoryRecord } from '../types/repoverse.ts';

interface RepoDetailViewProps {
  fullName: string;
}

interface RabbitHoleEdge {
  targetFullName: string;
  type: ConnectionType;
  reason: string;
  repo: RepositoryRecord;
}

interface GitHubContentEntry {
  name: string;
  path: string;
  type: 'dir' | 'file' | string;
  size?: number;
}

type DetailTab = 'dna' | 'readme' | 'files' | 'releases' | 'health' | 'connections';

const CONNECTION_LABELS: Record<ConnectionType, string> = {
  similar: 'Similar Repositories',
  alternative: 'Alternative Implementations',
  related_problem: 'Solving Related Problems',
  used_alongside: 'Commonly Used Alongside',
  integrates_with: 'Could Integrate With',
  benefits_from: 'Could Benefit From',
};

export function RepoDetailView({ fullName }: RepoDetailViewProps) {
  const {
    closeRepository,
    openRepository,
    toggleCompareRepo,
    compareRepoNames,
    addToRemixLab,
    loadReposIntoRemixLab,
    openInReadingWorkspace,
    setSaveModalRepo,
    setActiveNav,
    refreshCatalog,
    followedRepos,
    followRepo,
    unfollowRepo,
    notify,
  } = useWorkspace();
  const { aiSettings } = useTheme();

  const [repo, setRepo] = useState<RepositoryRecord | null>(null);
  const [rabbitHole, setRabbitHole] = useState<RabbitHoleEdge[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [analyzingIntel, setAnalyzingIntel] = useState(false);
  const [activeTab, setActiveTab] = useState<DetailTab>('dna');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // README state
  const [readmeContent, setReadmeContent] = useState<string>('');
  const [readmeLoading, setReadmeLoading] = useState(false);
  const [readmeError, setReadmeError] = useState<string | null>(null);

  // Files state
  const [currentPath, setCurrentPath] = useState('');
  const [dirEntries, setDirEntries] = useState<GitHubContentEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<{ path: string; content: string } | null>(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);

  // Releases & Contributors
  const [releases, setReleases] = useState<any[]>([]);
  const [contributors, setContributors] = useState<any[]>([]);
  const [metaLoaded, setMetaLoaded] = useState(false);

  // AI / Editorial Explanation state
  const [aiIntel, setAiIntel] = useState<{
    whatItDoes: string;
    problemSolved: string;
    howItWorks: string;
    whoBenefits: string;
    commercialApplications: string[];
    source: string;
  } | null>(null);
  const [explaining, setExplaining] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setReadmeContent('');
    setReadmeError(null);
    setDirEntries([]);
    setSelectedFile(null);
    setCurrentPath('');
    setMetaLoaded(false);
    setAiIntel(null);

    const [owner, name] = fullName.split('/');
    fetch(`/api/repositories/by-name/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.repository) {
          setRepo(data.repository);
          setRabbitHole(data.rabbitHole ?? []);
        } else {
          setRepo(null);
        }
      })
      .catch(() => {
        if (active) setRepo(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fullName]);

  const loadReadme = async (force = false) => {
    if (!repo) return;
    setReadmeLoading(true);
    setReadmeError(null);
    try {
      const res = await fetch(
        `/api/github/readme/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}${force ? '?refresh=true' : ''}`
      );
      const data = await res.json();
      if (!res.ok) {
        setReadmeError(data.error || 'README unavailable from GitHub.');
      } else {
        setReadmeContent(data.content ?? data.markdown ?? '');
      }
    } catch {
      setReadmeError('Unable to reach GitHub README endpoint.');
    } finally {
      setReadmeLoading(false);
    }
  };

  const loadDirectory = async (path = '') => {
    if (!repo) return;
    setFilesLoading(true);
    setFilesError(null);
    try {
      const res = await fetch(
        `/api/github/contents/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}?path=${encodeURIComponent(path)}`
      );
      const data = await res.json();
      if (!res.ok) {
        setFilesError(data.error || 'Directory contents unavailable.');
      } else if (data.type === 'file') {
        setSelectedFile({ path: data.path, content: data.content || '' });
      } else {
        setCurrentPath(path);
        setSelectedFile(null);
        setDirEntries(Array.isArray(data.entries) ? data.entries : []);
      }
    } catch {
      setFilesError('Failed to fetch repository tree from GitHub.');
    } finally {
      setFilesLoading(false);
    }
  };

  const loadReleasesAndContributors = async () => {
    if (!repo || metaLoaded) return;
    try {
      const [relRes, conRes] = await Promise.all([
        fetch(`/api/github/releases/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`),
        fetch(`/api/github/contributors/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`),
      ]);
      if (relRes.ok) {
        const d = await relRes.json();
        setReleases(d.releases ?? []);
      }
      if (conRes.ok) {
        const d = await conRes.json();
        setContributors(d.contributors ?? []);
      }
    } finally {
      setMetaLoaded(true);
    }
  };

  useEffect(() => {
    if (activeTab === 'readme' && !readmeContent && !readmeLoading && !readmeError) {
      loadReadme();
    } else if (activeTab === 'files' && dirEntries.length === 0 && !selectedFile && !filesLoading && !filesError) {
      loadDirectory('');
    } else if (activeTab === 'releases' && !metaLoaded) {
      loadReleasesAndContributors();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, repo]);

  const handleSyncFromGitHub = async () => {
    if (!repo) return;
    setSyncing(true);
    try {
      const res = await fetch('/api/github/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: repo.fullName, forceRefresh: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'GitHub sync rate-limited or failed.', 'warning');
      } else if (data.repository) {
        setRepo(data.repository);
        refreshCatalog();
        notify(`Refreshed live GitHub metadata for ${repo.fullName}.`, 'success');
      }
    } catch {
      notify('Could not reach GitHub sync service.', 'warning');
    } finally {
      setSyncing(false);
    }
  };

  const handleAnalyzeIntelligence = async (force = false) => {
    if (!repo) return;
    setAnalyzingIntel(true);
    try {
      const res = await fetch(
        `/api/repositories/analyze/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force }),
        }
      );
      const data = await res.json();
      if (res.ok && data.repository) {
        setRepo(data.repository);
        notify(
          data.reanalyzed
            ? `Refreshed Repository Intelligence & Technology Genome for ${repo.fullName}.`
            : `Content fingerprint unchanged — using cached intelligence for ${repo.fullName}.`,
          'success'
        );
      } else {
        notify(data.error || 'Intelligence analysis failed.', 'warning');
      }
    } catch {
      notify('Could not reach intelligence analysis endpoint.', 'warning');
    } finally {
      setAnalyzingIntel(false);
    }
  };

  const handleRunIntelligence = async () => {
    if (!repo) return;
    setExplaining(true);
    try {
      if (aiSettings.provider === 'custom' && aiSettings.customEndpoint) {
        const raw = await callCustomLocalAiEndpoint(
          aiSettings,
          'You are an objective open-source analyst. Return valid JSON with keys: whatItDoes, problemSolved, howItWorks, whoBenefits, commercialApplications (string array). Only use provided facts.',
          `Analyze ${repo.fullName}: ${repo.description}. Categories: ${repo.categories.join(', ')}. Language: ${repo.primaryLanguage}. License: ${repo.spdxId ?? repo.licenseName}. README snippet: ${readmeContent.slice(0, 3000)}`
        );
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          setAiIntel({ ...parsed, source: 'custom_endpoint' });
          setExplaining(false);
          return;
        }
      }

      const res = await fetch('/api/ai/explain-repo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: repo.fullName,
          readmeSnippet: readmeContent.slice(0, 5000),
          useAi: aiSettings.provider !== 'offline',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAiIntel(data);
      } else {
        notify(data.error || 'Analysis unavailable.', 'warning');
      }
    } catch (err: any) {
      notify(err?.message || 'Analysis fell back to indexed summary.', 'warning');
    } finally {
      setExplaining(false);
    }
  };

  const copyRepoUrl = async () => {
    if (!repo) return;
    await navigator.clipboard.writeText(repo.repoUrl);
    setCopiedUrl(true);
    notify('Copied repository URL to clipboard.');
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const toc = useMemo(() => extractMarkdownToc(readmeContent), [readmeContent]);

  const languageBreakdown = useMemo(() => {
    if (!repo?.languages || Object.keys(repo.languages).length === 0) return [];
    const total = Object.values(repo.languages).reduce((sum, n) => sum + n, 0);
    if (total === 0) return [];
    return Object.entries(repo.languages)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([lang, bytes]) => ({
        lang,
        pct: Math.max(1, Math.round((bytes / total) * 100)),
      }));
  }, [repo]);

  const groupedConnections = useMemo(() => {
    const groups = new Map<ConnectionType, RabbitHoleEdge[]>();
    for (const edge of rabbitHole) {
      const arr = groups.get(edge.type) ?? [];
      arr.push(edge);
      groups.set(edge.type, arr);
    }
    return groups;
  }, [rabbitHole]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-40 rounded bg-[#F2EFE9] dark:bg-[#1C1A18] animate-pulse" />
        <div className="h-44 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] animate-pulse" />
      </div>
    );
  }

  if (!repo) {
    return (
      <div className="p-8 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] space-y-3">
        <h2 className="font-editorial text-xl font-semibold">Repository not found</h2>
        <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
          Could not locate <span className="font-mono">{fullName}</span> in the catalog.
        </p>
        <button
          type="button"
          onClick={closeRepository}
          className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110]"
        >
          Back to workspace
        </button>
      </div>
    );
  }

  const safeRepoUrl = sanitizeExternalUrl(repo.repoUrl);
  const safeHomeUrl = sanitizeExternalUrl(repo.homepageUrl);
  const isCompared = compareRepoNames.includes(repo.fullName);
  const licenseAudit = classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus);

  const selectedFileExt = selectedFile?.path.split('.').pop()?.toLowerCase() || '';

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Live Sync */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={closeRepository}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to workspace
        </button>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[#57534E] dark:text-[#A8A29E]">
          <span>
            Source:{' '}
            <strong className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">
              {repo.dataSource === 'github_live' ? 'Live GitHub REST API' : 'Indexed Metadata Snapshot'}
            </strong>
          </span>
          {repo.verifiedAt && (
            <>
              <span>·</span>
              <span className="font-mono">Synced {formatShortDate(repo.verifiedAt)}</span>
            </>
          )}
          <button
            type="button"
            onClick={handleSyncFromGitHub}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-[#1C1917] dark:text-[#F5F2EB] hover:border-[#B45309] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Live from GitHub'}
          </button>
        </div>
      </div>

      {/* Section 1: Verified GitHub Overview */}
      <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#78716C] dark:text-[#A8A29E]">
              <span>{repo.owner}</span>
              <span>/</span>
              <span>{repo.primaryCategory}</span>
              <span>·</span>
              <span>Verified GitHub Metadata</span>
              {repo.archived && (
                <span className="text-[#B45309] dark:text-[#F59E0B] font-semibold">· ARCHIVED</span>
              )}
            </div>
            <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight">{repo.name}</h1>
            <p className="text-sm sm:text-base text-[#1C1917]/90 dark:text-[#F5F2EB]/90 max-w-3xl leading-relaxed">
              {repo.description}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {safeRepoUrl && (
              <a
                href={safeRepoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] hover:opacity-90 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open on GitHub
              </a>
            )}
            <button
              type="button"
              onClick={copyRepoUrl}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309] whitespace-nowrap"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
              Copy URL
            </button>
            <button
              type="button"
              onClick={() => setSaveModalRepo(repo.fullName)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#15803D] whitespace-nowrap"
            >
              <Bookmark className="w-3.5 h-3.5" />
              Save to Collection
            </button>
            {(() => {
              const isFollowed = followedRepos.some((f) => f.repoFullName === repo.fullName);
              return (
                <button
                  type="button"
                  onClick={() => (isFollowed ? unfollowRepo(repo.fullName) : followRepo(repo.fullName))}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border whitespace-nowrap ${
                    isFollowed
                      ? 'border-[#15803D] dark:border-[#34D399] text-[#15803D] dark:text-[#34D399] bg-[#F2EFE9]/60 dark:bg-[#24211E]'
                      : 'border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309]'
                  }`}
                >
                  <Radar className="w-3.5 h-3.5" />
                  {isFollowed ? 'Following on Radar' : 'Follow on Radar'}
                </button>
              );
            })()}
          </div>
        </div>

        {/* Verified GitHub Facts Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] text-xs">
          <div>
            <div className="text-[#78716C] dark:text-[#A8A29E]">GitHub Stars</div>
            <div className="font-mono text-base font-semibold tabular-nums mt-0.5">
              {repo.stars.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[#78716C] dark:text-[#A8A29E]">Forks</div>
            <div className="font-mono text-base font-semibold tabular-nums mt-0.5">
              {repo.forks.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[#78716C] dark:text-[#A8A29E]">Open Issues</div>
            <div className="font-mono text-base font-semibold tabular-nums mt-0.5">
              {repo.openIssues.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[#78716C] dark:text-[#A8A29E]">Licence Category</div>
            <div
              className={`font-medium mt-0.5 ${
                licenseAudit.requiresLegalReview ? 'text-[#B45309] dark:text-[#F59E0B]' : ''
              }`}
            >
              {licenseAudit.category}
              {repo.spdxId ? ` (${repo.spdxId})` : ''}
            </div>
          </div>
          <div>
            <div className="text-[#78716C] dark:text-[#A8A29E]">Default Branch</div>
            <div className="font-mono text-sm font-medium mt-0.5 inline-flex items-center gap-1">
              <GitBranch className="w-3.5 h-3.5" />
              {repo.defaultBranch}
            </div>
          </div>
          <div>
            <div className="text-[#78716C] dark:text-[#A8A29E]">Last Updated</div>
            <div className="font-mono text-sm font-medium tabular-nums mt-0.5">
              {formatShortDate(repo.lastUpdatedAt)}
            </div>
          </div>
        </div>

        {/* Language breakdown bar if available */}
        {languageBreakdown.length > 0 && (
          <div className="space-y-1.5 pt-2">
            <div className="h-2 rounded-full overflow-hidden flex bg-[#F2EFE9] dark:bg-[#24211E]">
              {languageBreakdown.map((item, idx) => (
                <div
                  key={`${item.lang}-${idx}`}
                  style={{ width: `${item.pct}%` }}
                  className={
                    idx === 0
                      ? 'bg-[#B45309] dark:bg-[#F59E0B]'
                      : idx === 1
                      ? 'bg-[#15803D] dark:bg-[#34D399]'
                      : idx === 2
                      ? 'bg-[#57534E] dark:bg-[#A8A29E]'
                      : 'bg-[#D6D3D1] dark:bg-[#44403C]'
                  }
                  title={`${item.lang}: ${item.pct}%`}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-[#57534E] dark:text-[#A8A29E]">
              {languageBreakdown.map((item, idx) => (
                <span key={`${item.lang}-legend-${idx}`}>
                  {item.lang} {item.pct}%
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Section 5: Direct Research Actions */}
        <div className="pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('readme')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26] whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Read README
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('files')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26] whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Explore Files
          </button>
          <button
            type="button"
            onClick={() => openInReadingWorkspace(repo.fullName)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26] whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Reading Workspace &amp; Notes
          </button>
          <button
            type="button"
            onClick={() => toggleCompareRepo(repo.fullName)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
              isCompared
                ? 'bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110]'
                : 'bg-[#F2EFE9] dark:bg-[#24211E] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26]'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            {isCompared ? 'In Comparison' : 'Compare'}
          </button>
          <button
            type="button"
            onClick={() => {
              addToRemixLab(repo.fullName);
              setActiveNav('remix');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26] whitespace-nowrap"
          >
            <FolderKanban className="w-3.5 h-3.5" />
            Open in Remix Lab
          </button>
          <button
            type="button"
            onClick={() => {
              loadReposIntoRemixLab([repo.fullName]);
              setActiveNav('radar');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26] whitespace-nowrap"
          >
            <Radar className="w-3.5 h-3.5" />
            Opportunity Radar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('connections')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26] whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Related Repositories ({rabbitHole.length})
          </button>
          {safeHomeUrl && (
            <a
              href={safeHomeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309] whitespace-nowrap"
            >
              Homepage
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </section>

      {/* Sub-navigation Tabs */}
      <div className="border-b border-[#E5E0D8] dark:border-[#2E2A26] flex flex-nowrap overflow-x-auto gap-1 -mx-1 px-1">
        {(
          [
            { id: 'dna', label: 'Overview & Intelligence' },
            { id: 'readme', label: 'README Reader' },
            { id: 'files', label: 'File Explorer' },
            { id: 'releases', label: 'Releases & Contributors' },
            { id: 'health', label: 'Health & Licence Audit' },
            { id: 'connections', label: `Related Repositories (${rabbitHole.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 sm:px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === t.id
                ? 'border-[#B45309] dark:border-[#F59E0B] text-[#B45309] dark:text-[#F59E0B]'
                : 'border-transparent text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Understanding the Project + Technical Information + Project Assessment */}
      {activeTab === 'dna' && (
        <div className="space-y-6">
          {/* Section 2: Understanding the Project */}
          <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B]">
                  {aiIntel?.source === 'gemini'
                    ? 'AI-Generated Interpretation (Grounded in Verified Metadata & README)'
                    : aiIntel?.source === 'custom_endpoint'
                    ? 'Custom Endpoint Interpretation (Grounded in Verified Metadata)'
                    : 'Editorial / Detected Interpretation (Distinct from Verified GitHub Metadata)'}
                </p>
                <h2 className="font-editorial text-xl font-semibold mt-0.5">Understanding the Project</h2>
              </div>
              <button
                type="button"
                onClick={handleRunIntelligence}
                disabled={explaining}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] hover:border-[#B45309] disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#B45309] dark:text-[#F59E0B]" />
                {explaining ? 'Analysing...' : 'Generate Deep Technical Brief'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 text-sm">
              <div className="space-y-1">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E] dark:text-[#A8A29E]">
                  What it does
                </h3>
                <p className="leading-relaxed">{aiIntel?.whatItDoes || repo.editorialSummary}</p>
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E] dark:text-[#A8A29E]">
                  Why it matters
                </h3>
                <p className="leading-relaxed">{aiIntel?.problemSolved || repo.whyInteresting}</p>
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E] dark:text-[#A8A29E]">
                  How it is structured
                </h3>
                <p className="leading-relaxed">
                  {aiIntel?.howItWorks ||
                    `${repo.repoDna.architectureType}. Primary stack: ${repo.repoDna.techStack.join(', ') || 'Unknown'}.`}
                </p>
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E] dark:text-[#A8A29E]">
                  Applications &amp; Known Limitations
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed">
                  {(aiIntel?.commercialApplications || repo.potentialApplications || []).map((app, idx) => (
                    <li key={`app-${idx}-${String(app)}`}>{app}</li>
                  ))}
                  {(repo.limitations || []).map((lim, idx) => (
                    <li key={`lim-${idx}-${String(lim)}`} className="text-[#B45309] dark:text-[#F59E0B]">
                      Limitation: {lim}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* Section 3: Technical Information (Clean Definition Grid — No Nested Boxes) */}
          <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <h2 className="font-editorial text-xl font-semibold">Technical Information (Repo DNA)</h2>
              <span className="text-xs text-[#78716C] dark:text-[#A8A29E]">
                Detected attributes · Unverified values marked Unknown
              </span>
            </div>

            <dl className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4 text-xs">
              {[
                { label: '1. Main Purpose', value: repo.repoDna.mainPurpose || 'Unknown' },
                {
                  label: '2. Tech Stack',
                  value: repo.repoDna.techStack.length ? repo.repoDna.techStack.join(' · ') : 'Unknown',
                },
                { label: '3. Architecture Type', value: repo.repoDna.architectureType || 'Unknown' },
                {
                  label: '4. Programming Languages',
                  value: repo.repoDna.languages.length ? repo.repoDna.languages.join(' · ') : 'Unknown',
                },
                {
                  label: '5. Primary Dependencies',
                  value: repo.repoDna.primaryDependencies.length
                    ? repo.repoDna.primaryDependencies.join(' · ')
                    : 'Unknown',
                },
                { label: '6. Deployment Model', value: repo.repoDna.deploymentModel || 'Unknown' },
                { label: '7. Data Storage', value: repo.repoDna.dataStorageRequirements || 'Unknown' },
                {
                  label: '8. External Integrations',
                  value: repo.repoDna.externalIntegrations.length
                    ? repo.repoDna.externalIntegrations.join(' · ')
                    : 'Unknown',
                },
                { label: '9. Licence Summary', value: repo.repoDna.licenseSummary || licenseAudit.category },
                {
                  label: '10. Maturity Indicators',
                  value: repo.repoDna.maturityIndicators.length
                    ? repo.repoDna.maturityIndicators.join(' · ')
                    : repo.maturity,
                },
                {
                  label: '11. Maintenance Signals',
                  value: repo.repoDna.maintenanceSignals.length
                    ? repo.repoDna.maintenanceSignals.join(' · ')
                    : 'Unknown',
                },
                {
                  label: '12. Extension Points',
                  value: repo.repoDna.extensionPoints.length
                    ? repo.repoDna.extensionPoints.join(' · ')
                    : 'Unknown',
                },
              ].map((attr) => (
                <div key={attr.label} className="pb-3 border-b border-[#E5E0D8]/60 dark:border-[#2E2A26]/60">
                  <dt className="font-semibold text-[#57534E] dark:text-[#A8A29E]">{attr.label}</dt>
                  <dd className="text-[#1C1917] dark:text-[#F5F2EB] leading-relaxed mt-1">{attr.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Repository Intelligence Engine & Technology Genome */}
          {repo.intelligence && (
            <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-[#15803D] dark:text-[#34D399]">
                    Repository Intelligence Engine · v{repo.intelligence.analysisVersion} · Fingerprint{' '}
                    {repo.intelligence.contentFingerprint}
                  </p>
                  <h2 className="text-xl font-semibold mt-0.5">Capabilities, Interfaces &amp; Evidence Provenance</h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleAnalyzeIntelligence(true)}
                  disabled={analyzingIntel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] hover:border-[#B45309] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${analyzingIntel ? 'animate-spin' : ''}`} />
                  {analyzingIntel ? 'Refreshing...' : 'Refresh Intelligence'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Supported Platforms</div>
                  <p>{repo.intelligence.supportedPlatforms.join(' · ') || 'Unknown'}</p>
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Integration Interfaces</div>
                  <p>{repo.intelligence.integrationInterfaces.join(' · ') || 'Unknown'}</p>
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Deployment Options</div>
                  <p>{repo.intelligence.deploymentOptions.join(' · ') || 'Unknown'}</p>
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Frameworks &amp; Ecosystem</div>
                  <p>
                    {[...repo.intelligence.frameworksAndLibraries, ...repo.intelligence.dependencyEcosystem]
                      .slice(0, 6)
                      .join(' · ') || 'Unknown'}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Documentation Quality</div>
                  <p className="capitalize">
                    {repo.intelligence.documentationQuality.status} —{' '}
                    {repo.intelligence.documentationQuality.signals.join('; ') || 'Indexed metadata'}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Maintenance Signals</div>
                  <p>{repo.intelligence.maintenanceSignals.join(' · ') || 'Unknown'}</p>
                </div>
              </div>

              {repo.intelligence.primaryCapabilities.length > 0 && (
                <div className="pt-3 border-t border-[#E5E0D8] dark:border-[#2E2A26] space-y-2">
                  <div className="text-xs font-semibold text-[#57534E] dark:text-[#A8A29E]">
                    Evidence-Backed Capabilities
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    {repo.intelligence.primaryCapabilities.map((cap, idx) => (
                      <div
                        key={`${cap.tag}-${idx}`}
                        className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{cap.label}</span>
                          <span className="font-mono text-[10px] uppercase text-[#B45309] dark:text-[#F59E0B]">
                            {cap.confidence}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">{cap.evidence}</p>
                        <p className="font-mono text-[10px] text-[#78716C]">{cap.sourceRef}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {repo.technologyGenome && (
                <div className="pt-3 border-t border-[#E5E0D8] dark:border-[#2E2A26] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">Technology Genome Profile</span>
                    <span className="font-mono text-[11px] text-[#78716C] dark:text-[#A8A29E]">
                      {repo.technologyGenome.architecturalRole} · {repo.technologyGenome.maturitySignal}
                    </span>
                  </div>
                  <p className="text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                    {repo.technologyGenome.problemSolved}
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Section 4: Project Assessment */}
          <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-3">
            <h2 className="font-editorial text-xl font-semibold">Project Assessment &amp; Licence Guidance</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs pt-2">
              <div className="space-y-1">
                <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Licence Classification</div>
                <div className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">{licenseAudit.category}</div>
                <p className="text-[#57534E] dark:text-[#A8A29E] leading-relaxed">{licenseAudit.summary}</p>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Operational Posture</div>
                <div className="font-medium text-[#1C1917] dark:text-[#F5F2EB] capitalize">
                  {repo.maturity} · {repo.selfHostable ? 'Self-hostable' : 'Library / Tooling'}
                </div>
                <p className="text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                  {repo.archived
                    ? 'Repository is marked archived; dependency and security maintenance has stopped.'
                    : `Last indexed update: ${formatShortDate(repo.lastUpdatedAt)}. Open issues: ${repo.openIssues.toLocaleString()}.`}
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Evidence Provenance</div>
                <ul className="list-disc pl-4 space-y-0.5 text-[#57534E] dark:text-[#A8A29E]">
                  {(repo.repoDna.evidenceSources || ['Curated technical metadata']).map((src, idx) => (
                    <li key={`${src}-${idx}`}>{src}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: README Reader */}
      {activeTab === 'readme' && (
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
          <aside className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 space-y-3 lg:sticky lg:top-20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Table of Contents</span>
              <button
                type="button"
                onClick={() => loadReadme(true)}
                className="text-[11px] text-[#B45309] dark:text-[#F59E0B] hover:underline"
              >
                Refresh
              </button>
            </div>
            {toc.length === 0 ? (
              <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">No headings extracted yet.</p>
            ) : (
              <ul className="space-y-1 text-xs max-h-[60vh] overflow-y-auto">
                {toc.map((h, i) => (
                  <li key={`${h.id}-${i}`} style={{ paddingLeft: `${(h.level - 1) * 10}px` }}>
                    <a
                      href={`#${h.id}`}
                      className="block py-0.5 text-[#57534E] dark:text-[#A8A29E] hover:text-[#B45309] dark:hover:text-[#F59E0B] truncate"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 sm:p-8 min-w-0">
            {readmeLoading ? (
              <div className="text-sm text-[#57534E] dark:text-[#A8A29E]">Fetching README from GitHub...</div>
            ) : readmeError ? (
              <div className="space-y-2 text-sm">
                <p className="text-[#B45309] dark:text-[#F59E0B]">{readmeError}</p>
                <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                  Fallback summary: {repo.editorialSummary}
                </p>
              </div>
            ) : (
              <SafeMarkdown markdown={readmeContent} />
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Interactive File Explorer */}
      {activeTab === 'files' && (
        <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <div className="flex items-center gap-1.5 text-xs font-mono flex-wrap">
              <button
                type="button"
                onClick={() => loadDirectory('')}
                className="text-[#B45309] dark:text-[#F59E0B] hover:underline"
              >
                {repo.name}
              </button>
              {(selectedFile ? selectedFile.path : currentPath)
                .split('/')
                .filter(Boolean)
                .map((seg, idx, arr) => {
                  const target = arr.slice(0, idx + 1).join('/');
                  const isLast = idx === arr.length - 1;
                  return (
                    <React.Fragment key={`${target}-${idx}`}>
                      <ChevronRight className="w-3.5 h-3.5 text-[#78716C]" />
                      {isLast && selectedFile ? (
                        <span className="font-semibold">{seg}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => loadDirectory(target)}
                          className="hover:underline"
                        >
                          {seg}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
            </div>
            <span className="text-[11px] text-[#78716C] dark:text-[#A8A29E]">
              Read-only GitHub contents preview
            </span>
          </div>

          {filesLoading ? (
            <div className="text-xs text-[#57534E] dark:text-[#A8A29E] py-4">Loading GitHub repository tree...</div>
          ) : filesError ? (
            <div className="text-xs text-[#B45309] dark:text-[#F59E0B] py-4">{filesError}</div>
          ) : selectedFile ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => loadDirectory(selectedFile.path.split('/').slice(0, -1).join('/'))}
                  className="text-xs font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline"
                >
                  ← Back to directory
                </button>
                <button
                  type="button"
                  onClick={() => openInReadingWorkspace(repo.fullName)}
                  className="text-xs font-medium text-[#15803D] dark:text-[#34D399] hover:underline"
                >
                  Annotate in Reading Workspace
                </button>
              </div>
              <HighlightedCode
                code={selectedFile.content}
                language={selectedFileExt}
                maxHeightClass="max-h-[560px]"
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
              {dirEntries.map((entry, idx) => (
                <button
                  key={entry.path || `${entry.name}-${idx}`}
                  type="button"
                  onClick={() => loadDirectory(entry.path)}
                  className="w-full flex items-center justify-between py-2.5 px-2 text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#121110] text-left"
                >
                  <span className="flex items-center gap-2 font-mono">
                    {entry.type === 'dir' ? (
                      <Folder className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B]" />
                    ) : (
                      <FileCode2 className="w-4 h-4 text-[#57534E] dark:text-[#A8A29E]" />
                    )}
                    {entry.name}
                  </span>
                  {typeof entry.size === 'number' && entry.type !== 'dir' && (
                    <span className="font-mono text-[#78716C] tabular-nums">
                      {entry.size > 1024 ? `${(entry.size / 1024).toFixed(1)} KB` : `${entry.size} B`}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Releases & Contributors */}
      {activeTab === 'releases' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4">
            <h3 className="font-editorial text-lg font-semibold">Recent GitHub Releases</h3>
            {!metaLoaded ? (
              <p className="text-xs text-[#57534E]">Loading releases...</p>
            ) : releases.length === 0 ? (
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">No published releases found via GitHub API.</p>
            ) : (
              <div className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                {releases.map((rel, idx) => {
                  const tag = rel.tagName || rel.tag_name || rel.name || 'Release';
                  const date = rel.publishedAt || rel.published_at || null;
                  const releaseUrl = sanitizeExternalUrl(rel.htmlUrl || rel.html_url);
                  return (
                    <div key={rel.id ?? `${tag}-${idx}`} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        {releaseUrl ? (
                          <a
                            href={releaseUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono font-semibold text-[#B45309] dark:text-[#F59E0B] hover:underline inline-flex items-center gap-1"
                          >
                            {tag}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="font-mono font-semibold text-[#B45309] dark:text-[#F59E0B]">{tag}</span>
                        )}
                        <span className="font-mono tabular-nums text-[#78716C]">{formatShortDate(date)}</span>
                      </div>
                      {rel.name && rel.name !== tag && <div className="text-xs font-medium">{rel.name}</div>}
                      {rel.body && (
                        <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E] line-clamp-3">{rel.body}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4">
            <h3 className="font-editorial text-lg font-semibold flex items-center gap-2">
              <Users className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B]" />
              Top Contributors
            </h3>
            {!metaLoaded ? (
              <p className="text-xs text-[#57534E]">Loading contributors...</p>
            ) : contributors.length === 0 ? (
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Contributor summary unavailable.</p>
            ) : (
              <div className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                {contributors.map((c, idx) => {
                  const userUrl = sanitizeExternalUrl(c.htmlUrl || c.html_url);
                  return (
                    <div
                      key={c.id ?? c.login ?? `contributor-${idx}`}
                      className="py-2.5 flex items-center justify-between text-xs"
                    >
                      {userUrl ? (
                        <a
                          href={userUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono font-medium hover:text-[#B45309] dark:hover:text-[#F59E0B]"
                        >
                          {c.login || c.name || 'Contributor'}
                        </a>
                      ) : (
                        <span className="font-mono font-medium">{c.login || c.name || 'Contributor'}</span>
                      )}
                      <span className="font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                        {c.contributions} commits
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Health Signals & Licence Audit */}
      {activeTab === 'health' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-3">
            <h3 className="font-editorial text-lg font-semibold">Repository Health Signals</h3>
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">Archived State</dt>
                <dd className="font-medium">{repo.archived ? 'Archived (read-only)' : 'Active repository'}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">Last Push / Update</dt>
                <dd className="font-mono">{formatShortDate(repo.lastUpdatedAt)}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">Repository Created</dt>
                <dd className="font-mono">{formatShortDate(repo.repoCreatedAt)}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">Open Issue Backlog</dt>
                <dd className="font-mono tabular-nums">{repo.openIssues.toLocaleString()}</dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">Maturity Stage</dt>
                <dd className="capitalize font-medium">{repo.maturity}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-3">
            <h3 className="font-editorial text-lg font-semibold flex items-center gap-2">
              {licenseAudit.requiresLegalReview ? (
                <ShieldAlert className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B]" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#15803D] dark:text-[#34D399]" />
              )}
              Transparent Licence Audit
            </h3>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E] leading-relaxed">{licenseAudit.summary}</p>
            <dl className="space-y-2 text-xs pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
              <div className="flex justify-between">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">Category</dt>
                <dd className="font-semibold">{licenseAudit.category}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">SPDX Identifier</dt>
                <dd className="font-mono">{repo.spdxId || 'Unlisted'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">Verification Status</dt>
                <dd className="font-mono">{repo.licenseStatus}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#57534E] dark:text-[#A8A29E]">Legal Review Advisory</dt>
                <dd className="font-medium">
                  {licenseAudit.requiresLegalReview ? 'Recommended before bundling' : 'Standard attribution required'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* TAB 6: Related Repositories */}
      {activeTab === 'connections' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Trace alternative implementations, shared problem domains, and complementary tools across RepoVerse.
            </p>
            <button
              type="button"
              onClick={() => setActiveNav('categories')}
              className="text-xs font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline"
            >
              Open multi-dimensional Relationship Explorer →
            </button>
          </div>

          {Array.from(groupedConnections.entries()).map(([type, edges]) => (
            <section key={type} className="space-y-3">
              <h3 className="font-editorial text-lg font-semibold">{CONNECTION_LABELS[type]}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {edges.map((edge, idx) => (
                  <div
                    key={`${type}-${edge.targetFullName}-${idx}`}
                    className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openRepository(edge.repo.fullName)}
                          className="font-mono text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB] hover:text-[#B45309] dark:hover:text-[#F59E0B] text-left"
                        >
                          {edge.repo.fullName}
                        </button>
                        <span className="font-mono text-xs tabular-nums text-[#78716C]">
                          {formatCompactNumber(edge.repo.stars)} stars
                        </span>
                      </div>
                      <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">{edge.reason}</p>
                      <p className="text-xs text-[#1C1917]/80 dark:text-[#F5F2EB]/80 line-clamp-2">
                        {edge.repo.editorialSummary}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 pt-2 border-t border-[#E5E0D8] dark:border-[#2E2A26] text-xs">
                      <button
                        type="button"
                        onClick={() => openRepository(edge.repo.fullName)}
                        className="font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline"
                      >
                        Inspect Repo →
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCompareRepo(edge.repo.fullName)}
                        className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                      >
                        Compare
                      </button>
                      <button
                        type="button"
                        onClick={() => addToRemixLab(edge.repo.fullName)}
                        className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                      >
                        + Remix Lab
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

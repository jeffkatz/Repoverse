import React, { useEffect, useMemo, useState } from 'react';
import { Bell, FolderKanban, GitCompare, Radar, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { useTheme } from '../contexts/ThemeContext.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { callCustomLocalAiEndpoint } from '../utils/customAiClient.ts';
import { formatCompactNumber, formatShortDate } from '../utils/exportUtils.ts';
import type {
  OpportunityRadarResult,
  RadarSignalCategory,
  RadarSignalItem,
} from '../types/repoverse.ts';

const SIGNAL_CATEGORY_LABELS: Array<{ id: RadarSignalCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Signals' },
  { id: 'emerging', label: 'Emerging Projects' },
  { id: 'under_the_radar', label: 'Under-the-Radar Utilities' },
  { id: 'rapidly_evolving', label: 'Rapidly Evolving' },
  { id: 'established_infrastructure', label: 'Established Infrastructure' },
  { id: 'new_developer_tools', label: 'New Developer Tools' },
  { id: 'experimental', label: 'Experimental Technologies' },
  { id: 'stagnation_signals', label: 'Stagnation Signals' },
];

export function OpportunityRadarView() {
  const { user, signInWithGoogle } = useAuth();
  const {
    catalogRepos,
    openRepository,
    loadReposIntoRemixLab,
    setCompareRepoNames,
    setActiveNav,
    followedRepos,
    followRepo,
    unfollowRepo,
    checkFollowedUpdates,
    notify,
  } = useWorkspace();
  const { aiSettings } = useTheme();

  const [tab, setTab] = useState<'signals' | 'opportunities'>('signals');
  const [signals, setSignals] = useState<RadarSignalItem[]>([]);
  const [signalsLoading, setSignalsLoading] = useState(true);
  const [selectedSignalCat, setSelectedSignalCat] = useState<RadarSignalCategory | 'all'>('all');
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  const [problem, setProblem] = useState(
    'Local document extraction and semantic querying for small engineering and legal teams without cloud data uploads'
  );
  const [domain, setDomain] = useState('Knowledge & Document Operations');
  const [preferredTech, setPreferredTech] = useState('TypeScript, Python, SQL');
  const [constraints, setConstraints] = useState('16GB RAM workstation or single-node VPS, permissive licensing');
  const [deploymentTarget, setDeploymentTarget] = useState<'local_first' | 'self_hosted' | 'cloud' | 'any'>(
    'local_first'
  );

  const [opportunities, setOpportunities] = useState<OpportunityRadarResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setSignalsLoading(true);
    fetch('/api/radar/signals')
      .then((r) => r.json())
      .then((d) => {
        if (active) setSignals(d.signals ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setSignalsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredSignals = useMemo(
    () =>
      selectedSignalCat === 'all'
        ? signals
        : signals.filter((s) => s.category === selectedSignalCat),
    [signals, selectedSignalCat]
  );

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      await checkFollowedUpdates();
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (aiSettings.provider === 'custom' && aiSettings.customEndpoint) {
        const candidates = catalogRepos.slice(0, 24).map((r) => ({
          fullName: r.fullName,
          description: r.description,
          category: r.primaryCategory,
          language: r.primaryLanguage,
          license: r.spdxId ?? r.licenseName,
        }));
        const raw = await callCustomLocalAiEndpoint(
          aiSettings,
          'Analyze open-source build opportunities. Never invent revenue numbers or market size. Return a JSON array of 2 items with keys: title, problemSummary, repoFullNames, existingCapabilities, proposedIntegrations, missingFunctionality, hypothesesToValidate, architectureSummary, estimatedComplexity, licenseWarnings. Use ONLY candidate repoFullNames.',
          `Brief: ${JSON.stringify({ problem, domain, preferredTech, constraints, deploymentTarget })}\nCandidates: ${JSON.stringify(candidates)}`
        );
        const match = raw.match(/\[[\s\S]*\]/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          const valid = new Set(catalogRepos.map((r) => r.fullName));
          setOpportunities(
            parsed.map((item: any) => ({
              title: item.title || 'Opportunity Analysis',
              problemSummary: item.problemSummary || problem,
              repoFullNames: (item.repoFullNames || []).filter((fn: string) => valid.has(fn)),
              existingCapabilities: item.existingCapabilities || [],
              proposedIntegrations: item.proposedIntegrations || [],
              missingFunctionality: item.missingFunctionality || [],
              hypothesesToValidate: item.hypothesesToValidate || [],
              architectureSummary: item.architectureSummary || '',
              estimatedComplexity: item.estimatedComplexity || 'Moderate',
              licenseWarnings: item.licenseWarnings || [],
              generatedBy: 'custom_endpoint',
            }))
          );
          setLoading(false);
          return;
        }
      }

      const res = await fetch('/api/ai/opportunity-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: { problem, domain, preferredTech, constraints, deploymentTarget },
          useAi: aiSettings.provider !== 'offline',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setOpportunities(data.opportunities ?? []);
      } else {
        notify(data.error || 'Could not analyze project opportunities.', 'warning');
      }
    } catch (err: any) {
      notify(err?.message || 'Error running Opportunity Radar.', 'warning');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B] mb-1">
            Ecosystem Telemetry &amp; Build Gap Analysis
          </p>
          <h1 className="text-3xl font-semibold">Open Source Radar</h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
            Monitor real repository lifecycle signals across indexed projects, track followed repositories for GitHub changes, and analyze build opportunities.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9] dark:bg-[#1C1A18] shrink-0 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setTab('signals')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'signals'
                ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]'
                : 'text-[#57534E] dark:text-[#A8A29E]'
            }`}
          >
            Signal Monitor ({signals.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('opportunities')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'opportunities'
                ? 'bg-white dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]'
                : 'text-[#57534E] dark:text-[#A8A29E]'
            }`}
          >
            Problem Opportunity Radar
          </button>
        </div>
      </div>

      {tab === 'signals' && (
        <div className="space-y-6">
          {/* Followed Repositories & Change Signals */}
          <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B]" />
                  Followed Repositories &amp; Change Signals ({followedRepos.length})
                </h2>
                <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-0.5">
                  Check live GitHub push dates, star changes, and archive status for repositories you follow.
                </p>
              </div>
              {user ? (
                <button
                  type="button"
                  onClick={handleCheckUpdates}
                  disabled={checkingUpdates || followedRepos.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] hover:border-[#B45309] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  {checkingUpdates ? 'Checking GitHub...' : 'Check Updates'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110]"
                >
                  Sign in to follow repos
                </button>
              )}
            </div>

            {followedRepos.length === 0 ? (
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                No repositories followed yet. Click &ldquo;Follow&rdquo; on any signal below or on a repository detail page.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {followedRepos.map((f) => (
                  <div
                    key={f.id}
                    className="p-3.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openRepository(f.repoFullName)}
                        className="font-mono font-semibold text-[#B45309] dark:text-[#F59E0B] hover:underline"
                      >
                        {f.repoFullName}
                      </button>
                      <button
                        type="button"
                        onClick={() => unfollowRepo(f.repoFullName)}
                        aria-label={`Unfollow ${f.repoFullName}`}
                        className="text-[#78716C] hover:text-[#B45309]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] font-mono text-[#78716C] dark:text-[#A8A29E]">
                      Last push seen: {formatShortDate(f.lastSeenUpdatedAt)} · {f.lastSeenStars.toLocaleString()} stars · Checked{' '}
                      {formatShortDate(f.lastCheckedAt)}
                    </div>
                    {f.signals && f.signals.length > 0 && (
                      <ul className="space-y-0.5 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                        {f.signals.slice(0, 3).map((sig, idx) => (
                          <li key={idx}>
                            · [{formatShortDate(sig.detectedAt)}] {sig.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 7 Telemetry-Grounded Signal Categories */}
          <div className="flex flex-wrap gap-1.5">
            {SIGNAL_CATEGORY_LABELS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedSignalCat(cat.id)}
                className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
                  selectedSignalCat === cat.id
                    ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E] font-semibold text-[#B45309] dark:text-[#F59E0B]'
                    : 'border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-[#57534E] dark:text-[#A8A29E]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {signalsLoading ? (
            <div className="text-xs text-[#57534E]">Scanning indexed repository telemetry...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSignals.map((sig, idx) => {
                const isFollowed = followedRepos.some((f) => f.repoFullName === sig.repo.fullName);
                return (
                  <article
                    key={`${sig.category}-${sig.repo.fullName}-${idx}`}
                    className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-[#B45309] dark:text-[#F59E0B] font-semibold">{sig.categoryLabel}</span>
                        <span className="text-[#78716C] tabular-nums">
                          {formatCompactNumber(sig.repo.stars)} stars
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openRepository(sig.repo.fullName)}
                        className="font-mono text-base font-semibold hover:text-[#B45309] dark:hover:text-[#F59E0B] text-left block"
                      >
                        {sig.repo.fullName}
                      </button>
                      <p className="text-xs text-[#57534E] dark:text-[#A8A29E] leading-relaxed">{sig.rationale}</p>
                      <ul className="text-[11px] font-mono text-[#78716C] dark:text-[#A8A29E] space-y-0.5 pt-1">
                        {sig.observedSignals.map((obs, i) => (
                          <li key={i}>· {obs}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E0D8] dark:border-[#2E2A26] text-xs">
                      <button
                        type="button"
                        onClick={() => openRepository(sig.repo.fullName)}
                        className="font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline"
                      >
                        Inspect Repo →
                      </button>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            isFollowed ? unfollowRepo(sig.repo.fullName) : followRepo(sig.repo.fullName)
                          }
                          className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                        >
                          {isFollowed ? 'Unfollow' : '+ Follow'}
                        </button>
                        <button
                          type="button"
                          onClick={() => loadReposIntoRemixLab([sig.repo.fullName])}
                          className="text-[#57534E] dark:text-[#A8A29E] hover:underline"
                        >
                          + Remix Lab
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'opportunities' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAnalyze}
            className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="md:col-span-2 lg:col-span-3">
                <label className="block font-semibold mb-1.5">Problem Statement</label>
                <input
                  type="text"
                  value={problem}
                  onChange={(e) => setProblem(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1.5">Domain / Context</label>
                <input
                  type="text"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1.5">Preferred Technologies</label>
                <input
                  type="text"
                  value={preferredTech}
                  onChange={(e) => setPreferredTech(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1.5">Hardware / Operational Constraints</label>
                <input
                  type="text"
                  value={constraints}
                  onChange={(e) => setConstraints(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                />
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <label className="block font-semibold mb-1.5">Deployment Posture</label>
                <div className="inline-flex flex-wrap rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] p-1 gap-1">
                  {(
                    [
                      { id: 'local_first', label: 'Local-First' },
                      { id: 'self_hosted', label: 'Self-Hosted' },
                      { id: 'cloud', label: 'Cloud Service' },
                      { id: 'any', label: 'Any Deployment' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDeploymentTarget(d.id)}
                      className={`px-3 py-1.5 text-xs rounded-md ${
                        deploymentTarget === d.id
                          ? 'bg-white dark:bg-[#1C1A18] font-semibold text-[#B45309] dark:text-[#F59E0B]'
                          : 'text-[#57534E] dark:text-[#A8A29E]'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110] hover:opacity-90 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {loading ? 'Scanning Indexed Repositories...' : 'Run Opportunity Radar'}
              </button>
            </div>
          </form>

          {opportunities.length > 0 && (
            <div className="space-y-6">
              {opportunities.map((opp, idx) => (
                <article
                  key={`${opp.title}-${idx}`}
                  className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#B45309] dark:text-[#F59E0B]">
                        <Radar className="w-3.5 h-3.5" />
                        <span>
                          Opportunity #{idx + 1} ·{' '}
                          {opp.generatedBy === 'deterministic'
                            ? 'Deterministic Repository Match'
                            : `AI Synthesis (${opp.generatedBy})`}
                        </span>
                      </div>
                      <h2 className="text-2xl font-semibold">{opp.title}</h2>
                      <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">{opp.problemSummary}</p>
                    </div>
                    <div className="text-xs font-mono text-[#57534E] dark:text-[#A8A29E]">
                      {opp.estimatedComplexity}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Candidate Repositories:</span>
                    {opp.repoFullNames.map((fn) => (
                      <button
                        key={fn}
                        type="button"
                        onClick={() => openRepository(fn)}
                        className="font-mono text-[#B45309] dark:text-[#F59E0B] hover:underline"
                      >
                        {fn}
                      </button>
                    ))}
                  </div>

                  <p className="text-xs text-[#1C1917]/90 dark:text-[#F5F2EB]/90 leading-relaxed">
                    <strong>Architecture Overview: </strong>
                    {opp.architectureSummary}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs pt-2">
                    <div className="space-y-1.5">
                      <h3 className="font-semibold text-[#15803D] dark:text-[#34D399]">
                        1. Existing Capabilities (Indexed Metadata)
                      </h3>
                      <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                        {opp.existingCapabilities.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                        2. Proposed Integrations (Unverified Boundaries)
                      </h3>
                      <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                        {opp.proposedIntegrations.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-semibold text-[#B45309] dark:text-[#F59E0B]">
                        3. Missing Functionality (Custom Engineering Required)
                      </h3>
                      <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                        {opp.missingFunctionality.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-semibold text-[#57534E] dark:text-[#A8A29E]">
                        4. Hypotheses Requiring Validation
                      </h3>
                      <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                        {opp.hypothesesToValidate.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {opp.licenseWarnings.length > 0 && (
                    <div className="pt-3 border-t border-[#E5E0D8] dark:border-[#2E2A26] text-xs space-y-1">
                      <div className="font-semibold text-[#B45309] dark:text-[#F59E0B]">Licence Warnings</div>
                      <ul className="list-disc pl-4 text-[#57534E] dark:text-[#A8A29E] space-y-0.5">
                        {opp.licenseWarnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] flex flex-wrap justify-end gap-2">
                    {opp.repoFullNames.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompareRepoNames(opp.repoFullNames.slice(0, 4));
                          setActiveNav('compare');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309]"
                      >
                        <GitCompare className="w-3.5 h-3.5" />
                        Compare Repos
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => loadReposIntoRemixLab(opp.repoFullNames, `${opp.title}: ${opp.problemSummary}`)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110]"
                    >
                      <FolderKanban className="w-3.5 h-3.5" />
                      Open in Remix Lab
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

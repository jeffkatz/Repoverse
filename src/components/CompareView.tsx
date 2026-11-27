import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Save, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { downloadMarkdown, formatCompactNumber, formatShortDate, printCurrentReport } from '../utils/exportUtils.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';
import type { GenomeComparisonInsight, RepositoryRecord } from '../types/repoverse.ts';

export function CompareView() {
  const {
    compareRepoNames,
    setCompareRepoNames,
    toggleCompareRepo,
    catalogRepos,
    savedComparisons,
    saveComparisonToDb,
    deleteComparisonFromDb,
    openRepository,
    loadReposIntoRemixLab,
  } = useWorkspace();

  const [addInput, setAddInput] = useState('');
  const [snapshotTitle, setSnapshotTitle] = useState('');
  const [snapshotNotes, setSnapshotNotes] = useState('');
  const [genomeInsight, setGenomeInsight] = useState<GenomeComparisonInsight | null>(null);

  const comparedRepos = useMemo(
    () =>
      compareRepoNames
        .map((name) => catalogRepos.find((r) => r.fullName === name))
        .filter((r): r is RepositoryRecord => Boolean(r)),
    [compareRepoNames, catalogRepos]
  );

  useEffect(() => {
    if (compareRepoNames.length < 2) {
      setGenomeInsight(null);
      return;
    }
    let active = true;
    fetch('/api/repositories/compare-genomes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoFullNames: compareRepoNames }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (active) setGenomeInsight(d.insight ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [compareRepoNames]);

  const handleAddRepo = (fullName: string) => {
    if (!fullName) return;
    if (!compareRepoNames.includes(fullName)) {
      toggleCompareRepo(fullName);
    }
    setAddInput('');
  };

  // Meaningful trade-off detector without arbitrary rankings
  const observations = useMemo(() => {
    if (comparedRepos.length < 2) return [];
    const notes: string[] = [];
    const langs = new Set(comparedRepos.map((r) => r.primaryLanguage || 'Unknown'));
    if (langs.size > 1) {
      notes.push(`Language diversity: ${Array.from(langs).join(' vs ')} — affects team runtime and integration boundaries.`);
    }
    const licenseCats = new Set(
      comparedRepos.map((r) => classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus).category)
    );
    if (licenseCats.size > 1) {
      notes.push(`Licensing divergence: ${Array.from(licenseCats).join(' vs ')} — inspect distribution obligations carefully.`);
    }
    const selfHostSet = new Set(comparedRepos.map((r) => r.selfHostable));
    if (selfHostSet.size > 1) {
      notes.push('Deployment split: mixes self-hosted runtime options with library/framework dependencies.');
    }
    const maturities = new Set(comparedRepos.map((r) => r.maturity));
    if (maturities.size > 1) {
      notes.push(`Maturity spread: spans ${Array.from(maturities).join(', ')} lifecycle stages.`);
    }
    return notes;
  }, [comparedRepos]);

  const handleExport = () => {
    const header = `| Attribute | ${comparedRepos.map((r) => r.fullName).join(' | ')} |`;
    const sep = `| --- | ${comparedRepos.map(() => '---').join(' | ')} |`;
    const rows = [
      ['Primary Category', ...comparedRepos.map((r) => r.primaryCategory)],
      ['Language', ...comparedRepos.map((r) => r.primaryLanguage || 'Unknown')],
      [
        'Licence Category & SPDX',
        ...comparedRepos.map((r) => {
          const lic = classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus);
          return `${r.spdxId || r.licenseName || 'Unlisted'} (${lic.category})`;
        }),
      ],
      ['Stars', ...comparedRepos.map((r) => r.stars.toLocaleString())],
      ['Forks', ...comparedRepos.map((r) => r.forks.toLocaleString())],
      ['Last Updated', ...comparedRepos.map((r) => formatShortDate(r.lastUpdatedAt))],
      ['Self-Hostable', ...comparedRepos.map((r) => (r.selfHostable ? 'Yes' : 'No / Library'))],
      [
        'Commercial Guidance',
        ...comparedRepos.map((r) => {
          const lic = classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus);
          return lic.requiresLegalReview ? 'Review terms / legal audit' : 'Generally permissive';
        }),
      ],
      ['Architecture', ...comparedRepos.map((r) => r.repoDna.architectureType)],
      ['Limitations', ...comparedRepos.map((r) => r.limitations.join('; ') || 'None noted')],
    ].map((cols) => `| ${cols.join(' | ')} |`);

    const md = [
      `# Repository Comparison: ${comparedRepos.map((r) => r.name).join(' vs ')}`,
      '',
      ...observations.map((o) => `- ${o}`),
      '',
      header,
      sep,
      ...rows,
      '',
      snapshotNotes ? `## Research Notes\n${snapshotNotes}` : '',
    ].join('\n');

    downloadMarkdown(`repoverse-compare-${Date.now()}.md`, md);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B] mb-1">
            Side-by-Side Technical Evaluation
          </p>
          <h1 className="font-editorial text-3xl font-semibold">Compare Repositories</h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
            Compare up to 4 repositories across architecture, licensing obligations, maintenance, and known limitations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {comparedRepos.length >= 2 && (
            <>
              <button
                type="button"
                onClick={() => loadReposIntoRemixLab(comparedRepos.map((r) => r.fullName))}
                className="px-3 py-2 text-xs font-medium rounded-lg bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110]"
              >
                Combine in Remix Lab
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
              >
                <Download className="w-3.5 h-3.5" />
                Markdown
              </button>
              <button
                type="button"
                onClick={printCurrentReport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
              >
                <Printer className="w-3.5 h-3.5" />
                PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Add Selector */}
      <div className="flex flex-wrap items-center gap-3 no-print">
        <select
          value={addInput}
          onChange={(e) => handleAddRepo(e.target.value)}
          disabled={compareRepoNames.length >= 4}
          aria-label="Add repository to comparison"
          className="w-full sm:w-auto sm:min-w-[260px] px-3 py-2 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
        >
          <option value="">
            {compareRepoNames.length >= 4
              ? 'Maximum 4 repositories selected'
              : '+ Add repository from library to compare...'}
          </option>
          {catalogRepos
            .filter((r) => !compareRepoNames.includes(r.fullName))
            .map((r) => (
              <option key={r.fullName} value={r.fullName}>
                {r.fullName} ({r.primaryCategory})
              </option>
            ))}
        </select>

        <div className="flex flex-wrap gap-2">
          {comparedRepos.map((r) => (
            <span
              key={r.fullName}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
            >
              {r.fullName}
              <button type="button" onClick={() => toggleCompareRepo(r.fullName)} aria-label={`Remove ${r.fullName}`}>
                <X className="w-3.5 h-3.5 text-[#78716C] hover:text-[#B45309]" />
              </button>
            </span>
          ))}
        </div>
      </div>

      {/* Meaningful Trade-Off Notes */}
      {observations.length > 0 && (
        <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9]/60 dark:bg-[#1C1A18] p-4 space-y-1.5">
          <div className="text-xs font-semibold text-[#B45309] dark:text-[#F59E0B]">
            Notable Technical Differences
          </div>
          <ul className="list-disc pl-5 text-xs text-[#1C1917] dark:text-[#F5F2EB] space-y-1">
            {observations.map((obs) => (
              <li key={obs}>{obs}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Technology Genome Comparison Matrix */}
      {genomeInsight && (
        <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <h2 className="text-lg font-semibold">Technology Genome Matrix</h2>
            <span className="text-xs text-[#78716C] dark:text-[#A8A29E]">
              Derived from indexed capabilities, dependencies, interfaces, and licensing
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {[
              { label: 'Shared Capabilities', items: genomeInsight.sharedCapabilities },
              { label: 'Different Approaches', items: genomeInsight.differentApproaches },
              { label: 'Complementary Functionality', items: genomeInsight.complementaryFunctionality },
              { label: 'Overlapping Dependencies', items: genomeInsight.overlappingDependencies },
              { label: 'Integration Opportunities', items: genomeInsight.integrationOpportunities },
              { label: 'Technical Incompatibilities', items: genomeInsight.technicalIncompatibilities },
            ].map((bucket) => (
              <div
                key={bucket.label}
                className="p-3.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] space-y-1.5"
              >
                <div className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{bucket.label}</div>
                {bucket.items.length === 0 ? (
                  <p className="text-[#78716C] dark:text-[#A8A29E]">None detected across selected repositories.</p>
                ) : (
                  <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                    {bucket.items.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Comparison Matrix */}
      {comparedRepos.length === 0 ? (
        <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-8 text-sm text-[#57534E] dark:text-[#A8A29E]">
          Select up to 4 repositories above or from any repository card to inspect side-by-side differences.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9]/70 dark:bg-[#24211E]/70">
                <th className="px-4 py-3 font-semibold w-44">Dimension</th>
                {comparedRepos.map((repo) => (
                  <th key={repo.fullName} className="px-4 py-3 min-w-[220px]">
                    <button
                      type="button"
                      onClick={() => openRepository(repo.fullName)}
                      className="font-mono text-sm font-semibold text-[#B45309] dark:text-[#F59E0B] hover:underline"
                    >
                      {repo.fullName}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
              {[
                { label: 'Core Purpose', render: (r: RepositoryRecord) => r.editorialSummary },
                { label: 'Categories', render: (r: RepositoryRecord) => r.categories.join(' · ') },
                {
                  label: 'Language & Stack',
                  render: (r: RepositoryRecord) => `${r.primaryLanguage || 'Unknown'} — ${r.repoDna.techStack.join(', ')}`,
                },
                { label: 'Architecture', render: (r: RepositoryRecord) => r.repoDna.architectureType },
                {
                  label: 'Licence & Category',
                  render: (r: RepositoryRecord) => {
                    const lic = classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus);
                    return `${r.spdxId || r.licenseName || 'Unlisted'} · ${lic.category}`;
                  },
                },
                {
                  label: 'Community Telemetry',
                  render: (r: RepositoryRecord) =>
                    `${formatCompactNumber(r.stars)} stars · ${formatCompactNumber(r.forks)} forks · ${r.openIssues} issues`,
                },
                { label: 'Last Updated', render: (r: RepositoryRecord) => formatShortDate(r.lastUpdatedAt) },
                {
                  label: 'Documentation & Signals',
                  render: (r: RepositoryRecord) =>
                    r.readmeAvailable
                      ? `README verified · ${(r.intelligence?.maintenanceSignals ?? r.repoDna.maintenanceSignals).slice(0, 2).join(', ') || 'Active'}`
                      : 'README unverified — inspect repo directly',
                },
                {
                  label: 'Deployment & Self-Hosting',
                  render: (r: RepositoryRecord) =>
                    r.intelligence?.deploymentOptions?.join(', ') ||
                    (r.selfHostable ? 'Self-hostable runtime/server' : 'Embedded library / SDK'),
                },
                {
                  label: 'Licence Guidance',
                  render: (r: RepositoryRecord) => {
                    const lic = classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus);
                    return lic.summary;
                  },
                },
                { label: 'Maturity', render: (r: RepositoryRecord) => r.maturity },
                {
                  label: 'Integrations & Limitations',
                  render: (r: RepositoryRecord) =>
                    `Interfaces: ${r.repoDna.externalIntegrations.join(', ') || 'Unknown'} | Limits: ${
                      r.limitations.join('; ') || 'None recorded'
                    }`,
                },
              ].map((row) => (
                <tr key={row.label} className="align-top">
                  <td className="px-4 py-3 font-semibold text-[#57534E] dark:text-[#A8A29E] bg-[#FAF8F4]/60 dark:bg-[#161412]">
                    {row.label}
                  </td>
                  {comparedRepos.map((repo) => (
                    <td key={`${row.label}-${repo.fullName}`} className="px-4 py-3 leading-relaxed">
                      {row.render(repo)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Save Snapshot & Saved History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 no-print">
        <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-3">
          <h3 className="font-editorial text-lg font-semibold">Save Comparison Snapshot</h3>
          <input
            type="text"
            value={snapshotTitle}
            onChange={(e) => setSnapshotTitle(e.target.value)}
            placeholder="Title (e.g., Local LLM Runners Evaluation)"
            className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
          />
          <textarea
            rows={2}
            value={snapshotNotes}
            onChange={(e) => setSnapshotNotes(e.target.value)}
            placeholder="Decision rationale or trade-off notes..."
            className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
          />
          <button
            type="button"
            disabled={comparedRepos.length < 2}
            onClick={() =>
              saveComparisonToDb(
                snapshotTitle || comparedRepos.map((r) => r.name).join(' vs '),
                comparedRepos.map((r) => r.fullName),
                snapshotNotes
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Save Comparison to Account
          </button>
        </div>

        <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-3">
          <h3 className="font-editorial text-lg font-semibold">Saved Comparisons ({savedComparisons.length})</h3>
          {savedComparisons.length === 0 ? (
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Sign in and save a comparison matrix to revisit past architectural trade-off studies.
            </p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {savedComparisons.map((comp) => (
                <div
                  key={comp.id}
                  className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setCompareRepoNames(comp.repoFullNames)}
                    className="text-left hover:text-[#B45309] dark:hover:text-[#F59E0B]"
                  >
                    <div className="font-semibold">{comp.title}</div>
                    <div className="font-mono text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                      {comp.repoFullNames.join(' vs ')}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteComparisonFromDb(comp.id)}
                    className="p-1 text-[#78716C] hover:text-[#B45309]"
                    aria-label="Delete saved comparison"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import crypto from 'crypto';
import type {
  CapabilityTagWithEvidence,
  FeasibilityAssessment,
  FeasibilityOverride,
  FeasibilityVerdict,
  GenomeComparisonInsight,
  RadarSignalItem,
  RepositoryIntelligence,
  RepositoryRecord,
  TechnologyGenome,
} from '../types/repoverse.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';
import { analyzePairCompatibility } from './searchService.ts';

export const CURRENT_ANALYSIS_VERSION = 2;

export function computeContentFingerprint(repo: RepositoryRecord, readmeText = ''): string {
  const payload = JSON.stringify({
    fullName: repo.fullName,
    description: repo.description,
    primaryLanguage: repo.primaryLanguage,
    spdxId: repo.spdxId,
    archived: repo.archived,
    lastUpdatedAt: repo.lastUpdatedAt,
    topics: [...(repo.topics ?? [])].sort(),
    capabilities: [...(repo.capabilities ?? [])].sort(),
    readmeLen: readmeText.length,
  });
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

function formatCapabilityLabel(slug: string): string {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function extractRepositoryIntelligence(
  repo: RepositoryRecord,
  readmeText = ''
): RepositoryIntelligence {
  const now = new Date().toISOString();
  const fingerprint = computeContentFingerprint(repo, readmeText);
  const lowerReadme = readmeText.toLowerCase();
  const topics = repo.topics ?? [];
  const capabilities = repo.capabilities ?? [];
  const stack = repo.repoDna?.techStack ?? [];

  // Build evidence-backed capability tags (derived from catalog metadata + README + topics, never fabricated)
  const capMap = new Map<string, CapabilityTagWithEvidence>();

  for (const cap of capabilities) {
    const clean = cap.trim().toLowerCase();
    if (!clean) continue;
    const label = formatCapabilityLabel(clean);
    const inReadme = lowerReadme.includes(clean.replace(/-/g, ' ')) || lowerReadme.includes(clean);
    capMap.set(clean, {
      tag: clean,
      label,
      confidence: inReadme || repo.dataSource === 'github_live' ? 'verified' : 'inferred',
      evidence: inReadme
        ? `Confirmed in repository README text and indexed capability profile.`
        : `Derived from repository technical profile (${repo.primaryCategory}).`,
      sourceRef: inReadme ? `${repo.repoUrl}#readme` : repo.repoUrl,
    });
  }

  for (const topic of topics.slice(0, 8)) {
    const clean = topic.trim().toLowerCase();
    if (!clean || capMap.has(clean)) continue;
    capMap.set(clean, {
      tag: clean,
      label: formatCapabilityLabel(clean),
      confidence: repo.dataSource === 'github_live' ? 'verified' : 'inferred',
      evidence: `Listed in repository GitHub topics.`,
      sourceRef: repo.repoUrl,
    });
  }

  // Platform detection from evidence
  const platformSignals = new Set<string>();
  const combined = `${repo.description} ${repo.editorialSummary} ${topics.join(' ')} ${stack.join(' ')} ${lowerReadme.slice(0, 6000)}`.toLowerCase();
  if (/\blinux\b|\bdocker\b|\bcontainer\b/.test(combined)) platformSignals.add('Linux / Containers');
  if (/\bmacos\b|\bapple silicon\b|\bmetal\b|\bdarwin\b/.test(combined)) platformSignals.add('macOS');
  if (/\bwindows\b|\bcross-platform\b/.test(combined)) platformSignals.add('Windows');
  if (/\bbrowser\b|\bwebgl\b|\bwebassembly\b|\bwasm\b|\breact\b|\btypescript\b/.test(combined)) {
    platformSignals.add('Web Browser / WebAssembly');
  }
  if (/\bios\b|\bandroid\b|\bmobile\b|\breact-native\b|\bflutter\b/.test(combined)) {
    platformSignals.add('Mobile (iOS / Android)');
  }
  if (platformSignals.size === 0) {
    platformSignals.add('Unknown (inspect build targets in repository)');
  }

  // Integration interfaces from evidence
  const interfaces = new Set<string>(
    (repo.repoDna?.externalIntegrations ?? []).filter((x) => x && !x.toLowerCase().includes('unknown'))
  );
  if (/\bopenai\b|\/v1\/chat/.test(combined)) interfaces.add('OpenAI-compatible HTTP API');
  if (/\bgraphql\b/.test(combined)) interfaces.add('GraphQL API');
  if (/\brest\b|\bhttp\b|\bopenapi\b|\bswagger\b/.test(combined)) interfaces.add('HTTP / REST API');
  if (/\bmcp\b|model context protocol/.test(combined)) interfaces.add('Model Context Protocol (MCP)');
  if (/\bcli\b|command-line/.test(combined)) interfaces.add('Command-Line Interface (CLI)');
  if (/\bwebhook/.test(combined)) interfaces.add('Webhooks');
  if (/\bsdk\b|\bnpm\b|\bpip\b|\bcargo\b/.test(combined)) interfaces.add('Library / Package SDK');
  if (interfaces.size === 0) interfaces.add('Unknown (inspect README / source entrypoints)');

  // Deployment options
  const deployment = new Set<string>();
  if (repo.selfHostable) deployment.add('Self-hosted server / container');
  if (/\bdocker\b|\bcompose\b/.test(combined)) deployment.add('Docker / Docker Compose');
  if (/\bkubernetes\b|\bk8s\b|\bhelm\b/.test(combined)) deployment.add('Kubernetes');
  if (/\blocal-first\b|\boffline\b|\bdesktop\b|\belectron\b|\btauri\b/.test(combined)) {
    deployment.add('Local workstation / desktop');
  }
  if (repo.repoDna?.deploymentModel && !repo.repoDna.deploymentModel.toLowerCase().includes('unknown')) {
    deployment.add(repo.repoDna.deploymentModel);
  }
  if (deployment.size === 0) deployment.add('Library / Embedded dependency');

  // Documentation quality signals
  const docSignals: string[] = [];
  let docStatus: 'verified' | 'partial' | 'minimal' | 'unknown' = 'unknown';
  if (readmeText.length > 0) {
    docSignals.push(`README present (${readmeText.length.toLocaleString()} characters fetched)`);
    if (/install|quick start|getting started|usage/i.test(readmeText)) {
      docSignals.push('Includes installation or usage section');
    }
    if (/```/.test(readmeText)) {
      docSignals.push('Contains fenced code examples');
    }
    docStatus = readmeText.length >= 1800 ? 'verified' : 'partial';
  } else if (repo.readmeAvailable) {
    docSignals.push('README flagged available on GitHub (open README tab to inspect full content)');
    docStatus = 'partial';
  } else {
    docSignals.push('No verified README text cached yet');
    docStatus = 'unknown';
  }

  const licenseInfo = classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus);

  const maintenanceSignals: string[] = [
    repo.archived ? 'Repository is archived (read-only)' : 'Repository is active (not archived)',
    `Last recorded push/update: ${repo.lastUpdatedAt ? repo.lastUpdatedAt.slice(0, 10) : 'Unknown'}`,
    `Open issues count: ${repo.openIssues.toLocaleString()}`,
    `Forks: ${repo.forks.toLocaleString()} · Stars: ${repo.stars.toLocaleString()}`,
  ];

  const evidenceLedger: RepositoryIntelligence['evidenceLedger'] = [
    {
      field: 'GitHub stars, forks, open issues & archive status',
      sourceType: repo.dataSource === 'github_live' ? 'verified' : 'inferred',
      reference: repo.repoUrl,
      capturedAt: repo.verifiedAt ?? now,
    },
    {
      field: `Licence (${repo.spdxId ?? repo.licenseName ?? 'Unlisted'}) — ${licenseInfo.category}`,
      sourceType: repo.licenseStatus === 'verified' ? 'verified' : 'inferred',
      reference: `${repo.repoUrl}/blob/${repo.defaultBranch || 'main'}/LICENSE`,
      capturedAt: repo.verifiedAt ?? now,
    },
    {
      field: 'Primary capabilities & integration interfaces',
      sourceType: readmeText.length > 0 ? 'verified' : 'inferred',
      reference: readmeText.length > 0 ? `${repo.repoUrl}#readme` : 'Curated repository index',
      capturedAt: now,
    },
  ];

  const frameworks = Array.from(
    new Set([
      ...stack.filter((s) => s && s.toLowerCase() !== 'unknown'),
      ...Object.keys(repo.languages ?? {}).slice(0, 4),
    ])
  );

  const deps = (repo.repoDna?.primaryDependencies ?? []).filter(
    (d) => d && !d.toLowerCase().includes('unknown')
  );

  return {
    analysisVersion: CURRENT_ANALYSIS_VERSION,
    analyzedAt: now,
    contentFingerprint: fingerprint,
    functionalPurpose: repo.editorialSummary || repo.description,
    primaryCapabilities: Array.from(capMap.values()),
    technicalArchitecture: repo.repoDna?.architectureType || 'Unknown (inspect source tree)',
    frameworksAndLibraries: frameworks.length > 0 ? frameworks : [repo.primaryLanguage || 'Unknown'],
    dependencyEcosystem: deps.length > 0 ? deps : ['Inspect manifest file (package.json / Cargo.toml / pyproject.toml)'],
    supportedPlatforms: Array.from(platformSignals),
    integrationInterfaces: Array.from(interfaces),
    deploymentOptions: Array.from(deployment),
    maintenanceSignals,
    documentationQuality: {
      status: docStatus,
      signals: docSignals,
    },
    evidenceLedger,
  };
}

export function buildTechnologyGenome(
  repo: RepositoryRecord,
  intelligence?: RepositoryIntelligence | null
): TechnologyGenome {
  const intel = intelligence ?? repo.intelligence ?? extractRepositoryIntelligence(repo);
  return {
    whatItDoes: intel.functionalPurpose || repo.editorialSummary || repo.description,
    problemSolved: repo.whyInteresting || repo.description,
    architecturalRole: `${repo.primaryCategory} (${intel.technicalArchitecture})`,
    coreCapabilities: intel.primaryCapabilities.map((c) => c.label),
    dependencies: intel.dependencyEcosystem,
    interfaces: intel.integrationInterfaces,
    deploymentCharacteristics: intel.deploymentOptions,
    ecosystemRelationships: (repo.connections ?? []).map(
      (c) => `${c.type.replace('_', ' ')} ${c.targetFullName}: ${c.reason}`
    ),
    maturitySignal: `${repo.maturity} · ${repo.archived ? 'archived' : 'active'}`,
    derivedFrom: repo.dataSource === 'github_live' ? 'github_and_manifest' : 'curated_seed',
  };
}

export function hydrateRepositoryWithIntelligence(repo: RepositoryRecord): RepositoryRecord {
  const intelligence =
    repo.intelligence && repo.intelligence.analysisVersion === CURRENT_ANALYSIS_VERSION
      ? repo.intelligence
      : extractRepositoryIntelligence(repo);
  const technologyGenome = repo.technologyGenome ?? buildTechnologyGenome(repo, intelligence);
  return {
    ...repo,
    intelligence,
    technologyGenome,
    analysisVersion: CURRENT_ANALYSIS_VERSION,
    contentFingerprint: repo.contentFingerprint ?? intelligence.contentFingerprint,
  };
}

export function compareRepositoryGenomes(repos: RepositoryRecord[]): GenomeComparisonInsight {
  if (repos.length < 2) {
    return {
      sharedCapabilities: [],
      differentApproaches: [],
      complementaryFunctionality: [],
      overlappingDependencies: [],
      integrationOpportunities: [],
      technicalIncompatibilities: [],
    };
  }

  const hydrated = repos.map(hydrateRepositoryWithIntelligence);

  // Shared capabilities across at least 2 selected repos
  const capCounts = new Map<string, string[]>();
  const depCounts = new Map<string, string[]>();

  for (const r of hydrated) {
    for (const cap of r.technologyGenome?.coreCapabilities ?? []) {
      const key = cap.toLowerCase();
      const list = capCounts.get(key) ?? [];
      if (!list.includes(r.fullName)) list.push(r.fullName);
      capCounts.set(key, list);
    }
    for (const dep of r.technologyGenome?.dependencies ?? []) {
      if (dep.toLowerCase().includes('inspect manifest')) continue;
      const key = dep.toLowerCase();
      const list = depCounts.get(key) ?? [];
      if (!list.includes(r.fullName)) list.push(r.fullName);
      depCounts.set(key, list);
    }
  }

  const sharedCapabilities: string[] = [];
  for (const [cap, owners] of capCounts.entries()) {
    if (owners.length >= 2) {
      sharedCapabilities.push(`${formatCapabilityLabel(cap)} (present in ${owners.join(' & ')})`);
    }
  }

  const overlappingDependencies: string[] = [];
  for (const [dep, owners] of depCounts.entries()) {
    if (owners.length >= 2) {
      overlappingDependencies.push(`${dep} (${owners.join(' & ')})`);
    }
  }

  const differentApproaches: string[] = [];
  const sameCategoryGroups = new Map<string, RepositoryRecord[]>();
  for (const r of hydrated) {
    const arr = sameCategoryGroups.get(r.primaryCategory) ?? [];
    arr.push(r);
    sameCategoryGroups.set(r.primaryCategory, arr);
  }
  for (const [cat, members] of sameCategoryGroups.entries()) {
    if (members.length >= 2) {
      differentApproaches.push(
        `Within ${cat}: ${members
          .map((m) => `${m.name} (${m.primaryLanguage || 'Unknown'} / ${m.repoDna.architectureType})`)
          .join(' vs ')}`
      );
    }
  }

  const complementaryFunctionality: string[] = [];
  const integrationOpportunities: string[] = [];
  const technicalIncompatibilities: string[] = [];

  for (let i = 0; i < hydrated.length; i++) {
    for (let j = i + 1; j < hydrated.length; j++) {
      const a = hydrated[i];
      const b = hydrated[j];
      const pair = analyzePairCompatibility(a, b);
      if (a.primaryCategory !== b.primaryCategory) {
        complementaryFunctionality.push(
          `${a.name} (${a.primaryCategory}) complements ${b.name} (${b.primaryCategory})`
        );
      }
      if (
        pair.classification === 'Verified integration' ||
        pair.classification === 'Documented API or SDK' ||
        pair.classification === 'Adapter required'
      ) {
        integrationOpportunities.push(`${a.fullName} <-> ${b.fullName} [${pair.classification}]: ${pair.reason}`);
      } else {
        technicalIncompatibilities.push(`${a.fullName} <-> ${b.fullName} [${pair.classification}]: ${pair.reason}`);
      }
      if (pair.licenseWarning) {
        technicalIncompatibilities.push(pair.licenseWarning);
      }
    }
  }

  return {
    sharedCapabilities: sharedCapabilities.slice(0, 8),
    differentApproaches: differentApproaches.slice(0, 6),
    complementaryFunctionality: complementaryFunctionality.slice(0, 6),
    overlappingDependencies: overlappingDependencies.slice(0, 8),
    integrationOpportunities: integrationOpportunities.slice(0, 6),
    technicalIncompatibilities: Array.from(new Set(technicalIncompatibilities)).slice(0, 8),
  };
}

export function assessProjectFeasibility(
  repos: RepositoryRecord[],
  goal: string,
  constraints: string,
  existingOverrides: FeasibilityOverride[] = []
): FeasibilityAssessment {
  const hydrated = repos.map(hydrateRepositoryWithIntelligence);
  const pairAssessments: FeasibilityAssessment['pairAssessments'] = [];
  const licensingRisks = new Set<string>();
  const languageNotes = new Set<string>();
  const infraRequirements = new Set<string>();
  const deploymentConstraints = new Set<string>();
  const securityImplications = new Set<string>([
    'Validate untrusted inputs and isolate cross-component boundaries with strict schema checks.',
    'Confirm dependency vulnerability status and pinned lockfiles before production builds.',
  ]);
  const missingComponents = new Set<string>();
  const unknownAssumptions = new Set<string>([
    'Pairwise runtime throughput, memory footprint, and API version compatibility have not been benchmarked by RepoVerse.',
  ]);

  let hasIncompatibility = false;
  let hasInvestigationNeeded = false;

  for (const r of hydrated) {
    const lic = classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus);
    if (lic.requiresLegalReview) {
      licensingRisks.add(`${r.fullName} [${lic.category}]: ${lic.summary}`);
    }
    if (r.archived) {
      hasInvestigationNeeded = true;
      unknownAssumptions.add(`${r.fullName} is archived on GitHub—security fixes and upstream maintenance are frozen.`);
    }
    if (r.selfHostable) {
      infraRequirements.add(`${r.fullName}: requires dedicated service runtime (${r.repoDna.deploymentModel})`);
    }
    if (r.repoDna.dataStorageRequirements && !r.repoDna.dataStorageRequirements.toLowerCase().includes('unknown')) {
      infraRequirements.add(`${r.fullName} storage: ${r.repoDna.dataStorageRequirements}`);
    }
    if (!r.spdxId) {
      hasInvestigationNeeded = true;
      unknownAssumptions.add(`Exact SPDX licence file for ${r.fullName} requires manual inspection.`);
    }
  }

  for (let i = 0; i < hydrated.length; i++) {
    for (let j = i + 1; j < hydrated.length; j++) {
      const edge = analyzePairCompatibility(hydrated[i], hydrated[j]);
      let verdict: FeasibilityVerdict = 'Requires investigation';
      if (edge.classification === 'Verified integration') {
        verdict = 'Confirmed compatibility';
      } else if (edge.classification === 'Documented API or SDK' || edge.classification === 'Adapter required') {
        verdict = 'Plausible compatibility';
      } else if (edge.classification === 'Incompatible or unsupported') {
        verdict = 'Known incompatibility';
        hasIncompatibility = true;
      } else {
        verdict = 'Requires investigation';
        hasInvestigationNeeded = true;
      }

      if (edge.licenseWarning) {
        licensingRisks.add(edge.licenseWarning);
      }
      edge.technicalWarnings.forEach((w) => languageNotes.add(w));

      pairAssessments.push({
        source: edge.source,
        target: edge.target,
        verdict,
        classification: edge.classification,
        rationale: edge.reason,
      });
    }
  }

  const distinctLanguages = Array.from(
    new Set(hydrated.map((r) => r.primaryLanguage).filter(Boolean) as string[])
  );
  if (distinctLanguages.length > 1) {
    languageNotes.add(
      `Multi-runtime composition (${distinctLanguages.join(' + ')}) requires process/HTTP/IPC boundaries instead of direct library imports.`
    );
  }

  if (constraints.trim()) {
    deploymentConstraints.add(`User constraint to validate locally: ${constraints.trim()}`);
  }
  if (hydrated.some((r) => r.categories.some((c) => /ai|inference|vision/i.test(c)))) {
    deploymentConstraints.add('Local AI / ML workloads impose RAM/VRAM sizing bounds; test quantized models on target hardware.');
  }

  missingComponents.add('Application-specific UI, authentication/RBAC, and orchestration glue adapters.');
  if (hydrated.length >= 2) {
    missingComponents.add(
      `Schema translation layer bridging ${hydrated.map((r) => r.name).join(' and ')}.`
    );
  }

  // Capability coverage check against words in goal
  const goalTokens = `${goal} ${constraints}`
    .toLowerCase()
    .replace(/[^a-z0-9- ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3);
  const stopWords = new Set(['with', 'that', 'this', 'from', 'must', 'runs', 'using', 'into', 'build', 'system', 'local']);
  const meaningfulTokens = Array.from(new Set(goalTokens.filter((t) => !stopWords.has(t)))).slice(0, 6);

  const capabilityCoverage: FeasibilityAssessment['capabilityCoverage'] = meaningfulTokens.map((tok) => {
    const providers = hydrated
      .filter((r) =>
        `${r.capabilities.join(' ')} ${r.editorialSummary} ${r.primaryCategory}`.toLowerCase().includes(tok)
      )
      .map((r) => r.fullName);
    return {
      capability: tok,
      status: providers.length > 0 ? 'covered' : 'missing',
      providedBy: providers,
    };
  });

  if (capabilityCoverage.some((c) => c.status === 'missing')) {
    hasInvestigationNeeded = true;
    const missingTerms = capabilityCoverage.filter((c) => c.status === 'missing').map((c) => c.capability);
    missingComponents.add(`No selected repository directly covers goal terms: ${missingTerms.join(', ')}.`);
  }

  let overallVerdict: FeasibilityVerdict = 'Plausible compatibility';
  if (hasIncompatibility) {
    overallVerdict = 'Known incompatibility';
  } else if (
    pairAssessments.length > 0 &&
    pairAssessments.every((p) => p.verdict === 'Confirmed compatibility') &&
    licensingRisks.size === 0 &&
    !hasInvestigationNeeded
  ) {
    overallVerdict = 'Confirmed compatibility';
  } else if (hasInvestigationNeeded || pairAssessments.some((p) => p.verdict === 'Requires investigation')) {
    overallVerdict = 'Requires investigation';
  }

  return {
    overallVerdict,
    summary:
      pairAssessments.length === 0
        ? 'Select at least two repositories to evaluate cross-component feasibility.'
        : `Evaluated ${pairAssessments.length} integration boundaries across ${hydrated.length} repositories. ${
            licensingRisks.size > 0
              ? `${licensingRisks.size} licence/compliance notice(s) flagged.`
              : 'All selected licences appear permissive.'
          }`,
    capabilityCoverage,
    pairAssessments,
    languageAndFrameworkNotes: Array.from(languageNotes),
    infrastructureRequirements: Array.from(infraRequirements),
    deploymentConstraints: Array.from(deploymentConstraints),
    licensingRisks: Array.from(licensingRisks),
    securityImplications: Array.from(securityImplications),
    missingComponents: Array.from(missingComponents),
    unknownAssumptions: Array.from(unknownAssumptions),
    manualOverrides: existingOverrides,
    evaluatedAt: new Date().toISOString(),
    evaluatedBy: 'deterministic',
  };
}

export function buildOpenSourceRadarSignals(catalog: RepositoryRecord[]): RadarSignalItem[] {
  const results: RadarSignalItem[] = [];
  const nowMs = Date.now();
  const daysSince = (iso: string | null | undefined): number | null => {
    if (!iso) return null;
    const ms = new Date(iso).getTime();
    if (Number.isNaN(ms)) return null;
    return Math.max(0, Math.round((nowMs - ms) / (1000 * 60 * 60 * 24)));
  };

  for (const repo of catalog) {
    const updatedDays = daysSince(repo.lastUpdatedAt);
    const createdDays = daysSince(repo.repoCreatedAt);
    const observedSignals: string[] = [
      `${repo.stars.toLocaleString()} stars · ${repo.forks.toLocaleString()} forks`,
      updatedDays !== null ? `Last update recorded ${updatedDays}d ago` : 'Update timestamp unavailable',
      `${repo.openIssues.toLocaleString()} open issues`,
    ];

    if (repo.archived || (updatedDays !== null && updatedDays > 270)) {
      results.push({
        repo,
        category: 'stagnation_signals',
        categoryLabel: 'Showing Signs of Stagnation',
        rationale: repo.archived
          ? 'Marked archived on GitHub; upstream maintenance has ceased.'
          : `No recorded push/update in ${updatedDays} days.`,
        observedSignals: [...observedSignals, repo.archived ? 'Archived flag = true' : 'Extended inactivity window'],
      });
      continue;
    }

    if (repo.maturity === 'experimental' || repo.discoveryModes.includes('experimental')) {
      results.push({
        repo,
        category: 'experimental',
        categoryLabel: 'Experimental Technologies',
        rationale: 'Classified in early/experimental maturity exploring novel architectures or workflows.',
        observedSignals: [...observedSignals, `Maturity: ${repo.maturity}`],
      });
      continue;
    }

    if (repo.stars < 5000 || repo.discoveryModes.includes('hidden-gems')) {
      results.push({
        repo,
        category: 'under_the_radar',
        categoryLabel: 'Under-the-Radar Projects',
        rationale: `Focused capability footprint (${repo.capabilities.slice(0, 2).join(', ') || repo.primaryCategory}) under 5,000 stars.`,
        observedSignals: [...observedSignals, `Category: ${repo.primaryCategory}`],
      });
      continue;
    }

    if (createdDays !== null && createdDays < 900 && repo.discoveryModes.includes('developer-essentials')) {
      results.push({
        repo,
        category: 'new_developer_tools',
        categoryLabel: 'New Developer Tools',
        rationale: 'Newer developer tooling created within the last ~2.5 years with active updates.',
        observedSignals: [...observedSignals, `Created ${repo.repoCreatedAt?.slice(0, 10)}`],
      });
      continue;
    }

    if (repo.maturity === 'emerging' || (createdDays !== null && createdDays < 1100)) {
      results.push({
        repo,
        category: 'emerging',
        categoryLabel: 'Emerging Projects',
        rationale: 'Relatively young project gaining technical traction across active engineering stacks.',
        observedSignals: [...observedSignals, `Maturity: ${repo.maturity}`],
      });
      continue;
    }

    if (updatedDays !== null && updatedDays <= 45) {
      results.push({
        repo,
        category: 'rapidly_evolving',
        categoryLabel: 'Rapidly Evolving Projects',
        rationale: `Recent repository activity (${updatedDays} days since last indexed push).`,
        observedSignals: [...observedSignals, `Active branch: ${repo.defaultBranch}`],
      });
      continue;
    }

    if (repo.maturity === 'mature' || repo.discoveryModes.includes('infrastructure')) {
      results.push({
        repo,
        category: 'established_infrastructure',
        categoryLabel: 'Established Infrastructure',
        rationale: `Mature, widely adopted foundational project (${repo.stars.toLocaleString()} stars).`,
        observedSignals: [...observedSignals, `Maturity: ${repo.maturity}`],
      });
    }
  }

  return results;
}

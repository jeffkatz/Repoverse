import { GoogleGenAI, Type } from '@google/genai';
import type {
  OpportunityRadarResult,
  RemixSpecification,
  RemixVariation,
  RepoDnaData,
  RepositoryRecord,
} from '../types/repoverse.ts';
import { analyzePairCompatibility } from './searchService.ts';
import { classifyLicenseCategory, normalizeRemixVariation } from '../utils/licenseUtils.ts';

function getAiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isGeminiConfigured(): boolean {
  return getAiClient() !== null;
}

export function buildDeterministicRemixSpec(
  repos: RepositoryRecord[],
  rawVariation: RemixVariation | string,
  customRequirements: string
): RemixSpecification {
  const variation = normalizeRemixVariation(rawVariation);
  const pairs: RemixSpecification['integrationRequirements'] = [];
  const warningSet = new Set<string>();

  for (let i = 0; i < repos.length; i++) {
    for (let j = i + 1; j < repos.length; j++) {
      const comp = analyzePairCompatibility(repos[i], repos[j]);
      pairs.push({
        source: comp.source,
        target: comp.target,
        classification: comp.classification,
        reason: comp.reason,
      });
      comp.technicalWarnings.forEach((w) => warningSet.add(w));
    }
  }

  const licenseNotes = Array.from(
    new Set(
      repos.map((r) => {
        const assessment = classifyLicenseCategory(r.spdxId, r.licenseName, r.licenseStatus);
        return `${r.fullName} [${assessment.category}]: ${assessment.summary}`;
      })
    )
  );

  const variationLabelMap: Record<RemixVariation, string> = {
    minimum_viable: 'Minimum Viable Architecture',
    lowest_cost: 'Lowest-Cost / Single-Node Stack',
    local_first: 'Local-First Offline Architecture',
    self_hosted: 'Self-Hosted Container Appliance',
    enterprise_oriented: 'Enterprise-Oriented Modular Platform',
    experimental: 'Experimental Frontier Prototype',
  };

  const languages = Array.from(new Set(repos.map((r) => r.primaryLanguage).filter(Boolean) as string[]));
  const roles = repos.map((r) => ({
    repoFullName: r.fullName,
    role: `${r.primaryCategory} layer — ${r.editorialSummary}`,
  }));

  const primaryNames = repos.map((r) => r.name).join(' + ');

  const architectureByVariation: Record<RemixVariation, string> = {
    minimum_viable: `Lean two-stage pipeline connecting ${repos[0]?.name} directly to ${repos.slice(1).map((r) => r.name).join(' and ')} via minimal CLI/HTTP glue with zero extra brokers.`,
    lowest_cost: `Single-node monolith or co-located process group running on one commodity VPS or workstation with local disk persistence and zero paid external APIs.`,
    local_first: `Workstation-native runtime coordinating ${repos.map((r) => r.name).join(' -> ')} over localhost IPC/HTTP and local filesystem/SQLite storage.`,
    self_hosted: `Docker Compose deployment bundling ${repos.map((r) => r.name).join(', ')} behind a single reverse proxy with persistent volumes.`,
    enterprise_oriented: `Decoupled service architecture separating ingestion, persistence, and ${repos[0]?.primaryCategory} behind authenticated APIs, RBAC, and audit logs.`,
    experimental: `Rapid research harness wiring ${repos.map((r) => r.name).join(' + ')} via Python/TypeScript scripts to validate feasibility before hardening.`,
  };

  return {
    projectName: `${repos[0]?.name ?? 'Modular'}–${repos[1]?.name ?? 'Lab'} (${variationLabelMap[variation]})`,
    productConcept: `A ${variationLabelMap[variation].toLowerCase()} combining ${repos.map((r) => r.fullName).join(', ')} around ${repos.map((r) => r.capabilities[0] || r.primaryCategory.toLowerCase()).join(', ')}.${customRequirements ? ` Target constraint: ${customRequirements}` : ''}`,
    problemBeingSolved: `Eliminates manual handoffs between ${repos.map((r) => r.primaryCategory).join(' and ')} components by connecting their documented open-source interfaces.`,
    targetUsers: `Engineers and researchers evaluating a grounded ${variation.replace('_', '-')} architecture.`,
    whyRepositoriesFit: `Each selected repository supplies a distinct technical layer (${repos.map((r) => `${r.name}: ${r.primaryCategory}`).join('; ')}), minimizing custom reimplementation.`,
    roleOfEachRepository: roles,
    proposedSystemArchitecture: architectureByVariation[variation],
    apiBoundaries: pairs.map((p) => `${p.source} -> ${p.target} (${p.classification})`),
    dataFlow: repos.map((r, idx) => `${idx + 1}. ${r.fullName} (${r.capabilities[0] ?? r.primaryCategory})`).join('  ->  '),
    infrastructureRequirements: Array.from(
      new Set(
        repos.map((r) => `${r.name}: ${r.repoDna.deploymentModel}${r.repoDna.dataStorageRequirements && !r.repoDna.dataStorageRequirements.toLowerCase().includes('unknown') ? ` + ${r.repoDna.dataStorageRequirements}` : ''}`)
      )
    ),
    missingCapabilities: [
      'Cross-component auth/session gateway and unified configuration validation.',
      `Adapter bridging schemas across ${repos.map((r) => r.name).join(' and ')}.`,
      'Automated smoke and boundary integration tests.',
    ],
    integrationRequirements: pairs,
    suggestedImplementationStack: [
      ...languages,
      variation === 'self_hosted' ? 'Docker Compose' : variation === 'enterprise_oriented' ? 'OpenAPI + Auth Gateway' : 'Local HTTP / CLI bridge',
      'Typed JSON Schema contracts',
    ],
    potentialTechnicalConflicts: Array.from(warningSet).length > 0
      ? Array.from(warningSet)
      : [
          'Validate memory, runtime versions, and error propagation across component boundaries before production deployment.',
        ],
    licenseCompatibilityConsiderations: licenseNotes,
    securityConsiderations: [
      'Validate and sanitize all cross-component payloads and uploaded/scraped documents.',
      'Bind local inference or database ports strictly to 127.0.0.1 unless placed behind an authenticated TLS proxy.',
      'Do not execute untrusted repository plugins or user scripts without container/sandbox isolation.',
    ],
    estimatedComplexity:
      variation === 'minimum_viable'
        ? 'Low-to-Moderate (focused MVP bridge)'
        : variation === 'enterprise_oriented' || repos.length >= 4
        ? 'High (multi-service orchestration, auth & observability)'
        : 'Moderate (2–3 integration adapters)',
    mvpScope: [
      `Verify baseline installation and sample data I/O for ${repos[0]?.fullName} and ${repos[1]?.fullName}.`,
      'Implement a single thin adapter translating data schemas between the primary nodes.',
      'Add persistent storage and smoke tests covering the core end-to-end flow.',
    ],
    developmentPhases: [
      { phase: 'Phase 1: Component & Licence Verification', deliverables: ['Verify builds, exact SPDX licence files, and real input/output formats locally.'] },
      { phase: 'Phase 2: Integration Adapter & Data Flow', deliverables: ['Implement integration boundaries, timeouts, and schema validation.'] },
      { phase: 'Phase 3: Packaging & Hardening', deliverables: ['Containerize or package workflow, add authentication, and write smoke tests.'] },
    ],
    commercialOpportunities: [
      'Self-hosted team appliance or managed support tier (subject strictly to SPDX licence obligations listed above).',
    ],
    alternativeCombinations: repos.flatMap((r) =>
      r.connections.slice(0, 2).map((c) => `Consider pairing or swapping ${r.fullName} with ${c.targetFullName} (${c.reason})`)
    ).slice(0, 4),
    generatedBy: 'deterministic',
    evidenceNotes: [
      `Derived deterministically from catalog metadata for ${primaryNames}.`,
      'Integration status is conceptual—none of the proposed runtime bridges have been executed or compiled by RepoVerse.',
    ],
  };
}

export async function generateRemixWithGemini(
  repos: RepositoryRecord[],
  rawVariation: RemixVariation | string,
  customRequirements: string
): Promise<RemixSpecification> {
  const variation = normalizeRemixVariation(rawVariation);
  const fallback = buildDeterministicRemixSpec(repos, variation, customRequirements);
  const ai = getAiClient();
  if (!ai) return fallback;

  const repoContext = repos.map((r) => ({
    fullName: r.fullName,
    description: r.description,
    primaryCategory: r.primaryCategory,
    primaryLanguage: r.primaryLanguage,
    spdxId: r.spdxId,
    licenseName: r.licenseName,
    licenseStatus: r.licenseStatus,
    capabilities: r.capabilities,
    editorialSummary: r.editorialSummary,
    deploymentModel: r.repoDna.deploymentModel,
    integrations: r.repoDna.externalIntegrations,
  }));

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze these real GitHub repositories and produce a grounded engineering blueprint combining them.
Architecture variant: ${variation}
Custom requirements: ${customRequirements || 'None specified'}
Repositories (ONLY reference these repositories and facts supported by their metadata; write "Unknown" when unsupported):
${JSON.stringify(repoContext, null, 2)}`,
      config: {
        systemInstruction:
          'You are a pragmatic senior systems architect. Ground every claim strictly in the provided repository metadata. Never invent repositories, claim an integration is already tested, or fabricate commercial revenue forecasts. Accurately state copyleft and missing-licence obligations.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            projectName: { type: Type.STRING },
            productConcept: { type: Type.STRING },
            problemBeingSolved: { type: Type.STRING },
            targetUsers: { type: Type.STRING },
            whyRepositoriesFit: { type: Type.STRING },
            roleOfEachRepository: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  repoFullName: { type: Type.STRING },
                  role: { type: Type.STRING },
                },
              },
            },
            proposedSystemArchitecture: { type: Type.STRING },
            apiBoundaries: { type: Type.ARRAY, items: { type: Type.STRING } },
            dataFlow: { type: Type.STRING },
            infrastructureRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingCapabilities: { type: Type.ARRAY, items: { type: Type.STRING } },
            suggestedImplementationStack: { type: Type.ARRAY, items: { type: Type.STRING } },
            potentialTechnicalConflicts: { type: Type.ARRAY, items: { type: Type.STRING } },
            licenseCompatibilityConsiderations: { type: Type.ARRAY, items: { type: Type.STRING } },
            securityConsiderations: { type: Type.ARRAY, items: { type: Type.STRING } },
            estimatedComplexity: { type: Type.STRING },
            mvpScope: { type: Type.ARRAY, items: { type: Type.STRING } },
            developmentPhases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING },
                  deliverables: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
            },
            commercialOpportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
            alternativeCombinations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return {
      ...fallback,
      ...parsed,
      integrationRequirements: fallback.integrationRequirements,
      generatedBy: 'gemini',
      evidenceNotes: [
        `AI-generated interpretation grounded in catalog metadata for ${repos.map((r) => r.fullName).join(', ')}.`,
        'Blueprint has not been compiled or runtime-tested—verify interfaces and SPDX licences before implementation.',
      ],
    };
  } catch (err) {
    console.error('Gemini Remix synthesis failed, returning deterministic spec:', err);
    return fallback;
  }
}

export async function generateRepoIntelligenceWithGemini(
  repo: RepositoryRecord,
  readmeSnippet?: string
): Promise<{
  whatItDoes: string;
  problemSolved: string;
  howItWorks: string;
  whoBenefits: string;
  commercialApplications: string[];
  repoDnaPatch?: Partial<RepoDnaData>;
  source: 'gemini' | 'deterministic';
}> {
  const fallback = {
    whatItDoes: repo.editorialSummary,
    problemSolved: repo.whyInteresting,
    howItWorks: `${repo.repoDna.architectureType}. Primary stack: ${repo.repoDna.techStack.join(', ')}.`,
    whoBenefits: `Teams building in ${repo.categories.join(', ')} seeking ${repo.capabilities.slice(0, 3).join(', ')}.`,
    commercialApplications: repo.potentialApplications,
    source: 'deterministic' as const,
  };

  const ai = getAiClient();
  if (!ai) return fallback;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Summarize this GitHub repository for technical due diligence. Use ONLY facts present in the metadata and README excerpt below. If something is unsupported, explicitly write "Unknown".
Metadata: ${JSON.stringify({
        fullName: repo.fullName,
        description: repo.description,
        primaryLanguage: repo.primaryLanguage,
        license: repo.spdxId ?? repo.licenseName,
        categories: repo.categories,
        topics: repo.topics,
      })}
README excerpt:
${(readmeSnippet || '').slice(0, 6000)}`,
      config: {
        systemInstruction:
          'You are an objective open-source research analyst. Never invent dependencies, benchmarks, or architecture details absent from the metadata or README.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            whatItDoes: { type: Type.STRING },
            problemSolved: { type: Type.STRING },
            howItWorks: { type: Type.STRING },
            whoBenefits: { type: Type.STRING },
            commercialApplications: { type: Type.ARRAY, items: { type: Type.STRING } },
            architectureType: { type: Type.STRING },
            deploymentModel: { type: Type.STRING },
            dataStorageRequirements: { type: Type.STRING },
          },
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    return {
      whatItDoes: parsed.whatItDoes || fallback.whatItDoes,
      problemSolved: parsed.problemSolved || fallback.problemSolved,
      howItWorks: parsed.howItWorks || fallback.howItWorks,
      whoBenefits: parsed.whoBenefits || fallback.whoBenefits,
      commercialApplications:
        Array.isArray(parsed.commercialApplications) && parsed.commercialApplications.length > 0
          ? parsed.commercialApplications
          : fallback.commercialApplications,
      repoDnaPatch: {
        architectureType: parsed.architectureType || repo.repoDna.architectureType,
        deploymentModel: parsed.deploymentModel || repo.repoDna.deploymentModel,
        dataStorageRequirements: parsed.dataStorageRequirements || repo.repoDna.dataStorageRequirements,
      },
      source: 'gemini',
    };
  } catch (err) {
    console.error('Gemini Repo Intelligence failed, returning deterministic summary:', err);
    return fallback;
  }
}

export interface OpportunityRadarInput {
  problem: string;
  domain: string;
  preferredTech: string;
  constraints: string;
  deploymentTarget: 'local_first' | 'self_hosted' | 'cloud' | 'any';
}

export async function analyzeProjectOpportunity(
  input: OpportunityRadarInput,
  catalog: RepositoryRecord[]
): Promise<OpportunityRadarResult[]> {
  const queryText = `${input.problem} ${input.domain} ${input.preferredTech} ${input.constraints}`.toLowerCase();
  const tokens = queryText
    .replace(/[^a-z0-9+.#-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const scored = catalog
    .map((repo) => {
      let score = 0;
      const hay = `${repo.fullName} ${repo.description} ${repo.editorialSummary} ${repo.primaryCategory} ${repo.categories.join(' ')} ${repo.capabilities.join(' ')} ${repo.primaryLanguage ?? ''}`.toLowerCase();
      for (const word of tokens) {
        if (hay.includes(word)) score += 3;
      }
      if (input.preferredTech && (repo.primaryLanguage || '').toLowerCase().includes(input.preferredTech.toLowerCase())) {
        score += 4;
      }
      if (input.deploymentTarget === 'self_hosted' && repo.selfHostable) score += 3;
      if (input.deploymentTarget === 'local_first' && repo.capabilities.some((c) => /local|offline|desktop/.test(c))) score += 3;
      return { repo, score };
    })
    .sort((a, b) => b.score - a.score || b.repo.stars - a.repo.stars);

  const topPool = scored.slice(0, 12).map((s) => s.repo);
  const clusterA = topPool.slice(0, 3);
  const clusterB = topPool.slice(2, 5).length >= 2 ? topPool.slice(2, 5) : topPool.slice(0, 3);

  const buildFallbackOpportunity = (
    repos: RepositoryRecord[],
    label: string
  ): OpportunityRadarResult => {
    const compatPairs: string[] = [];
    const licenseWarnings: string[] = [];
    for (let i = 0; i < repos.length; i++) {
      const lic = classifyLicenseCategory(repos[i].spdxId, repos[i].licenseName, repos[i].licenseStatus);
      if (lic.requiresLegalReview) {
        licenseWarnings.push(`${repos[i].fullName} (${lic.category}): ${lic.summary}`);
      }
      for (let j = i + 1; j < repos.length; j++) {
        const edge = analyzePairCompatibility(repos[i], repos[j]);
        compatPairs.push(`${edge.source} <-> ${edge.target} [${edge.classification}]: ${edge.reason}`);
      }
    }

    return {
      title: `${label}: ${input.domain || 'Open-Source System'}`,
      problemSummary: input.problem || `Addressing technical workflows in ${input.domain || 'the target domain'}.`,
      repoFullNames: repos.map((r) => r.fullName),
      existingCapabilities: repos.map(
        (r) => `${r.fullName} (${r.primaryLanguage ?? 'Unknown'}): ${r.editorialSummary} [Capabilities: ${r.capabilities.join(', ') || r.primaryCategory}]`
      ),
      proposedIntegrations: compatPairs.length > 0 ? compatPairs : ['Inspect repository entrypoints to define a concrete bridge.'],
      missingFunctionality: [
        'Unified authentication, tenant isolation, and domain-specific UI workflows must be engineered.',
        `Glue adapters translating schemas across ${repos.map((r) => r.name).join(' and ')} are not included out of the box.`,
        input.constraints ? `Custom validation needed for constraint: "${input.constraints}".` : 'End-to-end automated integration tests must be written.',
      ],
      hypothesesToValidate: [
        `Hypothesis: Existing interfaces in ${repos.map((r) => r.name).join(' + ')} handle target throughput under real workloads (benchmark locally before committing).`,
        'Hypothesis: Target users prefer this integrated workflow over standalone single-purpose tools (validate via minimal prototype).',
        'Hypothesis: Combined licensing obligations match the intended distribution model.',
      ],
      architectureSummary: `Compose ${repos.map((r) => r.fullName).join(' + ')} around a thin orchestration service tailored for ${input.deploymentTarget.replace('_', '-')} deployment.`,
      estimatedComplexity: repos.length >= 3 ? 'Moderate (multi-component integration)' : 'Low-to-Moderate',
      licenseWarnings,
      generatedBy: 'deterministic',
    };
  };

  const deterministicResults = [
    buildFallbackOpportunity(clusterA, 'Primary Stack Opportunity'),
    buildFallbackOpportunity(clusterB, 'Alternative Stack Opportunity'),
  ];

  const ai = getAiClient();
  if (!ai) return deterministicResults;

  const validSet = new Set(catalog.map((r) => r.fullName));
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this problem statement using ONLY the candidate real repositories below. Produce 2 grounded opportunity analyses.
CRITICAL RULES:
- Never fabricate revenue numbers, market size, or traction figures.
- Strictly separate: existingCapabilities (proven in candidate metadata), proposedIntegrations (untested), missingFunctionality (needs custom code), and hypothesesToValidate (assumptions).
- Only use repoFullNames verbatim from Candidates.
User Brief: ${JSON.stringify(input)}
Candidates: ${JSON.stringify(
  topPool.map((r) => ({
    fullName: r.fullName,
    description: r.description,
    editorialSummary: r.editorialSummary,
    primaryCategory: r.primaryCategory,
    primaryLanguage: r.primaryLanguage,
    spdxId: r.spdxId,
    licenseStatus: r.licenseStatus,
    capabilities: r.capabilities,
  })),
  null,
  2
)}`,
      config: {
        systemInstruction:
          'You are an evidence-driven technical product analyst. Separate proven open-source capabilities from unverified integration proposals, missing custom work, and untested hypotheses.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              problemSummary: { type: Type.STRING },
              repoFullNames: { type: Type.ARRAY, items: { type: Type.STRING } },
              existingCapabilities: { type: Type.ARRAY, items: { type: Type.STRING } },
              proposedIntegrations: { type: Type.ARRAY, items: { type: Type.STRING } },
              missingFunctionality: { type: Type.ARRAY, items: { type: Type.STRING } },
              hypothesesToValidate: { type: Type.ARRAY, items: { type: Type.STRING } },
              architectureSummary: { type: Type.STRING },
              estimatedComplexity: { type: Type.STRING },
              licenseWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '[]').trim());
    if (!Array.isArray(parsed) || parsed.length === 0) return deterministicResults;

    return parsed.map((item: any, idx: number) => {
      const verifiedRepos = (Array.isArray(item.repoFullNames) ? item.repoFullNames : []).filter((fn: string) =>
        validSet.has(fn)
      );
      const fallback = deterministicResults[idx % deterministicResults.length];
      return {
        ...fallback,
        ...item,
        repoFullNames: verifiedRepos.length >= 2 ? verifiedRepos : fallback.repoFullNames,
        generatedBy: 'gemini' as const,
      };
    });
  } catch (err) {
    console.error('Gemini Opportunity Radar failed, using deterministic matcher:', err);
    return deterministicResults;
  }
}

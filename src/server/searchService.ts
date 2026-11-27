import type {
  CompatibilityClassification,
  RelationshipDimension,
  RepositoryRecord,
} from '../types/repoverse.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';

export interface ParsedSearchFilters {
  keywords: string[];
  categories: string[];
  capabilities: string[];
  language?: string;
  license?: string;
  selfHostable?: boolean;
  commercialFriendly?: boolean;
  discoveryMode?: string;
  maxStars?: number;
  minStars?: number;
  appliedRules: string[];
}

const LANGUAGE_MAP: Record<string, string> = {
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  python: 'Python',
  rust: 'Rust',
  go: 'Go',
  golang: 'Go',
  'c++': 'C++',
  cpp: 'C++',
  zig: 'Zig',
  clojure: 'Clojure',
  ruby: 'Ruby',
  java: 'Java',
  haskell: 'Haskell',
};

const STOP_WORDS = new Set([
  'find', 'me', 'show', 'search', 'for', 'tools', 'tool', 'apps', 'app',
  'applications', 'application', 'software', 'projects', 'project', 'repositories',
  'repository', 'repos', 'built', 'with', 'using', 'that', 'could', 'can', 'into',
  'an', 'a', 'the', 'to', 'of', 'in', 'and', 'or', 'alternatives', 'alternative',
  'commercial', 'open-source', 'open', 'source', 'involving', 'improve', 'be',
  'combined', 'workflow', 'systems', 'system', 'need', 'want',
]);

export function parseNaturalLanguageQuery(rawQuery: string): ParsedSearchFilters {
  const q = rawQuery.trim();
  const lower = q.toLowerCase();
  const categories = new Set<string>();
  const capabilities = new Set<string>();
  const appliedRules: string[] = [];

  let language: string | undefined;
  let license: string | undefined;
  let selfHostable: boolean | undefined;
  let commercialFriendly: boolean | undefined;
  let discoveryMode: string | undefined;
  let maxStars: number | undefined;
  let minStars: number | undefined;

  for (const [token, langName] of Object.entries(LANGUAGE_MAP)) {
    const regex = new RegExp(`\\b${token.replace('+', '\\+')}\\b`, 'i');
    if (regex.test(lower)) {
      language = langName;
      appliedRules.push(`Language: ${langName}`);
      break;
    }
  }

  if (/\blocal[- ]first\b|\boffline\b|\bon[- ]device\b|\blocal\b/.test(lower)) {
    capabilities.add('local-first');
    capabilities.add('local-inference');
    appliedRules.push('Capability: Local-first / On-device');
  }
  if (/\bself[- ]host(ed|ing)?\b/.test(lower)) {
    selfHostable = true;
    appliedRules.push('Deployment: Self-hostable');
  }
  if (/\bcommercial\b|\bpermissive\b/.test(lower)) {
    commercialFriendly = true;
    appliedRules.push('License: Permissive commercial terms');
  }
  if (/\bmit\b/.test(lower)) {
    license = 'MIT';
    appliedRules.push('License: MIT');
  } else if (/\bapache\b/.test(lower)) {
    license = 'Apache-2.0';
    appliedRules.push('License: Apache-2.0');
  }

  if (/\bunusual\b|\bweird\b|\bexperimental\b/.test(lower)) {
    discoveryMode = 'weird-useful';
    appliedRules.push('Mode: Experimental / Unusual');
  }

  if (/\bhidden gem\b|\bunder 1,?000\b|\bfewer than 1,?000\b/.test(lower)) {
    maxStars = 1000;
    appliedRules.push('Stars: < 1,000');
  } else if (/\bunder 5,?000\b/.test(lower)) {
    maxStars = 5000;
    appliedRules.push('Stars: < 5,000');
  }

  if (/\bai\b|\bllm\b|\bagent\b|\bresearch platform\b/.test(lower)) {
    categories.add('Artificial Intelligence');
    categories.add('Local AI');
    categories.add('AI Agents');
    appliedRules.push('Categories: AI & Agents');
  }
  if (/\bvisual programming\b|\bnode\b|\bvisual editor\b|\bcanvas\b|\bdiagram|\bworkflow editor\b/.test(lower)) {
    capabilities.add('visual-editor');
    capabilities.add('node-graph');
    appliedRules.push('Capability: Visual / Node Editor');
  }
  if (/\bdesign\b|\bui\b|\bfigma\b|\bgraphics\b|\bvector\b/.test(lower)) {
    categories.add('UI/UX and Design');
    categories.add('Photography and Graphics');
    appliedRules.push('Categories: Design & Graphics');
  }
  if (/\bbusiness\b|\berp\b|\bcrm\b|\bmanagement\b|\baccounting\b|\binventory\b/.test(lower)) {
    categories.add('Business Applications');
    categories.add('CRM and ERP');
    categories.add('Finance and Accounting');
    appliedRules.push('Categories: Business & CRM/ERP');
  }
  if (/\bcomputer vision\b|\bvision\b|\bocr\b|\bdetection\b/.test(lower)) {
    capabilities.add('computer-vision');
    capabilities.add('ocr');
    categories.add('Machine Learning');
    appliedRules.push('Capability: Computer Vision / OCR');
  }
  if (/\bdesktop\b|\blightweight\b/.test(lower)) {
    categories.add('Desktop Applications');
    if (/\blightweight\b/.test(lower)) capabilities.add('lightweight-desktop');
    appliedRules.push('Category: Desktop Applications');
  }
  if (/\bvideo\b|\baudio\b|\bediting\b/.test(lower)) {
    categories.add('Video and Audio');
    appliedRules.push('Category: Video & Audio');
  }
  if (/\bmap\b|\bgis\b|\bgeospatial\b/.test(lower)) {
    categories.add('GIS and Mapping');
    appliedRules.push('Category: GIS & Mapping');
  }
  if (/\b3d\b|\bcad\b|\banimation\b/.test(lower)) {
    categories.add('3D and Animation');
    appliedRules.push('Category: 3D & Animation');
  }

  const keywords = lower
    .replace(/[^a-z0-9+.#-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w) && !LANGUAGE_MAP[w]);

  return {
    keywords,
    categories: Array.from(categories),
    capabilities: Array.from(capabilities),
    language,
    license,
    selfHostable,
    commercialFriendly,
    discoveryMode,
    maxStars,
    minStars,
    appliedRules,
  };
}

export interface EdgeCompatibilityResult {
  source: string;
  target: string;
  classification: CompatibilityClassification;
  reason: string;
  licenseNote: string;
  licenseWarning: string | null;
  technicalWarnings: string[];
  requiresLegalReview: boolean;
}

export function analyzePairCompatibility(
  a: RepositoryRecord,
  b: RepositoryRecord
): EdgeCompatibilityResult {
  const langA = (a.primaryLanguage || '').toLowerCase();
  const langB = (b.primaryLanguage || '').toLowerCase();
  const capsA = new Set(a.capabilities.map((c) => c.toLowerCase()));
  const capsB = new Set(b.capabilities.map((c) => c.toLowerCase()));
  const intsA = a.repoDna.externalIntegrations.join(' ').toLowerCase();
  const intsB = b.repoDna.externalIntegrations.join(' ').toLowerCase();
  const depsA = new Set((a.repoDna.primaryDependencies || []).map((d) => d.toLowerCase()));
  const depsB = new Set((b.repoDna.primaryDependencies || []).map((d) => d.toLowerCase()));

  const known =
    a.connections.find((c) => c.targetFullName.toLowerCase() === b.fullName.toLowerCase()) ||
    b.connections.find((c) => c.targetFullName.toLowerCase() === a.fullName.toLowerCase());

  let classification: CompatibilityClassification = 'Custom implementation required';
  let reason = `Distinct runtimes (${a.primaryLanguage ?? 'Unknown'} and ${b.primaryLanguage ?? 'Unknown'}) require a dedicated boundary service or CLI wrapper.`;

  if (known && (known.type === 'integrates_with' || known.type === 'benefits_from')) {
    classification = 'Verified integration';
    reason = known.reason;
  } else if (
    (intsA.includes('rest') || intsA.includes('api') || intsA.includes('openai') || intsA.includes('sdk') || capsA.has('rest-api') || capsA.has('graphql-api')) &&
    (intsB.includes('rest') || intsB.includes('api') || intsB.includes('openai') || intsB.includes('sdk') || capsB.has('rest-api') || capsB.has('webhooks'))
  ) {
    classification = 'Documented API or SDK';
    reason = 'Both repositories expose or consume documented HTTP/REST, OpenAI-compatible, or SDK interfaces.';
  } else if (
    langA &&
    langA === langB &&
    ['typescript', 'javascript', 'python', 'rust', 'go'].includes(langA)
  ) {
    classification = 'Verified integration';
    reason = `Shared ${a.primaryLanguage} ecosystem allows direct package/module composition within one runtime.`;
  } else if (
    (capsA.has('markdown-conversion') || capsA.has('markdown-notes') || capsA.has('parquet-querying') || capsA.has('json-grammar') || capsA.has('vector-tiles') || (a.repoDna.dataStorageRequirements && b.repoDna.dataStorageRequirements && a.repoDna.dataStorageRequirements.toLowerCase().includes('postgres') && b.repoDna.dataStorageRequirements.toLowerCase().includes('postgres'))) ||
    (capsB.has('markdown-conversion') || capsB.has('markdown-publishing') || capsB.has('analytical-sql') || capsB.has('geospatial-mapping') || capsB.has('rag-pipelines'))
  ) {
    classification = 'Adapter required';
    reason = 'Components exchange standard file/wire formats or SQL schemas (Markdown, JSON, Parquet/Arrow, PostgreSQL, or PMTiles) via a thin adapter.';
  } else if (a.selfHostable || b.selfHostable) {
    classification = 'Adapter required';
    reason = `Side-by-side self-hosted services require a thin HTTP/IPC adapter translating payloads between ${a.primaryLanguage ?? 'service A'} and ${b.primaryLanguage ?? 'service B'}.`;
  } else if (!a.primaryLanguage || !b.primaryLanguage) {
    classification = 'Hypothetical relationship';
    reason = 'Runtime or interface metadata is incomplete—sync repository manifests from GitHub before committing to this boundary.';
  }

  const technicalWarnings: string[] = [];
  if (langA && langB && langA !== langB) {
    technicalWarnings.push(`Language/runtime mismatch (${a.primaryLanguage} vs ${b.primaryLanguage}): avoid in-process FFI; bridge over HTTP, queue, or CLI.`);
  }
  const sharedUnknownDeps = Array.from(depsA).filter((d) => !d.includes('unknown') && depsB.has(d));
  if (sharedUnknownDeps.length > 0) {
    technicalWarnings.push(`Shared dependency surface (${sharedUnknownDeps.join(', ')}): align major versions during bundling.`);
  }
  if (a.selfHostable && b.selfHostable) {
    technicalWarnings.push('Both components ship independent runtime services: plan container orchestration, port mapping, and shared secrets.');
  }
  if (a.archived || b.archived) {
    technicalWarnings.push('Archived repository warning: security patches and upstream dependency updates are frozen.');
  }
  if (a.categories.some((c) => /ai|vision|inference/i.test(c)) && b.categories.some((c) => /ai|vision|inference/i.test(c))) {
    technicalWarnings.push('Resource contention risk: co-locating two ML/inference workloads can exhaust VRAM/RAM on a single node.');
  }

  const licA = classifyLicenseCategory(a.spdxId, a.licenseName, a.licenseStatus);
  const licB = classifyLicenseCategory(b.spdxId, b.licenseName, b.licenseStatus);

  let licenseNote = `Permissive baseline (${a.spdxId ?? a.licenseName ?? 'Unknown'} + ${b.spdxId ?? b.licenseName ?? 'Unknown'}).`;
  let licenseWarning: string | null = null;
  const requiresLegalReview = licA.requiresLegalReview || licB.requiresLegalReview;

  if (licA.category === 'Copyleft' || licB.category === 'Copyleft') {
    licenseWarning = `Copyleft conflict risk (${a.spdxId ?? a.licenseName} + ${b.spdxId ?? b.licenseName}): isolate GPL/AGPL code behind strict process or network boundaries and seek legal review before proprietary or SaaS distribution.`;
    licenseNote = licenseWarning;
  } else if (
    licA.category === 'No licence detected' ||
    licB.category === 'No licence detected' ||
    licA.category === 'Unknown' ||
    licB.category === 'Unknown'
  ) {
    licenseWarning = `Unverified or missing licence (${a.fullName}: ${licA.category}, ${b.fullName}: ${licB.category}) — do not assume commercial permission until confirmed in GitHub LICENSE files.`;
    licenseNote = licenseWarning;
  } else if (licA.category === 'Custom' || licB.category === 'Custom') {
    licenseWarning = `Custom / source-available terms detected (${a.spdxId ?? a.licenseName} + ${b.spdxId ?? b.licenseName}): inspect commercial hosting restrictions.`;
    licenseNote = licenseWarning;
  } else if (licA.category === 'Weak copyleft' || licB.category === 'Weak copyleft') {
    licenseWarning = `Weak copyleft notice (${a.spdxId ?? a.licenseName} + ${b.spdxId ?? b.licenseName}): preserve source access for modified library files.`;
    licenseNote = licenseWarning;
  }

  return {
    source: a.fullName,
    target: b.fullName,
    classification,
    reason,
    licenseNote,
    licenseWarning,
    technicalWarnings,
    requiresLegalReview,
  };
}

export interface RepoRelationshipMatch {
  repo: RepositoryRecord;
  dimensions: Exclude<RelationshipDimension, 'all'>[];
  reasons: string[];
  provenance: 'observed' | 'inferred';
  score: number;
}

export function computeRepoRelationships(
  target: RepositoryRecord,
  catalog: RepositoryRecord[],
  dimension: RelationshipDimension = 'all'
): RepoRelationshipMatch[] {
  const targetLang = (target.primaryLanguage || '').toLowerCase();
  const targetCaps = new Set(target.capabilities.map((c) => c.toLowerCase()));
  const targetCats = new Set(target.categories.map((c) => c.toLowerCase()));
  const targetDeps = new Set(
    (target.repoDna.primaryDependencies || [])
      .map((d) => d.toLowerCase())
      .filter((d) => !d.includes('unknown'))
  );
  const targetArch = (target.repoDna.architectureType || '').toLowerCase();
  const targetInts = new Map(target.connections.map((c) => [c.targetFullName.toLowerCase(), c]));

  const matches: RepoRelationshipMatch[] = [];

  for (const other of catalog) {
    if (other.fullName === target.fullName) continue;
    const dims: Exclude<RelationshipDimension, 'all'>[] = [];
    const reasons: string[] = [];
    let isObserved = false;
    let score = 0;

    // 1. Existing integrations / explicit graph links
    const forward = targetInts.get(other.fullName.toLowerCase());
    const reverse = other.connections.find((c) => c.targetFullName.toLowerCase() === target.fullName.toLowerCase());
    if (forward && (forward.type === 'integrates_with' || forward.type === 'used_alongside' || forward.type === 'benefits_from')) {
      dims.push('existing_integrations');
      reasons.push(`Observed link: ${forward.reason}`);
      isObserved = true;
      score += 10;
    } else if (reverse && (reverse.type === 'integrates_with' || reverse.type === 'used_alongside' || reverse.type === 'benefits_from')) {
      dims.push('existing_integrations');
      reasons.push(`Observed link: ${reverse.reason}`);
      isObserved = true;
      score += 9;
    }

    // 2. Similar functionality
    if (
      (forward && (forward.type === 'similar' || forward.type === 'alternative')) ||
      (reverse && (reverse.type === 'similar' || reverse.type === 'alternative')) ||
      other.primaryCategory === target.primaryCategory
    ) {
      dims.push('similar_functionality');
      reasons.push(
        forward?.reason ||
          reverse?.reason ||
          `Both operate in ${target.primaryCategory}.`
      );
      score += 7;
    }

    // 3. Shared language
    if (targetLang && (other.primaryLanguage || '').toLowerCase() === targetLang) {
      dims.push('shared_language');
      reasons.push(`Both primarily built in ${target.primaryLanguage}.`);
      score += 4;
    }

    // 4. Shared dependencies
    const otherDeps = (other.repoDna.primaryDependencies || [])
      .map((d) => d.toLowerCase())
      .filter((d) => !d.includes('unknown'));
    const sharedDeps = otherDeps.filter((d) => targetDeps.has(d));
    if (sharedDeps.length > 0) {
      dims.push('shared_dependencies');
      reasons.push(`Observed shared dependencies: ${sharedDeps.join(', ')}.`);
      isObserved = true;
      score += 6;
    }

    // 5. Related categories
    const sharedCats = other.categories.filter((c) => targetCats.has(c.toLowerCase()));
    if (sharedCats.length > 0) {
      dims.push('related_categories');
      reasons.push(`Shared domain: ${sharedCats.join(', ')}.`);
      score += 4;
    }

    // 6. Similar architecture
    const otherArch = (other.repoDna.architectureType || '').toLowerCase();
    const archTokens = ['cli', 'async', 'distributed', 'local-first', 'embedded', 'monorepo', 'microkernel', 'webgl', 'canvas', 'rust', 'sqlite', 'docker', 'api'];
    const sharedArch = archTokens.filter((tok) => targetArch.includes(tok) && otherArch.includes(tok));
    if (sharedArch.length > 0) {
      dims.push('similar_architecture');
      reasons.push(`Inferred architecture overlap (${sharedArch.slice(0, 2).join(', ')}).`);
      score += 4;
    }

    // 7. Complementary capabilities
    const sharedCaps = other.capabilities.filter((c) => targetCaps.has(c.toLowerCase()));
    if (other.primaryCategory !== target.primaryCategory && (sharedCaps.length > 0 || (forward && forward.type === 'related_problem'))) {
      dims.push('complementary_capabilities');
      reasons.push(
        sharedCaps.length > 0
          ? `Complementary cross-category capabilities: ${sharedCaps.join(', ')}.`
          : `Complementary domain pairing (${other.primaryCategory}).`
      );
      score += 5;
    }

    if (dims.length === 0) continue;
    if (dimension !== 'all' && !dims.includes(dimension)) continue;

    matches.push({
      repo: other,
      dimensions: Array.from(new Set(dims)),
      reasons: Array.from(new Set(reasons)),
      provenance: isObserved ? 'observed' : 'inferred',
      score,
    });
  }

  return matches.sort((a, b) => b.score - a.score || b.repo.stars - a.repo.stars).slice(0, 18);
}

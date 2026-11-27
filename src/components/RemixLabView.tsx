import React, { useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  Check,
  Copy,
  Download,
  FolderPlus,
  Globe,
  Layers,
  List,
  MessageSquare,
  Network,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { useTheme } from '../contexts/ThemeContext.tsx';
import { TECH_STACK_RECIPES } from '../data/recipes.ts';
import { downloadMarkdown, printCurrentReport } from '../utils/exportUtils.ts';
import { callCustomLocalAiEndpoint } from '../utils/customAiClient.ts';
import {
  COMPATIBILITY_CLASSIFICATIONS,
  classifyLicenseCategory,
  normalizeCompatibilityClassification,
  normalizeRemixVariation,
} from '../utils/licenseUtils.ts';
import type {
  CompatibilityClassification,
  FeasibilityAssessment,
  FeasibilityVerdict,
  RemixSpecification,
  RemixVariation,
  RepositoryRecord,
  WorkspaceCommentRecord,
} from '../types/repoverse.ts';

interface RepoNodeData extends Record<string, unknown> {
  kind: 'repo' | 'requirement';
  fullName?: string;
  label: string;
  purpose: string;
  tech: string;
  capabilities: string[];
  license: string;
  groupLabel?: string;
}

function RemixCanvasNode({ data }: NodeProps<Node<RepoNodeData>>) {
  const isReq = data.kind === 'requirement';
  return (
    <div
      className={`w-64 rounded-xl border p-3.5 text-left ${
        isReq
          ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#FAF8F4] dark:bg-[#24211E]'
          : 'border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]'
      }`}
    >
      <Handle type="target" position={Position.Left} className="!w-2.5 !h-2.5 !bg-[#B45309]" />
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-[#78716C] dark:text-[#A8A29E]">
          <span>{isReq ? 'Custom Requirement' : data.tech}</span>
          <span>{data.license}</span>
        </div>
        <div className="font-mono text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB] truncate">
          {data.label}
        </div>
        <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E] line-clamp-2 leading-snug">
          {data.purpose}
        </p>
        {data.capabilities.length > 0 && (
          <div className="text-[10px] font-mono text-[#B45309] dark:text-[#F59E0B] truncate">
            {data.capabilities.slice(0, 2).join(' · ')}
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Right} className="!w-2.5 !h-2.5 !bg-[#15803D]" />
    </div>
  );
}

const nodeTypes = { remixNode: RemixCanvasNode };

const VARIATIONS: Array<{ id: RemixVariation; label: string; hint: string }> = [
  { id: 'minimum_viable', label: 'Minimum Viable', hint: 'Narrowest shippable boundary' },
  { id: 'lowest_cost', label: 'Lowest Cost', hint: 'Minimal compute & zero SaaS spend' },
  { id: 'local_first', label: 'Local-First', hint: 'Runs offline on user hardware' },
  { id: 'self_hosted', label: 'Self-Hosted', hint: 'Containerized private deployment' },
  { id: 'enterprise_oriented', label: 'Enterprise-Oriented', hint: 'RBAC, SSO, auditability & SLAs' },
  { id: 'experimental', label: 'Experimental', hint: 'Novel cross-domain composition' },
];

const WORKFLOW_STEPS = [
  { num: 1, label: 'Goal' },
  { num: 2, label: 'Select Repos' },
  { num: 3, label: 'Compatibility' },
  { num: 4, label: 'Architecture' },
  { num: 5, label: 'Risks & Security' },
  { num: 6, label: 'Licence' },
  { num: 7, label: 'MVP & Roadmap' },
  { num: 8, label: 'Save & Export' },
];

const FEASIBILITY_VERDICTS: FeasibilityVerdict[] = [
  'Confirmed compatibility',
  'Plausible compatibility',
  'Requires investigation',
  'Known incompatibility',
];

export function RemixLabView() {
  const { user, authFetch } = useAuth();
  const {
    catalogRepos,
    remixSeedRepoNames,
    remixInitialGoal,
    savedRemixes,
    saveRemixToDb,
    deleteRemixFromDb,
    notify,
  } = useWorkspace();
  const { aiSettings, resolvedTheme } = useTheme();

  const repoMap = useMemo(() => new Map(catalogRepos.map((r) => [r.fullName, r])), [catalogRepos]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<RepoNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [canvasMode, setCanvasMode] = useState<'canvas' | 'list'>('canvas');

  const [activeRemixId, setActiveRemixId] = useState<number | undefined>(undefined);
  const [title, setTitle] = useState('Modular Open-Source Architecture');
  const [variation, setVariation] = useState<RemixVariation>('minimum_viable');
  const [customRequirements, setCustomRequirements] = useState(remixInitialGoal || '');
  const [notes, setNotes] = useState('');
  const [groups, setGroups] = useState<string[]>(['Core Pipeline']);

  const [repoToAdd, setRepoToAdd] = useState('');
  const [reqNoteText, setReqNoteText] = useState('');
  const [groupInput, setGroupInput] = useState('');

  const [compatibilityPairs, setCompatibilityPairs] = useState<
    Array<{
      source: string;
      target: string;
      classification: CompatibilityClassification;
      reason: string;
      licenseWarning: string | null;
      technicalWarnings?: string[];
      requiresLegalReview?: boolean;
    }>
  >([]);

  const [specification, setSpecification] = useState<RemixSpecification | null>(null);
  const [synthesizing, setSynthesizing] = useState(false);

  const [feasibility, setFeasibility] = useState<FeasibilityAssessment | null>(null);
  const [evaluatingFeasibility, setEvaluatingFeasibility] = useState(false);
  const [overrideDim, setOverrideDim] = useState('Integration Boundary');
  const [overrideVerdict, setOverrideVerdict] = useState<FeasibilityVerdict>('Plausible compatibility');
  const [overrideNote, setOverrideNote] = useState('');

  const [isPublic, setIsPublic] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [comments, setComments] = useState<WorkspaceCommentRecord[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const buildNodeFromRepo = (repo: RepositoryRecord, index: number): Node<RepoNodeData> => {
    const lic = classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus);
    return {
      id: `repo-${repo.fullName}`,
      type: 'remixNode',
      position: { x: 40 + (index % 2) * 320, y: 40 + Math.floor(index / 2) * 165 },
      data: {
        kind: 'repo',
        fullName: repo.fullName,
        label: repo.fullName,
        purpose: repo.editorialSummary || repo.description,
        tech: repo.primaryLanguage || repo.primaryCategory,
        capabilities: repo.capabilities,
        license: repo.spdxId || lic.category,
      },
    };
  };

  useEffect(() => {
    if (catalogRepos.length === 0 || remixSeedRepoNames.length === 0) return;
    if (nodes.length > 0 && activeRemixId) return;

    const initialNodes: Node<RepoNodeData>[] = [];
    remixSeedRepoNames.forEach((fn, idx) => {
      const r = repoMap.get(fn);
      if (r) initialNodes.push(buildNodeFromRepo(r, idx));
    });
    const initialEdges: Edge[] = initialNodes.slice(0, -1).map((n, i) => ({
      id: `e-${n.id}-${initialNodes[i + 1].id}`,
      source: n.id,
      target: initialNodes[i + 1].id,
      animated: true,
    }));
    setNodes(initialNodes);
    setEdges(initialEdges);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remixSeedRepoNames, catalogRepos]);

  useEffect(() => {
    if (remixInitialGoal) setCustomRequirements(remixInitialGoal);
  }, [remixInitialGoal]);

  const canvasRepoNames = useMemo(
    () =>
      nodes
        .filter((n) => n.data.kind === 'repo' && n.data.fullName)
        .map((n) => n.data.fullName as string),
    [nodes]
  );

  const canvasKey = canvasRepoNames.join(',');

  useEffect(() => {
    if (canvasRepoNames.length < 2) {
      setCompatibilityPairs([]);
      return;
    }
    fetch('/api/ai/compatibility', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoFullNames: canvasRepoNames }),
    })
      .then((r) => r.json())
      .then((d) => {
        const pairs = (d.pairs ?? []).map((p: any) => ({
          ...p,
          classification: normalizeCompatibilityClassification(p.classification),
        }));
        setCompatibilityPairs(pairs);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasKey]);

  useEffect(() => {
    if (!activeRemixId || !user) {
      setComments([]);
      return;
    }
    authFetch(`/api/comments/remix/${activeRemixId}`)
      .then((r) => (r.ok ? r.json() : { comments: [] }))
      .then((d) => setComments(d.comments ?? []))
      .catch(() => setComments([]));
  }, [activeRemixId, user, authFetch]);

  const onConnect = (params: Connection) => {
    const sourceName = params.source?.replace(/^repo-/, '') ?? '';
    const targetName = params.target?.replace(/^repo-/, '') ?? '';
    const matchedPair = compatibilityPairs.find(
      (p) =>
        (p.source === sourceName && p.target === targetName) ||
        (p.target === sourceName && p.source === targetName)
    );
    const label = matchedPair?.classification ?? 'Documented API or SDK';
    setEdges((eds) =>
      addEdge(
        {
          ...params,
          animated: true,
          label,
          data: { classification: label },
        },
        eds
      )
    );
  };

  const handleUpdatePairClassification = (
    source: string,
    target: string,
    nextClassification: CompatibilityClassification
  ) => {
    setCompatibilityPairs((prev) =>
      prev.map((p) =>
        p.source === source && p.target === target ? { ...p, classification: nextClassification } : p
      )
    );
    setEdges((prev) =>
      prev.map((edge) => {
        const s = edge.source.replace(/^repo-/, '');
        const t = edge.target.replace(/^repo-/, '');
        if ((s === source && t === target) || (s === target && t === source)) {
          return {
            ...edge,
            label: nextClassification,
            data: { ...(edge.data ?? {}), classification: nextClassification },
          };
        }
        return edge;
      })
    );
  };

  const handleEdgeClick = (_event: React.MouseEvent, edge: Edge) => {
    const current = normalizeCompatibilityClassification(
      (edge.data as { classification?: string } | undefined)?.classification ||
        (typeof edge.label === 'string' ? edge.label : undefined)
    );
    const idx = COMPATIBILITY_CLASSIFICATIONS.indexOf(current);
    const next = COMPATIBILITY_CLASSIFICATIONS[(idx + 1) % COMPATIBILITY_CLASSIFICATIONS.length];
    const s = edge.source.replace(/^repo-/, '');
    const t = edge.target.replace(/^repo-/, '');
    setEdges((prev) =>
      prev.map((item) =>
        item.id === edge.id
          ? { ...item, label: next, data: { ...(item.data ?? {}), classification: next } }
          : item
      )
    );
    setCompatibilityPairs((prev) =>
      prev.map((p) =>
        (p.source === s && p.target === t) || (p.source === t && p.target === s)
          ? { ...p, classification: next }
          : p
      )
    );
    notify(`Link classification set to "${next}".`);
  };

  const handleAddRepoNode = (fullName: string) => {
    const repo = repoMap.get(fullName);
    if (!repo) return;
    if (nodes.some((n) => n.data.fullName === fullName)) {
      notify(`${fullName} is already placed on the canvas.`);
      return;
    }
    setNodes((prev) => [...prev, buildNodeFromRepo(repo, prev.length)]);
    setRepoToAdd('');
  };

  const handleRemoveNode = (nodeId: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
  };

  const handleAddRequirementNode = () => {
    if (!reqNoteText.trim()) return;
    const node: Node<RepoNodeData> = {
      id: `req-${Date.now()}`,
      type: 'remixNode',
      position: { x: 140 + (nodes.length % 3) * 140, y: 120 + nodes.length * 40 },
      data: {
        kind: 'requirement',
        label: 'Requirement / Note',
        purpose: reqNoteText.trim(),
        tech: 'Spec Constraint',
        capabilities: [],
        license: 'N/A',
      },
    };
    setNodes((prev) => [...prev, node]);
    setReqNoteText('');
  };

  const handleLoadRecipe = (recipeId: string) => {
    const recipe = TECH_STACK_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    const nextNodes: Node<RepoNodeData>[] = [];
    recipe.repoFullNames.forEach((fn, idx) => {
      const r = repoMap.get(fn);
      if (r) nextNodes.push(buildNodeFromRepo(r, idx));
    });
    const nextEdges: Edge[] = nextNodes.slice(0, -1).map((n, i) => ({
      id: `e-${n.id}-${nextNodes[i + 1].id}`,
      source: n.id,
      target: nextNodes[i + 1].id,
      animated: true,
    }));
    setNodes(nextNodes);
    setEdges(nextEdges);
    setTitle(recipe.title);
    setCustomRequirements(recipe.objective);
    setActiveRemixId(undefined);
    setSpecification(null);
    notify(`Loaded "${recipe.title}" onto Remix Lab canvas.`, 'success');
  };

  const handleSynthesize = async (targetVariation: RemixVariation = variation) => {
    if (canvasRepoNames.length < 2) {
      notify('Add at least two repositories to the canvas before synthesizing a blueprint.', 'warning');
      return;
    }
    setVariation(targetVariation);
    setSynthesizing(true);
    try {
      const selectedRepos = canvasRepoNames
        .map((fn) => repoMap.get(fn))
        .filter((r): r is RepositoryRecord => Boolean(r));

      if (aiSettings.provider === 'custom' && aiSettings.customEndpoint) {
        const raw = await callCustomLocalAiEndpoint(
          aiSettings,
          'You are a systems architect. Return valid JSON matching keys: projectName, productConcept, problemBeingSolved, targetUsers, whyRepositoriesFit, roleOfEachRepository (array of {repoFullName, role}), proposedSystemArchitecture, dataFlow, suggestedImplementationStack (string[]), potentialTechnicalConflicts (string[]), licenseCompatibilityConsiderations (string[]), securityConsiderations (string[]), estimatedComplexity, mvpScope (string[]), developmentPhases (array of {phase, deliverables}), commercialOpportunities (string[]), alternativeCombinations (string[]). Reference ONLY the provided repositories.',
          `Combine these repositories for variation "${targetVariation}". Custom requirements: ${customRequirements}\nRepos:\n${JSON.stringify(
            selectedRepos.map((r) => ({
              fullName: r.fullName,
              description: r.description,
              language: r.primaryLanguage,
              license: r.spdxId ?? r.licenseName,
              capabilities: r.capabilities,
            }))
          )}`
        );
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          setSpecification({
            ...parsed,
            integrationRequirements: compatibilityPairs.map((p) => ({
              source: p.source,
              target: p.target,
              classification: p.classification,
              reason: p.reason,
            })),
            generatedBy: 'custom_endpoint',
            evidenceNotes: ['Generated by configured custom OpenAI-compatible endpoint. Verify before implementation.'],
          });
          setSynthesizing(false);
          return;
        }
      }

      const res = await fetch('/api/ai/remix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoFullNames: canvasRepoNames,
          variation: targetVariation,
          customRequirements,
          useAi: aiSettings.provider !== 'offline',
        }),
      });
      const data = await res.json();
      if (res.ok && data.specification) {
        setSpecification(data.specification);
        notify(`Synthesized ${targetVariation.replace('_', ' ')} Remix blueprint.`, 'success');
      } else {
        notify(data.error || 'Could not synthesize Remix blueprint.', 'warning');
      }
    } catch (err: any) {
      notify(err?.message || 'Synthesis fell back or failed.', 'warning');
    } finally {
      setSynthesizing(false);
    }
  };

  const handleEvaluateFeasibility = async (
    overrides: FeasibilityAssessment['manualOverrides'] = feasibility?.manualOverrides ?? []
  ) => {
    if (canvasRepoNames.length < 2) {
      notify('Add at least two repositories to run the Build Feasibility Engine.', 'warning');
      return;
    }
    setEvaluatingFeasibility(true);
    try {
      const res = await fetch('/api/ai/feasibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoFullNames: canvasRepoNames,
          goal: [title.trim(), customRequirements.trim()].filter(Boolean).join(': '),
          constraints: notes.trim(),
          manualOverrides: overrides,
        }),
      });
      const data = await res.json();
      if (res.ok && data.feasibility) {
        setFeasibility(data.feasibility);
        notify('Updated Build Feasibility assessment.', 'success');
      } else {
        notify(data.error || 'Could not evaluate build feasibility.', 'warning');
      }
    } catch (err: any) {
      notify(err?.message || 'Build feasibility evaluation failed.', 'warning');
    } finally {
      setEvaluatingFeasibility(false);
    }
  };

  const handleAddFeasibilityOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feasibility || !overrideNote.trim()) return;
    const nextOverride = {
      id: `${Date.now()}`,
      dimension: overrideDim.trim() || 'Architecture',
      verdict: overrideVerdict,
      note: overrideNote.trim(),
      updatedAt: new Date().toISOString(),
    };
    const nextOverrides = [
      ...feasibility.manualOverrides.filter((o) => o.dimension !== nextOverride.dimension),
      nextOverride,
    ];
    setFeasibility({
      ...feasibility,
      manualOverrides: nextOverrides,
    });
    setOverrideNote('');
    notify(`Recorded manual feasibility override for ${nextOverride.dimension}.`, 'success');
  };

  const handleSaveWorkspace = async (nextPublicState: boolean = isPublic) => {
    const saved = await saveRemixToDb({
      id: activeRemixId,
      title,
      variation,
      customRequirements,
      notes,
      nodes,
      edges,
      groups,
      specification,
      feasibility,
      isPublic: nextPublicState,
    });
    if (saved) {
      setActiveRemixId(saved.id);
      setIsPublic(Boolean(saved.isPublic));
      setShareToken(saved.shareToken ?? null);
    }
  };

  const handleTogglePublicShare = async () => {
    const targetPublic = !isPublic;
    setIsPublic(targetPublic);
    await handleSaveWorkspace(targetPublic);
  };

  const handleCopyShareLink = async () => {
    if (!shareToken) return;
    const url = `${window.location.origin}/?share=remix:${shareToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      notify('Copied read-only Remix share link.', 'success');
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      notify(url);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRemixId || !commentDraft.trim()) return;
    setPostingComment(true);
    try {
      const res = await authFetch('/api/comments', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'remix',
          targetId: activeRemixId,
          content: commentDraft.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setComments((prev) => [data.comment, ...prev]);
        setCommentDraft('');
      } else {
        notify('Could not post annotation.', 'warning');
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handleLoadSavedRemix = (rId: number) => {
    const target = savedRemixes.find((r) => r.id === rId);
    if (!target) return;
    setActiveRemixId(target.id);
    setTitle(target.title);
    setVariation(normalizeRemixVariation(target.variation));
    setCustomRequirements(target.customRequirements || '');
    setNotes(target.notes || '');
    setNodes(Array.isArray(target.nodes) ? target.nodes : []);
    setEdges(Array.isArray(target.edges) ? target.edges : []);
    setGroups(Array.isArray(target.groups) ? target.groups : []);
    setSpecification(target.specification || null);
    setFeasibility(target.feasibility || null);
    setIsPublic(Boolean(target.isPublic));
    setShareToken(target.shareToken ?? null);
  };

  const handleExportSpecification = () => {
    if (!specification) return;
    const md = [
      `# ${specification.projectName}`,
      '',
      `> ${specification.productConcept}`,
      '',
      `**Variation:** ${variation} · **Mode:** ${specification.generatedBy}`,
      `**Problem Solved:** ${specification.problemBeingSolved}`,
      `**Target Users:** ${specification.targetUsers}`,
      `**Estimated Complexity:** ${specification.estimatedComplexity}`,
      '',
      '## Repository Roles',
      ...specification.roleOfEachRepository.map((r) => `- **${r.repoFullName}**: ${r.role}`),
      '',
      '## Proposed System Architecture',
      specification.proposedSystemArchitecture,
      '',
      `**Data Flow:** ${specification.dataFlow}`,
      '',
      '## Integration Compatibility',
      ...specification.integrationRequirements.map(
        (i) => `- **${i.source} + ${i.target}** [${i.classification}]: ${i.reason}`
      ),
      '',
      '## Technical Conflicts',
      ...specification.potentialTechnicalConflicts.map((c) => `- ${c}`),
      '',
      '## Licence Compatibility Considerations',
      ...specification.licenseCompatibilityConsiderations.map((l) => `- ${l}`),
      '',
      '## Security Considerations',
      ...specification.securityConsiderations.map((s) => `- ${s}`),
      '',
      '## MVP Scope',
      ...specification.mvpScope.map((m) => `- ${m}`),
      '',
      '## Development Phases',
      ...specification.developmentPhases.map(
        (p) => `### ${p.phase}\n${p.deliverables.map((d) => `- ${d}`).join('\n')}`
      ),
    ].join('\n');
    downloadMarkdown(`repoverse-remix-${Date.now()}.md`, md);
  };

  const completedSteps = useMemo(() => {
    const done = new Set<number>();
    if (customRequirements.trim() || title.trim()) done.add(1);
    if (canvasRepoNames.length >= 2) done.add(2);
    if (compatibilityPairs.length > 0) done.add(3);
    if (specification) {
      done.add(4);
      done.add(5);
      done.add(6);
      done.add(7);
    }
    if (activeRemixId) done.add(8);
    return done;
  }, [customRequirements, title, canvasRepoNames.length, compatibilityPairs.length, specification, activeRemixId]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B] mb-1">
            Structured System Composition Workbench
          </p>
          <h1 className="font-editorial text-3xl font-semibold">Remix Lab</h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
            Combine verified open-source repositories, audit pairwise interface compatibility and licensing, and generate grounded architectural blueprints.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => handleSaveWorkspace()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309]"
          >
            <Save className="w-3.5 h-3.5" />
            {activeRemixId ? 'Update Blueprint' : 'Save Blueprint'}
          </button>
          <button
            type="button"
            onClick={() => handleEvaluateFeasibility()}
            disabled={evaluatingFeasibility || canvasRepoNames.length < 2}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309] disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#34D399]" />
            {evaluatingFeasibility ? 'Evaluating Feasibility...' : 'Run Feasibility Engine'}
          </button>
          {specification && (
            <>
              <button
                type="button"
                onClick={handleExportSpecification}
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

      {/* 8-Step Guided Workflow Indicator */}
      <nav
        aria-label="Remix workflow progress"
        className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] px-4 py-3 overflow-x-auto no-print"
      >
        <ol className="flex items-center justify-between gap-3 min-w-[680px] text-xs">
          {WORKFLOW_STEPS.map((st) => {
            const isDone = completedSteps.has(st.num);
            return (
              <li key={st.num} className="flex items-center gap-2 whitespace-nowrap">
                <span
                  className={`w-5 h-5 rounded-full inline-flex items-center justify-center font-mono text-[11px] font-semibold ${
                    isDone
                      ? 'bg-[#15803D] dark:bg-[#34D399] text-white dark:text-[#121110]'
                      : 'bg-[#F2EFE9] dark:bg-[#24211E] text-[#57534E] dark:text-[#A8A29E]'
                  }`}
                >
                  {st.num}
                </span>
                <span className={isDone ? 'font-semibold text-[#1C1917] dark:text-[#F5F2EB]' : 'text-[#78716C] dark:text-[#A8A29E]'}>
                  {st.label}
                </span>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Top Controls: Title, Recipes, Saved Workspaces */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 no-print">
        <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 space-y-2">
          <label className="block text-xs font-semibold">1. Project Blueprint Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
          />
          <div className="flex flex-wrap gap-2 pt-1">
            {groups.map((g) => (
              <span key={g} className="text-[11px] font-mono text-[#57534E] dark:text-[#A8A29E]">
                Group: {g}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 space-y-2">
          <label className="block text-xs font-semibold">Starter Stacks &amp; Saved Blueprints</label>
          <select
            value=""
            onChange={(e) => handleLoadRecipe(e.target.value)}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
          >
            <option value="">Load starter stack recipe...</option>
            {TECH_STACK_RECIPES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} ({r.repoFullNames.length} repos)
              </option>
            ))}
          </select>
          {savedRemixes.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                value={activeRemixId ?? ''}
                onChange={(e) => e.target.value && handleLoadSavedRemix(Number(e.target.value))}
                className="flex-1 px-3 py-1 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                <option value="">Open saved blueprint ({savedRemixes.length})...</option>
                {savedRemixes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
              {activeRemixId && (
                <button
                  type="button"
                  onClick={() => {
                    deleteRemixFromDb(activeRemixId);
                    setActiveRemixId(undefined);
                  }}
                  className="p-1 text-[#78716C] hover:text-[#B45309]"
                  title="Delete active saved remix"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 space-y-2">
          <label className="block text-xs font-semibold">2. Add Repositories or Constraints</label>
          <select
            value={repoToAdd}
            onChange={(e) => handleAddRepoNode(e.target.value)}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
          >
            <option value="">+ Add repository node ({catalogRepos.length} available)...</option>
            {catalogRepos.map((r) => (
              <option key={r.fullName} value={r.fullName}>
                {r.fullName} ({r.primaryCategory})
              </option>
            ))}
          </select>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={reqNoteText}
              onChange={(e) => setReqNoteText(e.target.value)}
              placeholder="Custom requirement node..."
              className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
            />
            <button
              type="button"
              onClick={handleAddRequirementNode}
              className="px-2.5 py-1 text-xs rounded-lg bg-[#F2EFE9] dark:bg-[#24211E] inline-flex items-center gap-1"
            >
              <StickyNote className="w-3 h-3" />
              Add
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Node Canvas / Accessible List + Right Audit Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6">
        <div className="min-w-0 rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E5E0D8] dark:border-[#2E2A26] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium">
                Architecture Workspace · {nodes.length} nodes · {edges.length} links
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-md border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] no-print">
                <button
                  type="button"
                  onClick={() => setCanvasMode('canvas')}
                  className={`px-2 py-0.5 text-[11px] rounded inline-flex items-center gap-1 ${
                    canvasMode === 'canvas' ? 'bg-white dark:bg-[#24211E] font-medium' : 'text-[#78716C]'
                  }`}
                >
                  <Network className="w-3 h-3" />
                  Canvas
                </button>
                <button
                  type="button"
                  onClick={() => setCanvasMode('list')}
                  className={`px-2 py-0.5 text-[11px] rounded inline-flex items-center gap-1 ${
                    canvasMode === 'list' ? 'bg-white dark:bg-[#24211E] font-medium' : 'text-[#78716C]'
                  }`}
                >
                  <List className="w-3 h-3" />
                  Component List
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 no-print">
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={groupInput}
                  onChange={(e) => setGroupInput(e.target.value)}
                  placeholder="New group label"
                  className="px-2 py-1 text-[11px] rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] w-28"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (groupInput.trim()) {
                      setGroups((g) => [...g, groupInput.trim()]);
                      setGroupInput('');
                    }
                  }}
                  className="px-2 py-1 text-[11px] rounded bg-[#F2EFE9] dark:bg-[#24211E] inline-flex items-center gap-1"
                >
                  <FolderPlus className="w-3 h-3" />
                  Group
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNodes([]);
                  setEdges([]);
                  setSpecification(null);
                  setFeasibility(null);
                }}
                className="text-[11px] text-[#78716C] hover:text-[#B45309]"
              >
                Clear
              </button>
            </div>
          </div>

          {canvasMode === 'canvas' ? (
            <div className="h-[340px] sm:h-[460px] relative">
              {nodes.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <Layers className="w-8 h-8 text-[#B45309] dark:text-[#F59E0B]" />
                  <p className="text-sm font-medium">No repositories placed yet</p>
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E] max-w-md">
                    Add two or more repositories above or load a starter recipe to map connections and audit compatibility.
                  </p>
                </div>
              ) : (
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={nodeTypes}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={onConnect}
                  onEdgeClick={handleEdgeClick}
                  className={resolvedTheme === 'dark' ? 'bg-[#121110]' : 'bg-[#FAF8F4]'}
                  fitView
                >
                  <Background gap={18} size={1} />
                  <Controls />
                  <MiniMap className="hidden sm:block" />
                </ReactFlow>
              )}
            </div>
          ) : (
            <div className="p-5 space-y-4 min-h-[340px]">
              {nodes.length === 0 ? (
                <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">No nodes placed on the workspace yet.</p>
              ) : (
                <div className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                  {nodes.map((node) => (
                    <div key={node.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                      <div className="space-y-1">
                        <div className="font-mono font-semibold">{node.data.label}</div>
                        <p className="text-[#57534E] dark:text-[#A8A29E]">{node.data.purpose}</p>
                        <div className="text-[11px] font-mono text-[#78716C]">
                          {node.data.tech} · {node.data.license}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveNode(node.id)}
                        className="text-[#78716C] hover:text-[#B45309]"
                        aria-label={`Remove ${node.data.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Side Panel: Step 3 Compatibility + Synthesis Controls */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 space-y-3">
            <h2 className="font-editorial text-lg font-semibold flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B]" />
              3. Pairwise Compatibility Audit
            </h2>
            {compatibilityPairs.length === 0 ? (
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                Place at least 2 repositories to inspect interface boundaries, technical warnings, and licence risks.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {compatibilityPairs.map((pair) => (
                  <div
                    key={`${pair.source}-${pair.target}`}
                    className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] text-xs space-y-1.5"
                  >
                    <div className="font-mono text-[11px] font-semibold break-all">
                      {pair.source} ↔ {pair.target}
                    </div>
                    <select
                      value={pair.classification}
                      aria-label={`Compatibility classification for ${pair.source} and ${pair.target}`}
                      onChange={(e) =>
                        handleUpdatePairClassification(
                          pair.source,
                          pair.target,
                          e.target.value as CompatibilityClassification
                        )
                      }
                      className="w-full px-2 py-1 text-[11px] font-semibold rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-[#B45309] dark:text-[#F59E0B] no-print"
                    >
                      {COMPATIBILITY_CLASSIFICATIONS.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E] leading-relaxed">{pair.reason}</p>
                    {pair.technicalWarnings && pair.technicalWarnings.length > 0 && (
                      <ul className="text-[11px] text-[#57534E] dark:text-[#A8A29E] list-disc pl-4 space-y-0.5">
                        {pair.technicalWarnings.map((tw, i) => (
                          <li key={i}>{tw}</li>
                        ))}
                      </ul>
                    )}
                    {pair.licenseWarning && (
                      <p className="text-[11px] text-[#B45309] dark:text-[#F59E0B] font-medium pt-0.5">
                        Licence note: {pair.licenseWarning}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-4 space-y-3 no-print">
            <label className="block text-xs font-semibold">6 Architecture Variants</label>
            <div className="grid grid-cols-2 gap-1.5">
              {VARIATIONS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  title={v.hint}
                  onClick={() => setVariation(v.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border text-left ${
                    variation === v.id
                      ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E] text-[#B45309] dark:text-[#F59E0B]'
                      : 'border-[#E5E0D8] dark:border-[#2E2A26] text-[#57534E] dark:text-[#A8A29E]'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <label className="block text-xs font-semibold pt-1">Goal &amp; Constraints</label>
            <textarea
              rows={3}
              value={customRequirements}
              onChange={(e) => setCustomRequirements(e.target.value)}
              placeholder="e.g., Must run offline on 16GB RAM laptop with single Docker deployment..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
            />

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Workspace engineering scratchpad..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
            />

            <button
              type="button"
              onClick={() => handleSynthesize(variation)}
              disabled={synthesizing || canvasRepoNames.length < 2}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-lg bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110] hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {synthesizing ? 'Synthesizing Architecture...' : 'Generate Architecture Blueprint'}
            </button>
          </div>
        </div>
      </div>

      {/* Generated Specification (Steps 4–7) */}
      {specification && (
        <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 sm:p-8 space-y-6">
          <div className="border-b border-[#E5E0D8] dark:border-[#2E2A26] pb-4 flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#15803D] dark:text-[#34D399]">
                {specification.generatedBy === 'deterministic'
                  ? 'Deterministic Architecture Synthesis'
                  : `AI-Generated Architecture Synthesis (${specification.generatedBy})`}
              </p>
              <h2 className="font-editorial text-2xl font-semibold mt-1">{specification.projectName}</h2>
              <p className="text-sm text-[#1C1917]/90 dark:text-[#F5F2EB]/90 mt-2 max-w-3xl leading-relaxed">
                {specification.productConcept}
              </p>
            </div>
            <div className="text-xs font-mono text-[#57534E] dark:text-[#A8A29E] shrink-0">
              Complexity: {specification.estimatedComplexity}
            </div>
          </div>

          {/* 1-Click Alternative Remixes Switcher */}
          <div className="flex flex-wrap items-center gap-2 pb-4 border-b border-[#E5E0D8] dark:border-[#2E2A26] no-print">
            <span className="text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] inline-flex items-center gap-1">
              <RefreshCw className="w-3 h-3" />
              Generate Alternative Remix:
            </span>
            {VARIATIONS.map((v) => (
              <button
                key={v.id}
                type="button"
                disabled={synthesizing}
                onClick={() => handleSynthesize(v.id)}
                className={`px-2.5 py-1 text-[11px] rounded-md border ${
                  variation === v.id
                    ? 'border-[#B45309] dark:border-[#F59E0B] font-semibold text-[#B45309] dark:text-[#F59E0B]'
                    : 'border-[#E5E0D8] dark:border-[#2E2A26] text-[#57534E] dark:text-[#A8A29E] hover:border-[#B45309]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          {/* Step 4: Architecture & Roles */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">4. Problem &amp; Target Users</div>
              <p className="leading-relaxed">{specification.problemBeingSolved}</p>
              <p className="text-[#57534E] dark:text-[#A8A29E]">Target: {specification.targetUsers}</p>
            </div>
            <div className="space-y-2">
              <div className="font-semibold text-[#57534E] dark:text-[#A8A29E]">Proposed System Architecture &amp; Data Flow</div>
              <p className="leading-relaxed">{specification.proposedSystemArchitecture}</p>
              <p className="font-mono text-[11px] text-[#B45309] dark:text-[#F59E0B]">{specification.dataFlow}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
            <div className="space-y-2">
              <div className="font-semibold">Role of Each Repository</div>
              <ul className="space-y-1.5">
                {specification.roleOfEachRepository.map((r) => (
                  <li key={r.repoFullName}>
                    <span className="font-mono font-semibold">{r.repoFullName}:</span> {r.role}
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-2">
              <div className="font-semibold">7. Implementation Stack &amp; MVP Scope</div>
              <p className="font-mono text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                {specification.suggestedImplementationStack.join(' · ')}
              </p>
              <ul className="list-disc pl-4 space-y-1">
                {specification.mvpScope.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Step 4B: API Boundaries, Infrastructure & Missing Capabilities */}
          {(specification.apiBoundaries?.length ||
            specification.infrastructureRequirements?.length ||
            specification.missingCapabilities?.length) && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
              <div className="space-y-1.5">
                <div className="font-semibold">API Boundaries</div>
                <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                  {(specification.apiBoundaries ?? []).map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold">Infrastructure Requirements</div>
                <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                  {(specification.infrastructureRequirements ?? []).map((inf) => (
                    <li key={inf}>{inf}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-[#B45309] dark:text-[#F59E0B]">Missing Capabilities</div>
                <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                  {(specification.missingCapabilities ?? []).map((mc) => (
                    <li key={mc}>{mc}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Steps 5 & 6: Risks, Security & Licence Considerations */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
            <div className="space-y-1.5">
              <div className="font-semibold text-[#B45309] dark:text-[#F59E0B]">5. Technical Conflicts</div>
              <ul className="list-disc pl-4 space-y-1">
                {specification.potentialTechnicalConflicts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-1.5">
              <div className="font-semibold text-[#B45309] dark:text-[#F59E0B]">6. Licence Considerations</div>
              <ul className="list-disc pl-4 space-y-1">
                {specification.licenseCompatibilityConsiderations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-1.5">
              <div className="font-semibold">Security &amp; Boundary Notes</div>
              <ul className="list-disc pl-4 space-y-1">
                {specification.securityConsiderations.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Step 7: Phased Roadmap */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26]">
            {specification.developmentPhases.map((phase) => (
              <div key={phase.phase} className="space-y-1.5">
                <div className="font-semibold">{phase.phase}</div>
                <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                  {phase.deliverables.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Build Feasibility Engine */}
      {feasibility && (
        <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#15803D] dark:text-[#34D399]">
                Build Feasibility Engine · {feasibility.evaluatedBy}
              </p>
              <h2 className="font-editorial text-xl font-semibold mt-0.5">
                Verdict: {feasibility.overallVerdict}
              </h2>
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-1 max-w-3xl">
                {feasibility.summary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleEvaluateFeasibility(feasibility.manualOverrides)}
              disabled={evaluatingFeasibility}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309] shrink-0 no-print"
            >
              {evaluatingFeasibility ? 'Re-evaluating...' : 'Re-run with Overrides'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 text-xs">
            <div className="space-y-1.5">
              <div className="font-semibold">Capability Coverage</div>
              <ul className="space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                {feasibility.capabilityCoverage.map((cap) => (
                  <li key={cap.capability}>
                    <span className="font-mono font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                      [{cap.status}]
                    </span>{' '}
                    {cap.capability}
                    {cap.providedBy.length > 0 ? ` (${cap.providedBy.join(', ')})` : ''}
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold">Infrastructure &amp; Deployment</div>
              <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                {feasibility.infrastructureRequirements.map((r) => (
                  <li key={r}>{r}</li>
                ))}
                {feasibility.deploymentConstraints.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-[#B45309] dark:text-[#F59E0B]">
                Licensing, Security &amp; Unknowns
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[#57534E] dark:text-[#A8A29E]">
                {feasibility.licensingRisks.map((l) => (
                  <li key={l}>{l}</li>
                ))}
                {feasibility.securityImplications.map((s) => (
                  <li key={s}>{s}</li>
                ))}
                {feasibility.missingComponents.map((m) => (
                  <li key={m}>Missing: {m}</li>
                ))}
                {feasibility.unknownAssumptions.map((u) => (
                  <li key={u}>Assume / verify: {u}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Manual Overrides */}
          <div className="pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] space-y-3 text-xs no-print">
            <div className="font-semibold">Manual Engineer Overrides</div>
            {feasibility.manualOverrides.length > 0 && (
              <div className="space-y-1.5">
                {feasibility.manualOverrides.map((ov) => (
                  <div
                    key={ov.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                  >
                    <div>
                      <span className="font-semibold">{ov.dimension}:</span>{' '}
                      <span className="font-mono text-[#B45309] dark:text-[#F59E0B]">{ov.verdict}</span> —{' '}
                      <span className="text-[#57534E] dark:text-[#A8A29E]">{ov.note}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setFeasibility({
                          ...feasibility,
                          manualOverrides: feasibility.manualOverrides.filter((x) => x.id !== ov.id),
                        })
                      }
                      className="text-[11px] text-[#78716C] hover:text-[#B45309]"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
            <form onSubmit={handleAddFeasibilityOverride} className="grid grid-cols-1 sm:grid-cols-[180px_200px_1fr_auto] gap-2">
              <input
                type="text"
                value={overrideDim}
                onChange={(e) => setOverrideDim(e.target.value)}
                placeholder="Dimension (e.g. Auth)"
                className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              />
              <select
                value={overrideVerdict}
                onChange={(e) => setOverrideVerdict(e.target.value as FeasibilityVerdict)}
                aria-label="Override verdict"
                className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              >
                {FEASIBILITY_VERDICTS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={overrideNote}
                onChange={(e) => setOverrideNote(e.target.value)}
                placeholder="Engineer rationale or verification evidence..."
                className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] font-medium"
              >
                Add Override
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Opt-In Public Share & Workspace Annotations */}
      <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B]" />
              Sharing &amp; Research Annotations
            </h2>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Blueprints remain private by default. Enable a read-only link only when you want to share this specification.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePublicShare}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                isPublic
                  ? 'border-[#15803D] dark:border-[#34D399] text-[#15803D] dark:text-[#34D399]'
                  : 'border-[#E5E0D8] dark:border-[#2E2A26] text-[#57534E] dark:text-[#A8A29E]'
              }`}
            >
              {isPublic ? 'Public Link Enabled' : 'Private (Enable Public Link)'}
            </button>
            {isPublic && shareToken && (
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F2EFE9] dark:bg-[#24211E]"
              >
                {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedShare ? 'Copied Link' : 'Copy Share Link'}
              </button>
            )}
          </div>
        </div>

        {activeRemixId && user && (
          <div className="pt-3 border-t border-[#E5E0D8] dark:border-[#2E2A26] space-y-3 text-xs">
            <div className="font-semibold flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#B45309] dark:text-[#F59E0B]" />
              Blueprint Annotations ({comments.length})
            </div>
            <form onSubmit={handlePostComment} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                placeholder="Add an architecture annotation or review note..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
              />
              <button
                type="submit"
                disabled={postingComment || !commentDraft.trim()}
                className="px-3 py-1.5 rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] font-medium disabled:opacity-50"
              >
                {postingComment ? 'Posting...' : 'Post Annotation'}
              </button>
            </form>
            {comments.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className="p-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#78716C] dark:text-[#A8A29E] mb-1">
                      <span className="font-semibold">{c.authorName}</span>
                      <span>{new Date(c.createdAt).toLocaleDateString()}</span>
                    </div>
                    <p>{c.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export interface TechStackRecipe {
  id: string;
  title: string;
  objective: string;
  summary: string;
  repoFullNames: string[];
  architectureNote: string;
}

export const TECH_STACK_RECIPES: TechStackRecipe[] = [
  {
    id: 'local-intelligence-workstation',
    title: 'Local Intelligence Workstation',
    objective: 'Private, zero-cloud document and agent workstation on consumer hardware',
    summary: 'Combine an on-device model runner, an embedded vector+SQL database, a document parser, and a visual workflow builder.',
    repoFullNames: ['ollama/ollama', 'duckdb/duckdb', 'docling-project/docling', 'langflow-ai/langflow'],
    architectureNote: 'Docling parses PDFs/documents locally into structured Markdown, DuckDB stores vectors and tabular chunks, Ollama executes quantized inference, and Langflow orchestrates chains visually.',
  },
  {
    id: 'self-hosted-dev-platform',
    title: 'Self-Hosted Development Environment',
    objective: 'Complete sovereign Git, CI/CD, PaaS deployment, and telemetry stack',
    summary: 'Replace hosted SaaS DevOps with lightweight single-binary and container-native open-source infrastructure.',
    repoFullNames: ['go-gitea/gitea', 'coollabsio/coolify', 'grafana/loki', 'caddyserver/caddy'],
    architectureNote: 'Gitea hosts repositories and actions, Caddy terminates automatic TLS, Coolify deploys containers on push, and Loki aggregates structured logs.',
  },
  {
    id: 'creative-production-studio',
    title: 'Creative Production Environment',
    objective: 'End-to-end open-source visual design, 3D, and video/audio workstation',
    summary: 'Unite collaborative vector UI design, procedural 3D modeling, and node-based visual effects or audio synthesis.',
    repoFullNames: ['penpot/penpot', 'blender/blender', 'excalidraw/excalidraw', 'KDE/kdenlive'],
    architectureNote: 'Excalidraw handles rapid concept sketching, Penpot drives SVG-native UI systems, Blender renders 3D assets, and Kdenlive assembles timelines.',
  },
  {
    id: 'small-business-os',
    title: 'Small-Business Management Platform',
    objective: 'Unified self-hosted CRM, ledger accounting, storefront, and automation',
    summary: 'Assemble a modular operational suite without per-seat SaaS lock-in.',
    repoFullNames: ['twentyhq/twenty', 'medusajs/medusa', 'actualbudget/actual', 'n8n-io/n8n'],
    architectureNote: 'Medusa manages commerce APIs, Twenty handles customer pipelines, Actual tracks cashflow ledgers, and n8n synchronizes webhooks across all three.',
  },
  {
    id: 'ai-research-lab',
    title: 'AI Research & Knowledge Workstation',
    objective: 'Searchable literature ingestion, local notebook, and experiment analytics',
    summary: 'Index technical papers, extract structured tables, and run reproducible research workflows.',
    repoFullNames: ['qdrant/qdrant', 'marimo-team/marimo', 'logseq/logseq', 'meilisearch/meilisearch'],
    architectureNote: 'Marimo runs reactive Python notebooks, Qdrant + Meilisearch power hybrid vector/keyword search, and Logseq anchors long-form knowledge graphs.',
  },
  {
    id: 'interactive-learning-env',
    title: 'Interactive Learning & Simulation Environment',
    objective: 'Browser-native spatial simulations, visualizations, and math explainers',
    summary: 'Build interactive educational tools combining 3D rendering, diagramming, and programmatic animation.',
    repoFullNames: ['mrdoob/three.js', 'tldraw/tldraw', '3b1b/manim', 'processing/p5.js'],
    architectureNote: 'p5.js and Three.js render live browser canvases, tldraw embeds collaborative annotation boards, and Manim generates precision mathematical explainer videos.',
  },
];

export const NATURAL_LANGUAGE_SEARCH_EXAMPLES: string[] = [
  'Find local-first AI applications',
  'Find visual programming tools built with TypeScript',
  'Find open-source alternatives to commercial design software',
  'Find self-hosted business management systems',
  'Find unusual projects involving computer vision',
  'Find lightweight desktop applications',
  'Find tools that could improve a video editing workflow',
  'Find repositories that could be combined into an AI research platform',
];

export const CAPABILITY_PRESETS: Array<{ label: string; capability: string; hint: string }> = [
  { label: 'Build a visual editor', capability: 'visual-editor', hint: 'Node graphs, whiteboards, flow builders, and canvas SDKs' },
  { label: 'Generate or render 3D models', capability: '3d-modeling', hint: 'WebGL scenes, parametric CAD, and mesh toolchains' },
  { label: 'Run AI locally', capability: 'local-inference', hint: 'Quantized LLMs, speech, vision, and offline RAG' },
  { label: 'Process documents & PDFs', capability: 'document-processing', hint: 'OCR, layout extraction, Markdown conversion, and parsing' },
  { label: 'Manage business inventory & CRM', capability: 'business-operations', hint: 'ERP ledgers, CRM pipelines, and headless commerce' },
  { label: 'Create interactive maps', capability: 'geospatial-mapping', hint: 'Vector tiles, WebGL maps, and spatial indexing' },
  { label: 'Automate browser & workflow tasks', capability: 'browser-automation', hint: 'Headless agents, Playwright/DOM actors, and triggers' },
  { label: 'Build desktop apps without bloat', capability: 'lightweight-desktop', hint: 'Rust/WebView shells, native GUIs, and local-first storage' },
];

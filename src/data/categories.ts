export interface CategoryDefinition {
  id: string;
  name: string;
  cluster: 'Intelligence & Data' | 'Creation & Media' | 'Engineering & Systems' | 'Business & Productivity' | 'Frontier & Domain';
  summary: string;
}

export const ALL_45_CATEGORIES: CategoryDefinition[] = [
  { id: 'artificial-intelligence', name: 'Artificial Intelligence', cluster: 'Intelligence & Data', summary: 'Foundation models, inference servers, prompt tooling, and multimodal pipelines.' },
  { id: 'ai-agents', name: 'AI Agents', cluster: 'Intelligence & Data', summary: 'Autonomous agent orchestrators, browser actors, tool-calling loops, and multi-agent runtimes.' },
  { id: 'machine-learning', name: 'Machine Learning', cluster: 'Intelligence & Data', summary: 'Training frameworks, tensor runtimes, fine-tuning toolkits, and classical ML libraries.' },
  { id: 'local-ai', name: 'Local AI', cluster: 'Intelligence & Data', summary: 'On-device LLM runners, quantized inference engines, and offline RAG workstations.' },
  { id: 'developer-tools', name: 'Developer Tools', cluster: 'Engineering & Systems', summary: 'CLIs, debuggers, linters, code editors, API clients, and developer productivity utilities.' },
  { id: 'programming-languages', name: 'Programming Languages', cluster: 'Engineering & Systems', summary: 'Compilers, interpreters, type checkers, language servers, and runtime toolchains.' },
  { id: 'frontend-development', name: 'Frontend Development', cluster: 'Engineering & Systems', summary: 'Web UI frameworks, state managers, component primitives, and build bundlers.' },
  { id: 'backend-development', name: 'Backend Development', cluster: 'Engineering & Systems', summary: 'API frameworks, BaaS platforms, RPC routers, and server runtimes.' },
  { id: 'desktop-applications', name: 'Desktop Applications', cluster: 'Engineering & Systems', summary: 'Cross-platform desktop shells, native toolkits, and local-first desktop utilities.' },
  { id: 'ui-ux-and-design', name: 'UI/UX and Design', cluster: 'Creation & Media', summary: 'Vector design tools, whiteboards, prototyping systems, and accessible component kits.' },
  { id: 'creative-coding', name: 'Creative Coding', cluster: 'Creation & Media', summary: 'Generative visuals, shader playgrounds, algorithmic art libraries, and interactive canvases.' },
  { id: 'video-and-audio', name: 'Video and Audio', cluster: 'Creation & Media', summary: 'Non-linear video editors, synthesizers, transcoders, and spatial audio engines.' },
  { id: 'photography-and-graphics', name: 'Photography and Graphics', cluster: 'Creation & Media', summary: 'RAW image processors, node-based compositors, raster editors, and color grading tools.' },
  { id: '3d-and-animation', name: '3D and Animation', cluster: 'Creation & Media', summary: '3D modeling suites, WebGL renderers, CAD engines, and skeletal animation pipelines.' },
  { id: 'cms-and-website-builders', name: 'CMS and Website Builders', cluster: 'Business & Productivity', summary: 'Headless CMS engines, visual page builders, and static publishing toolchains.' },
  { id: 'e-commerce', name: 'E-commerce', cluster: 'Business & Productivity', summary: 'Modular commerce backends, storefront engines, checkout workflows, and catalog managers.' },
  { id: 'business-applications', name: 'Business Applications', cluster: 'Business & Productivity', summary: 'Scheduling suites, form builders, internal tools, and operational software.' },
  { id: 'crm-and-erp', name: 'CRM and ERP', cluster: 'Business & Productivity', summary: 'Customer relationship workspaces, inventory ledgers, and enterprise resource planners.' },
  { id: 'finance-and-accounting', name: 'Finance and Accounting', cluster: 'Business & Productivity', summary: 'Double-entry ledgers, invoicing platforms, personal finance trackers, and billing engines.' },
  { id: 'automation', name: 'Automation', cluster: 'Business & Productivity', summary: 'Visual workflow orchestrators, browser automation, and event-driven integration runners.' },
  { id: 'productivity', name: 'Productivity', cluster: 'Business & Productivity', summary: 'Knowledge graphs, markdown notebooks, project boards, and personal task managers.' },
  { id: 'databases', name: 'Databases', cluster: 'Intelligence & Data', summary: 'Relational engines, embedded analytical stores, vector databases, and distributed KV stores.' },
  { id: 'data-engineering', name: 'Data Engineering', cluster: 'Intelligence & Data', summary: 'ETL pipelines, stream processors, lakehouse tables, and SQL transformation frameworks.' },
  { id: 'analytics', name: 'Analytics', cluster: 'Intelligence & Data', summary: 'Privacy-first web analytics, BI dashboards, product telemetry, and query workbenches.' },
  { id: 'search-engines', name: 'Search Engines', cluster: 'Intelligence & Data', summary: 'Full-text, hybrid lexical-vector, and typo-tolerant search engines.' },
  { id: 'infrastructure', name: 'Infrastructure', cluster: 'Engineering & Systems', summary: 'Reverse proxies, container runtimes, message brokers, and service meshes.' },
  { id: 'devops', name: 'DevOps', cluster: 'Engineering & Systems', summary: 'Infrastructure-as-code, CI/CD runners, observability stacks, and deployment orchestrators.' },
  { id: 'cloud-and-hosting', name: 'Cloud and Hosting', cluster: 'Engineering & Systems', summary: 'Self-hosted PaaS dashboards, object storage, and edge runtime platforms.' },
  { id: 'cybersecurity', name: 'Cybersecurity', cluster: 'Engineering & Systems', summary: 'Vulnerability scanners, intrusion detection, secret vaults, and static security analyzers.' },
  { id: 'privacy', name: 'Privacy', cluster: 'Engineering & Systems', summary: 'End-to-end encrypted tools, tracker blockers, password vaults, and anonymous transports.' },
  { id: 'networking', name: 'Networking', cluster: 'Engineering & Systems', summary: 'Mesh VPNs, DNS resolvers, packet analyzers, and zero-trust tunnels.' },
  { id: 'operating-systems', name: 'Operating Systems', cluster: 'Frontier & Domain', summary: 'Experimental kernels, microVMs, immutable Linux distributions, and POSIX subsystems.' },
  { id: 'hardware', name: 'Hardware', cluster: 'Frontier & Domain', summary: 'EDA PCB suites, firmware toolchains, RISC-V cores, and microcontroller frameworks.' },
  { id: 'robotics', name: 'Robotics', cluster: 'Frontier & Domain', summary: 'Autonomous navigation stacks, kinematic planners, drone autopilots, and ROS tooling.' },
  { id: 'gis-and-mapping', name: 'GIS and Mapping', cluster: 'Frontier & Domain', summary: 'Vector tile servers, spatial query engines, map renderers, and geospatial toolkits.' },
  { id: 'gaming', name: 'Gaming', cluster: 'Creation & Media', summary: 'Open-source game remakes, voxel sandboxes, emulation cores, and multiplayer frameworks.' },
  { id: 'game-engines', name: 'Game Engines', cluster: 'Creation & Media', summary: 'ECS engines, 2D/3D scene graphs, physics solvers, and cross-platform game runtimes.' },
  { id: 'simulation', name: 'Simulation', cluster: 'Frontier & Domain', summary: 'Fluid dynamics, digital twins, traffic simulators, and physics sandboxes.' },
  { id: 'education', name: 'Education', cluster: 'Frontier & Domain', summary: 'Interactive learning platforms, spaced repetition engines, and curriculum sandboxes.' },
  { id: 'scientific-research', name: 'Scientific Research', cluster: 'Frontier & Domain', summary: 'Computational notebooks, bioinformatics, molecular viewers, and symbolic math kernels.' },
  { id: 'documentation', name: 'Documentation', cluster: 'Engineering & Systems', summary: 'Static docs generators, API reference portals, and interactive technical manuals.' },
  { id: 'open-data', name: 'Open Data', cluster: 'Intelligence & Data', summary: 'Public dataset portals, data cataloging tools, and civic/open-knowledge repositories.' },
  { id: 'communication', name: 'Communication', cluster: 'Business & Productivity', summary: 'Federated chat servers, WebRTC video rooms, email engines, and team messaging.' },
  { id: 'self-hosted-software', name: 'Self-hosted Software', cluster: 'Business & Productivity', summary: 'Turnkey cloud alternatives for media, photos, notes, auth, and team collaboration.' },
  { id: 'experimental-projects', name: 'Experimental Projects', cluster: 'Frontier & Domain', summary: 'Unconventional interfaces, esoteric compilers, spatial browsers, and weird-but-useful labs.' },
];

export const CATEGORY_NAMES = ALL_45_CATEGORIES.map((c) => c.name);

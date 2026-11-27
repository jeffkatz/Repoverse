# RepoVerse

**Explore. Understand. Combine. Build.**

RepoVerse is an open-source discovery, technical intelligence, and system-composition platform built on curated public GitHub repositories, live GitHub REST API synchronization, PostgreSQL persistence, and optional AI synthesis.

---

## Core Capabilities

- **Discovery Lenses & Curated Library**
  - Browse 120+ curated real GitHub repositories across 45 technology categories, or switch between discovery lenses (`Trending`, `Hidden Gems`, `Recently Updated`, `Experimental`, `Developer Essentials`, `Creative Tech`, `AI & Agents`, `Infrastructure`, `Weird & Useful`, and `Discovery Roulette`).
  - Import any public GitHub `owner/repo` directly into the library with live metadata, SPDX licence inspection, and README retrieval.
- **Natural-Language & Technical Search**
  - Filter by language, SPDX licence classification, maturity, self-hostability, commercial friendliness, archive state, minimum stars, and sort order.
  - Save searches directly into a Research Collection for one-click re-execution.
- **Repository Intelligence Engine & Technology Genome**
  - Extracts structured capability tags with confidence and source provenance (`verified`, `inferred`, `ai_generated`, `unknown`), supported platforms, integration interfaces, deployment options, and documentation quality.
  - Avoids redundant re-analysis using content fingerprints and supports on-demand intelligence refresh against live GitHub repository data.
- **Ecosystem Explorer (45 Categories & Relationship Graph)**
  - Explore connected repositories and filter relationship edges by observed vs. inferred provenance, relationship dimension, or repository search with graph zoom controls.
- **Side-by-Side Comparison & Technology Genome Matrix**
  - Compare up to 4 repositories across 12 technical and licensing dimensions plus automated Genome Matrix overlap/complementarity analysis.
- **Open Source Radar & Followed Repositories**
  - Signal Monitor across 7 telemetry-driven categories (`Emerging`, `Under the Radar`, `Rapidly Evolving`, `Established Infrastructure`, `New Developer Tools`, `Experimental`, `Stagnation Signals`).
  - Follow repositories for update checks and combine multiple tools via the Problem Opportunity Radar.
- **Remix Lab & Build Feasibility Engine**
  - Interactive React Flow node canvas (`@xyflow/react`) and accessible component list with 6 canonical compatibility classifications (`Verified integration`, `Documented API or SDK`, `Adapter required`, `Custom implementation required`, `Hypothetical relationship`, `Incompatible or unsupported`).
  - Generate grounded architectural blueprints (`Minimum Viable`, `Lowest Cost`, `Local-First`, `Self-Hosted`, `Enterprise-Oriented`, `Experimental`) including API boundaries, infrastructure requirements, and missing capabilities.
  - Run the Build Feasibility Engine (`Confirmed compatibility`, `Plausible compatibility`, `Requires investigation`, `Known incompatibility`) with manual engineer overrides.
- **6-Stage Research Workbench & Opt-In Sharing**
  - Track repositories through `Discover → Investigate → Evaluate → Experiment → Decide → Build`.
  - Maintain Markdown findings, open/answered questions, engineering decisions, saved searches, highlights, code references, and workspace annotations.
  - Collections and Remix blueprints stay private by default and support opt-in read-only share links (`?share=col:<token>` / `?share=remix:<token>`) as well as Markdown and print/PDF export.
- **Reading Workspace**
  - Split-pane Markdown README and repository file explorer with syntax highlighting (`highlight.js`), side-by-side repository reading mode, and persistent research notebooks.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `@xyflow/react`, `react-markdown` + `remark-gfm`, `highlight.js`, `lucide-react`
- **Backend:** Node.js + Express (`server.ts` mounting Vite middleware in development)
- **Database & Auth:** PostgreSQL via Drizzle ORM (`drizzle-orm` + `pg`) and Firebase Authentication (`firebase` / `firebase-admin`)
- **AI Providers (Optional):** Server-side Gemini (`@google/genai`), user-configured custom OpenAI-compatible local/remote endpoint, or deterministic offline mode

---

## Project Structure

```text
├── server.ts                  # Express + Vite server entrypoint (port 3000)
├── src/
│   ├── App.tsx                # Root shell, providers, and public read-only share view
│   ├── components/            # Feature views (Discover, Search, Categories, Compare, Radar, Remix Lab, Collections, Reading Workspace, Library, Settings)
│   ├── contexts/              # Auth, Theme/AI settings, and Workspace state
│   ├── db/                    # Drizzle ORM schema and PostgreSQL client
│   ├── server/                # Routes, auth middleware, GitHub sync, search, intelligence, and AI services
│   ├── types/                 # Shared TypeScript domain contracts
│   └── utils/                 # License, export, and custom AI endpoint helpers
├── drizzle.config.ts          # Drizzle Kit configuration
└── .env.example               # Documented environment variables
```

---

## Environment Variables

Configure variables in your runtime environment (see `.env.example`):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | Enables server-side Gemini synthesis for Remix Lab, Build Feasibility, and Opportunity Radar. Deterministic synthesis works without it. |
| `GITHUB_TOKEN` | Optional | Read-only GitHub Personal Access Token (`public_repo`) to raise server-side GitHub REST API rate limits from 60/hr to 5,000/hr. |
| `APP_URL` | Optional | Public URL of the running application. |
| `DATABASE_URL` | Required for persistence | PostgreSQL connection string used by Drizzle ORM. |

All external API keys (`GEMINI_API_KEY`, `GITHUB_TOKEN`) remain strictly server-side and are never exposed to browser clients.

---

## Development & Scripts

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server (Express + Vite on port `3000`):
   ```bash
   npm run dev
   ```
3. Run type-checking and build checks:
   ```bash
   npm run lint
   npm run build
   ```
4. Start in production:
   ```bash
   npm start
   ```

---

## Epistemic & Security Principles

- **Evidence Provenance:** RepoVerse distinguishes `verified`/`observed` GitHub metadata and manifests from `inferred`, `ai_generated`, or `unknown` attributes rather than presenting estimates as guarantees.
- **Transparent Licensing:** SPDX licences are parsed alongside verification status and flagged when legal review is needed (`Copyleft`, `Weak copyleft`, `Custom`, `No licence detected`, or `Unknown`).
- **Private-by-Default Workspaces:** User collections, notes, followed repositories, and Remix Lab blueprints require authenticated ownership; public read-only links and workspace comments are strictly opt-in via explicit `isPublic` + `shareToken` authorization.

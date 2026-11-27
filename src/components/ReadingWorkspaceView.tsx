import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Columns2, Copy, Download, FileCode2, Folder, Highlighter, Printer, Save, Terminal, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { HighlightedCode, SafeMarkdown, extractInstallCommands, extractMarkdownToc } from './SafeMarkdown.tsx';
import { downloadMarkdown, printCurrentReport } from '../utils/exportUtils.ts';
import type { CodeReferenceEntry, HighlightEntry } from '../types/repoverse.ts';

interface GitHubEntry {
  name: string;
  path: string;
  type: 'dir' | 'file' | string;
}

export function ReadingWorkspaceView() {
  const { user, signInWithGoogle } = useAuth();
  const {
    catalogRepos,
    readingPrimaryRepo,
    readingSecondaryRepo,
    openInReadingWorkspace,
    setReadingSecondaryRepo,
    notes,
    upsertResearchNote,
    notify,
  } = useWorkspace();

  const [primaryPaneTab, setPrimaryPaneTab] = useState<'readme' | 'files'>('readme');
  const [primaryReadme, setPrimaryReadme] = useState('');
  const [primaryLoading, setPrimaryLoading] = useState(false);

  const [secondaryReadme, setSecondaryReadme] = useState('');
  const [secondaryLoading, setSecondaryLoading] = useState(false);

  // File Explorer inside Reading Workspace
  const [fileEntries, setFileEntries] = useState<GitHubEntry[]>([]);
  const [filePath, setFilePath] = useState('');
  const [activeFileContent, setActiveFileContent] = useState<{ path: string; content: string } | null>(null);

  // Notebook state synced to research_notes
  const existingNote = useMemo(
    () => notes.find((n) => n.repoFullName === readingPrimaryRepo) ?? null,
    [notes, readingPrimaryRepo]
  );

  const [noteContent, setNoteContent] = useState('');
  const [highlights, setHighlights] = useState<HighlightEntry[]>([]);
  const [extractedInstall, setExtractedInstall] = useState('');
  const [codeRefs, setCodeRefs] = useState<CodeReferenceEntry[]>([]);
  const [pendingQuote, setPendingQuote] = useState('');
  const [pendingAnnotation, setPendingAnnotation] = useState('');

  useEffect(() => {
    setNoteContent(existingNote?.content ?? '');
    setHighlights(existingNote?.highlights ?? []);
    setExtractedInstall(existingNote?.extractedInstall ?? '');
    setCodeRefs(existingNote?.codeReferences ?? []);
  }, [existingNote, readingPrimaryRepo]);

  // Fetch Primary README
  useEffect(() => {
    if (!readingPrimaryRepo) return;
    const [owner, name] = readingPrimaryRepo.split('/');
    if (!owner || !name) return;
    setPrimaryLoading(true);
    setPrimaryReadme('');
    setFileEntries([]);
    setFilePath('');
    setActiveFileContent(null);

    fetch(`/api/github/readme/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`)
      .then((r) => r.json())
      .then((d) => {
        const text = d.content ?? d.markdown;
        if (text) setPrimaryReadme(text);
        else setPrimaryReadme(`# ${readingPrimaryRepo}\n\nREADME unavailable via GitHub API right now.`);
      })
      .catch(() => setPrimaryReadme(`# ${readingPrimaryRepo}\n\nUnable to load README.`))
      .finally(() => setPrimaryLoading(false));
  }, [readingPrimaryRepo]);

  // Fetch Secondary README when side-by-side active
  useEffect(() => {
    if (!readingSecondaryRepo) {
      setSecondaryReadme('');
      return;
    }
    const [owner, name] = readingSecondaryRepo.split('/');
    if (!owner || !name) return;
    setSecondaryLoading(true);
    fetch(`/api/github/readme/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`)
      .then((r) => r.json())
      .then((d) => setSecondaryReadme(d.content ?? d.markdown ?? 'README unavailable.'))
      .catch(() => setSecondaryReadme('Unable to load secondary README.'))
      .finally(() => setSecondaryLoading(false));
  }, [readingSecondaryRepo]);

  const loadFiles = async (subPath = '') => {
    if (!readingPrimaryRepo) return;
    const [owner, name] = readingPrimaryRepo.split('/');
    const res = await fetch(
      `/api/github/contents/${encodeURIComponent(owner)}/${encodeURIComponent(name)}?path=${encodeURIComponent(subPath)}`
    );
    const data = await res.json();
    if (data.type === 'file') {
      setActiveFileContent({ path: data.path, content: data.content || '' });
    } else if (Array.isArray(data.entries)) {
      setFilePath(subPath);
      setActiveFileContent(null);
      setFileEntries(data.entries);
    }
  };

  useEffect(() => {
    if (primaryPaneTab === 'files' && readingPrimaryRepo && fileEntries.length === 0 && !activeFileContent) {
      loadFiles('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryPaneTab, readingPrimaryRepo]);

  const toc = useMemo(() => extractMarkdownToc(primaryReadme), [primaryReadme]);

  const handleExtractInstall = () => {
    const cmds = extractInstallCommands(primaryReadme);
    if (!cmds) {
      notify('No installation shell blocks detected in this README.', 'warning');
      return;
    }
    setExtractedInstall(cmds);
    notify('Extracted installation commands into your notebook.', 'success');
  };

  const handleAddHighlight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingQuote.trim()) return;
    const entry: HighlightEntry = {
      id: `${Date.now()}`,
      quote: pendingQuote.trim(),
      annotation: pendingAnnotation.trim(),
      createdAt: new Date().toISOString(),
    };
    setHighlights((prev) => [entry, ...prev]);
    setPendingQuote('');
    setPendingAnnotation('');
  };

  const handleSaveCodeRef = () => {
    if (!activeFileContent) return;
    const refEntry: CodeReferenceEntry = {
      id: `${Date.now()}`,
      filePath: activeFileContent.path,
      snippet: activeFileContent.content.slice(0, 600),
      note: 'Captured from Reading Workspace file inspector',
    };
    setCodeRefs((prev) => [refEntry, ...prev]);
    notify(`Saved reference to ${activeFileContent.path}.`, 'success');
  };

  const handleSaveNotebook = async () => {
    if (!readingPrimaryRepo) return;
    await upsertResearchNote({
      repoFullName: readingPrimaryRepo,
      title: `${readingPrimaryRepo} Research Notebook`,
      content: noteContent,
      highlights,
      extractedInstall,
      codeReferences: codeRefs,
    });
  };

  const handleExportReport = () => {
    if (!readingPrimaryRepo) return;
    const md = [
      `# Research Report: ${readingPrimaryRepo}`,
      '',
      '## Research Notes',
      noteContent || '_No notes recorded yet._',
      '',
      extractedInstall ? `## Extracted Installation Commands\n\`\`\`bash\n${extractedInstall}\n\`\`\`\n` : '',
      highlights.length
        ? `## Highlighted Passages\n${highlights
            .map((h) => `> ${h.quote}\n\n${h.annotation ? `**Note:** ${h.annotation}\n` : ''}`)
            .join('\n')}`
        : '',
      codeRefs.length
        ? `## Code References\n${codeRefs
            .map((c) => `### ${c.filePath}\n\`\`\`\n${c.snippet}\n\`\`\``)
            .join('\n\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    downloadMarkdown(`repoverse-research-${readingPrimaryRepo.replace('/', '-')}.md`, md);
  };

  const activeFileExt = activeFileContent?.path.split('.').pop()?.toLowerCase() || '';

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B] mb-1">
            Focused Documentation &amp; Code Notebook
          </p>
          <h1 className="font-editorial text-3xl font-semibold">Reading Workspace</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            value={readingPrimaryRepo || ''}
            onChange={(e) => openInReadingWorkspace(e.target.value, false)}
            aria-label="Primary repository selector"
            className="w-full sm:w-auto max-w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
          >
            {catalogRepos.map((r) => (
              <option key={r.fullName} value={r.fullName}>
                Primary: {r.fullName}
              </option>
            ))}
          </select>

          <select
            value={readingSecondaryRepo || ''}
            onChange={(e) => setReadingSecondaryRepo(e.target.value || null)}
            aria-label="Secondary comparison repository selector"
            className="w-full sm:w-auto max-w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
          >
            <option value="">Single-repo mode (or pick 2nd repo...)</option>
            {catalogRepos
              .filter((r) => r.fullName !== readingPrimaryRepo)
              .map((r) => (
                <option key={r.fullName} value={r.fullName}>
                  Side-by-side: {r.fullName}
                </option>
              ))}
          </select>

          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
          >
            <Download className="w-3.5 h-3.5" />
            Export Report
          </button>
          <button
            type="button"
            onClick={printCurrentReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div
        className={`grid gap-6 items-start ${
          readingSecondaryRepo ? 'grid-cols-1 xl:grid-cols-3' : 'grid-cols-1 lg:grid-cols-[1.35fr_0.95fr]'
        }`}
      >
        {/* Pane 1: Primary Reader / File Tree */}
        <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPrimaryPaneTab('readme')}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  primaryPaneTab === 'readme'
                    ? 'bg-[#F2EFE9] dark:bg-[#24211E] text-[#B45309] dark:text-[#F59E0B]'
                    : 'text-[#57534E] dark:text-[#A8A29E]'
                }`}
              >
                README &amp; TOC
              </button>
              <button
                type="button"
                onClick={() => setPrimaryPaneTab('files')}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  primaryPaneTab === 'files'
                    ? 'bg-[#F2EFE9] dark:bg-[#24211E] text-[#B45309] dark:text-[#F59E0B]'
                    : 'text-[#57534E] dark:text-[#A8A29E]'
                }`}
              >
                File Explorer
              </button>
            </div>

            {primaryPaneTab === 'readme' && (
              <button
                type="button"
                onClick={handleExtractInstall}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309]"
              >
                <Terminal className="w-3.5 h-3.5" />
                Extract Install Commands
              </button>
            )}
          </div>

          {primaryPaneTab === 'readme' ? (
            <div className="space-y-4">
              {toc.length > 0 && (
                <details className="rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] p-3 text-xs">
                  <summary className="cursor-pointer font-semibold">
                    Table of Contents ({toc.length} headings)
                  </summary>
                  <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                    {toc.map((h, i) => (
                      <li key={`${h.id}-${i}`} style={{ paddingLeft: `${(h.level - 1) * 10}px` }}>
                        <a href={`#${h.id}`} className="text-[#57534E] dark:text-[#A8A29E] hover:text-[#B45309]">
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {primaryLoading ? (
                <p className="text-xs text-[#57534E]">Loading README...</p>
              ) : (
                <SafeMarkdown
                  markdown={primaryReadme}
                  onHighlightText={(quote) => setPendingQuote(quote)}
                />
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-mono">
                <button
                  type="button"
                  onClick={() => loadFiles('')}
                  className="text-[#B45309] dark:text-[#F59E0B] hover:underline"
                >
                  / {filePath}
                </button>
                {activeFileContent && (
                  <button
                    type="button"
                    onClick={handleSaveCodeRef}
                    className="font-sans text-xs font-medium text-[#15803D] dark:text-[#34D399] hover:underline"
                  >
                    + Save Code Reference
                  </button>
                )}
              </div>

              {activeFileContent ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => loadFiles(activeFileContent.path.split('/').slice(0, -1).join('/'))}
                    className="text-xs text-[#B45309] dark:text-[#F59E0B] hover:underline"
                  >
                    ← Up directory
                  </button>
                  <HighlightedCode
                    code={activeFileContent.content}
                    language={activeFileExt}
                    maxHeightClass="max-h-[540px]"
                  />
                </div>
              ) : (
                <div className="divide-y divide-[#E5E0D8] dark:divide-[#2E2A26]">
                  {fileEntries.map((entry) => (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => loadFiles(entry.path)}
                      className="w-full flex items-center gap-2 py-2 text-xs font-mono hover:text-[#B45309] text-left"
                    >
                      {entry.type === 'dir' ? (
                        <Folder className="w-3.5 h-3.5 text-[#B45309]" />
                      ) : (
                        <FileCode2 className="w-3.5 h-3.5 text-[#78716C]" />
                      )}
                      {entry.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Pane 2 (Optional): Secondary Side-by-Side Repository */}
        {readingSecondaryRepo && (
          <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-4 min-w-0">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold">
                <Columns2 className="w-3.5 h-3.5 text-[#B45309] dark:text-[#F59E0B]" />
                {readingSecondaryRepo}
              </span>
              <button
                type="button"
                onClick={() => setReadingSecondaryRepo(null)}
                className="text-xs text-[#78716C] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
              >
                Close pane
              </button>
            </div>
            {secondaryLoading ? (
              <p className="text-xs text-[#57534E]">Loading comparison README...</p>
            ) : (
              <SafeMarkdown markdown={secondaryReadme} />
            )}
          </section>
        )}

        {/* Pane 3: Persistent Research Notebook */}
        <aside className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 space-y-5 lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-editorial text-lg font-semibold flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B]" />
                Research Notebook
              </h2>
              <p className="font-mono text-[11px] text-[#78716C]">{readingPrimaryRepo}</p>
            </div>

            <button
              type="button"
              onClick={handleSaveNotebook}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110]"
            >
              <Save className="w-3.5 h-3.5" />
              Save Notes
            </button>
          </div>

          {!user && (
            <div className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] text-xs flex items-center justify-between gap-2">
              <span className="text-[#57534E] dark:text-[#A8A29E]">Sign in to persist notes &amp; highlights.</span>
              <button type="button" onClick={signInWithGoogle} className="font-medium text-[#B45309] underline">
                Sign in
              </button>
            </div>
          )}

          {/* Markdown Notes */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold">Technical Findings &amp; Architecture Notes</label>
            <textarea
              rows={6}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write integration observations, caveats, and key files..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
            />
          </div>

          {/* Highlight & Annotate */}
          <form
            onSubmit={handleAddHighlight}
            className="space-y-2 p-3 rounded-lg bg-[#FAF8F4] dark:bg-[#121110] border border-[#E5E0D8] dark:border-[#2E2A26]"
          >
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Highlighter className="w-3.5 h-3.5 text-[#B45309] dark:text-[#F59E0B]" />
              Highlight &amp; Annotate Passage
            </div>
            <textarea
              rows={2}
              value={pendingQuote}
              onChange={(e) => setPendingQuote(e.target.value)}
              placeholder="Hover a README paragraph and click '+ Save highlight', or paste text here..."
              className="w-full px-2.5 py-1.5 text-xs rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
            />
            <input
              type="text"
              value={pendingAnnotation}
              onChange={(e) => setPendingAnnotation(e.target.value)}
              placeholder="Your annotation..."
              className="w-full px-2.5 py-1.5 text-xs rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
            />
            <button
              type="submit"
              className="px-3 py-1 text-xs font-medium rounded bg-[#F2EFE9] dark:bg-[#24211E] hover:bg-[#E5E0D8]"
            >
              Add Highlight
            </button>
          </form>

          {highlights.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold">Saved Highlights ({highlights.length})</div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {highlights.map((h) => (
                  <div key={h.id} className="p-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] text-xs space-y-1">
                    <div className="flex justify-between gap-2">
                      <p className="italic text-[#57534E] dark:text-[#A8A29E] line-clamp-2">“{h.quote}”</p>
                      <button
                        type="button"
                        onClick={() => setHighlights((prev) => prev.filter((x) => x.id !== h.id))}
                        className="text-[#78716C] hover:text-[#B45309]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    {h.annotation && <p className="font-medium">{h.annotation}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Extracted Install Commands */}
          {extractedInstall && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Extracted Install Commands</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(extractedInstall);
                    notify('Copied install commands.');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-normal text-[#B45309]"
                >
                  <Copy className="w-3 h-3" />
                  Copy
                </button>
              </div>
              <pre className="p-2.5 rounded-lg bg-[#FAF8F4] dark:bg-[#121110] border border-[#E5E0D8] dark:border-[#2E2A26] text-[11px] font-mono overflow-x-auto max-h-32">
                {extractedInstall}
              </pre>
            </div>
          )}

          {/* Code References */}
          {codeRefs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold">Saved Code References ({codeRefs.length})</div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {codeRefs.map((ref) => (
                  <div key={ref.id} className="p-2 rounded border border-[#E5E0D8] dark:border-[#2E2A26] text-[11px]">
                    <div className="flex items-center justify-between font-mono font-semibold">
                      <span>{ref.filePath}</span>
                      <button
                        type="button"
                        onClick={() => setCodeRefs((prev) => prev.filter((c) => c.id !== ref.id))}
                      >
                        <Trash2 className="w-3 h-3 text-[#78716C]" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Github, Monitor, Moon, Sun, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useTheme, type ThemeMode } from '../contexts/ThemeContext.tsx';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';

export function SettingsView() {
  const { user, signInWithGoogle, logout } = useAuth();
  const { theme, setTheme, aiSettings, setAiSettings } = useTheme();
  const { notify } = useWorkspace();

  const [endpoint, setEndpoint] = useState(aiSettings.customEndpoint || 'http://localhost:11434/v1');
  const [modelName, setModelName] = useState(aiSettings.customModel || 'llama3.2');
  const [healthInfo, setHealthInfo] = useState<{
    geminiConfigured: boolean;
    github: { authenticated: boolean; remaining: number | null; limit: number | null };
  } | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setHealthInfo(d))
      .catch(() => {});
  }, []);

  const handleSaveAi = (provider: 'gemini' | 'custom' | 'offline') => {
    setAiSettings({
      provider,
      customEndpoint: endpoint.trim(),
      customModel: modelName.trim(),
    });
    notify(`Updated intelligence mode to "${provider}".`, 'success');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-5 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
        <p className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B] mb-1">
          Workspace Preferences
        </p>
        <h1 className="font-editorial text-3xl font-semibold">Settings</h1>
        <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
          Configure appearance, optional AI synthesis preferences, GitHub API connectivity, and your Research Account.
        </p>
      </div>

      {/* Theme Mode */}
      <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-4">
        <h2 className="font-editorial text-xl font-semibold">Appearance</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {(
            [
              { id: 'light', label: 'Warm Paper (Light)', icon: Sun },
              { id: 'dark', label: 'Charcoal Observatory (Dark)', icon: Moon },
              { id: 'system', label: 'Match System Preference', icon: Monitor },
            ] as Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={`p-3.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                  active
                    ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E] font-semibold'
                    : 'border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309]/60'
                }`}
              >
                <Icon className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B]" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* AI Intelligence Provider */}
      <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-editorial text-xl font-semibold flex items-center gap-2">
              <Cpu className="w-5 h-5 text-[#B45309] dark:text-[#F59E0B]" />
              Optional AI Synthesis Mode
            </h2>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-1">
              RepoVerse remains fully functional without an AI subscription via deterministic matching, licence audits, and compatibility checks.
            </p>
          </div>
          {healthInfo && (
            <span className="text-xs font-mono text-[#15803D] dark:text-[#34D399]">
              {healthInfo.geminiConfigured ? 'Server Gemini Ready' : 'Deterministic Default'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <button
            type="button"
            onClick={() => handleSaveAi('gemini')}
            className={`p-4 rounded-xl border text-left space-y-1 ${
              aiSettings.provider === 'gemini'
                ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E]'
                : 'border-[#E5E0D8] dark:border-[#2E2A26]'
            }`}
          >
            <div className="font-semibold flex items-center justify-between">
              <span>Server Gemini Default</span>
              {aiSettings.provider === 'gemini' && <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />}
            </div>
            <p className="text-[#57534E] dark:text-[#A8A29E]">
              Uses server-configured Gemini synthesis with automatic deterministic fallback.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSaveAi('custom')}
            className={`p-4 rounded-xl border text-left space-y-1 ${
              aiSettings.provider === 'custom'
                ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E]'
                : 'border-[#E5E0D8] dark:border-[#2E2A26]'
            }`}
          >
            <div className="font-semibold flex items-center justify-between">
              <span>Local / Custom Endpoint</span>
              {aiSettings.provider === 'custom' && <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />}
            </div>
            <p className="text-[#57534E] dark:text-[#A8A29E]">
              Connect directly from your browser to local Ollama or an OpenAI-compatible server.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSaveAi('offline')}
            className={`p-4 rounded-xl border text-left space-y-1 ${
              aiSettings.provider === 'offline'
                ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E]'
                : 'border-[#E5E0D8] dark:border-[#2E2A26]'
            }`}
          >
            <div className="font-semibold flex items-center justify-between">
              <span>Deterministic Offline Only</span>
              {aiSettings.provider === 'offline' && <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />}
            </div>
            <p className="text-[#57534E] dark:text-[#A8A29E]">
              Zero LLM calls. Uses structured rules, licence audits, and catalog metadata.
            </p>
          </button>
        </div>

        {aiSettings.provider === 'custom' && (
          <div className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">OpenAI-Compatible Base URL</label>
              <input
                type="url"
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder="http://localhost:11434/v1"
                className="w-full px-3 py-1.5 font-mono rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Model Identifier</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder="llama3.2"
                  className="flex-1 px-3 py-1.5 font-mono rounded border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
                />
                <button
                  type="button"
                  onClick={() => handleSaveAi('custom')}
                  className="px-3 py-1.5 rounded bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] font-medium"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* GitHub API Connectivity */}
      <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-2 text-xs">
        <h2 className="font-editorial text-xl font-semibold flex items-center gap-2">
          <Github className="w-5 h-5" />
          GitHub REST API Status
        </h2>
        <p className="text-[#57534E] dark:text-[#A8A29E]">
          GitHub remains the authoritative source for live repository metadata, READMEs, files, releases, and contributors, cached in PostgreSQL to respect API limits.
        </p>
        {healthInfo && (
          <div className="pt-2 flex flex-wrap gap-4 font-mono">
            <span>
              Auth Mode:{' '}
              {healthInfo.github.authenticated
                ? 'Server Token Configured (5,000 req/hr)'
                : 'Unauthenticated Public API (60 req/hr + PostgreSQL cache)'}
            </span>
            {healthInfo.github.remaining !== null && (
              <span>
                Remaining Rate Quota: {healthInfo.github.remaining} / {healthInfo.github.limit}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Account */}
      <section className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6 space-y-3 text-xs">
        <h2 className="font-editorial text-xl font-semibold flex items-center gap-2">
          <User className="w-5 h-5" />
          Research Account
        </h2>
        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-semibold text-sm">{user.displayName || 'Researcher'}</div>
              <div className="font-mono text-[#57534E] dark:text-[#A8A29E]">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] hover:border-[#B45309]"
            >
              Sign out
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-[#57534E] dark:text-[#A8A29E]">
              Sign in with Google to synchronize collections, research notebooks, comparisons, and Remix Lab blueprints across sessions.
            </p>
            <button
              type="button"
              onClick={signInWithGoogle}
              className="px-4 py-2 rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] font-medium"
            >
              Sign in with Google
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

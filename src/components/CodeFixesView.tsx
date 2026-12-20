import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { CODE_PATCHES } from '../data/patches';
import type { CodePatch, PatchCategory } from '../types/app';

interface CodeFixesViewProps {
  onNotify: (msg: string) => void;
}

type CategoryFilter = 'all' | PatchCategory;

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'All',
  features: 'Features & Clips',
  reliability: 'Reliability',
  audio: 'Audio',
  build: '.NET 8 Build',
};

export function CodeFixesView({ onNotify }: CodeFixesViewProps) {
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visible =
    filter === 'all' ? CODE_PATCHES : CODE_PATCHES.filter((p) => p.category === filter);

  const copyPatch = async (patch: CodePatch) => {
    const content = `// ${patch.file} — ${patch.symbol}\n// ${patch.title}\n\n${patch.after}\n`;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(patch.id);
      onNotify(`Copied fix for ${patch.symbol}.`);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      onNotify('Clipboard unavailable — select and copy from the patch panel.');
    }
  };

  const downloadAll = () => {
    const text = CODE_PATCHES.map(
      (p, i) =>
        `/* ${i + 1}. [${p.severity.toUpperCase()} / ${p.category}] ${p.file} — ${p.symbol}\n * ${p.title}\n * ${p.summary}\n */\n\n${p.after}\n`,
    ).join('\n// -----------------------------------------------------------------\n\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dicksword-native-upgrade-pack.cs';
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Downloaded dicksword-native-upgrade-pack.cs.');
  };

  const severityColor = (sev: CodePatch['severity']) => {
    if (sev === 'high') return 'text-[var(--danger)]';
    if (sev === 'medium') return 'text-[var(--warn)]';
    return 'text-[var(--info)]';
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)]">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[var(--border-line)]">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-heading)]">Upgrade pack & C# fixes</h1>
            <p className="text-sm text-[var(--text-muted)] max-w-[66ch]">
              Full roadmap implemented as drop-in patches: audio-enabled <span className="font-mono text-[var(--text-primary)]">Clips.cs</span>, two-way adaptive bitrate, SDP candidate trimmer, per-peer volume & Opus PLC, device persistence, and <span className="font-mono text-[var(--text-primary)]">.NET 8</span> migration.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadAll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download upgrade pack</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter upgrades by category"
            className="inline-flex flex-wrap p-1 bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-lg gap-1"
          >
            {(['all', 'features', 'reliability', 'audio', 'build'] as const).map((cat) => {
              const count =
                cat === 'all'
                  ? CODE_PATCHES.length
                  : CODE_PATCHES.filter((p) => p.category === cat).length;
              return (
                <button
                  key={cat}
                  role="tab"
                  aria-selected={filter === cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    filter === cat
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}{' '}
                  <span className="font-mono tabular-nums opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            Showing {visible.length} of {CODE_PATCHES.length} patches
          </span>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {visible.map((patch) => (
            <article key={patch.id} className="py-7 first:pt-2 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`font-semibold ${severityColor(patch.severity)}`}>
                      {patch.severity[0].toUpperCase() + patch.severity.slice(1)} priority
                    </span>
                    <span aria-hidden="true" className="text-[var(--text-dim)]">
                      ·
                    </span>
                    <span className="font-mono text-[var(--text-secondary)]">{patch.file}</span>
                    <span aria-hidden="true" className="text-[var(--text-dim)]">
                      ·
                    </span>
                    <span className="font-mono text-[var(--text-muted)]">{patch.symbol}</span>
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-heading)]">{patch.title}</h2>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed">{patch.summary}</p>
                  <p className="text-xs text-[var(--accent)] pt-0.5">Impact: {patch.impact}</p>
                </div>

                <button
                  type="button"
                  onClick={() => copyPatch(patch)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] border border-[var(--border-line)] text-xs font-medium text-[var(--text-heading)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedId === patch.id ? (
                    <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  )}
                  <span>{copiedId === patch.id ? 'Copied' : 'Copy patch'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] text-xs font-medium text-[var(--danger)]">
                    Before
                  </div>
                  <pre className="p-3.5 overflow-x-auto font-mono text-[12px] leading-relaxed text-[var(--text-secondary)]">
                    <code>{patch.before}</code>
                  </pre>
                </div>
                <div className="bg-[var(--bg-panel)] border border-[var(--accent-border)] rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2 border-b border-[var(--accent-border)] text-xs font-medium text-[var(--accent)]">
                    After
                  </div>
                  <pre className="p-3.5 overflow-x-auto font-mono text-[12px] leading-relaxed text-[var(--text-primary)]">
                    <code>{patch.after}</code>
                  </pre>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

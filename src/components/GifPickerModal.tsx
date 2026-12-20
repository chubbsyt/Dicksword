import { useEffect, useState } from 'react';
import { ExternalLink, Link2, Search, Trash2, X } from 'lucide-react';
import type { GifProvider, SavedGif } from '../types/app';
import {
  buildExternalGifSearchUrl,
  detectGifSource,
  generateInviteKey,
  GIF_PACK,
  isSafeHttpUrl,
} from '../utils/dickswordCore';

interface OnlineGifResult {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
  source: GifProvider;
}

type GifTab = 'builtin' | 'saved' | GifProvider;

const PROVIDER_META: Record<GifProvider, { label: string; envVar: string; home: string }> = {
  klipy: { label: 'KLIPY', envVar: 'KLIPY_API_KEY', home: 'https://klipy.com/' },
  tenor: { label: 'Tenor', envVar: 'TENOR_API_KEY', home: 'https://tenor.com/' },
  giphy: { label: 'GIPHY', envVar: 'GIPHY_API_KEY', home: 'https://giphy.com/' },
};

const GIF_STYLES: Record<string, { bg: string; fg: string; subtitle: string }> = {
  GG: { bg: '#132d2b', fg: '#8feecb', subtitle: 'Good game' },
  LOL: { bg: '#1f2638', fg: '#c8d8ff', subtitle: 'Classic' },
  WOW: { bg: '#2e2418', fg: '#ffd8b5', subtitle: 'No way' },
  BRB: { bg: '#1c222d', fg: '#d6e2f5', subtitle: 'Back in a sec' },
  NICE: { bg: '#132d2b', fg: '#8feecb', subtitle: 'Clean play' },
  YES: { bg: '#183329', fg: '#8feecb', subtitle: 'Locked in' },
  NOPE: { bg: '#321e22', fg: '#ffb8c2', subtitle: 'Hard pass' },
  GLHF: { bg: '#192a36', fg: '#9fd8ff', subtitle: 'Have fun' },
};

export function BuiltinGifTile({ id, compact = false }: { id: string; compact?: boolean }) {
  const style = GIF_STYLES[id] ?? { bg: '#1c222d', fg: '#8feecb', subtitle: id };
  return (
    <div
      style={{ backgroundColor: style.bg, color: style.fg }}
      className={`rounded-lg border border-black/15 flex flex-col items-center justify-center select-none ${
        compact ? 'w-full h-20' : 'w-64 h-32'
      }`}
    >
      <span className={`font-mono font-bold tracking-wider ${compact ? 'text-lg' : 'text-3xl'}`}>
        {id}
      </span>
      <span className="text-[11px] opacity-85 mt-0.5">{style.subtitle}</span>
    </div>
  );
}

export function RemoteGifImage({
  url,
  label,
  className = '',
}: {
  url: string;
  label: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !isSafeHttpUrl(url)) {
    return (
      <div
        className={`rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] flex flex-col items-center justify-center text-center px-3 py-4 text-xs text-[var(--text-muted)] ${className}`}
      >
        <Link2 className="w-4 h-4 mb-1 text-[var(--accent)]" />
        <span className="truncate max-w-full font-medium text-[var(--text-primary)]">{label}</span>
        <span className="text-[11px] mt-0.5">Image preview unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={label}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`rounded-lg border border-[var(--border-line)] object-cover bg-[var(--bg-panel-alt)] ${className}`}
    />
  );
}

interface GifPickerModalProps {
  savedGifs: SavedGif[];
  onPickBuiltin: (id: string) => void;
  onPickRemote: (url: string, label: string) => void;
  onSaveGif: (gif: SavedGif) => void;
  onDeleteSavedGif: (id: string) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function GifPickerModal({
  savedGifs,
  onPickBuiltin,
  onPickRemote,
  onSaveGif,
  onDeleteSavedGif,
  onClose,
  onNotify,
}: GifPickerModalProps) {
  const [tab, setTab] = useState<GifTab>('klipy');
  const [providers, setProviders] = useState<Record<GifProvider, boolean>>({
    klipy: false,
    tenor: false,
    giphy: false,
  });
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<OnlineGifResult[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [pasteUrl, setPasteUrl] = useState('');
  const [pasteLabel, setPasteLabel] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    fetch('/api/gifs/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setProviders({
          klipy: Boolean(data.klipy),
          tenor: Boolean(data.tenor),
          giphy: Boolean(data.giphy),
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isProviderTab = tab === 'klipy' || tab === 'tenor' || tab === 'giphy';

  useEffect(() => {
    if (!isProviderTab) return;
    if (!providers[tab]) {
      setResults([]);
      setApiError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setApiError(null);
    const params = new URLSearchParams({ provider: tab, limit: '16' });
    if (query.trim()) params.set('q', query.trim());
    fetch(`/api/gifs?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { message?: string } | null;
          throw new Error(body?.message || `Could not reach ${PROVIDER_META[tab].label}.`);
        }
        return res.json() as Promise<{ results?: OnlineGifResult[] }>;
      })
      .then((data) => {
        if (!active) return;
        setResults(data.results ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setResults([]);
        setApiError(err instanceof Error ? err.message : 'GIF search failed.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, isProviderTab, providers, query]);

  const handleAddUrl = (sendImmediately: boolean) => {
    const cleanUrl = pasteUrl.trim();
    if (!isSafeHttpUrl(cleanUrl)) {
      onNotify('Paste a valid http:// or https:// GIF URL.');
      return;
    }
    const source = detectGifSource(cleanUrl);
    const label = pasteLabel.trim() || `${source.toUpperCase()} GIF`;
    const item: SavedGif = {
      id: generateInviteKey(),
      label: label.slice(0, 40),
      url: cleanUrl,
      source,
      addedAt: Date.now(),
    };
    onSaveGif(item);
    setPasteUrl('');
    setPasteLabel('');
    if (sendImmediately) {
      onPickRemote(item.url, item.label);
      onClose();
    } else {
      setTab('saved');
      onNotify(`Saved "${item.label}" to your GIF bank.`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="GIF banks"
      className="fixed inset-0 z-50 bg-[var(--backdrop)] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[85vh] shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-heading)]">GIF banks</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Connect KLIPY, Tenor, or GIPHY online, save direct GIF links, or send built-in reactions.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close GIF picker"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3.5 pb-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="GIF bank sources"
            className="inline-flex flex-wrap p-1 bg-[var(--bg-panel-alt)] border border-[var(--border-line)] rounded-lg gap-1"
          >
            {(['klipy', 'tenor', 'giphy', 'saved', 'builtin'] as const).map((id) => {
              const label =
                id === 'saved'
                  ? `Saved (${savedGifs.length})`
                  : id === 'builtin'
                    ? 'Built-in'
                    : PROVIDER_META[id].label;
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    tab === id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {isProviderTab && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search ${PROVIDER_META[tab].label} (e.g. high five, gg, laugh)...`}
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-xs text-[var(--text-heading)] placeholder-[var(--text-dim)]"
                  />
                </div>
                <a
                  href={buildExternalGifSearchUrl(tab, query)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] whitespace-nowrap shrink-0"
                >
                  <span>Browse {PROVIDER_META[tab].label}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
                </a>
              </div>

              {providers[tab] ? (
                loading ? (
                  <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                    Searching {PROVIDER_META[tab].label}...
                  </div>
                ) : apiError ? (
                  <div className="py-10 text-center text-xs text-[var(--warn)]">{apiError}</div>
                ) : results.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                    No GIFs matched your search.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {results.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onPickRemote(item.url, item.title);
                          onClose();
                        }}
                        className="group relative rounded-lg overflow-hidden hover:ring-2 hover:ring-[var(--accent)] cursor-pointer"
                      >
                        <RemoteGifImage
                          url={item.previewUrl}
                          label={item.title}
                          className="w-full h-24"
                        />
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <div className="p-4 rounded-xl bg-[var(--bg-panel-alt)] border border-[var(--border-line)] space-y-2.5">
                  <p className="text-sm font-medium text-[var(--text-heading)]">
                    Live {PROVIDER_META[tab].label} search ready to connect
                  </p>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Add <span className="font-mono text-[var(--text-primary)]">{PROVIDER_META[tab].envVar}</span> to your server environment to search {PROVIDER_META[tab].label} directly inside this picker. Until then, click <strong className="text-[var(--text-primary)]">Browse {PROVIDER_META[tab].label}</strong> above, copy any GIF image link, and paste it below to save or send it right away.
                  </p>
                </div>
              )}
            </>
          )}

          {tab === 'saved' && (
            savedGifs.length === 0 ? (
              <div className="py-10 text-center space-y-1.5">
                <p className="text-sm font-medium text-[var(--text-heading)]">No saved GIF links yet</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Paste any direct GIF or WebP link from KLIPY, Tenor, or GIPHY below to build your personal bank.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {savedGifs.map((gif) => (
                  <div
                    key={gif.id}
                    className="rounded-xl overflow-hidden bg-[var(--bg-panel-alt)] border border-[var(--border-line)] flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onPickRemote(gif.url, gif.label);
                        onClose();
                      }}
                      className="w-full cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      <RemoteGifImage url={gif.url} label={gif.label} className="w-full h-24 rounded-none border-0" />
                    </button>
                    <div className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-[var(--text-primary)] font-medium">
                        {gif.label}
                      </span>
                      <button
                        type="button"
                        aria-label={`Delete ${gif.label}`}
                        onClick={() => onDeleteSavedGif(gif.id)}
                        className="p-1 rounded hover:bg-[var(--danger-bg)] text-[var(--text-dim)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === 'builtin' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {GIF_PACK.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onPickBuiltin(id);
                      onClose();
                    }}
                    className="rounded-lg overflow-hidden hover:ring-2 hover:ring-[var(--accent)] transition-shadow cursor-pointer"
                  >
                    <BuiltinGifTile id={id} compact />
                  </button>
                ))}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Matches the 8 built-in reaction IDs validated in <span className="font-mono">Chat_e4f1f024.cs</span>.
              </p>
            </div>
          )}

          {/* Direct online GIF URL saver (always handy) */}
          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Add a direct online GIF link
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="url"
                value={pasteUrl}
                onChange={(e) => setPasteUrl(e.target.value)}
                placeholder="https://media.tenor.com/.../reaction.gif"
                className="sm:col-span-6 h-9 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-xs text-[var(--text-heading)] placeholder-[var(--text-dim)]"
              />
              <input
                type="text"
                maxLength={40}
                value={pasteLabel}
                onChange={(e) => setPasteLabel(e.target.value)}
                placeholder="Label (optional)"
                className="sm:col-span-3 h-9 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-xs text-[var(--text-heading)] placeholder-[var(--text-dim)]"
              />
              <div className="sm:col-span-3 flex gap-1.5">
                <button
                  type="button"
                  disabled={!pasteUrl.trim()}
                  onClick={() => handleAddUrl(false)}
                  className="flex-1 h-9 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] disabled:opacity-40 cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  disabled={!pasteUrl.trim()}
                  onClick={() => handleAddUrl(true)}
                  className="flex-1 h-9 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--accent-ink)] disabled:opacity-40 cursor-pointer"
                >
                  Send
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

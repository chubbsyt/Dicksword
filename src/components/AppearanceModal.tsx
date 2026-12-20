import { useEffect } from 'react';
import { Check, X } from 'lucide-react';
import {
  LAYOUT_OPTIONS,
  THEME_OPTIONS,
  type LayoutMode,
  type ThemeId,
} from '../types/app';

interface AppearanceModalProps {
  theme: ThemeId;
  layout: LayoutMode;
  onChangeTheme: (next: ThemeId) => void;
  onChangeLayout: (next: LayoutMode) => void;
  onClose: () => void;
}

function LayoutPreview({ mode, active }: { mode: LayoutMode; active: boolean }) {
  const accent = active ? 'bg-[var(--accent)]' : 'bg-[var(--text-dim)]/50';
  const block = 'bg-[var(--bg-tile-hover)]';

  if (mode === 'deck') {
    return (
      <div className="h-14 rounded-lg bg-[var(--bg-panel-alt)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-1">
        <div className="h-2 rounded-sm bg-[var(--bg-tile)] flex items-center gap-1 px-1">
          <span className={`w-4 h-1 rounded-full ${accent}`} />
          <span className={`w-3 h-1 rounded-full ${block}`} />
          <span className={`w-3 h-1 rounded-full ${block} ml-auto`} />
        </div>
        <div className="flex-1 flex gap-1">
          <div className={`flex-1 rounded-sm ${block}`} />
          <div className="w-7 rounded-sm bg-[var(--bg-tile)]" />
        </div>
      </div>
    );
  }

  if (mode === 'dock') {
    return (
      <div className="h-14 rounded-lg bg-[var(--bg-panel-alt)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-1 relative">
        <div className={`flex-1 rounded-sm ${block}`} />
        <div className="w-3/4 h-2.5 mx-auto rounded-full bg-[var(--bg-panel)] border border-[var(--border-strong)] flex items-center justify-center gap-1.5">
          <span className={`w-2 h-1 rounded-full ${accent}`} />
          <span className={`w-2 h-1 rounded-full ${block}`} />
          <span className={`w-2 h-1 rounded-full ${block}`} />
        </div>
      </div>
    );
  }

  return (
    <div className="h-14 rounded-lg bg-[var(--bg-panel-alt)] border border-[var(--border-subtle)] p-1.5 flex gap-1">
      <div className="w-7 rounded-sm bg-[var(--bg-tile)] flex flex-col gap-1 p-1">
        <span className={`w-full h-1 rounded-full ${accent}`} />
        <span className={`w-4 h-1 rounded-full ${block}`} />
        <span className={`w-3 h-1 rounded-full ${block} mt-auto`} />
      </div>
      <div className={`flex-1 rounded-sm ${block}`} />
    </div>
  );
}

export function AppearanceModal({
  theme,
  layout,
  onChangeTheme,
  onChangeLayout,
  onClose,
}: AppearanceModalProps) {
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Appearance and layout"
      className="fixed inset-0 z-50 bg-[var(--backdrop)] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl max-w-2xl w-full overflow-hidden flex flex-col shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-heading)]">Layout & color scheme</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Changes apply instantly and persist in this browser.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close appearance settings"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto max-h-[78vh]">
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">Workspace layout</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {LAYOUT_OPTIONS.map((opt) => {
                const active = layout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeLayout(opt.id)}
                    className={`p-3 rounded-xl border text-left space-y-2.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                        : 'bg-[var(--bg-panel-alt)] border-[var(--border-line)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <LayoutPreview mode={opt.id} active={active} />
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-heading)]">
                        <span>{opt.name}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[var(--accent)]" />}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                        {opt.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">Color scheme</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {THEME_OPTIONS.map((opt) => {
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeTheme(opt.id)}
                    className={`p-3.5 rounded-xl border text-left flex items-center gap-3.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                        : 'bg-[var(--bg-panel-alt)] border-[var(--border-line)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex -space-x-1.5 shrink-0">
                      {opt.swatches.map((hex) => (
                        <span
                          key={hex}
                          style={{ backgroundColor: hex }}
                          className="w-7 h-7 rounded-full border border-black/20"
                        />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-heading)]">
                        <span className="truncate">
                          {opt.name}
                          {opt.isLight ? ' · Light' : ''}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{opt.tagline}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--accent-ink)] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

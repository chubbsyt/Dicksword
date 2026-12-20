import { useEffect, useRef, useState } from 'react';
import { Download, Film, Play, Scissors, Share2, Trash2, X } from 'lucide-react';
import type { SavedClip } from '../types/app';
import {
  clampTrimRange,
  formatBytes,
  formatDuration,
  formatTimestamp,
} from '../utils/dickswordCore';

interface ClipsViewProps {
  clips: SavedClip[];
  onDelete: (id: string) => void;
  onUpdateTrim: (id: string, trimStartSec: number, trimEndSec: number) => void;
  onShareToChat: (clip: SavedClip) => void;
  onGoToLounge: () => void;
  onNotify: (msg: string) => void;
}

export function ClipsView({
  clips,
  onDelete,
  onUpdateTrim,
  onShareToChat,
  onGoToLounge,
  onNotify,
}: ClipsViewProps) {
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(1);
  const videoRef = useRef<HTMLVideoElement>(null);

  const activeClip = clips.find((c) => c.id === activeClipId) ?? null;

  useEffect(() => {
    if (!activeClip) return;
    const range = clampTrimRange(
      activeClip.trimStartSec ?? 0,
      activeClip.trimEndSec ?? activeClip.durationSec,
      Math.max(1, activeClip.durationSec),
    );
    setTrimStart(range.start);
    setTrimEnd(range.end);
  }, [activeClip?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!activeClipId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setActiveClipId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeClipId]);

  const downloadClip = (clip: SavedClip) => {
    const a = document.createElement('a');
    a.href = clip.url;
    a.download = `${clip.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.webm`;
    a.click();
    onNotify(`Downloaded ${clip.title}.webm.`);
  };

  const handlePlaySelection = () => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = trimStart;
    el.play().catch(() => {});
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || !activeClip) return;
    if (el.currentTime >= trimEnd) {
      el.currentTime = trimStart;
      el.pause();
    }
  };

  const applyTrim = () => {
    if (!activeClip) return;
    onUpdateTrim(activeClip.id, trimStart, trimEnd);
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)]">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[var(--border-line)]">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-heading)]">Saved clips</h1>
            <p className="text-sm text-[var(--text-muted)] max-w-[64ch]">
              Rolling stream captures up to 3:00 (180 s). Click any clip to open the player with in/out trim controls, download as WebM, or post a summary to room chat.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
            {clips.length} {clips.length === 1 ? 'clip' : 'clips'}
          </span>
        </div>

        {clips.length === 0 ? (
          <div className="py-16 text-center space-y-4 max-w-md mx-auto">
            <div className="w-12 h-12 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-line)] flex items-center justify-center mx-auto">
              <Film className="w-5 h-5 text-[var(--accent)]" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-[var(--text-heading)]">No clips captured yet</h2>
              <p className="text-sm text-[var(--text-muted)]">
                Open Lounge, start watching or previewing a stream, wait a few seconds for the rolling buffer to fill, then click Save clip (up to 3 minutes).
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToLounge}
              className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold transition-colors cursor-pointer"
            >
              Go to Lounge
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {clips.map((clip) => {
              const hasTrim =
                clip.trimStartSec !== undefined &&
                clip.trimEndSec !== undefined &&
                (clip.trimStartSec > 0 || clip.trimEndSec < clip.durationSec);
              return (
                <article
                  key={clip.id}
                  className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setActiveClipId(clip.id)}
                    className="relative aspect-video bg-[var(--bg-stage)] w-full overflow-hidden group cursor-pointer"
                  >
                    <video
                      src={clip.url}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/90 via-black/60 to-transparent flex items-end justify-between px-4 pb-2.5 text-xs">
                      <span className="font-mono text-white tabular-nums">
                        {hasTrim
                          ? `${formatDuration(clip.trimStartSec!)}–${formatDuration(clip.trimEndSec!)}`
                          : formatDuration(clip.durationSec)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#8feecb] font-medium group-hover:underline">
                        <Play className="w-3 h-3" />
                        <span>Play & trim</span>
                      </span>
                    </div>
                  </button>

                  <div className="p-4 flex flex-col gap-3 flex-1">
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-[var(--text-heading)] truncate">{clip.title}</h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
                        <span>{clip.sourceLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{clip.resolution}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{formatBytes(clip.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTimestamp(clip.createdAt)}</span>
                      </div>
                    </div>

                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => downloadClip(clip)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareToChat(clip)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Post to chat</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${clip.title}`}
                        onClick={() => {
                          if (activeClipId === clip.id) setActiveClipId(null);
                          onDelete(clip.id);
                        }}
                        className="ml-auto p-1.5 rounded-lg hover:bg-[var(--danger-bg)] text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {activeClip && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Trim and play ${activeClip.title}`}
          className="fixed inset-0 z-50 bg-[var(--backdrop)] flex items-center justify-center p-4"
          onClick={() => setActiveClipId(null)}
        >
          <div
            className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl max-w-4xl w-full overflow-hidden flex flex-col shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--border-line)] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--text-heading)] truncate">{activeClip.title}</h2>
                <p className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                  {formatDuration(activeClip.durationSec)} total · {activeClip.resolution} ·{' '}
                  {formatBytes(activeClip.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close clip player"
                onClick={() => setActiveClipId(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[var(--bg-stage)] aspect-video max-h-[55vh] flex items-center justify-center">
              <video
                ref={videoRef}
                src={activeClip.url}
                controls
                onTimeUpdate={handleTimeUpdate}
                className="w-full h-full object-contain"
              />
            </div>

            <div className="p-4 border-t border-[var(--border-line)] space-y-3 bg-[var(--bg-panel-alt)]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-heading)]">
                  <Scissors className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Trim window</span>
                </span>
                <span className="font-mono text-[var(--accent)] tabular-nums">
                  In {formatDuration(trimStart)} · Out {formatDuration(trimEnd)} · Selected{' '}
                  {formatDuration(trimEnd - trimStart)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1 block">
                  <span className="flex justify-between text-[11px] text-[var(--text-muted)]">
                    <span>Start (In)</span>
                    <span className="font-mono text-[var(--text-heading)] tabular-nums">
                      {formatDuration(trimStart)}
                    </span>
                  </span>
                  <input
                    type="range"
                    aria-label="Trim start time"
                    min={0}
                    max={Math.max(0, activeClip.durationSec - 1)}
                    step={1}
                    value={trimStart}
                    onChange={(e) => {
                      const next = clampTrimRange(
                        Number(e.target.value),
                        trimEnd,
                        Math.max(1, activeClip.durationSec),
                      );
                      setTrimStart(next.start);
                      setTrimEnd(next.end);
                    }}
                    className="w-full ds-slider"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="flex justify-between text-[11px] text-[var(--text-muted)]">
                    <span>End (Out)</span>
                    <span className="font-mono text-[var(--text-heading)] tabular-nums">
                      {formatDuration(trimEnd)}
                    </span>
                  </span>
                  <input
                    type="range"
                    aria-label="Trim end time"
                    min={1}
                    max={Math.max(1, activeClip.durationSec)}
                    step={1}
                    value={trimEnd}
                    onChange={(e) => {
                      const next = clampTrimRange(
                        trimStart,
                        Number(e.target.value),
                        Math.max(1, activeClip.durationSec),
                      );
                      setTrimStart(next.start);
                      setTrimEnd(next.end);
                    }}
                    className="w-full ds-slider"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handlePlaySelection}
                  className="px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] cursor-pointer"
                >
                  Preview selection
                </button>
                <button
                  type="button"
                  onClick={applyTrim}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer"
                >
                  Save trim markers
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

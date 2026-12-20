import { useState } from 'react';
import { ArrowRight, Code2, Play } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { THEME_OPTIONS, type ThemeId } from '../types/app';
import { isValidInviteCode } from '../utils/dickswordCore';

interface LobbyViewProps {
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  onCreate: (name: string, title: string) => void;
  onJoin: (name: string, title: string, code: string) => void;
  onSolo: (name: string) => void;
  onOpenFixes: () => void;
}

export function LobbyView({
  theme,
  onChangeTheme,
  onCreate,
  onJoin,
  onSolo,
  onOpenFixes,
}: LobbyViewProps) {
  const [name, setName] = useState('Player');
  const [roomName, setRoomName] = useState('Our room');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');

  const handleCreate = () => {
    const cleanName = name.trim() || 'Player';
    const cleanTitle = roomName.trim() || 'Our room';
    setError('');
    onCreate(cleanName, cleanTitle);
  };

  const handleJoin = () => {
    if (!isValidInviteCode(inviteCode)) {
      setError('Paste the complete DS5 invite (16-byte base64url code).');
      return;
    }
    setError('');
    onJoin(name.trim() || 'Player', roomName.trim() || 'Our room', inviteCode.trim());
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="h-16 px-6 md:px-10 border-b border-[var(--border-line)] bg-[var(--bg-panel)] flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <BrandMark className="w-9 h-9" />
          <span className="text-lg font-bold tracking-tight text-[var(--text-heading)]">Dicksword</span>
        </div>
        <nav className="hidden sm:flex items-center gap-6 text-sm text-[var(--text-muted)]">
          <button
            type="button"
            onClick={onOpenFixes}
            className="hover:text-[var(--text-heading)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Code Fixes
          </button>
          <button
            type="button"
            onClick={() => onSolo(name.trim() || 'Player')}
            className="hover:text-[var(--text-heading)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Solo Test
          </button>
        </nav>
        <button
          type="button"
          onClick={handleCreate}
          className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Create room
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[980px] grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <section className="lg:col-span-7 space-y-6">
            <p className="text-xs font-medium text-[var(--accent)]">
              Interactive browser preview · C# WinForms source attached
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-[var(--text-heading)] [text-wrap:balance]">
              Your private room, previewed directly in the browser.
            </h1>
            <p className="text-[15px] leading-relaxed text-[var(--text-muted)] max-w-[54ch]">
              The Windows executable uses WinForms, FFmpeg, WASAPI, and native WebRTC, so it cannot execute inside this iframe. Try custom profiles, online GIF banks, three distinct workspace layouts, four color schemes, 3-minute rolling clips, and copyable C# patches.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onSolo(name.trim() || 'Player')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--bg-tile)] text-[var(--text-heading)] text-sm font-medium hover:bg-[var(--bg-tile-hover)] border border-[var(--border-line)] transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 text-[var(--accent)]" />
                <span>Launch Solo test</span>
              </button>
              <button
                type="button"
                onClick={onOpenFixes}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] text-sm font-medium transition-colors cursor-pointer"
              >
                <Code2 className="w-4 h-4 text-[var(--accent)]" />
                <span>Inspect 13 C# upgrades</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="text-xs text-[var(--text-muted)] mr-1">Color scheme</span>
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                    theme === opt.id
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-heading)] font-medium'
                      : 'bg-[var(--bg-panel)] border-[var(--border-line)] text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  <span
                    style={{ backgroundColor: opt.swatches[2] }}
                    className="w-2.5 h-2.5 rounded-full border border-black/20"
                  />
                  <span>{opt.name}</span>
                </button>
              ))}
            </div>

            <div className="pt-4 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-6 max-w-md">
              <div>
                <div className="font-mono text-lg font-semibold text-[var(--text-heading)] tabular-nums">3</div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">Room layouts</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-[var(--text-heading)] tabular-nums">3:00</div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">Max clip buffer</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-[var(--accent)] tabular-nums">13</div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">Upgrade patches</div>
              </div>
            </div>
          </section>

          <section
            aria-label="Room entry"
            className="lg:col-span-5 bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl p-6 sm:p-7 space-y-5"
          >
            <div>
              <h2 className="text-xl font-semibold text-[var(--text-heading)]">Your private room</h2>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Up to 4 people · share your DS5 code privately.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="lobby-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Your name
                </label>
                <input
                  id="lobby-name"
                  type="text"
                  maxLength={24}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-sm text-[var(--text-heading)] placeholder-[var(--text-dim)]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="lobby-room" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Room name
                </label>
                <input
                  id="lobby-room"
                  type="text"
                  maxLength={32}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-sm text-[var(--text-heading)] placeholder-[var(--text-dim)]"
                />
              </div>

              <button
                type="button"
                onClick={handleCreate}
                className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold transition-colors cursor-pointer"
              >
                <span>Create room</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="lobby-invite" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Or enter a native invite code
                </label>
                <input
                  id="lobby-invite"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => {
                    setInviteCode(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="DS5-..."
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] font-mono text-xs text-[var(--text-heading)] placeholder-[var(--text-dim)]"
                />
              </div>

              {error && (
                <p role="alert" className="text-xs text-[var(--warn)]">
                  {error}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleJoin}
                  className="h-9 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] border border-[var(--border-line)] text-sm font-medium text-[var(--text-heading)] transition-colors cursor-pointer"
                >
                  Join room
                </button>
                <button
                  type="button"
                  onClick={() => onSolo(name.trim() || 'Player')}
                  className="h-9 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] border border-[var(--border-line)] text-sm font-medium text-[var(--accent)] transition-colors cursor-pointer"
                >
                  Solo test
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

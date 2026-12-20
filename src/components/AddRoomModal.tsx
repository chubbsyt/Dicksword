import { useEffect, useState } from 'react';
import { Hash, Volume2, X } from 'lucide-react';

interface AddRoomModalProps {
  initialKind: 'text' | 'voice';
  onCreate: (kind: 'text' | 'voice', name: string) => void;
  onClose: () => void;
}

export function AddRoomModal({ initialKind, onCreate, onClose }: AddRoomModalProps) {
  const [kind, setKind] = useState<'text' | 'voice'>(initialKind);
  const [name, setName] = useState('');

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned =
      kind === 'text'
        ? name
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-\s]/g, '')
            .replace(/\s+/g, '-')
            .slice(0, 24)
        : name.trim().slice(0, 28);
    if (!cleaned) return;
    onCreate(kind, cleaned);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add room or voice chat"
      className="fixed inset-0 z-50 bg-[var(--backdrop)] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl max-w-sm w-full p-5 space-y-4 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--text-heading)]">
            {kind === 'text' ? 'New text room' : 'New voice chat'}
          </h2>
          <button
            type="button"
            aria-label="Close add room dialog"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[var(--bg-panel-alt)] border border-[var(--border-line)]">
          <button
            type="button"
            onClick={() => setKind('text')}
            className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              kind === 'text'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            <span>Text room</span>
          </button>
          <button
            type="button"
            onClick={() => setKind('voice')}
            className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              kind === 'voice'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Voice chat</span>
          </button>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {kind === 'text' ? 'Room name' : 'Voice chat name'}
          </span>
          <input
            type="text"
            autoFocus
            maxLength={28}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={kind === 'text' ? 'clips-and-highlights' : 'Squad Voice'}
            className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-sm text-[var(--text-heading)] placeholder-[var(--text-dim)]"
          />
        </label>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--accent-ink)] disabled:opacity-45 cursor-pointer"
          >
            Create
          </button>
        </div>
      </form>
    </div>
  );
}

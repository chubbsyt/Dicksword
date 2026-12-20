import { useEffect, useRef, useState } from 'react';
import { Upload, Volume2, VolumeX, X } from 'lucide-react';
import {
  AVATAR_SWATCHES,
  STATUS_LABELS,
  type PeerMember,
  type PresenceStatus,
  type UserProfile,
} from '../types/app';
import { Avatar } from './Avatar';

interface ProfileEditorModalProps {
  profile: UserProfile;
  onSave: (next: UserProfile) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      if (typeof reader.result === 'string') img.src = reader.result;
      else reject(new Error('Invalid image payload.'));
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileEditorModal({
  profile,
  onSave,
  onClose,
  onNotify,
}: ProfileEditorModalProps) {
  const [draft, setDraft] = useState<UserProfile>(profile);
  const fileRef = useRef<HTMLInputElement>(null);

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

  const handlePhotoUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Choose a PNG, JPEG, WebP, or GIF image.');
      return;
    }
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setDraft((prev) => ({ ...prev, avatarKind: 'photo', avatarDataUrl: dataUrl }));
    } catch {
      onNotify('Could not load that avatar image.');
    }
  };

  const handleSubmit = () => {
    const cleanName = draft.displayName.trim() || 'Player';
    const rawHandle = draft.handle.trim().replace(/\s+/g, '').replace(/^@+/, '');
    const cleanHandle = rawHandle ? `@${rawHandle.slice(0, 20)}` : `@${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || 'player'}`;
    onSave({
      ...draft,
      displayName: cleanName.slice(0, 24),
      handle: cleanHandle,
      bio: draft.bio.trim().slice(0, 80),
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit your profile"
      className="fixed inset-0 z-50 bg-[var(--backdrop)] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl max-w-md w-full overflow-hidden flex flex-col shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--text-heading)]">Your profile</h2>
          <button
            type="button"
            aria-label="Close profile editor"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto max-h-[75vh]">
          {/* Live card preview */}
          <div className="p-4 rounded-xl bg-[var(--bg-panel-alt)] border border-[var(--border-subtle)] flex items-center gap-4">
            <Avatar
              name={draft.displayName || 'Player'}
              color={draft.avatarColor}
              kind={draft.avatarKind}
              dataUrl={draft.avatarDataUrl}
              size="lg"
            />
            <div className="min-w-0 space-y-0.5">
              <div className="text-base font-semibold text-[var(--text-heading)] truncate">
                {draft.displayName || 'Player'}
              </div>
              <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                {draft.handle || '@player'} · {STATUS_LABELS[draft.status]}
              </div>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                {draft.bio || 'No status note set'}
              </p>
            </div>
          </div>

          {/* Avatar mode */}
          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">Avatar</span>
            <div className="flex flex-wrap items-center gap-2">
              {(['initials', 'logo'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, avatarKind: kind }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    draft.avatarKind === kind
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
                      : 'bg-[var(--bg-tile)] text-[var(--text-secondary)] hover:bg-[var(--bg-tile-hover)]'
                  }`}
                >
                  {kind === 'initials' ? 'Monogram' : 'Dicksword logo'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  draft.avatarKind === 'photo'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
                    : 'bg-[var(--bg-tile)] text-[var(--text-secondary)] hover:bg-[var(--bg-tile-hover)]'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload photo</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePhotoUpload(f);
                  e.target.value = '';
                }}
              />
            </div>

            {draft.avatarKind === 'initials' && (
              <div className="flex flex-wrap gap-2 pt-1">
                {AVATAR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={`Choose color ${swatch}`}
                    onClick={() => setDraft((prev) => ({ ...prev, avatarColor: swatch }))}
                    style={{ backgroundColor: swatch }}
                    className={`w-7 h-7 rounded-lg cursor-pointer transition-transform ${
                      draft.avatarColor === swatch
                        ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-panel)] ring-[var(--accent)] scale-105'
                        : 'hover:scale-105'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Display name</span>
              <input
                type="text"
                maxLength={24}
                value={draft.displayName}
                onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-sm text-[var(--text-heading)]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Handle</span>
              <input
                type="text"
                maxLength={21}
                value={draft.handle}
                onChange={(e) => setDraft((prev) => ({ ...prev, handle: e.target.value }))}
                placeholder="@player"
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] font-mono text-xs text-[var(--text-heading)]"
              />
            </label>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Status note</span>
            <input
              type="text"
              maxLength={80}
              value={draft.bio}
              onChange={(e) => setDraft((prev) => ({ ...prev, bio: e.target.value }))}
              placeholder="What are you playing or watching?"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-sm text-[var(--text-heading)] placeholder-[var(--text-dim)]"
            />
          </label>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">Availability</span>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(STATUS_LABELS) as PresenceStatus[]).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, status }))}
                  className={`h-9 px-3 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                    draft.status === status
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
                      : 'bg-[var(--bg-tile)] text-[var(--text-secondary)] hover:bg-[var(--bg-tile-hover)]'
                  }`}
                >
                  {STATUS_LABELS[status]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--text-muted)]">Saved in this browser</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--accent-ink)] cursor-pointer"
            >
              Save profile
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface MemberProfileModalProps {
  peer: PeerMember;
  onUpdatePeer: (id: string, next: Partial<PeerMember>) => void;
  onClose: () => void;
}

export function MemberProfileModal({ peer, onUpdatePeer, onClose }: MemberProfileModalProps) {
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
      aria-label={`${peer.name} profile`}
      className="fixed inset-0 z-50 bg-[var(--backdrop)] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl max-w-sm w-full p-5 space-y-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <Avatar name={peer.name} color={peer.avatarColor} size="lg" />
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-lg font-semibold text-[var(--text-heading)] truncate">{peer.name}</h2>
              <p className="text-xs font-mono text-[var(--text-muted)]">
                {peer.handle} · {STATUS_LABELS[peer.status]}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {peer.sharing ? 'Sharing screen' : peer.talking ? 'Speaking in Lounge' : 'In room'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close member profile"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{peer.bio}</p>

        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
          <label className="space-y-1.5 block">
            <span className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>User volume (demo mixer)</span>
              <span className="font-mono text-[var(--text-heading)] tabular-nums">
                {peer.mutedLocal ? 'Muted' : `${peer.volume}%`}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={200}
              value={peer.volume}
              onChange={(e) => onUpdatePeer(peer.id, { volume: Number(e.target.value) })}
              className="w-full ds-slider"
            />
          </label>

          <button
            type="button"
            onClick={() => onUpdatePeer(peer.id, { mutedLocal: !peer.mutedLocal })}
            className={`w-full h-9 rounded-lg inline-flex items-center justify-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
              peer.mutedLocal
                ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                : 'bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-heading)]'
            }`}
          >
            {peer.mutedLocal ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{peer.mutedLocal ? 'Unmute for me' : 'Mute for me'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

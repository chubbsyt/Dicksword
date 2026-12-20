import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { openAesGcmDemo, sealAesGcmDemo, trimSdpCandidates } from '../utils/dickswordCore';

interface ManualPairingModalProps {
  roomKey: string;
  isOwner: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const SAMPLE_MULTI_NIC_SDP = [
  'v=0',
  'o=- 814928174 2 IN IP4 127.0.0.1',
  's=Dicksword-Native',
  't=0 0',
  'a=candidate:1 1 udp 2122260223 127.0.0.1 54321 typ host',
  'a=candidate:2 1 udp 2122260223 169.254.18.21 54322 typ host',
  'a=candidate:3 1 udp 2122260223 172.24.160.1 54323 typ host',
  'a=candidate:4 1 udp 2122260223 192.168.1.40 54324 typ host',
  'a=candidate:5 1 udp 2122260223 192.168.1.40 54324 typ host',
  'a=candidate:6 1 udp 1686052607 203.0.113.10 54324 typ srflx raddr 192.168.1.40 rport 54324',
].join('\r\n');

export function ManualPairingModal({ roomKey, isOwner, onClose, onNotify }: ManualPairingModalProps) {
  const [roleOwner, setRoleOwner] = useState(isOwner);
  const [nonce] = useState(() => Math.random().toString(36).slice(2, 12));
  const [generated, setGenerated] = useState('');
  const [pasteInput, setPasteInput] = useState('');
  const [trimSummary, setTrimSummary] = useState('');
  const [status, setStatus] = useState(
    isOwner
      ? 'Generate an encrypted AES-GCM offer to share privately.'
      : 'Paste the creator’s encrypted offer below.',
  );
  const [copied, setCopied] = useState(false);

  const handleGenerateOffer = async () => {
    try {
      const trimmed = trimSdpCandidates(SAMPLE_MULTI_NIC_SDP);
      setTrimSummary(
        `SDP trimmed ${trimmed.originalBytes} B → ${trimmed.trimmedBytes} B (${trimmed.removedCandidates} unused/duplicate candidates removed · ${trimmed.fitsNtfyLimit ? 'fits ntfy.sh 4 KB limit' : 'use manual paste'})`,
      );
      const sealed = await sealAesGcmDemo(roomKey, {
        type: 'offer',
        id: nonce,
        text: trimmed.trimmedSdp,
      });
      setGenerated(sealed);
      setStatus('Encrypted offer ready. Copy it privately and paste your friend’s reply below.');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Encryption error.');
    }
  };

  const handleProcessPaste = async () => {
    try {
      const msg = await openAesGcmDemo<{ type: string; id?: string; text: string; token?: string }>(
        roomKey,
        pasteInput.trim(),
      );
      if (roleOwner) {
        if (msg.type !== 'answer') throw new Error('Expected an answer payload.');
        setStatus('Decrypted friend’s answer successfully. Ready to connect in native client.');
      } else {
        if (msg.type !== 'offer') throw new Error('Expected an offer payload.');
        const reply = await sealAesGcmDemo(roomKey, {
          type: 'answer',
          text: 'v=0\r\ns=Dicksword-Answer',
          token: msg.id ?? nonce,
        });
        setGenerated(reply);
        setStatus('Decrypted offer and generated encrypted reply.');
      }
    } catch {
      setStatus('Check the room code and paste the full encrypted message.');
    }
  };

  const handleCopy = async () => {
    if (!generated) return;
    try {
      await navigator.clipboard.writeText(generated);
      setCopied(true);
      onNotify('Encrypted pairing message copied.');
      setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotify('Select the message and press Ctrl+C to copy.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Manual pairing"
      className="fixed inset-0 z-50 bg-[var(--backdrop)] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl max-w-xl w-full p-6 space-y-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-heading)]">Manual pairing</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Uses real Web Crypto AES-GCM matching <span className="font-mono">Wire.Seal / Wire.Open</span>.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close manual pairing"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="inline-flex p-1 bg-[var(--bg-tile)] rounded-lg gap-1">
          <button
            type="button"
            onClick={() => setRoleOwner(true)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              roleOwner ? 'bg-[var(--bg-panel)] text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
            }`}
          >
            Creator (offer)
          </button>
          <button
            type="button"
            onClick={() => setRoleOwner(false)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              !roleOwner ? 'bg-[var(--bg-panel)] text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
            }`}
          >
            Guest (answer)
          </button>
        </div>

        <div className="space-y-1">
          <p className="text-xs text-[var(--warn)]">{status}</p>
          {trimSummary && (
            <p className="text-[11px] font-mono text-[var(--accent)] tabular-nums">{trimSummary}</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="manual-result" className="text-xs font-medium text-[var(--text-secondary)]">
              Sealed outgoing message
            </label>
            <div className="flex items-center gap-2">
              {roleOwner && (
                <button
                  type="button"
                  onClick={handleGenerateOffer}
                  className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Generate offer
                </button>
              )}
              <button
                type="button"
                disabled={!generated}
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs text-[var(--text-heading)] disabled:opacity-40 cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-[var(--accent)]" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
          <textarea
            id="manual-result"
            readOnly
            rows={3}
            value={generated}
            placeholder="Encrypted base64url IV.ciphertext will appear here..."
            className="w-full p-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] font-mono text-xs text-[var(--text-heading)] resize-none"
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="manual-paste" className="text-xs font-medium text-[var(--text-secondary)]">
            Paste peer’s encrypted message
          </label>
          <textarea
            id="manual-paste"
            rows={3}
            value={pasteInput}
            onChange={(e) => setPasteInput(e.target.value)}
            placeholder="Paste an IV.ciphertext string encrypted with the same room key"
            className="w-full p-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] font-mono text-xs text-[var(--text-heading)] resize-none"
          />
        </div>

        <div className="flex justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-sm text-[var(--text-heading)] cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!pasteInput.trim()}
            onClick={handleProcessPaste}
            className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold disabled:opacity-45 cursor-pointer"
          >
            {roleOwner ? 'Verify answer' : 'Generate reply'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface RoomSettingsModalProps {
  name: string;
  turnUrl: string;
  solo: boolean;
  onSave: (name: string, turnUrl: string) => void;
  onForget: () => void;
  onClose: () => void;
}

export function RoomSettingsModal({
  name,
  turnUrl,
  solo,
  onSave,
  onForget,
  onClose,
}: RoomSettingsModalProps) {
  const [draftName, setDraftName] = useState(name);
  const [draftTurn, setDraftTurn] = useState(turnUrl);
  const [confirmForget, setConfirmForget] = useState(false);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Room settings"
      className="fixed inset-0 z-50 bg-[var(--backdrop)] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl max-w-md w-full p-6 space-y-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <h2 className="text-lg font-semibold text-[var(--text-heading)]">Room settings</h2>
          <button
            type="button"
            aria-label="Close room settings"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="settings-name" className="text-xs font-medium text-[var(--text-secondary)]">
              Display name
            </label>
            <input
              id="settings-name"
              type="text"
              maxLength={24}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-sm text-[var(--text-heading)]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="settings-turn" className="text-xs font-medium text-[var(--text-secondary)]">
              Optional TURN URL · session only
            </label>
            <input
              id="settings-turn"
              type="text"
              value={draftTurn}
              onChange={(e) => setDraftTurn(e.target.value)}
              placeholder="turn:user:password@host:3478"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] font-mono text-xs text-[var(--text-heading)] placeholder-[var(--text-dim)]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
          {!confirmForget ? (
            <button
              type="button"
              onClick={() => (solo ? onForget() : setConfirmForget(true))}
              className="text-xs font-medium text-[var(--warn)] hover:underline cursor-pointer"
            >
              {solo ? 'Back to home' : 'Forget this room'}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--warn)]">Clear local room?</span>
              <button
                type="button"
                onClick={onForget}
                className="px-2.5 py-1 rounded bg-[var(--danger-bg)] text-[var(--danger)] text-xs font-medium cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmForget(false)}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onSave(draftName.trim() || 'Player', draftTurn.trim())}
            className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold cursor-pointer"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

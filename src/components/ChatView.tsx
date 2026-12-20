import { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Paperclip, Send, Smile, X } from 'lucide-react';
import type { ChatMessage, PeerMember, SavedGif, UserProfile } from '../types/app';
import {
  formatBytes,
  formatTimestamp,
  GIF_PACK,
  MAX_FILE_BYTES,
  MAX_QUEUED_MESSAGES,
  sanitizeFileName,
} from '../utils/dickswordCore';
import { Avatar } from './Avatar';
import { BuiltinGifTile, GifPickerModal, RemoteGifImage } from './GifPickerModal';

interface ChatViewProps {
  messages: ChatMessage[];
  roomName: string;
  userProfile: UserProfile;
  peers: PeerMember[];
  savedGifs: SavedGif[];
  online: boolean;
  onSendMessage: (text: string, gif?: string, gifUrl?: string, gifLabel?: string) => void;
  onSendFile: (file: { name: string; size: number; dataUrl?: string; isImage: boolean }) => void;
  onSaveGif: (gif: SavedGif) => void;
  onDeleteSavedGif: (id: string) => void;
  onOpenMyProfile: () => void;
  onOpenPeerProfile: (peer: PeerMember) => void;
  onNotify: (msg: string) => void;
}

export function ChatView({
  messages,
  userProfile,
  peers,
  savedGifs,
  online,
  onSendMessage,
  onSendFile,
  onSaveGif,
  onDeleteSavedGif,
  onOpenMyProfile,
  onOpenPeerProfile,
  onNotify,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [stagedFile, setStagedFile] = useState<{
    name: string;
    size: number;
    dataUrl?: string;
    isImage: boolean;
  } | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const stageNativeFile = (file: File) => {
    if (file.size < 1 || file.size > MAX_FILE_BYTES) {
      onNotify('Choose a file up to 50 MiB.');
      return;
    }
    const isImage =
      /\.(png|gif|jpe?g|bmp|webp)$/i.test(file.name) || file.type.startsWith('image/');
    if (isImage && file.size <= 4 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        setStagedFile({
          name: sanitizeFileName(file.name),
          size: file.size,
          dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
          isImage: true,
        });
      };
      reader.readAsDataURL(file);
    } else {
      setStagedFile({
        name: sanitizeFileName(file.name),
        size: file.size,
        isImage,
      });
    }
  };

  const handleSend = () => {
    const trimmed = draft.trim();
    const queuedCount = messages.filter((m) => m.pending).length;
    if (trimmed) {
      if (queuedCount >= MAX_QUEUED_MESSAGES) {
        onNotify('Queued message limit reached (80).');
        return;
      }
      onSendMessage(trimmed);
      setDraft('');
    }
    if (stagedFile) {
      onSendFile(stagedFile);
      setStagedFile(null);
    }
  };

  const handleDownload = (m: ChatMessage) => {
    if (!m.fileDataUrl) {
      onNotify('Preview file metadata only — reattach a small image to save bytes.');
      return;
    }
    const a = document.createElement('a');
    a.href = m.fileDataUrl;
    a.download = sanitizeFileName(m.text);
    a.click();
  };

  return (
    <div
      className={`flex flex-col h-full bg-[var(--bg-canvas)] transition-colors ${
        dragging ? 'ring-2 ring-inset ring-[var(--accent)]/60 bg-[var(--accent-soft)]/30' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) stageNativeFile(file);
      }}
    >
      <div className="h-12 px-5 border-b border-[var(--border-line)] flex items-center justify-between shrink-0 bg-[var(--bg-panel)]/60">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-sm font-semibold text-[var(--text-heading)] whitespace-nowrap">
            Room chat
          </h1>
          <span className="text-xs text-[var(--text-muted)] truncate">
            {online ? 'Connected · messages save locally' : 'Local preview · offline queue active'}
          </span>
        </div>
        <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums whitespace-nowrap shrink-0">
          {messages.length} / 200
        </span>
      </div>

      <div className="ds-contain flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-12">
            <h2 className="text-base font-semibold text-[var(--text-heading)]">No messages yet</h2>
            <p className="text-sm text-[var(--text-muted)] mt-1.5">
              Write a message, drop a file up to 50 MiB, grab a reaction from the GIF banks, or join Lounge to preview voice and screen sharing.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const matchedPeer = !m.mine
              ? peers.find((p) => p.id === m.senderId || p.name === m.sender)
              : null;
            return (
              <article key={m.id} className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (m.mine) onOpenMyProfile();
                    else if (matchedPeer) onOpenPeerProfile(matchedPeer);
                  }}
                  className="shrink-0 mt-0.5 cursor-pointer hover:opacity-90 transition-opacity"
                >
                  {m.mine ? (
                    <Avatar
                      name={userProfile.displayName}
                      color={userProfile.avatarColor}
                      kind={userProfile.avatarKind}
                      dataUrl={userProfile.avatarDataUrl}
                      size="sm"
                    />
                  ) : (
                    <Avatar
                      name={matchedPeer?.name ?? m.sender}
                      color={matchedPeer?.avatarColor ?? '#4b5563'}
                      size="sm"
                    />
                  )}
                </button>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        if (m.mine) onOpenMyProfile();
                        else if (matchedPeer) onOpenPeerProfile(matchedPeer);
                      }}
                      className={`font-semibold hover:underline cursor-pointer ${
                        m.mine ? 'text-[var(--accent)]' : 'text-[var(--peer-name)]'
                      }`}
                    >
                      {m.mine ? userProfile.displayName : m.sender}
                    </button>
                    <span aria-hidden="true" className="text-[var(--text-dim)]">
                      ·
                    </span>
                    <span className="font-mono text-[var(--text-muted)] tabular-nums">
                      {formatTimestamp(m.at)}
                    </span>
                    {m.mine && (
                      <>
                        <span aria-hidden="true" className="text-[var(--text-dim)]">
                          ·
                        </span>
                        <span className={m.pending ? 'text-[var(--warn)]' : 'text-[var(--text-muted)]'}>
                          {m.pending ? 'queued' : 'delivered'}
                        </span>
                      </>
                    )}
                  </div>

                  {m.text && (
                    <p className="text-sm text-[var(--text-primary)] leading-relaxed break-words">
                      {m.text}
                    </p>
                  )}

                  {m.gif && GIF_PACK.includes(m.gif as (typeof GIF_PACK)[number]) && (
                    <div className="pt-1">
                      <BuiltinGifTile id={m.gif} />
                    </div>
                  )}

                  {m.gifUrl && (
                    <div className="pt-1">
                      <RemoteGifImage
                        url={m.gifUrl}
                        label={m.gifLabel || 'GIF'}
                        className="max-w-xs max-h-56 w-auto"
                      />
                    </div>
                  )}

                  {m.type === 'file' && (
                    <div className="pt-1 space-y-2">
                      {m.isImage && m.fileDataUrl && (
                        <img
                          src={m.fileDataUrl}
                          alt={m.text}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="max-w-xs max-h-48 rounded-lg border border-[var(--border-line)] object-contain bg-[var(--bg-panel)]"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownload(m)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] border border-[var(--border-line)] text-xs font-medium text-[var(--text-heading)] transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Save {sanitizeFileName(m.text)}</span>
                        {typeof m.fileSize === 'number' && (
                          <span className="font-mono text-[var(--text-muted)] tabular-nums">
                            {formatBytes(m.fileSize)}
                          </span>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-[var(--border-line)] bg-[var(--bg-panel)] px-5 py-3.5 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) stageNativeFile(f);
              e.target.value = '';
            }}
          />
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) stageNativeFile(f);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Paperclip className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>File</span>
          </button>
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Photo</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGifPicker(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Smile className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>GIF bank</span>
          </button>

          {stagedFile && (
            <div className="inline-flex items-center gap-2 ml-auto text-xs text-[var(--warn)] min-w-0">
              <span className="truncate max-w-[220px]">
                {stagedFile.name} · {formatBytes(stagedFile.size)}
              </span>
              <button
                type="button"
                aria-label="Cancel staged file"
                onClick={() => setStagedFile(null)}
                className="p-1 rounded hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <form
          className="flex items-center gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <label htmlFor="chat-draft" className="sr-only">
            Message room chat
          </label>
          <input
            id="chat-draft"
            type="text"
            maxLength={1000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              for (const item of items) {
                if (item.type.startsWith('image/')) {
                  const file = item.getAsFile();
                  if (file) {
                    e.preventDefault();
                    stageNativeFile(new File([file], 'Paste.png', { type: file.type }));
                    break;
                  }
                }
              }
            }}
            placeholder="Write a message (Enter to send, Ctrl+V to paste image)"
            className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-line)] text-sm text-[var(--text-heading)] placeholder-[var(--text-dim)]"
          />
          <button
            type="submit"
            disabled={!draft.trim() && !stagedFile}
            className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>Send</span>
          </button>
        </form>
      </div>

      {showGifPicker && (
        <GifPickerModal
          savedGifs={savedGifs}
          onPickBuiltin={(id) => onSendMessage(`GIF · ${id}`, id)}
          onPickRemote={(url, label) => onSendMessage('', undefined, url, label)}
          onSaveGif={onSaveGif}
          onDeleteSavedGif={onDeleteSavedGif}
          onClose={() => setShowGifPicker(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

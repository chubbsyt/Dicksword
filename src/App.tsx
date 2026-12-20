import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Copy,
  Hash,
  KeyRound,
  Menu,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Settings,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { LobbyView } from './components/LobbyView';
import { ChatView } from './components/ChatView';
import { LoungeView } from './components/LoungeView';
const ClipsView = lazy(() => import('./components/ClipsView').then((m) => ({ default: m.ClipsView })));
const CodeFixesView = lazy(() =>
  import('./components/CodeFixesView').then((m) => ({ default: m.CodeFixesView })),
);
const ArchitectureView = lazy(() =>
  import('./components/ArchitectureView').then((m) => ({ default: m.ArchitectureView })),
);
import { ManualPairingModal, RoomSettingsModal } from './components/Modals';
import { Avatar } from './components/Avatar';
import { MemberProfileModal, ProfileEditorModal } from './components/ProfileModal';
import { AppearanceModal } from './components/AppearanceModal';
import { AddRoomModal } from './components/AddRoomModal';
import {
  DEFAULT_USER_PROFILE,
  DEFAULT_VOICE_CONFIG,
  DEMO_PEERS,
  STATUS_LABELS,
  THEME_OPTIONS,
  type AppSection,
  type ChatMessage,
  type LayoutMode,
  type PeerMember,
  type RoomState,
  type SavedClip,
  type SavedGif,
  type TextRoom,
  type ThemeId,
  type UserProfile,
  type VoiceConfig,
  type VoiceRoom,
} from './types/app';
import {
  formatDuration,
  generateInviteKey,
  MAX_LOG_MESSAGES,
  normalizeInviteKey,
} from './utils/dickswordCore';

const STORAGE_KEY = 'dicksword_native_preview_room_v1';
const VOICE_STORAGE_KEY = 'dicksword_native_preview_voice_v1';
const PEERS_STORAGE_KEY = 'dicksword_native_preview_peers_v1';
const PROFILE_STORAGE_KEY = 'dicksword_native_preview_profile_v1';
const THEME_STORAGE_KEY = 'dicksword_native_preview_theme_v1';
const LAYOUT_STORAGE_KEY = 'dicksword_native_preview_layout_v1';
const GIFS_STORAGE_KEY = 'dicksword_native_preview_gifs_v1';
const TEXT_ROOMS_STORAGE_KEY = 'dicksword_native_preview_text_rooms_v1';
const VOICE_ROOMS_STORAGE_KEY = 'dicksword_native_preview_voice_rooms_v1';

const DEFAULT_TEXT_ROOMS: TextRoom[] = [
  { id: 'general', name: 'general', messages: [] },
  { id: 'clips', name: 'clips', messages: [] },
];

const DEFAULT_VOICE_ROOMS: VoiceRoom[] = [
  { id: 'lounge', name: 'Lounge' },
  { id: 'watch-party', name: 'Watch Party' },
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadSavedRoom(): RoomState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RoomState;
    if (!parsed || typeof parsed.key !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadSavedVoiceConfig(): VoiceConfig {
  const saved = loadJson<Partial<VoiceConfig>>(VOICE_STORAGE_KEY, {});
  return { ...DEFAULT_VOICE_CONFIG, ...(saved && typeof saved === 'object' ? saved : {}) };
}

function loadSavedPeers(): PeerMember[] {
  const parsed = loadJson<PeerMember[]>(PEERS_STORAGE_KEY, DEMO_PEERS);
  if (!Array.isArray(parsed) || parsed.length === 0) return DEMO_PEERS;
  return DEMO_PEERS.map((fallback) => {
    const saved = parsed.find((p) => p && p.id === fallback.id);
    if (!saved) return fallback;
    return {
      ...fallback,
      volume:
        typeof saved.volume === 'number'
          ? Math.max(0, Math.min(200, saved.volume))
          : fallback.volume,
      mutedLocal: Boolean(saved.mutedLocal),
      sharing: typeof saved.sharing === 'boolean' ? saved.sharing : fallback.sharing,
    };
  });
}

function loadSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    if (raw && THEME_OPTIONS.some((t) => t.id === raw)) return raw;
  } catch {
    // ignore
  }
  return 'mint';
}

function loadSavedLayout(): LayoutMode {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY) as LayoutMode | null;
    if (raw === 'deck' || raw === 'dock' || raw === 'classic') return raw;
  } catch {
    // ignore
  }
  return 'deck';
}

function loadSavedProfile(): UserProfile {
  const saved = loadJson<Partial<UserProfile>>(PROFILE_STORAGE_KEY, {});
  return { ...DEFAULT_USER_PROFILE, ...(saved && typeof saved === 'object' ? saved : {}) };
}

function loadSavedTextRooms(): TextRoom[] {
  const saved = loadJson<TextRoom[]>(TEXT_ROOMS_STORAGE_KEY, DEFAULT_TEXT_ROOMS);
  if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_TEXT_ROOMS;
  return saved.filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string' && Array.isArray(r.messages));
}

function loadSavedVoiceRooms(): VoiceRoom[] {
  const saved = loadJson<VoiceRoom[]>(VOICE_ROOMS_STORAGE_KEY, DEFAULT_VOICE_ROOMS);
  if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_VOICE_ROOMS;
  return saved.filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string');
}

export default function App() {
  const [room, setRoom] = useState<RoomState | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return {
        name: 'Player',
        title: 'Solo',
        friend: 'Beta',
        key: generateInviteKey(),
        owner: true,
        solo: true,
        turnUrl: '',
        log: [],
      };
    }
    return loadSavedRoom();
  });

  const [theme, setTheme] = useState<ThemeId>(loadSavedTheme);
  const [layout, setLayout] = useState<LayoutMode>(loadSavedLayout);
  const [profile, setProfile] = useState<UserProfile>(loadSavedProfile);
  const [savedGifs, setSavedGifs] = useState<SavedGif[]>(() => loadJson<SavedGif[]>(GIFS_STORAGE_KEY, []));
  const [textRooms, setTextRooms] = useState<TextRoom[]>(loadSavedTextRooms);
  const [voiceRooms, setVoiceRooms] = useState<VoiceRoom[]>(loadSavedVoiceRooms);
  const [activeTextRoomId, setActiveTextRoomId] = useState<string>(() => loadSavedTextRooms()[0]?.id ?? 'general');
  const [activeVoiceRoomId, setActiveVoiceRoomId] = useState<string>(() => loadSavedVoiceRooms()[0]?.id ?? 'lounge');

  const [section, setSection] = useState<AppSection>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'lounge' : 'chat';
  });
  const [voiceJoined, setVoiceJoined] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });
  const [voiceConfig, setVoiceConfig] = useState<VoiceConfig>(loadSavedVoiceConfig);
  const [peers, setPeers] = useState<PeerMember[]>(loadSavedPeers);
  const [cinema, setCinema] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [crewRailOpen, setCrewRailOpen] = useState(true);
  const [showPerf, setShowPerf] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [activePeerProfileId, setActivePeerProfileId] = useState<string | null>(null);
  const [showAppearance, setShowAppearance] = useState(false);
  const [addRoomKind, setAddRoomKind] = useState<'text' | 'voice' | null>(null);
  const [note, setNote] = useState('');
  const [unread, setUnread] = useState(0);
  const [clips, setClips] = useState<SavedClip[]>([]);
  const [frameStats, setFrameStats] = useState({ width: 0, height: 0, fps: 0, active: false });

  // Apply active theme to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const option = THEME_OPTIONS.find((t) => t.id === theme);
    if (option?.isLight) document.documentElement.classList.remove('dark');
    else document.documentElement.classList.add('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, layout);
    } catch {
      // ignore
    }
  }, [layout]);

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(GIFS_STORAGE_KEY, JSON.stringify(savedGifs));
    } catch {
      // ignore
    }
  }, [savedGifs]);

  useEffect(() => {
    try {
      localStorage.setItem(TEXT_ROOMS_STORAGE_KEY, JSON.stringify(textRooms));
    } catch {
      // ignore
    }
  }, [textRooms]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_ROOMS_STORAGE_KEY, JSON.stringify(voiceRooms));
    } catch {
      // ignore
    }
  }, [voiceRooms]);

  useEffect(() => {
    if (room && !room.solo) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(room));
      } catch {
        // ignore
      }
    }
  }, [room]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, JSON.stringify(voiceConfig));
    } catch {
      // ignore
    }
  }, [voiceConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(PEERS_STORAGE_KEY, JSON.stringify(peers));
    } catch {
      // ignore
    }
  }, [peers]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showProfileEditor) setShowProfileEditor(false);
        else if (activePeerProfileId) setActivePeerProfileId(null);
        else if (showAppearance) setShowAppearance(false);
        else if (addRoomKind) setAddRoomKind(null);
        else if (cinema) setCinema(false);
        else if (showManual) setShowManual(false);
        else if (showSettings) setShowSettings(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cinema, showManual, showSettings, showProfileEditor, activePeerProfileId, showAppearance, addRoomKind]);

  const notify = useCallback((msg: string) => {
    setNote(msg);
  }, []);

  const handleFrameStats = useCallback(
    (stats: { width: number; height: number; fps: number; active: boolean }) => {
      setFrameStats(stats);
    },
    [],
  );

  const activeTextRoom = textRooms.find((r) => r.id === activeTextRoomId) ?? textRooms[0];
  const activeVoiceRoom = voiceRooms.find((r) => r.id === activeVoiceRoomId) ?? voiceRooms[0];
  const activePeerProfile = peers.find((p) => p.id === activePeerProfileId) ?? null;

  const handleCreate = (name: string, title: string) => {
    const key = generateInviteKey();
    setProfile((prev) => ({ ...prev, displayName: name }));
    setRoom({
      name,
      title,
      friend: 'Friend',
      key,
      owner: true,
      solo: false,
      turnUrl: '',
      log: [],
    });
    setSection('chat');
    setVoiceJoined(false);
    navigator.clipboard?.writeText(`DS5-${key}`).catch(() => {});
    notify('Room created. Invite code DS5-... copied to clipboard (browser preview only).');
  };

  const handleJoin = (name: string, title: string, rawCode: string) => {
    setProfile((prev) => ({ ...prev, displayName: name }));
    setRoom({
      name,
      title,
      friend: 'Friend',
      key: normalizeInviteKey(rawCode),
      owner: false,
      solo: false,
      turnUrl: '',
      log: [],
    });
    setSection('chat');
    setVoiceJoined(false);
    notify('Joined local room preview. Use Code Fixes to grab the native C# patches.');
  };

  const handleSolo = (name: string) => {
    setProfile((prev) => ({ ...prev, displayName: name }));
    setRoom({
      name,
      title: 'Solo',
      friend: 'Beta',
      key: generateInviteKey(),
      owner: true,
      solo: true,
      turnUrl: '',
      log: [],
    });
    setVoiceJoined(true);
    setSection('lounge');
    notify('4-stream room ready. Click any tile for full screen and hover the stage to switch streams.');
  };

  const handleOpenFixesFromLobby = () => {
    setRoom({
      name: 'Player',
      title: 'Our room',
      friend: 'Friend',
      key: generateInviteKey(),
      owner: true,
      solo: true,
      turnUrl: '',
      log: [],
    });
    setSection('fixes');
  };

  const appendMessage = (msg: ChatMessage, targetRoomId = activeTextRoom.id) => {
    setTextRooms((prev) =>
      prev.map((tr) => {
        if (tr.id !== targetRoomId) return tr;
        const nextLog = [...tr.messages, msg];
        while (nextLog.length > MAX_LOG_MESSAGES) {
          const dropIdx = nextLog.findIndex((m) => !m.pending);
          if (dropIdx < 0) break;
          nextLog.splice(dropIdx, 1);
        }
        return { ...tr, messages: nextLog };
      }),
    );
    if (section !== 'chat' && !msg.mine) setUnread((u) => u + 1);
  };

  const handleSendMessage = (text: string, gif?: string, gifUrl?: string, gifLabel?: string) => {
    appendMessage({
      id: generateInviteKey(),
      type: 'chat',
      sender: profile.displayName,
      text,
      gif,
      gifUrl,
      gifLabel,
      mine: true,
      pending: true,
      at: Date.now(),
    });
  };

  const handleSendFile = (file: { name: string; size: number; dataUrl?: string; isImage: boolean }) => {
    appendMessage({
      id: generateInviteKey(),
      type: 'file',
      sender: profile.displayName,
      text: file.name,
      mine: true,
      pending: false,
      at: Date.now(),
      fileSize: file.size,
      fileDataUrl: file.dataUrl,
      isImage: file.isImage,
    });
    notify(`Staged ${file.name} in #${activeTextRoom.name}.`);
  };

  const handleCreateSubRoom = (kind: 'text' | 'voice', name: string) => {
    const id = `${kind}-${generateInviteKey().slice(0, 6)}`;
    if (kind === 'text') {
      setTextRooms((prev) => [...prev, { id, name, messages: [] }]);
      setActiveTextRoomId(id);
      setSection('chat');
      notify(`Created text room #${name}.`);
    } else {
      setVoiceRooms((prev) => [...prev, { id, name }]);
      setActiveVoiceRoomId(id);
      setVoiceJoined(true);
      setSection('lounge');
      notify(`Created and joined voice chat "${name}".`);
    }
  };

  const handleDeleteTextRoom = (id: string) => {
    if (textRooms.length <= 1) return;
    const target = textRooms.find((r) => r.id === id);
    const remaining = textRooms.filter((r) => r.id !== id);
    setTextRooms(remaining);
    if (activeTextRoomId === id) setActiveTextRoomId(remaining[0].id);
    if (target) notify(`Removed #${target.name}.`);
  };

  const handleDeleteVoiceRoom = (id: string) => {
    if (voiceRooms.length <= 1) return;
    const target = voiceRooms.find((r) => r.id === id);
    const remaining = voiceRooms.filter((r) => r.id !== id);
    setVoiceRooms(remaining);
    if (activeVoiceRoomId === id) setActiveVoiceRoomId(remaining[0].id);
    if (target) notify(`Removed voice chat "${target.name}".`);
  };

  const handleToggleVoice = () => {
    const next = !voiceJoined;
    setVoiceJoined(next);
    if (!next) {
      setCinema(false);
      setSection('chat');
      notify(`Left ${activeVoiceRoom.name}.`);
    } else {
      setSection('lounge');
      notify(`Joined ${activeVoiceRoom.name}.`);
    }
  };

  const handleCopyInvite = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(`DS5-${room.key}`);
      notify('Invite copied. Keep your DS5 code private.');
    } catch {
      notify(`Invite code: DS5-${room.key}`);
    }
  };

  const handleUpdatePeer = useCallback((id: string, next: Partial<PeerMember>) => {
    setPeers((prev) => prev.map((peer) => (peer.id === id ? { ...peer, ...next } : peer)));
  }, []);

  const handleSaveClip = useCallback((clip: SavedClip) => {
    setClips((prev) => [clip, ...prev]);
  }, []);

  const handleUpdateClipTrim = useCallback(
    (id: string, trimStartSec: number, trimEndSec: number) => {
      setClips((prev) =>
        prev.map((clip) => (clip.id === id ? { ...clip, trimStartSec, trimEndSec } : clip)),
      );
      notify(`Saved trim markers (${formatDuration(trimStartSec)}–${formatDuration(trimEndSec)}).`);
    },
    [notify],
  );

  const handleDeleteClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((c) => c.id !== id);
    });
    notify('Clip deleted.');
  };

  const handleShareClipToChat = (clip: SavedClip) => {
    const hasTrim =
      typeof clip.trimStartSec === 'number' &&
      typeof clip.trimEndSec === 'number' &&
      (clip.trimStartSec > 0 || clip.trimEndSec < clip.durationSec);
    const windowLabel = hasTrim
      ? ` · trim ${formatDuration(clip.trimStartSec!)}–${formatDuration(clip.trimEndSec!)}`
      : '';
    appendMessage({
      id: generateInviteKey(),
      type: 'chat',
      sender: profile.displayName,
      text: `Saved clip (${formatDuration(clip.durationSec)} · ${clip.resolution}${windowLabel}) from ${clip.sourceLabel}. Open Clips to play or download.`,
      mine: true,
      pending: false,
      at: Date.now(),
    });
    setSection('chat');
    notify(`Posted clip summary to #${activeTextRoom.name}.`);
  };

  const handleForgetRoom = () => {
    localStorage.removeItem(STORAGE_KEY);
    clips.forEach((c) => URL.revokeObjectURL(c.url));
    setClips([]);
    setRoom(null);
    setVoiceJoined(false);
    setShowSettings(false);
    setCinema(false);
    setNote('');
  };

  if (!room) {
    return (
      <LobbyView
        theme={theme}
        onChangeTheme={setTheme}
        onCreate={handleCreate}
        onJoin={handleJoin}
        onSolo={handleSolo}
        onOpenFixes={handleOpenFixesFromLobby}
      />
    );
  }

  const navItems: { id: AppSection; label: string }[] = [
    { id: 'chat', label: 'Chat' },
    { id: 'lounge', label: 'Lounge' },
    { id: 'clips', label: clips.length > 0 ? `Clips (${clips.length})` : 'Clips' },
    { id: 'fixes', label: 'Code Fixes' },
    { id: 'architecture', label: 'Files' },
  ];

  const heapMb =
    typeof (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
      ?.usedJSHeapSize === 'number'
      ? (
          (performance as Performance & { memory: { usedJSHeapSize: number } }).memory
            .usedJSHeapSize / 1048576
        ).toFixed(1)
      : null;

  const activeWorkspace = (
    <div className="flex-1 min-h-0">
      {section === 'chat' && (
        <ChatView
          messages={activeTextRoom.messages}
          roomName={activeTextRoom.name}
          userProfile={profile}
          peers={peers}
          savedGifs={savedGifs}
          online={false}
          onSendMessage={handleSendMessage}
          onSendFile={handleSendFile}
          onSaveGif={(gif) => setSavedGifs((prev) => [gif, ...prev].slice(0, 48))}
          onDeleteSavedGif={(id) => setSavedGifs((prev) => prev.filter((g) => g.id !== id))}
          onOpenMyProfile={() => setShowProfileEditor(true)}
          onOpenPeerProfile={(peer) => setActivePeerProfileId(peer.id)}
          onNotify={notify}
        />
      )}
      {section === 'lounge' && (
        <LoungeView
          voiceJoined={voiceJoined}
          voiceRoomName={activeVoiceRoom.name}
          userName={profile.displayName}
          cinema={cinema}
          config={voiceConfig}
          peers={peers}
          clipCount={clips.length}
          onChangeConfig={(patch) => setVoiceConfig((prev) => ({ ...prev, ...patch }))}
          onUpdatePeer={handleUpdatePeer}
          onToggleCinema={() => setCinema((c) => !c)}
          onJoinVoice={handleToggleVoice}
          onSaveClip={handleSaveClip}
          onOpenClips={() => setSection('clips')}
          onNotify={notify}
          onFrameStats={handleFrameStats}
        />
      )}
      {(section === 'clips' || section === 'fixes' || section === 'architecture') && (
        <Suspense
          fallback={
            <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
              Loading…
            </div>
          }
        >
          {section === 'clips' && (
            <ClipsView
              clips={clips}
              onDelete={handleDeleteClip}
              onUpdateTrim={handleUpdateClipTrim}
              onShareToChat={handleShareClipToChat}
              onGoToLounge={() => setSection('lounge')}
              onNotify={notify}
            />
          )}
          {section === 'fixes' && <CodeFixesView onNotify={notify} />}
          {section === 'architecture' && <ArchitectureView />}
        </Suspense>
      )}
    </div>
  );

  const memberCardList = (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setShowProfileEditor(true)}
        className="w-full p-2 rounded-lg bg-[var(--bg-panel-alt)] hover:bg-[var(--bg-tile)] border border-[var(--border-subtle)] flex items-center gap-2.5 text-left transition-colors cursor-pointer"
      >
        <Avatar
          name={profile.displayName}
          color={profile.avatarColor}
          kind={profile.avatarKind}
          dataUrl={profile.avatarDataUrl}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-[var(--text-heading)] truncate">
            {profile.displayName}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] truncate">
            {STATUS_LABELS[profile.status]} · Edit profile
          </div>
        </div>
      </button>

      {peers.map((peer) => (
        <button
          key={peer.id}
          type="button"
          onClick={() => setActivePeerProfileId(peer.id)}
          className="w-full p-2 rounded-lg hover:bg-[var(--bg-tile)] flex items-center gap-2.5 text-left transition-colors cursor-pointer"
        >
          <Avatar name={peer.name} color={peer.avatarColor} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                {peer.name}
              </span>
              <span
                className={`text-[10px] font-mono shrink-0 ${
                  peer.mutedLocal
                    ? 'text-[var(--danger)]'
                    : peer.sharing
                      ? 'text-[var(--accent)]'
                      : 'text-[var(--text-dim)]'
                }`}
              >
                {peer.mutedLocal ? 'Muted' : peer.sharing ? 'Live' : 'Idle'}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">{peer.bio}</div>
          </div>
        </button>
      ))}
    </div>
  );

  const classicSidebar = (
    <aside
      className={`${
        sidebarOpen ? 'flex fixed md:static inset-y-14 left-0 z-30' : 'hidden md:flex'
      } w-[248px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border-line)] flex-col p-3.5 gap-4 overflow-y-auto`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--text-heading)] truncate">{room.title}</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {room.solo ? 'Local preview' : 'Room open · preview'}
          </p>
        </div>
        <button
          type="button"
          aria-label="Open layout and theme settings"
          onClick={() => setShowAppearance(true)}
          className="p-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--accent)] cursor-pointer shrink-0"
        >
          <Palette className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between px-2 pb-1">
          <p className="text-[11px] font-medium text-[var(--text-dim)]">Text rooms</p>
          <button
            type="button"
            aria-label="Add text room"
            onClick={() => setAddRoomKind('text')}
            className="p-0.5 rounded hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        {textRooms.map((tr) => (
          <div key={tr.id} className="group flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveTextRoomId(tr.id);
                setSection('chat');
                setUnread(0);
                setSidebarOpen(false);
              }}
              className={`flex-1 min-w-0 h-8 px-2.5 rounded-lg flex items-center justify-between text-xs transition-colors cursor-pointer ${
                section === 'chat' && activeTextRoom.id === tr.id
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tile)]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Hash className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tr.name}</span>
              </span>
              {unread > 0 && activeTextRoom.id === tr.id && (
                <span className="font-mono text-[11px] tabular-nums text-[var(--accent)]">{unread}</span>
              )}
            </button>
            {textRooms.length > 1 && (
              <button
                type="button"
                aria-label={`Delete #${tr.name}`}
                onClick={() => handleDeleteTextRoom(tr.id)}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--danger-bg)] text-[var(--text-dim)] hover:text-[var(--danger)] cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between px-2 pb-1">
          <p className="text-[11px] font-medium text-[var(--text-dim)]">Voice chats</p>
          <button
            type="button"
            aria-label="Add voice chat"
            onClick={() => setAddRoomKind('voice')}
            className="p-0.5 rounded hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        {voiceRooms.map((vr) => (
          <div key={vr.id} className="group flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveVoiceRoomId(vr.id);
                setVoiceJoined(true);
                setSection('lounge');
                setSidebarOpen(false);
              }}
              className={`flex-1 min-w-0 h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs transition-colors cursor-pointer ${
                section === 'lounge' && activeVoiceRoom.id === vr.id
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tile)]'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{vr.name}</span>
            </button>
            {voiceRooms.length > 1 && (
              <button
                type="button"
                aria-label={`Delete ${vr.name}`}
                onClick={() => handleDeleteVoiceRoom(vr.id)}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--danger-bg)] text-[var(--text-dim)] hover:text-[var(--danger)] cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-[var(--text-dim)] px-2">Members</p>
        {memberCardList}
      </div>

      <div className="mt-auto space-y-1.5 pt-3 border-t border-[var(--border-subtle)]">
        {!room.solo && (
          <button
            type="button"
            onClick={handleCopyInvite}
            className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Copy invite</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowManual(true)}
          className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] flex items-center gap-2 cursor-pointer"
        >
          <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>Manual setup</span>
        </button>
        <button
          type="button"
          onClick={() => setShowPerf((p) => !p)}
          className={`w-full h-9 px-2.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer ${
            showPerf
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-heading)]'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Performance</span>
        </button>
        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] flex items-center gap-2 cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5 text-[var(--text-muted)]" />
          <span>Room settings</span>
        </button>
      </div>
    </aside>
  );

  // Studio Deck horizontal room bar (distinct non-Discord workspace shell!)
  const deckRoomStrip = !cinema && (
    <div className="px-4 py-2 border-b border-[var(--border-line)] bg-[var(--bg-panel-alt)] flex flex-wrap items-center gap-2 shrink-0">
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {textRooms.map((tr) => (
          <button
            key={tr.id}
            type="button"
            onClick={() => {
              setActiveTextRoomId(tr.id);
              setSection('chat');
              setUnread(0);
            }}
            className={`h-8 px-2.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              section === 'chat' && activeTextRoom.id === tr.id
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)]'
                : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:bg-[var(--bg-tile)] border border-[var(--border-line)]'
            }`}
          >
            <Hash className="w-3 h-3" />
            <span>{tr.name}</span>
          </button>
        ))}

        <span aria-hidden="true" className="w-px h-4 bg-[var(--border-line)] mx-1 hidden sm:inline-block" />

        {voiceRooms.map((vr) => (
          <button
            key={vr.id}
            type="button"
            onClick={() => {
              setActiveVoiceRoomId(vr.id);
              setVoiceJoined(true);
              setSection('lounge');
            }}
            className={`h-8 px-2.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              section === 'lounge' && activeVoiceRoom.id === vr.id
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)]'
                : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:bg-[var(--bg-tile)] border border-[var(--border-line)]'
            }`}
          >
            <Volume2 className="w-3 h-3" />
            <span>{vr.name}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => setAddRoomKind('text')}
          className="h-8 px-2.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>Add room</span>
        </button>
      </div>

      <div className="flex items-center gap-1.5 ml-auto shrink-0">
        <button
          type="button"
          onClick={() => setShowProfileEditor(true)}
          className="h-8 pl-1.5 pr-2.5 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-tile)] border border-[var(--border-line)] inline-flex items-center gap-2 text-xs font-medium text-[var(--text-heading)] cursor-pointer whitespace-nowrap"
        >
          <Avatar
            name={profile.displayName}
            color={profile.avatarColor}
            kind={profile.avatarKind}
            dataUrl={profile.avatarDataUrl}
            size="xs"
          />
          <span className="max-w-[96px] truncate">{profile.displayName}</span>
        </button>
        <button
          type="button"
          onClick={() => setShowAppearance(true)}
          className="h-8 px-2.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Palette className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span className="hidden sm:inline">Style</span>
        </button>
        <button
          type="button"
          aria-label="Manual setup"
          onClick={() => setShowManual(true)}
          className="h-8 px-2 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
        >
          <KeyRound className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Room settings"
          onClick={() => setShowSettings(true)}
          className="h-8 px-2 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Toggle crew panel"
          onClick={() => setCrewRailOpen((v) => !v)}
          className="hidden lg:inline-flex h-8 px-2 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-muted)] hover:text-[var(--text-heading)] items-center cursor-pointer"
        >
          {crewRailOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      {/* Strict 3-zone top bar across all layouts */}
      <header className="h-14 px-4 sm:px-6 border-b border-[var(--border-line)] bg-[var(--bg-panel)] flex items-center justify-between gap-6 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          {layout === 'classic' && (
            <button
              type="button"
              aria-label="Toggle room sidebar"
              onClick={() => setSidebarOpen((v) => !v)}
              className="md:hidden p-1.5 rounded-lg hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
            >
              {sidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          )}
          <BrandMark className="w-8 h-8 shrink-0" />
          <button
            type="button"
            onClick={() => setSection('lounge')}
            className="text-base font-bold tracking-tight text-[var(--text-heading)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Dicksword
          </button>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                if (item.id === 'chat') setUnread(0);
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                section === item.id
                  ? 'text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={handleToggleVoice}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            voiceJoined
              ? 'bg-[var(--bg-tile)] text-[var(--warn)] hover:bg-[var(--bg-tile-hover)] border border-[var(--border-line)]'
              : 'bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]'
          }`}
        >
          {voiceJoined ? 'Leave voice' : 'Join voice'}
        </button>
      </header>

      {layout === 'deck' && deckRoomStrip}

      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {layout === 'classic' && sidebarOpen && (
          <div
            className="md:hidden fixed inset-0 z-20 bg-black/60"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {layout === 'classic' && !cinema && classicSidebar}

        <main className="flex-1 min-w-0 min-h-0 flex flex-col relative">
          {showPerf && (
            <div className="px-4 py-2 bg-[var(--bg-panel-alt)] border-b border-[var(--border-line)] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-[var(--accent)] tabular-nums shrink-0">
              <span>{heapMb ? `JS Heap ${heapMb} MB` : 'Browser preview mode'}</span>
              <span aria-hidden="true" className="text-[var(--text-dim)]">
                ·
              </span>
              <span>
                {frameStats.active
                  ? `Stage ${frameStats.width}×${frameStats.height} @ ${frameStats.fps} fps`
                  : 'Stage idle'}
              </span>
              <span aria-hidden="true" className="text-[var(--text-dim)]">
                ·
              </span>
              <span className="text-[var(--text-muted)]">
                Native RAM/CPU/PDH GPU metrics run inside Windows executable
              </span>
            </div>
          )}

          {activeWorkspace}

          {/* Floating Bottom Dock layout bar */}
          {layout === 'dock' && !cinema && (
            <div
              style={{ boxShadow: 'var(--shadow-float)' }}
              className="mx-auto mb-3 mt-1 px-2.5 py-2 rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-line)] flex flex-wrap items-center justify-center gap-1.5 max-w-[96vw] z-20 shrink-0"
            >
              {textRooms.slice(0, 3).map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => {
                    setActiveTextRoomId(tr.id);
                    setSection('chat');
                  }}
                  className={`h-8 px-2.5 rounded-xl text-xs inline-flex items-center gap-1 cursor-pointer ${
                    section === 'chat' && activeTextRoom.id === tr.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tile)]'
                  }`}
                >
                  <Hash className="w-3 h-3" />
                  <span>{tr.name}</span>
                </button>
              ))}
              {voiceRooms.slice(0, 2).map((vr) => (
                <button
                  key={vr.id}
                  type="button"
                  onClick={() => {
                    setActiveVoiceRoomId(vr.id);
                    setVoiceJoined(true);
                    setSection('lounge');
                  }}
                  className={`h-8 px-2.5 rounded-xl text-xs inline-flex items-center gap-1 cursor-pointer ${
                    section === 'lounge' && activeVoiceRoom.id === vr.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tile)]'
                  }`}
                >
                  <Volume2 className="w-3 h-3" />
                  <span>{vr.name}</span>
                </button>
              ))}
              <button
                type="button"
                aria-label="Add room or voice chat"
                onClick={() => setAddRoomKind('text')}
                className="h-8 px-2 rounded-xl bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--accent)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <span aria-hidden="true" className="w-px h-5 bg-[var(--border-line)] mx-1" />
              <button
                type="button"
                onClick={() => setShowProfileEditor(true)}
                className="h-8 pl-1.5 pr-2.5 rounded-xl hover:bg-[var(--bg-tile)] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-heading)] cursor-pointer"
              >
                <Avatar
                  name={profile.displayName}
                  color={profile.avatarColor}
                  kind={profile.avatarKind}
                  dataUrl={profile.avatarDataUrl}
                  size="xs"
                />
                <span className="hidden sm:inline">{profile.displayName}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAppearance(true)}
                className="h-8 px-2.5 rounded-xl bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Palette className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span className="hidden sm:inline">Style</span>
              </button>
              <button
                type="button"
                aria-label="Room settings"
                onClick={() => setShowSettings(true)}
                className="h-8 px-2 rounded-xl hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {note && (
            <footer className="h-9 px-4 border-t border-[var(--border-line)] bg-[var(--bg-panel)] flex items-center justify-between gap-4 shrink-0">
              <p className="text-xs text-[var(--warn)] truncate">{note}</p>
              <button
                type="button"
                aria-label="Dismiss message"
                onClick={() => setNote('')}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </footer>
          )}
        </main>

        {/* Studio Deck collapsible right-hand Crew rail */}
        {layout === 'deck' && crewRailOpen && !cinema && (
          <aside className="hidden lg:flex w-[252px] shrink-0 bg-[var(--bg-panel)] border-l border-[var(--border-line)] flex-col p-3.5 gap-4 overflow-y-auto">
            <div className="space-y-0.5">
              <h2 className="text-xs font-semibold text-[var(--text-heading)]">
                {room.title} · {peers.length + 1} in room
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Click any profile to edit or mix volume.
              </p>
            </div>
            {memberCardList}
            <div className="mt-auto pt-3 border-t border-[var(--border-subtle)] space-y-1.5">
              <button
                type="button"
                onClick={() => setAddRoomKind('voice')}
                className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Add voice chat</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPerf((p) => !p)}
                className={`w-full h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer ${
                  showPerf
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-heading)]'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Performance</span>
              </button>
            </div>
          </aside>
        )}
      </div>

      {showManual && (
        <ManualPairingModal
          roomKey={room.key}
          isOwner={room.owner}
          onClose={() => setShowManual(false)}
          onNotify={notify}
        />
      )}

      {showSettings && (
        <RoomSettingsModal
          name={profile.displayName}
          turnUrl={room.turnUrl}
          solo={room.solo}
          onSave={(newName, newTurn) => {
            setProfile((prev) => ({ ...prev, displayName: newName }));
            setRoom((prev) => (prev ? { ...prev, name: newName, turnUrl: newTurn } : prev));
            setShowSettings(false);
            notify('Room settings updated.');
          }}
          onForget={handleForgetRoom}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showProfileEditor && (
        <ProfileEditorModal
          profile={profile}
          onSave={(next) => {
            setProfile(next);
            setRoom((prev) => (prev ? { ...prev, name: next.displayName } : prev));
            notify('Profile updated.');
          }}
          onClose={() => setShowProfileEditor(false)}
          onNotify={notify}
        />
      )}

      {activePeerProfile && (
        <MemberProfileModal
          peer={activePeerProfile}
          onUpdatePeer={handleUpdatePeer}
          onClose={() => setActivePeerProfileId(null)}
        />
      )}

      {showAppearance && (
        <AppearanceModal
          theme={theme}
          layout={layout}
          onChangeTheme={setTheme}
          onChangeLayout={setLayout}
          onClose={() => setShowAppearance(false)}
        />
      )}

      {addRoomKind && (
        <AddRoomModal
          initialKind={addRoomKind}
          onCreate={handleCreateSubRoom}
          onClose={() => setAddRoomKind(null)}
        />
      )}
    </div>
  );
}

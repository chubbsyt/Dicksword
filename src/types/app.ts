export type ThemeId = 'mint' | 'cobalt' | 'copper' | 'studio' | 'noir';
export type LayoutMode = 'deck' | 'dock' | 'classic';
export type PresenceStatus = 'available' | 'ingame' | 'away' | 'dnd';
export type GifProvider = 'klipy' | 'tenor' | 'giphy';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  tagline: string;
  isLight: boolean;
  swatches: [string, string, string];
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'mint',
    name: 'Obsidian Mint',
    tagline: 'Original dark-slate with mint controls',
    isLight: false,
    swatches: ['#07090d', '#1c222d', '#8feecb'],
  },
  {
    id: 'cobalt',
    name: 'Midnight Cobalt',
    tagline: 'Cool broadcast charcoal with crisp blue',
    isLight: false,
    swatches: ['#0c0f14', '#1e2431', '#60a5fa'],
  },
  {
    id: 'copper',
    name: 'Espresso Amber',
    tagline: 'Warm roast umber with brass highlights',
    isLight: false,
    swatches: ['#120e0b', '#261f19', '#f59e0b'],
  },
  {
    id: 'studio',
    name: 'Paper Light',
    tagline: 'Daylight editorial paper with vermilion',
    isLight: true,
    swatches: ['#f6f4ef', '#ffffff', '#c2410c'],
  },
  {
    id: 'noir',
    name: 'Black, Red & Mint',
    tagline: 'OLED black with crimson highlights and mint',
    isLight: false,
    swatches: ['#050506', '#e11d48', '#6ee7b7'],
  },
];

export interface LayoutOption {
  id: LayoutMode;
  name: string;
  tagline: string;
}

export const LAYOUT_OPTIONS: LayoutOption[] = [
  {
    id: 'deck',
    name: 'Studio Deck',
    tagline: 'Top room bar with collapsible right-hand crew rail',
  },
  {
    id: 'dock',
    name: 'Bottom Dock',
    tagline: 'Full-width canvas with floating bottom command bar',
  },
  {
    id: 'classic',
    name: 'Classic Sidebar',
    tagline: 'Traditional left-hand channel and members column',
  },
];

export const STATUS_LABELS: Record<PresenceStatus, string> = {
  available: 'Available',
  ingame: 'In game',
  away: 'Away',
  dnd: 'Do not disturb',
};

export const AVATAR_SWATCHES = [
  '#1f7a67',
  '#2563eb',
  '#b45309',
  '#be123c',
  '#4338ca',
  '#0f766e',
  '#4b5563',
  '#7c2d12',
] as const;

export interface UserProfile {
  displayName: string;
  handle: string;
  bio: string;
  status: PresenceStatus;
  avatarKind: 'initials' | 'logo' | 'photo';
  avatarColor: string;
  avatarDataUrl?: string;
}

export const DEFAULT_USER_PROFILE: UserProfile = {
  displayName: 'Player',
  handle: '@player',
  bio: 'Ready to stream clips & hang out',
  status: 'available',
  avatarKind: 'initials',
  avatarColor: '#1f7a67',
};

export interface SavedGif {
  id: string;
  label: string;
  url: string;
  source: GifProvider | 'url';
  addedAt: number;
}

export interface ChatMessage {
  id: string;
  type: 'chat' | 'file';
  sender: string;
  senderId?: string;
  text: string;
  gif?: string;
  gifUrl?: string;
  gifLabel?: string;
  mine: boolean;
  pending: boolean;
  at: number;
  fileSize?: number;
  fileDataUrl?: string;
  isImage?: boolean;
}

export interface TextRoom {
  id: string;
  name: string;
  messages: ChatMessage[];
}

export interface VoiceRoom {
  id: string;
  name: string;
}

export interface RoomState {
  name: string;
  title: string;
  friend: string;
  key: string;
  owner: boolean;
  solo: boolean;
  turnUrl: string;
  log: ChatMessage[];
}

export interface VoiceConfig {
  micGain: number;
  thresholdDb: number;
  holdMs: number;
  mode: 0 | 1 | 2 | 3;
  holdKeyIndex: number;
  voiceVolume: number;
  streamVolume: number;
  normalize: boolean;
  noiseReduction: boolean;
  echoReduction: boolean;
  deafen: boolean;
  hearMyself: boolean;
  sharePlaybackAudio: boolean;
  muteStream: boolean;
  muted: boolean;
  presetIndex: number;
  codec: string;
  capMbps: number;
  sourceIndex: number;
  clipDurationSec: number;
  clipHotkey: string;
  micDevice: string;
  loopbackDevice: string;
  outputDevice: string;
  adaptiveBitrate: boolean;
}

export interface PeerMember {
  id: string;
  name: string;
  handle: string;
  bio: string;
  status: PresenceStatus;
  avatarColor: string;
  talking: boolean;
  sharing: boolean;
  volume: number; // 0..200
  mutedLocal: boolean;
}

export type AppSection = 'chat' | 'lounge' | 'clips' | 'fixes' | 'architecture';

export interface SavedClip {
  id: string;
  title: string;
  sourceLabel: string;
  durationSec: number;
  sizeBytes: number;
  createdAt: number;
  url: string;
  mimeType: string;
  resolution: string;
  trimStartSec?: number;
  trimEndSec?: number;
}

export type PatchCategory = 'reliability' | 'audio' | 'features' | 'build';

export interface CodePatch {
  id: string;
  severity: 'high' | 'medium' | 'low';
  category: PatchCategory;
  file: string;
  symbol: string;
  title: string;
  summary: string;
  impact: string;
  before: string;
  after: string;
}

export const CLIP_HOTKEY_OPTIONS = ['Alt+C', 'Alt+F10', 'Ctrl+Shift+S', 'Alt+S'] as const;

export const MIC_DEVICE_OPTIONS = [
  'Default microphone',
  'USB Studio Mic (48 kHz)',
  'Headset Boom Mic (44.1 kHz)',
] as const;

export const LOOPBACK_DEVICE_OPTIONS = [
  'Default playback audio',
  'Game Audio Virtual Line',
  'Speakers (Realtek High Definition)',
] as const;

export const OUTPUT_DEVICE_OPTIONS = [
  'Windows default',
  'Headphones (Stereo)',
  'Voice Chat Output',
] as const;

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  micGain: 100,
  thresholdDb: -42,
  holdMs: 250,
  mode: 0,
  holdKeyIndex: 0,
  voiceVolume: 100,
  streamVolume: 100,
  normalize: true,
  noiseReduction: true,
  echoReduction: true,
  deafen: false,
  hearMyself: false,
  sharePlaybackAudio: true,
  muteStream: false,
  muted: false,
  presetIndex: 0,
  codec: 'Auto',
  capMbps: 0,
  sourceIndex: 0,
  clipDurationSec: 30,
  clipHotkey: 'Alt+C',
  micDevice: 'Default microphone',
  loopbackDevice: 'Default playback audio',
  outputDevice: 'Windows default',
  adaptiveBitrate: true,
};

export const DEMO_PEERS: PeerMember[] = [
  {
    id: 'peer-beta',
    name: 'Beta',
    handle: '@beta',
    bio: 'Running 1080p60 retro co-op streams',
    status: 'ingame',
    avatarColor: '#2563eb',
    talking: true,
    sharing: true,
    volume: 100,
    mutedLocal: false,
  },
  {
    id: 'peer-sage',
    name: 'Sage',
    handle: '@sage',
    bio: 'Checking clips after dinner',
    status: 'ingame',
    avatarColor: '#b45309',
    talking: false,
    sharing: true,
    volume: 100,
    mutedLocal: false,
  },
  {
    id: 'peer-kyle',
    name: 'Kyle',
    handle: '@kyle',
    bio: 'Testing NVENC CBR presets tonight',
    status: 'available',
    avatarColor: '#be123c',
    talking: false,
    sharing: true,
    volume: 85,
    mutedLocal: false,
  },
];

export const DEMO_SOURCES = [
  { label: 'Display 1 · 1920 × 1080', width: 1920, height: 1080, isWindow: false },
  { label: 'Display 2 · 2560 × 1440', width: 2560, height: 1440, isWindow: false },
  { label: 'Test Pattern (clip.y4m)', width: 1920, height: 1080, isWindow: true },
  { label: 'Browser Window · 1280 × 720', width: 1280, height: 720, isWindow: true },
] as const;

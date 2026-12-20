export interface EncoderPreset {
  label: string;
  fps: number;
  defaultRateMbps: number;
  maxH: number;
  maxW: number;
  auto: boolean;
}

export const ENCODER_PRESETS: EncoderPreset[] = [
  { label: 'Auto · 1080p60', fps: 60, defaultRateMbps: 12, maxH: 1080, maxW: 1920, auto: true },
  { label: 'Source · native 60', fps: 60, defaultRateMbps: 35, maxH: 4320, maxW: 7680, auto: false },
  { label: 'Eco · 720p30', fps: 30, defaultRateMbps: 3, maxH: 720, maxW: 1280, auto: false },
  { label: 'Game · 720p60', fps: 60, defaultRateMbps: 6, maxH: 720, maxW: 1280, auto: false },
  { label: 'Movie · 1080p30', fps: 30, defaultRateMbps: 8, maxH: 1080, maxW: 1920, auto: false },
  { label: 'Game · 1080p60', fps: 60, defaultRateMbps: 16, maxH: 1080, maxW: 1920, auto: false },
  { label: 'High · 1440p60', fps: 60, defaultRateMbps: 25, maxH: 1440, maxW: 2560, auto: false },
  { label: 'Detail · 4K30', fps: 30, defaultRateMbps: 30, maxH: 2160, maxW: 3840, auto: false },
];

export const CODEC_OPTIONS = ['Auto', 'h264_nvenc', 'h264_qsv', 'h264_amf', 'libx264'] as const;
export const CAP_OPTIONS = ['Preset', '3', '5', '8', '12', '16', '25', '35'] as const;
export const ACTIVATION_MODES = ['Open mic', 'Voice activation', 'Push to talk', 'Push to mute'] as const;
export const HOLD_KEYS = [
  { label: 'F8', vk: 119 },
  { label: 'Mouse 4', vk: 5 },
  { label: 'Mouse 5', vk: 6 },
  { label: 'Middle mouse', vk: 4 },
  { label: 'Left Ctrl', vk: 162 },
  { label: 'Left Alt', vk: 164 },
  { label: 'F4', vk: 115 },
  { label: 'F6', vk: 117 },
  { label: 'F7', vk: 118 },
  { label: 'F9', vk: 120 },
  { label: 'F10', vk: 121 },
  { label: 'F11', vk: 122 },
  { label: 'F12', vk: 123 },
] as const;

export const GIF_PACK = ['GG', 'LOL', 'WOW', 'BRB', 'NICE', 'YES', 'NOPE', 'GLHF'] as const;
export const MAX_FILE_BYTES = 52_428_800; // 50 MiB matching Chat.Stage
export const MAX_QUEUED_MESSAGES = 80;
export const MAX_LOG_MESSAGES = 200;
export const MAX_CLIP_SECONDS = 180; // 3 minutes max clip length
export const CLIP_DURATION_PRESETS = [15, 30, 60, 120, 180] as const;
export const MAX_CLIP_BUFFER_BYTES = 350 * 1024 * 1024; // 350 MiB memory cap for native ring buffer

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(str: string): Uint8Array | null {
  try {
    const cleaned = str.trim();
    if (!cleaned || !/^[A-Za-z0-9\-_]+$/.test(cleaned)) return null;
    const padded = cleaned.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(cleaned.length / 4) * 4, '=');
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function generateInviteKey(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export function isValidInviteCode(rawInput: string): boolean {
  const stripped = rawInput.trim().replace(/^DS5-/, '');
  const decoded = base64UrlDecode(stripped);
  return decoded !== null && decoded.length === 16;
}

export function normalizeInviteKey(rawInput: string): string {
  return rawInput.trim().replace(/^DS5-/, '');
}

export function sanitizeFileName(name: string): string {
  if (!name || !name.trim()) return 'Attachment';
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  return cleaned.slice(0, 160);
}

export interface EncoderFitResult {
  width: number;
  height: number;
  fps: number;
  rateMbps: number;
  bufSizeK: number;
  meshUploadMbps: number;
}

export function computeEncoderFit(
  srcWidth: number,
  srcHeight: number,
  presetIndex: number,
  capMbps: number,
  peerCount = 1,
): EncoderFitResult {
  const safeIndex = Math.max(0, Math.min(ENCODER_PRESETS.length - 1, presetIndex));
  const preset = ENCODER_PRESETS[safeIndex];
  const safeW = Math.max(2, srcWidth);
  const safeH = Math.max(2, srcHeight);
  const scale = Math.min(1, Math.min(preset.maxW / safeW, preset.maxH / safeH));
  const width = Math.max(2, Math.floor(safeW * scale) & ~1);
  const height = Math.max(2, Math.floor(safeH * scale) & ~1);
  const rateMbps = capMbps > 0 ? capMbps : preset.defaultRateMbps;
  const activePeers = Math.max(1, Math.min(3, peerCount));
  return {
    width,
    height,
    fps: preset.fps,
    rateMbps,
    bufSizeK: rateMbps * 200,
    meshUploadMbps: rateMbps * activePeers,
  };
}

export interface VoiceGateInput {
  rms: number;
  thresholdDb: number;
  holdMs: number;
  nowMs: number;
  tailUntilMs: number;
  mode: 0 | 1 | 2 | 3; // 0: Open, 1: VAD, 2: PTT, 3: PTM
  muted: boolean;
  keyPressed: boolean;
}

export interface VoiceGateOutput {
  live: boolean;
  tailUntilMs: number;
}

export function computeVoiceGateState(input: VoiceGateInput): VoiceGateOutput {
  const thresholdLinear = Math.pow(10, input.thresholdDb / 20);
  const nextTail = input.rms > thresholdLinear ? input.nowMs + input.holdMs : input.tailUntilMs;
  const modeActive =
    input.mode === 0 ||
    (input.mode === 1 && input.nowMs < nextTail) ||
    (input.mode === 2 && input.keyPressed) ||
    (input.mode === 3 && !input.keyPressed);
  return {
    live: !input.muted && modeActive,
    tailUntilMs: nextTail,
  };
}

export function linearResample(samples: number[], inRate: number, outRate: number): number[] {
  if (samples.length === 0 || inRate <= 0 || outRate <= 0) return [];
  if (inRate === outRate) return samples.slice();
  const ratio = inRate / outRate;
  const outLength = Math.floor(samples.length / ratio);
  const out: number[] = new Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[idx];
    const s1 = idx + 1 < samples.length ? samples[idx + 1] : s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const mon = d.toLocaleString('en-US', { month: 'short' });
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${mon}  ${hh}:${mm}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function clampClipSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return 30;
  return Math.max(5, Math.min(MAX_CLIP_SECONDS, Math.round(seconds)));
}

export function estimateClipSizeMb(rateMbps: number, durationSec: number): number {
  const safeRate = Math.max(0, rateMbps);
  const safeDur = clampClipSeconds(durationSec);
  return Math.round(((safeRate * safeDur) / 8) * 10) / 10;
}

export interface TimedChunk {
  timestampMs: number;
  size: number;
  isInit?: boolean;
}

export function trimRollingChunks<T extends TimedChunk>(
  chunks: T[],
  maxDurationMs: number,
  nowMs: number,
  maxBytes = MAX_CLIP_BUFFER_BYTES,
): T[] {
  if (chunks.length === 0) return [];
  const cutoff = nowMs - Math.max(1000, maxDurationMs);
  const initChunks = chunks.filter((c) => c.isInit);
  const body = chunks.filter((c) => !c.isInit && c.timestampMs >= cutoff);

  let totalBytes = initChunks.reduce((sum, c) => sum + c.size, 0);
  const kept: T[] = [];
  for (let i = body.length - 1; i >= 0; i--) {
    const next = body[i];
    if (totalBytes + next.size > maxBytes) break;
    totalBytes += next.size;
    kept.push(next);
  }
  kept.reverse();
  return [...initChunks, ...kept];
}

export interface AdaptiveBitrateState {
  currentMbps: number;
  targetMbps: number;
  minMbps: number;
  lastChangeMs: number;
  direction: 'steady' | 'down' | 'up';
}

export function stepAdaptiveBitrate(
  state: AdaptiveBitrateState,
  nowMs: number,
  queueOverloaded: boolean,
): AdaptiveBitrateState {
  const downCooldownMs = 1500;
  const upCooldownMs = 4000;
  const elapsed = nowMs - state.lastChangeMs;

  if (queueOverloaded) {
    if (elapsed < downCooldownMs || state.currentMbps <= state.minMbps) {
      return { ...state, direction: 'steady' };
    }
    const reduced = Math.max(state.minMbps, Math.floor((state.currentMbps * 2) / 3));
    if (reduced === state.currentMbps) return { ...state, direction: 'steady' };
    return {
      ...state,
      currentMbps: reduced,
      lastChangeMs: nowMs,
      direction: 'down',
    };
  }

  if (elapsed >= upCooldownMs && state.currentMbps < state.targetMbps) {
    const raised = Math.min(state.targetMbps, Math.max(state.currentMbps + 1, Math.round(state.currentMbps * 1.15)));
    return {
      ...state,
      currentMbps: raised,
      lastChangeMs: nowMs,
      direction: 'up',
    };
  }

  return { ...state, direction: 'steady' };
}

export interface SdpTrimResult {
  trimmedSdp: string;
  originalBytes: number;
  trimmedBytes: number;
  removedCandidates: number;
  fitsNtfyLimit: boolean;
}

export function trimSdpCandidates(rawSdp: string): SdpTrimResult {
  const lines = rawSdp.replace(/\r\n/g, '\n').split('\n');
  const seen = new Set<string>();
  const kept: string[] = [];
  let removed = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('a=candidate:')) {
      kept.push(trimmed);
      continue;
    }
    const lower = trimmed.toLowerCase();
    const isLoopback = /\b127\.0\.0\.1\b|\s::1\s/.test(lower);
    const isLinkLocal = /\b169\.254\.\d+\.\d+\b|\bfe80:/i.test(lower);
    const isVirtualWsl = /\b172\.(1[6-9]|2\d|3[0-1])\.\d+\.1\b/.test(lower);
    const dedupeKey = trimmed.split(' ').slice(2, 6).join('|');
    if (isLoopback || isLinkLocal || isVirtualWsl || seen.has(dedupeKey)) {
      removed++;
      continue;
    }
    seen.add(dedupeKey);
    kept.push(trimmed);
  }

  const trimmedSdp = kept.filter((l, i) => l !== '' || i < kept.length - 1).join('\r\n');
  const encoder = new TextEncoder();
  const originalBytes = encoder.encode(rawSdp).length;
  const trimmedBytes = encoder.encode(trimmedSdp).length;
  // Base64 + AES-GCM IV/tag expands payload roughly 1.35x; ntfy.sh caps near 4090 bytes
  const estimatedSealedBytes = Math.ceil(trimmedBytes * 1.35) + 48;

  return {
    trimmedSdp,
    originalBytes,
    trimmedBytes,
    removedCandidates: removed,
    fitsNtfyLimit: estimatedSealedBytes <= 4090,
  };
}

export function clampTrimRange(
  startSec: number,
  endSec: number,
  durationSec: number,
  minSpanSec = 1,
): { start: number; end: number } {
  const max = Math.max(minSpanSec, durationSec);
  const start = Math.max(0, Math.min(max - minSpanSec, Math.round(startSec)));
  const end = Math.max(start + minSpanSec, Math.min(max, Math.round(endSec)));
  return { start, end };
}

export function buildFfmpegCommandPreview(
  fit: EncoderFitResult,
  codec: string,
  sourceLabel: string,
  directGpu: boolean,
): string {
  const input = directGpu
    ? `-f lavfi -i ddagrab=framerate=${fit.fps}:output_idx=0`
    : `-probesize 32 -analyzeduration 1 -f gdigrab -framerate ${fit.fps} -draw_mouse 1 -i "${sourceLabel}"`;
  const effectiveCodec = codec === 'Auto' ? 'h264_nvenc' : codec;
  const filter = directGpu ? '' : ` -vf scale=${fit.width}:${fit.height}:flags=fast_bilinear,format=yuv420p`;
  const tuning =
    effectiveCodec === 'h264_nvenc'
      ? ' -preset p3 -tune ull -rc cbr -zerolatency 1 -rc-lookahead 0 -delay 0'
      : effectiveCodec === 'h264_qsv'
        ? ' -preset veryfast -async_depth 1 -look_ahead 0'
        : effectiveCodec === 'h264_amf'
          ? ' -usage ultralowlatency -quality speed'
          : ' -preset ultrafast -tune zerolatency -threads 4 -x264-params repeat-headers=1:scenecut=0';
  return `ffmpeg.exe ${input} -filter_threads 2${filter} -an -c:v ${effectiveCodec}${tuning} -bf 0 -g ${fit.fps} -b:v ${fit.rateMbps}M -maxrate ${fit.rateMbps}M -bufsize ${fit.bufSizeK}k -fps_mode passthrough -flush_packets 1 -f h264 pipe:1`;
}

export async function sealAesGcmDemo(keyB64Url: string, payload: object): Promise<string> {
  const rawKey = base64UrlDecode(keyB64Url);
  if (!rawKey || rawKey.length !== 16) {
    throw new Error('Room key must decode to 16 bytes.');
  }
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipher = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, encoded),
  );
  return `${base64UrlEncode(iv)}.${base64UrlEncode(cipher)}`;
}

export async function openAesGcmDemo<T>(keyB64Url: string, token: string): Promise<T> {
  const parts = token.trim().split('.');
  if (parts.length !== 2 || parts[0].length !== 16 || token.length > 30000) {
    throw new Error('Invalid encrypted message format.');
  }
  const rawKey = base64UrlDecode(keyB64Url);
  const iv = base64UrlDecode(parts[0]);
  const cipher = base64UrlDecode(parts[1]);
  if (!rawKey || rawKey.length !== 16 || !iv || iv.length !== 12 || !cipher) {
    throw new Error('Invalid key or payload encoding.');
  }
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['decrypt'],
  );
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    cryptoKey,
    cipher as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function detectGifSource(url: string): 'tenor' | 'giphy' | 'klipy' | 'url' {
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    if (host.includes('tenor.')) return 'tenor';
    if (host.includes('giphy.')) return 'giphy';
    if (host.includes('klipy.')) return 'klipy';
    return 'url';
  } catch {
    return 'url';
  }
}

export function buildExternalGifSearchUrl(
  provider: 'tenor' | 'giphy' | 'klipy',
  query: string,
): string {
  const clean = query.trim();
  const q = encodeURIComponent(clean || 'gaming reaction');
  if (provider === 'tenor') {
    return clean ? `https://tenor.com/search/${q}-gifs` : 'https://tenor.com/';
  }
  if (provider === 'giphy') {
    return clean ? `https://giphy.com/search/${q}` : 'https://giphy.com/';
  }
  return clean ? `https://klipy.com/search/${q}` : 'https://klipy.com/';
}

export function getInitials(name: string): string {
  const cleaned = name.trim().replace(/[^a-zA-Z0-9\s]/g, '');
  if (!cleaned) return 'DS';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}


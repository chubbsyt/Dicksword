import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Copy,
  Check,
  ExternalLink,
  LayoutGrid,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PictureInPicture2,
  RefreshCw,
  Scissors,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PeerStreamTile } from './PeerStreamTile';
import {
  CLIP_HOTKEY_OPTIONS,
  DEMO_SOURCES,
  LOOPBACK_DEVICE_OPTIONS,
  MIC_DEVICE_OPTIONS,
  OUTPUT_DEVICE_OPTIONS,
  type PeerMember,
  type SavedClip,
  type VoiceConfig,
} from '../types/app';
import {
  ACTIVATION_MODES,
  buildFfmpegCommandPreview,
  CAP_OPTIONS,
  clampClipSeconds,
  CLIP_DURATION_PRESETS,
  CODEC_OPTIONS,
  computeEncoderFit,
  computeVoiceGateState,
  ENCODER_PRESETS,
  estimateClipSizeMb,
  formatDuration,
  generateInviteKey,
  HOLD_KEYS,
  MAX_CLIP_SECONDS,
  stepAdaptiveBitrate,
  trimRollingChunks,
  type AdaptiveBitrateState,
} from '../utils/dickswordCore';

interface RecordedChunk {
  blob: Blob;
  timestampMs: number;
  size: number;
  isInit: boolean;
}

type DeckTab = 'stream' | 'audio' | 'network';

interface LoungeViewProps {
  voiceJoined: boolean;
  voiceRoomName?: string;
  userName?: string;
  cinema: boolean;
  config: VoiceConfig;
  peers: PeerMember[];
  clipCount: number;
  onChangeConfig: (next: Partial<VoiceConfig>) => void;
  onUpdatePeer: (id: string, next: Partial<PeerMember>) => void;
  onToggleCinema: () => void;
  onJoinVoice: () => void;
  onSaveClip: (clip: SavedClip) => void;
  onOpenClips: () => void;
  onNotify: (msg: string) => void;
  onFrameStats: (stats: { width: number; height: number; fps: number; active: boolean }) => void;
}

function hotkeyMatches(e: KeyboardEvent, hotkey: string): boolean {
  const parts = hotkey.toLowerCase().split('+');
  const needsAlt = parts.includes('alt');
  const needsCtrl = parts.includes('ctrl');
  const needsShift = parts.includes('shift');
  const key = parts[parts.length - 1];
  return (
    e.altKey === needsAlt &&
    e.ctrlKey === needsCtrl &&
    e.shiftKey === needsShift &&
    e.key.toLowerCase() === key
  );
}

export function LoungeView({
  voiceJoined,
  voiceRoomName = 'Lounge',
  userName = 'You',
  cinema,
  config,
  peers,
  clipCount,
  onChangeConfig,
  onUpdatePeer,
  onToggleCinema,
  onJoinVoice,
  onSaveClip,
  onOpenClips,
  onNotify,
  onFrameStats,
}: LoungeViewProps) {
  const [deckTab, setDeckTab] = useState<DeckTab>('stream');
  const [sharing, setSharing] = useState<'none' | 'pattern' | 'screen'>('none');
  const [watchingPeerId, setWatchingPeerId] = useState<string>('self');
  const [viewMode, setViewMode] = useState<'grid' | 'spotlight'>('grid');
  const [focusedStreamId, setFocusedStreamId] = useState<string>('self');
  const [micActive, setMicActive] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [voiceLive, setVoiceLive] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const [popMode, setPopMode] = useState<'none' | 'pop' | 'pip'>('none');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [keyHeld, setKeyHeld] = useState(false);
  const [bufferSeconds, setBufferSeconds] = useState(0);
  const [bufferBytes, setBufferBytes] = useState(0);
  const [savingClip, setSavingClip] = useState(false);
  const [networkCongested, setNetworkCongested] = useState(false);
  const [idrCount, setIdrCount] = useState(0);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<RecordedChunk[]>([]);
  const bufferStartRef = useRef<number>(0);
  const mimeRef = useRef<string>('video/webm');
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const tailUntilRef = useRef(0);
  const configRef = useRef(config);
  configRef.current = config;
  const keyHeldRef = useRef(keyHeld);
  keyHeldRef.current = keyHeld;
  const saveClipRef = useRef<() => void>(() => {});
  const lastMicLevelRef = useRef(-1);
  const lastMicLiveRef = useRef(false);
  const lastMicSampleRef = useRef(0);
  const micRafRef = useRef<number>(0);

  const selectedSource = DEMO_SOURCES[config.sourceIndex] ?? DEMO_SOURCES[0];
  const activePeersCount = Math.max(1, peers.filter((p) => p.talking).length);
  const fit = useMemo(
    () =>
      computeEncoderFit(
        selectedSource.width,
        selectedSource.height,
        config.presetIndex,
        config.capMbps,
        activePeersCount,
      ),
    [selectedSource.width, selectedSource.height, config.presetIndex, config.capMbps, activePeersCount],
  );

  const [abrState, setAbrState] = useState<AdaptiveBitrateState>(() => ({
    currentMbps: fit.rateMbps,
    targetMbps: fit.rateMbps,
    minMbps: 3,
    lastChangeMs: 0,
    direction: 'steady',
  }));

  // Reset ABR target whenever user changes preset or cap
  useEffect(() => {
    setAbrState({
      currentMbps: fit.rateMbps,
      targetMbps: fit.rateMbps,
      minMbps: 3,
      lastChangeMs: 0,
      direction: 'steady',
    });
  }, [fit.rateMbps]);

  // Run two-way adaptive bitrate tick only while actively sharing and tab is visible
  useEffect(() => {
    if (!config.adaptiveBitrate || sharing === 'none') return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setAbrState((prev) => stepAdaptiveBitrate(prev, Date.now(), networkCongested));
    }, 1000);
    return () => window.clearInterval(id);
  }, [config.adaptiveBitrate, sharing, networkCongested]);

  const effectiveFit = useMemo(
    () => ({
      ...fit,
      rateMbps: config.adaptiveBitrate ? abrState.currentMbps : fit.rateMbps,
      bufSizeK: (config.adaptiveBitrate ? abrState.currentMbps : fit.rateMbps) * 200,
      meshUploadMbps:
        (config.adaptiveBitrate ? abrState.currentMbps : fit.rateMbps) * activePeersCount,
    }),
    [fit, config.adaptiveBitrate, abrState.currentMbps, activePeersCount],
  );

  const directGpu =
    (config.codec === 'Auto' || config.codec === 'h264_nvenc') &&
    !selectedSource.isWindow &&
    config.sourceIndex === 0 &&
    effectiveFit.width === selectedSource.width &&
    effectiveFit.height === selectedSource.height;
  const ffmpegCmd = useMemo(
    () => buildFfmpegCommandPreview(effectiveFit, config.codec, selectedSource.label, directGpu),
    [effectiveFit, config.codec, selectedSource.label, directGpu],
  );

  const watchedPeer = peers.find((p) => p.id === watchingPeerId) ?? null;

  const sharingPeers = peers.filter((p) => p.sharing);
  const availableStreams: Array<{ id: string; label: string; peer?: PeerMember }> = [
    { id: 'self', label: `${userName} · You` },
    ...sharingPeers.map((peer) => ({ id: peer.id, label: peer.name, peer })),
  ];
  const effectiveFocusedId = availableStreams.some((s) => s.id === focusedStreamId)
    ? focusedStreamId
    : availableStreams[0]?.id ?? 'self';
  const focusedStream = availableStreams.find((s) => s.id === effectiveFocusedId);
  const otherStreams = availableStreams.filter((s) => s.id !== effectiveFocusedId);
  const localCanvasVisible = viewMode === 'grid' || effectiveFocusedId === 'self';

  const effectiveFitRef = useRef(effectiveFit);
  effectiveFitRef.current = effectiveFit;
  const watchedPeerRef = useRef(watchedPeer);
  watchedPeerRef.current = watchedPeer;
  const networkCongestedRef = useRef(networkCongested);
  networkCongestedRef.current = networkCongested;
  const abrDirRef = useRef(abrState.direction);
  abrDirRef.current = abrState.direction;
  const idrCountRef = useRef(idrCount);
  idrCountRef.current = idrCount;
  const swappedRef = useRef(swapped);
  swappedRef.current = swapped;
  const patternVisibleRef = useRef(localCanvasVisible);
  patternVisibleRef.current = localCanvasVisible;

  useEffect(() => {
    if (!voiceJoined) {
      stopShare();
      stopMic();
      setPopMode('none');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceJoined]);

  useEffect(() => {
    return () => {
      if (micRafRef.current) {
        cancelAnimationFrame(micRafRef.current);
        micRafRef.current = 0;
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  // Track configured hold key for PTT / PTM preview
  useEffect(() => {
    const holdLabel = HOLD_KEYS[config.holdKeyIndex]?.label ?? 'F8';
    const matches = (e: KeyboardEvent) => {
      if (holdLabel === 'Left Ctrl') return e.code === 'ControlLeft';
      if (holdLabel === 'Left Alt') return e.code === 'AltLeft';
      return e.key.toUpperCase() === holdLabel.toUpperCase();
    };
    const onDown = (e: KeyboardEvent) => {
      if (matches(e)) setKeyHeld(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (matches(e)) setKeyHeld(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [config.holdKeyIndex]);

  // Lightweight animated test-pattern canvas (offscreen static grid, alpha:false, ~30fps cap, pauses when hidden/spotlighted)
  useEffect(() => {
    if (sharing !== 'pattern') {
      onFrameStats({ width: 0, height: 0, fps: 0, active: false });
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = w;
    bgCanvas.height = h;
    const bgCtx = bgCanvas.getContext('2d', { alpha: false });
    if (bgCtx) {
      bgCtx.fillStyle = '#070b10';
      bgCtx.fillRect(0, 0, w, h);
      bgCtx.strokeStyle = 'rgba(143, 238, 203, 0.08)';
      bgCtx.lineWidth = 1;
      bgCtx.beginPath();
      for (let x = 0; x < w; x += 64) {
        bgCtx.moveTo(x, 0);
        bgCtx.lineTo(x, h);
      }
      for (let y = 0; y < h; y += 64) {
        bgCtx.moveTo(0, y);
        bgCtx.lineTo(w, y);
      }
      bgCtx.stroke();
    }

    let raf = 0;
    let disposed = false;
    let frameCount = 0;
    let intervalFrames = 0;
    let lastDraw = 0;
    let lastReport = performance.now();
    const start = lastReport;

    const draw = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(draw);

      if (document.hidden || !patternVisibleRef.current) return;
      if (now - lastDraw < 33) return;
      lastDraw = now;

      const t = (now - start) / 1000;
      const curFit = effectiveFitRef.current;
      const curPeer = watchedPeerRef.current;
      const congested = networkCongestedRef.current;
      const dir = abrDirRef.current;
      frameCount++;
      intervalFrames++;

      if (bgCtx) {
        ctx.drawImage(bgCanvas, 0, 0);
      } else {
        ctx.fillStyle = '#070b10';
        ctx.fillRect(0, 0, w, h);
      }

      const sweepX = ((t * (120 + curFit.fps * 2.2)) % (w + 180)) - 90;
      const grad = ctx.createLinearGradient(sweepX - 70, 0, sweepX + 70, 0);
      grad.addColorStop(0, 'rgba(143,238,203,0)');
      grad.addColorStop(0.5, 'rgba(143,238,203,0.16)');
      grad.addColorStop(1, 'rgba(143,238,203,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sweepX - 70, 0, 140, h);

      ctx.strokeStyle = congested ? '#ffd8b5' : '#8feecb';
      ctx.lineWidth = 2;
      const b = 26;
      const m = 24;
      ctx.beginPath();
      ctx.moveTo(m, m + b); ctx.lineTo(m, m); ctx.lineTo(m + b, m);
      ctx.moveTo(w - m - b, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + b);
      ctx.moveTo(m, h - m - b); ctx.lineTo(m, h - m); ctx.lineTo(m + b, h - m);
      ctx.moveTo(w - m - b, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - b);
      ctx.stroke();

      ctx.fillStyle = '#eaf0fa';
      ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      const title = swappedRef.current
        ? curPeer
          ? `Watching ${curPeer.name}’s stream`
          : 'Remote peer slot (waiting)'
        : curPeer
          ? `${curPeer.name} · live stream preview`
          : 'Local preview · test pattern';
      ctx.fillText(title, w / 2, h / 2 - 20);

      ctx.fillStyle = congested ? '#ffd8b5' : '#8feecb';
      ctx.font = '500 16px "JetBrains Mono", monospace';
      ctx.fillText(
        `${curFit.width} × ${curFit.height}  ·  ${curFit.fps} fps  ·  ${curFit.rateMbps} Mbps${
          configRef.current.adaptiveBitrate && dir !== 'steady'
            ? ` (${dir === 'down' ? '↓ ABR' : '↑ ABR'})`
            : ''
        }`,
        w / 2,
        h / 2 + 16,
      );

      ctx.fillStyle = '#8fa1ba';
      ctx.font = '400 13px "JetBrains Mono", monospace';
      ctx.fillText(
        `${configRef.current.codec === 'Auto' ? 'h264_nvenc (auto)' : configRef.current.codec}  ·  frame #${frameCount}  ·  IDR #${idrCountRef.current}`,
        w / 2,
        h / 2 + 46,
      );

      if (now - lastReport >= 1000) {
        const elapsed = Math.max(1, now - lastReport);
        const measuredFps = Math.round((intervalFrames * 1000) / elapsed);
        onFrameStats({ width: curFit.width, height: curFit.height, fps: measuredFps, active: true });
        intervalFrames = 0;
        lastReport = now;
      }
    };

    const onVisibility = () => {
      if (!document.hidden) lastReport = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(draw);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sharing, onFrameStats]);

  // Rolling MediaRecorder clip buffer (up to 3 minutes)
  useEffect(() => {
    if (sharing === 'none') {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore teardown errors
        }
      }
      recorderRef.current = null;
      chunksRef.current = [];
      bufferStartRef.current = 0;
      setBufferSeconds(0);
      setBufferBytes(0);
      return;
    }

    if (typeof MediaRecorder === 'undefined') return;

    let captureStream: MediaStream | null = null;
    try {
      if (sharing === 'screen' && streamRef.current) {
        captureStream = streamRef.current;
      } else if (sharing === 'pattern' && canvasRef.current) {
        captureStream = canvasRef.current.captureStream(30);
      }
    } catch {
      captureStream = null;
    }
    if (!captureStream) return;

    const candidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const mimeType = candidates.find((c) => MediaRecorder.isTypeSupported(c)) ?? '';
    mimeRef.current = mimeType || 'video/webm';

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(captureStream, { mimeType })
        : new MediaRecorder(captureStream);
    } catch {
      return;
    }

    chunksRef.current = [];
    bufferStartRef.current = Date.now();
    let isFirst = true;

    recorder.ondataavailable = (ev) => {
      if (!ev.data || ev.data.size === 0) return;
      const now = Date.now();
      const next: RecordedChunk = {
        blob: ev.data,
        timestampMs: now,
        size: ev.data.size,
        isInit: isFirst,
      };
      isFirst = false;
      const trimmed = trimRollingChunks([...chunksRef.current, next], MAX_CLIP_SECONDS * 1000, now);
      chunksRef.current = trimmed;
      setBufferBytes(trimmed.reduce((sum, c) => sum + c.size, 0));
    };

    try {
      recorder.start(1000);
      recorderRef.current = recorder;
    } catch {
      recorderRef.current = null;
      return;
    }

    const tick = window.setInterval(() => {
      setBufferSeconds(
        Math.min(MAX_CLIP_SECONDS, Math.floor((Date.now() - bufferStartRef.current) / 1000)),
      );
    }, 500);

    return () => {
      window.clearInterval(tick);
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore teardown errors
        }
      }
      if (sharing === 'pattern' && captureStream) {
        captureStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [sharing]);

  const handleSaveClip = () => {
    if (sharing === 'none' || savingClip) return;
    const rec = recorderRef.current;
    if (!rec || chunksRef.current.length === 0) {
      onNotify('Wait a second for the rolling clip buffer to collect frames.');
      return;
    }
    setSavingClip(true);
    try {
      if (rec.state === 'recording') rec.requestData();
    } catch {
      // Ignore requestData errors
    }
    window.setTimeout(() => {
      const now = Date.now();
      const targetSec = clampClipSeconds(configRef.current.clipDurationSec);
      const selected = trimRollingChunks(chunksRef.current, targetSec * 1000, now);
      if (selected.length === 0) {
        setSavingClip(false);
        onNotify('No buffered video frames available yet.');
        return;
      }
      const blob = new Blob(
        selected.map((c) => c.blob),
        { type: mimeRef.current },
      );
      const actualSec = Math.max(1, Math.min(targetSec, bufferSeconds || 1));
      onSaveClip({
        id: generateInviteKey(),
        title: `Clip · ${formatDuration(actualSec)}`,
        sourceLabel:
          sharing === 'screen'
            ? 'Live screen share'
            : watchedPeer
              ? `${watchedPeer.name}’s stream`
              : 'Test pattern stream',
        durationSec: actualSec,
        sizeBytes: blob.size,
        createdAt: now,
        url: URL.createObjectURL(blob),
        mimeType: mimeRef.current,
        resolution: `${effectiveFit.width}×${effectiveFit.height}`,
      });
      setSavingClip(false);
      onNotify(
        `Saved ${formatDuration(actualSec)} clip (${Math.max(1, Math.round(blob.size / 1024))} KB). Open Clips to play or trim.`,
      );
    }, 120);
  };
  saveClipRef.current = handleSaveClip;

  // Configurable global clip hotkey (default Alt+C)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hotkeyMatches(e, config.clipHotkey) && sharing !== 'none') {
        e.preventDefault();
        saveClipRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [config.clipHotkey, sharing]);

  const stopShare = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setSharing('none');
    onFrameStats({ width: 0, height: 0, fps: 0, active: false });
  };

  const startTestPattern = () => {
    if (!voiceJoined) return;
    stopShare();
    setSharing('pattern');
    onNotify(`Test pattern active. Press ${config.clipHotkey} anytime to save a clip.`);
  };

  const startRealScreenShare = async () => {
    if (!voiceJoined) return;
    if (sharing !== 'none') {
      stopShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      startTestPattern();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: effectiveFit.fps } },
        audio: config.sharePlaybackAudio,
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) track.addEventListener('ended', () => stopShare());
      setSharing('screen');
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
      onFrameStats({ width: effectiveFit.width, height: effectiveFit.height, fps: effectiveFit.fps, active: true });
      onNotify('Live browser screen preview active.');
    } catch {
      startTestPattern();
      onNotify('Screen capture blocked in this pane — showing animated test pattern instead.');
    }
  };

  const stopMic = () => {
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    lastMicLevelRef.current = -1;
    lastMicLiveRef.current = false;
    setMicActive(false);
    setVoiceLevel(0);
    setVoiceLive(false);
  };

  const toggleMic = async () => {
    if (!voiceJoined) return;
    if (micActive) {
      onChangeConfig({ muted: !config.muted });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onNotify('Microphone API unavailable in this browser context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: config.echoReduction,
          noiseSuppression: config.noiseReduction,
          autoGainControl: config.normalize,
        },
      });
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      setMicActive(true);
      onChangeConfig({ muted: false });

      const sampleLoop = (now: number) => {
        if (!micStreamRef.current) return;
        micRafRef.current = requestAnimationFrame(sampleLoop);
        if (document.hidden || now - lastMicSampleRef.current < 80) return;
        lastMicSampleRef.current = now;

        analyser.getFloatTimeDomainData(buf);
        let power = 0;
        const gainScale = configRef.current.micGain / 100;
        for (let i = 0; i < buf.length; i++) {
          const v = buf[i] * gainScale;
          power += v * v;
        }
        const rms = Math.sqrt(power / buf.length);
        const level = Math.min(100, Math.round(rms * 380));
        const gate = computeVoiceGateState({
          rms,
          thresholdDb: configRef.current.thresholdDb,
          holdMs: configRef.current.holdMs,
          nowMs: now,
          tailUntilMs: tailUntilRef.current,
          mode: configRef.current.mode,
          muted: configRef.current.muted,
          keyPressed: keyHeldRef.current,
        });
        tailUntilRef.current = gate.tailUntilMs;
        if (level !== lastMicLevelRef.current) {
          lastMicLevelRef.current = level;
          setVoiceLevel(level);
        }
        if (gate.live !== lastMicLiveRef.current) {
          lastMicLiveRef.current = gate.live;
          setVoiceLive(gate.live);
        }
      };
      micRafRef.current = requestAnimationFrame(sampleLoop);
      onNotify('Microphone meter connected.');
    } catch {
      onNotify('Mic access denied or unavailable in this preview frame.');
    }
  };

  const handleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {
        onNotify('Fullscreen is restricted inside this frame — use Theatre or Pop out.');
      });
    }
  };

  const handleRequestKeyframe = () => {
    setIdrCount((n) => n + 1);
    onNotify('Sent PLI keyframe request on ch 0.');
  };

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(ffmpegCmd);
      setCopiedCmd(true);
      onNotify('FFmpeg command copied.');
      setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      onNotify('Select the command text to copy.');
    }
  };

  const thresholdPercent = Math.round(((config.thresholdDb + 70) / 60) * 100);

  const openSpotlight = (id: string) => {
    setFocusedStreamId(id);
    setViewMode('spotlight');
    setWatchingPeerId(id);
  };

  const renderLocalStreamBody = (compact = false) => {
    if (sharing === 'none') {
      return (
        <div
          className={`text-center flex flex-col items-center justify-center w-full h-full bg-[#080b10] ${
            compact ? 'px-3 py-4 gap-2' : 'px-6 py-10 gap-3 max-w-md mx-auto'
          }`}
        >
          <p className={`font-semibold text-white ${compact ? 'text-xs' : 'text-base'}`}>
            {voiceJoined ? (compact ? `${userName} · Ready to share` : 'Ready to share') : 'Join voice to share a screen'}
          </p>
          {!compact && (
            <p className="text-xs text-[#9eb0c9] leading-relaxed">
              {voiceJoined
                ? 'Preview your real screen or run the animated clip.y4m test pattern to try 3-minute clipping, adaptive bitrate, and per-peer mixing.'
                : `Click Join voice to enter ${voiceRoomName}, activate your microphone, and preview screen sharing.`}
            </p>
          )}
          {voiceJoined ? (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  startRealScreenShare();
                }}
                className={`rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer ${
                  compact ? 'px-2.5 py-1 text-[11px]' : 'px-4 py-2 text-xs'
                }`}
              >
                Preview screen
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  startTestPattern();
                }}
                className={`rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 font-medium text-white transition-colors cursor-pointer ${
                  compact ? 'px-2.5 py-1 text-[11px]' : 'px-4 py-2 text-xs'
                }`}
              >
                Run test pattern
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onJoinVoice();
              }}
              className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              Join voice
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="relative w-full h-full bg-[#040609] flex items-center justify-center">
        {sharing === 'screen' && (
          <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-contain" />
        )}
        {sharing === 'pattern' && (
          <canvas ref={canvasRef} width={960} height={540} className="w-full h-full object-contain" />
        )}
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-end justify-between gap-2 ${
            compact ? 'px-3 pb-2 pt-5 text-[11px]' : 'px-3.5 pb-2.5 pt-6 text-xs'
          }`}
        >
          <span className="font-medium text-white truncate">
            {userName} · {sharing === 'pattern' ? 'Test pattern' : 'Screen share'}
          </span>
          <span className="font-mono text-white/80 tabular-nums shrink-0">
            {effectiveFit.width}×{effectiveFit.height}
          </span>
        </div>
      </div>
    );
  };

  const videoStageContent = (
    <div
      ref={stageRef}
      data-testid="video-stage"
      className="ds-contain group/stage relative w-full h-full min-h-[240px] flex items-center justify-center overflow-hidden rounded-lg border border-[var(--border-line)] bg-[var(--bg-stage)]"
      onDoubleClick={handleFullscreen}
    >
      {viewMode === 'grid' && availableStreams.length > 1 ? (
        <div
          className={`w-full h-full p-2.5 grid gap-2.5 ${
            availableStreams.length <= 2
              ? 'grid-cols-1 md:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-2 grid-rows-2'
          }`}
        >
          {availableStreams.map((stream) =>
            stream.id === 'self' ? (
              <div
                key="self"
                role="button"
                tabIndex={0}
                aria-label="View your stream full screen"
                onClick={() => openSpotlight('self')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') openSpotlight('self');
                }}
                className="relative w-full h-full min-h-[110px] rounded-lg overflow-hidden border border-white/10 hover:border-[var(--accent)] transition-colors cursor-pointer bg-[#080b10]"
              >
                {renderLocalStreamBody(true)}
              </div>
            ) : (
              <div key={stream.id} className="min-h-[110px] w-full h-full">
                <PeerStreamTile
                  peer={stream.peer!}
                  onClick={() => openSpotlight(stream.id)}
                />
              </div>
            ),
          )}
        </div>
      ) : (
        <div className="relative w-full h-full flex items-center justify-center">
          {/* Keep local video/canvas mounted off-screen when viewing a peer so clip recording stays alive */}
          <div
            className={
              effectiveFocusedId === 'self'
                ? 'w-full h-full'
                : 'absolute w-px h-px opacity-0 pointer-events-none overflow-hidden'
            }
          >
            {renderLocalStreamBody(false)}
          </div>

          {effectiveFocusedId !== 'self' && focusedStream?.peer && (
            <div className="w-full h-full">
              <PeerStreamTile
                peer={focusedStream.peer}
                full
                onClick={() => setViewMode('grid')}
              />
            </div>
          )}

          {/* Hover-only bottom stream strip: hidden normally, slides up gently on hover/focus */}
          {otherStreams.length > 0 && (
            <div
              data-testid="hover-stream-strip"
              className="absolute inset-x-0 bottom-0 p-3 pt-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-end justify-center gap-2.5 opacity-0 translate-y-3 pointer-events-none transition-all duration-200 group-hover/stage:opacity-100 group-hover/stage:translate-y-0 group-hover/stage:pointer-events-auto focus-within:opacity-100 focus-within:translate-y-0 focus-within:pointer-events-auto"
            >
              {otherStreams.map((stream) => (
                <div key={stream.id} className="w-36 sm:w-44 h-20 sm:h-24 shrink-0 shadow-lg rounded-lg overflow-hidden">
                  {stream.id === 'self' ? (
                    <button
                      type="button"
                      onClick={() => openSpotlight('self')}
                      aria-label="Switch to your stream"
                      className="w-full h-full rounded-lg border border-white/20 hover:border-[var(--accent)] bg-[#0b0e14] flex flex-col items-center justify-center px-2 text-white cursor-pointer"
                    >
                      <span className="text-xs font-semibold truncate max-w-full">{userName} · You</span>
                      <span className="text-[10px] font-mono text-white/70 mt-0.5">
                        {sharing === 'none' ? 'Not sharing' : 'Live preview'}
                      </span>
                    </button>
                  ) : (
                    <PeerStreamTile
                      peer={stream.peer!}
                      compact
                      onClick={() => openSpotlight(stream.id)}
                    />
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className="h-20 sm:h-24 px-3 rounded-lg bg-black/75 hover:bg-black/90 border border-white/20 hover:border-[var(--accent)] text-xs font-medium text-white inline-flex flex-col items-center justify-center gap-1 cursor-pointer shrink-0"
              >
                <LayoutGrid className="w-4 h-4 text-[#8feecb]" />
                <span>All {availableStreams.length}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-[var(--bg-canvas)] overflow-hidden">
      {/* Main video stage (gets generous vertical space thanks to tabbed controls deck) */}
      <div className="flex-1 min-h-[240px] p-3 flex flex-col">
        {popMode === 'none' ? (
          videoStageContent
        ) : (
          <div className="w-full h-full bg-[var(--bg-stage)] rounded-lg border border-[var(--border-subtle)] flex flex-col items-center justify-center gap-3 text-center p-6">
            <p className="text-sm text-[var(--text-muted)]">
              Stream popped out in {popMode === 'pip' ? 'Picture in picture' : 'Stream'} window.
            </p>
            <button
              type="button"
              onClick={() => setPopMode('none')}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] cursor-pointer"
            >
              Dock back into Lounge
            </button>
          </div>
        )}
      </div>

      {popMode !== 'none' && (
        <div
          role="dialog"
          aria-label={popMode === 'pip' ? 'Picture in picture' : 'Pop out stream'}
          className={`fixed z-40 bg-[var(--bg-panel)] border border-[var(--border-line)] rounded-xl shadow-lg overflow-hidden flex flex-col resize ${
            popMode === 'pip'
              ? 'bottom-6 right-6 w-[380px] h-[250px] max-w-[90vw]'
              : 'top-20 left-1/2 -translate-x-1/2 w-[min(92vw,860px)] h-[min(70vh,520px)]'
          }`}
        >
          <div className="h-9 px-3 bg-[var(--bg-panel)] border-b border-[var(--border-line)] flex items-center justify-between shrink-0">
            <span className="text-xs font-medium text-[var(--text-heading)]">
              Dicksword · {popMode === 'pip' ? 'Picture in picture' : 'Stream'}
            </span>
            <button
              type="button"
              aria-label="Close popped out window"
              onClick={() => setPopMode('none')}
              className="p-1 rounded hover:bg-[var(--bg-tile)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 min-h-0 p-1.5 bg-[var(--bg-stage)]">{videoStageContent}</div>
        </div>
      )}

      {/* Compact tabbed controls deck */}
      <div className="border-t border-[var(--border-line)] bg-[var(--bg-panel)] shrink-0">
        {/* Always-visible primary toolbar */}
        <div className="px-4 py-2.5 flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)]">
          <button
            type="button"
            disabled={!voiceJoined}
            onClick={toggleMic}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            {config.muted || !micActive ? (
              <MicOff className="w-3.5 h-3.5 text-[var(--warn)]" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-[var(--accent)]" />
            )}
            <span>{!micActive ? 'Enable mic' : config.muted ? 'Unmute mic' : 'Mute mic'}</span>
          </button>

          <button
            type="button"
            disabled={!voiceJoined}
            onClick={sharing === 'none' ? startRealScreenShare : stopShare}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            {sharing === 'none' ? (
              <Monitor className="w-3.5 h-3.5" />
            ) : (
              <MonitorOff className="w-3.5 h-3.5" />
            )}
            <span>{sharing === 'none' ? 'Preview screen' : 'Stop sharing'}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeConfig({ muteStream: !config.muteStream })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] cursor-pointer whitespace-nowrap shrink-0"
          >
            {config.muteStream ? (
              <VolumeX className="w-3.5 h-3.5 text-[var(--warn)]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" />
            )}
            <span>{config.muteStream ? 'Unmute stream' : 'Mute stream'}</span>
          </button>

          <button
            type="button"
            disabled={sharing === 'none' || savingClip}
            onClick={handleSaveClip}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent)] disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>
              {savingClip ? 'Saving…' : `Save clip (${formatDuration(config.clipDurationSec)})`}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'grid' ? 'spotlight' : 'grid'))}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'grid'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-heading)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{viewMode === 'grid' ? `Grid (${availableStreams.length})` : 'Grid'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPopMode((m) => (m === 'pop' ? 'none' : 'pop'))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs text-[var(--text-heading)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>Pop out</span>
            </button>
            <button
              type="button"
              onClick={() => setPopMode((m) => (m === 'pip' ? 'none' : 'pip'))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs text-[var(--text-heading)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <PictureInPicture2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>PiP</span>
            </button>
            <button
              type="button"
              onClick={onToggleCinema}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                cinema ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-heading)]'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Theatre</span>
            </button>
            <button
              type="button"
              onClick={handleFullscreen}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs text-[var(--text-heading)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>Fullscreen</span>
            </button>
            <button
              type="button"
              onClick={() => setSwapped((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs text-[var(--text-heading)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>Swap</span>
            </button>
          </div>
        </div>

        {!cinema && (
          <>
            {/* Compact segmented deck tabs + live summary */}
            <div className="px-4 py-2 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Lounge control tabs"
                className="inline-flex p-0.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-lg gap-0.5"
              >
                {([
                  ['stream', 'Stream & Clips'],
                  ['audio', 'Audio & Mixer'],
                  ['network', 'Network & FFmpeg'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={deckTab === id}
                    type="button"
                    onClick={() => setDeckTab(id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      deckTab === id
                        ? 'bg-[var(--bg-tile)] text-[var(--accent)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                <span className={networkCongested ? 'text-[var(--warn)]' : 'text-[var(--accent)]'}>
                  {effectiveFit.width}×{effectiveFit.height} · {effectiveFit.fps} fps ·{' '}
                  {effectiveFit.rateMbps} Mbps
                </span>
                <span aria-hidden="true" className="text-[var(--text-dim)]">
                  ·
                </span>
                <span className="text-[var(--text-muted)]">
                  Buffer {formatDuration(bufferSeconds)} / 3:00
                </span>
              </div>
            </div>

            {/* Active tab panel (compact, crisp, zero cramping) */}
            <div className="px-4 py-3.5 max-h-[225px] overflow-y-auto">
              {deckTab === 'stream' && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="lounge-watching" className="text-xs text-[var(--text-muted)]">
                        Watching
                      </label>
                      <select
                        id="lounge-watching"
                        value={watchingPeerId}
                        onChange={(e) => {
                          setWatchingPeerId(e.target.value);
                          setFocusedStreamId(e.target.value);
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        <option value="self">Auto · local preview</option>
                        {peers
                          .filter((p) => p.sharing)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (screen)
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="lounge-source" className="text-xs text-[var(--text-muted)]">
                        Screen or window
                      </label>
                      <select
                        id="lounge-source"
                        value={config.sourceIndex}
                        onChange={(e) => onChangeConfig({ sourceIndex: Number(e.target.value) })}
                        className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {DEMO_SOURCES.map((s, i) => (
                          <option key={s.label} value={i}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="lounge-quality" className="text-xs text-[var(--text-muted)]">
                        Quality preset
                      </label>
                      <select
                        id="lounge-quality"
                        value={config.presetIndex}
                        onChange={(e) => onChangeConfig({ presetIndex: Number(e.target.value) })}
                        className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {ENCODER_PRESETS.map((p, i) => (
                          <option key={p.label} value={i}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="lounge-codec" className="text-xs text-[var(--text-muted)]">
                        Encoder
                      </label>
                      <select
                        id="lounge-codec"
                        value={config.codec}
                        onChange={(e) => onChangeConfig({ codec: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {CODEC_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="lounge-cap" className="text-xs text-[var(--text-muted)]">
                        Upload cap (Mbps)
                      </label>
                      <select
                        id="lounge-cap"
                        value={config.capMbps === 0 ? 'Preset' : String(config.capMbps)}
                        onChange={(e) =>
                          onChangeConfig({
                            capMbps: e.target.value === 'Preset' ? 0 : Number(e.target.value),
                          })
                        }
                        className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {CAP_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xs font-medium text-[var(--text-heading)]">Clip length (up to 3:00)</span>
                      <div className="inline-flex p-0.5 bg-[var(--bg-tile)] rounded-lg gap-0.5">
                        {CLIP_DURATION_PRESETS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => onChangeConfig({ clipDurationSec: sec })}
                            className={`px-2 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer tabular-nums ${
                              config.clipDurationSec === sec
                                ? 'bg-[var(--bg-panel)] text-[var(--accent)]'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                            }`}
                          >
                            {sec < 60 ? `${sec}s` : `${sec / 60}m`}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        aria-label="Custom clip length in seconds"
                        min={5}
                        max={MAX_CLIP_SECONDS}
                        step={5}
                        value={config.clipDurationSec}
                        onChange={(e) => onChangeConfig({ clipDurationSec: Number(e.target.value) })}
                        className="w-28 ds-slider"
                      />
                      <span className="font-mono text-xs text-[var(--accent)] tabular-nums">
                        {formatDuration(config.clipDurationSec)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                      <label className="inline-flex items-center gap-1.5">
                        <span>Hotkey</span>
                        <select
                          aria-label="Clip hotkey"
                          value={config.clipHotkey}
                          onChange={(e) => onChangeConfig({ clipHotkey: e.target.value })}
                          className="h-7 px-2 rounded bg-[var(--bg-tile)] border border-[var(--border-line)] font-mono text-xs text-[var(--text-heading)]"
                        >
                          {CLIP_HOTKEY_OPTIONS.map((hk) => (
                            <option key={hk} value={hk}>
                              {hk}
                            </option>
                          ))}
                        </select>
                      </label>
                      <span className="font-mono tabular-nums">
                        ~{estimateClipSizeMb(effectiveFit.rateMbps, config.clipDurationSec)} MB MP4
                      </span>
                      {bufferBytes > 0 && (
                        <span className="font-mono tabular-nums">
                          {Math.max(1, Math.round(bufferBytes / 1024))} KB buffered
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={onOpenClips}
                        className="text-[var(--accent)] font-medium hover:underline cursor-pointer"
                      >
                        Clips ({clipCount})
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {deckTab === 'audio' && (
                <div className="space-y-3.5">
                  {/* Live mic bar with threshold tick */}
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex-1 min-w-[200px] space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">
                          {micActive ? (voiceLive ? 'Mic live' : 'Mic gated') : 'Mic off'}
                        </span>
                        <span className="font-mono text-[var(--accent)] tabular-nums">
                          {voiceLevel}% · Gate {config.thresholdDb} dB
                        </span>
                      </div>
                      <div className="relative h-2.5 rounded-full bg-[var(--bg-tile)] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-75 ${
                            voiceLive ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                          }`}
                          style={{ width: `${voiceLevel}%` }}
                        />
                        <div
                          title={`Threshold ${config.thresholdDb} dB`}
                          className="absolute inset-y-0 w-0.5 bg-[var(--warn)]"
                          style={{ left: `${thresholdPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1 min-w-[280px]">
                      <select
                        aria-label="Microphone device"
                        value={config.micDevice}
                        onChange={(e) => onChangeConfig({ micDevice: e.target.value })}
                        className="h-8 px-2 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {MIC_DEVICE_OPTIONS.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Playback loopback device"
                        value={config.loopbackDevice}
                        onChange={(e) => onChangeConfig({ loopbackDevice: e.target.value })}
                        className="h-8 px-2 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {LOOPBACK_DEVICE_OPTIONS.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Output device"
                        value={config.outputDevice}
                        onChange={(e) => onChangeConfig({ outputDevice: e.target.value })}
                        className="h-8 px-2 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {OUTPUT_DEVICE_OPTIONS.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
                    <div className="space-y-1">
                      <label htmlFor="lounge-mode" className="text-xs text-[var(--text-muted)]">
                        Activation
                      </label>
                      <select
                        id="lounge-mode"
                        value={config.mode}
                        onChange={(e) =>
                          onChangeConfig({ mode: Number(e.target.value) as 0 | 1 | 2 | 3 })
                        }
                        className="w-full h-8 px-2 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {ACTIVATION_MODES.map((m, i) => (
                          <option key={m} value={i}>{m}</option>
                        ))}
                      </select>
                    </div>

                    <label className="space-y-1 block">
                      <span className="flex justify-between text-xs text-[var(--text-muted)]">
                        <span>Mic %</span>
                        <span className="font-mono text-[var(--text-heading)] tabular-nums">{config.micGain}</span>
                      </span>
                      <input
                        type="range" min={0} max={200} value={config.micGain}
                        onChange={(e) => onChangeConfig({ micGain: Number(e.target.value) })}
                        className="w-full ds-slider"
                      />
                    </label>

                    <label className="space-y-1 block">
                      <span className="flex justify-between text-xs text-[var(--text-muted)]">
                        <span>Threshold dB</span>
                        <span className="font-mono text-[var(--text-heading)] tabular-nums">{config.thresholdDb}</span>
                      </span>
                      <input
                        type="range" min={-70} max={-10} value={config.thresholdDb}
                        onChange={(e) => onChangeConfig({ thresholdDb: Number(e.target.value) })}
                        className="w-full ds-slider"
                      />
                    </label>

                    <label className="space-y-1 block">
                      <span className="flex justify-between text-xs text-[var(--text-muted)]">
                        <span>Release ms</span>
                        <span className="font-mono text-[var(--text-heading)] tabular-nums">{config.holdMs}</span>
                      </span>
                      <input
                        type="range" min={50} max={1000} value={config.holdMs}
                        onChange={(e) => onChangeConfig({ holdMs: Number(e.target.value) })}
                        className="w-full ds-slider"
                      />
                    </label>

                    <label className="space-y-1 block">
                      <span className="flex justify-between text-xs text-[var(--text-muted)]">
                        <span>Stream %</span>
                        <span className="font-mono text-[var(--text-heading)] tabular-nums">{config.streamVolume}</span>
                      </span>
                      <input
                        type="range" min={0} max={300} value={config.streamVolume}
                        onChange={(e) => onChangeConfig({ streamVolume: Number(e.target.value) })}
                        className="w-full ds-slider"
                      />
                    </label>

                    <div className="space-y-1">
                      <label htmlFor="lounge-holdkey" className="text-xs text-[var(--text-muted)]">
                        Hold key
                      </label>
                      <select
                        id="lounge-holdkey"
                        value={config.holdKeyIndex}
                        onChange={(e) => onChangeConfig({ holdKeyIndex: Number(e.target.value) })}
                        className="w-full h-8 px-2 rounded-lg bg-[var(--bg-tile)] border border-[var(--border-line)] text-xs text-[var(--text-heading)]"
                      >
                        {HOLD_KEYS.map((k, i) => (
                          <option key={k.label} value={i}>{k.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Per-peer volume mixer + audio toggles */}
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={config.noiseReduction} onChange={(e) => onChangeConfig({ noiseReduction: e.target.checked })} className="accent-[var(--accent)]" />
                        <span>Noise</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={config.echoReduction} onChange={(e) => onChangeConfig({ echoReduction: e.target.checked })} className="accent-[var(--accent)]" />
                        <span>Echo</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={config.normalize} onChange={(e) => onChangeConfig({ normalize: e.target.checked })} className="accent-[var(--accent)]" />
                        <span>Level voices</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={config.deafen} onChange={(e) => onChangeConfig({ deafen: e.target.checked })} className="accent-[var(--accent)]" />
                        <span>Deafen</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      {peers.map((peer) => (
                        <div key={peer.id} className="inline-flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => onUpdatePeer(peer.id, { mutedLocal: !peer.mutedLocal })}
                            className={`font-medium cursor-pointer ${
                              peer.mutedLocal ? 'text-[var(--warn)] line-through' : 'text-[var(--text-heading)]'
                            }`}
                            title={`Mute ${peer.name} locally`}
                          >
                            {peer.name}
                          </button>
                          <input
                            type="range"
                            aria-label={`${peer.name} volume`}
                            min={0}
                            max={200}
                            value={peer.mutedLocal ? 0 : peer.volume}
                            onChange={(e) =>
                              onUpdatePeer(peer.id, {
                                volume: Number(e.target.value),
                                mutedLocal: false,
                              })
                            }
                            className="w-16 ds-slider"
                          />
                          <span className="font-mono text-[11px] text-[var(--text-muted)] w-8 text-right tabular-nums">
                            {peer.mutedLocal ? '0%' : `${peer.volume}%`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {deckTab === 'network' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <label className="inline-flex items-center gap-1.5 text-[var(--text-heading)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.adaptiveBitrate}
                          onChange={(e) => onChangeConfig({ adaptiveBitrate: e.target.checked })}
                          className="accent-[var(--accent)]"
                        />
                        <span>Two-way adaptive bitrate</span>
                      </label>
                      <span className="font-mono text-[var(--text-muted)] tabular-nums">
                        Target {fit.rateMbps} Mbps · Active {effectiveFit.rateMbps} Mbps ·{' '}
                        Mesh max {effectiveFit.meshUploadMbps} Mbps ({activePeersCount}×)
                        {networkCongested && (
                          <span className="text-[var(--warn)] ml-2">· throttling</span>
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !networkCongested;
                          setNetworkCongested(next);
                          if (config.adaptiveBitrate) {
                            setAbrState((prev) =>
                              stepAdaptiveBitrate({ ...prev, lastChangeMs: 0 }, Date.now(), next),
                            );
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          networkCongested
                            ? 'bg-[var(--warn-bg)] text-[var(--warn)] border border-[var(--warn-border)]'
                            : 'bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-[var(--text-heading)]'
                        }`}
                      >
                        {networkCongested ? 'Clear network spike' : 'Simulate packet loss'}
                      </button>
                      <button
                        type="button"
                        onClick={handleRequestKeyframe}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-tile)] hover:bg-[var(--bg-tile-hover)] text-xs font-medium text-[var(--text-heading)] cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Request keyframe</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[var(--text-muted)]">
                        Generated FFmpeg pipeline (<span className="font-mono">Encoder.Args</span>)
                      </span>
                      <button
                        type="button"
                        onClick={copyCommand}
                        className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedCmd ? 'Copied' : 'Copy command'}</span>
                      </button>
                    </div>
                    <pre className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-secondary)] overflow-x-auto whitespace-pre-wrap break-all">
                      {ffmpegCmd}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

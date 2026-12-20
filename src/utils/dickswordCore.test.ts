import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExternalGifSearchUrl,
  clampClipSeconds,
  clampTrimRange,
  computeEncoderFit,
  computeVoiceGateState,
  detectGifSource,
  estimateClipSizeMb,
  formatBytes,
  formatDuration,
  generateInviteKey,
  getInitials,
  isSafeHttpUrl,
  isValidInviteCode,
  linearResample,
  openAesGcmDemo,
  sanitizeFileName,
  sealAesGcmDemo,
  stepAdaptiveBitrate,
  trimRollingChunks,
  trimSdpCandidates,
} from './dickswordCore';

test('generateInviteKey produces valid 16-byte DS5 invite codes', () => {
  const key = generateInviteKey();
  assert.equal(isValidInviteCode(`DS5-${key}`), true);
  assert.equal(isValidInviteCode(key), true);
  assert.equal(isValidInviteCode('DS5-short'), false);
  assert.equal(isValidInviteCode('not valid!!!'), false);
});

test('sanitizeFileName removes illegal Windows characters and caps length', () => {
  assert.equal(sanitizeFileName('clip:final?.mp4'), 'clip_final_.mp4');
  assert.equal(sanitizeFileName('   '), 'Attachment');
  assert.equal(sanitizeFileName('a'.repeat(200)).length, 160);
});

test('computeEncoderFit enforces even dimensions, aspect ratio, and mesh bandwidth', () => {
  const auto = computeEncoderFit(2560, 1440, 0, 0, 3);
  assert.equal(auto.width, 1920);
  assert.equal(auto.height, 1080);
  assert.equal(auto.fps, 60);
  assert.equal(auto.rateMbps, 12);
  assert.equal(auto.meshUploadMbps, 36);

  const odd = computeEncoderFit(1365, 769, 3, 5, 2);
  assert.equal(odd.width % 2, 0);
  assert.equal(odd.height % 2, 0);
  assert.equal(odd.rateMbps, 5);
  assert.equal(odd.bufSizeK, 1000);
  assert.equal(odd.meshUploadMbps, 10);
});

test('computeVoiceGateState handles open mic, VAD hold, PTT, PTM, and mute', () => {
  const opened = computeVoiceGateState({
    rms: 0.05,
    thresholdDb: -42,
    holdMs: 250,
    nowMs: 1000,
    tailUntilMs: 0,
    mode: 1,
    muted: false,
    keyPressed: false,
  });
  assert.equal(opened.live, true);
  assert.equal(opened.tailUntilMs, 1250);

  const held = computeVoiceGateState({
    rms: 0.0,
    thresholdDb: -42,
    holdMs: 250,
    nowMs: 1150,
    tailUntilMs: opened.tailUntilMs,
    mode: 1,
    muted: false,
    keyPressed: false,
  });
  assert.equal(held.live, true);

  const expired = computeVoiceGateState({
    rms: 0.0,
    thresholdDb: -42,
    holdMs: 250,
    nowMs: 1300,
    tailUntilMs: opened.tailUntilMs,
    mode: 1,
    muted: false,
    keyPressed: false,
  });
  assert.equal(expired.live, false);

  assert.equal(
    computeVoiceGateState({ rms: 0, thresholdDb: -42, holdMs: 250, nowMs: 0, tailUntilMs: 0, mode: 2, muted: false, keyPressed: true }).live,
    true,
  );
  assert.equal(
    computeVoiceGateState({ rms: 0, thresholdDb: -42, holdMs: 250, nowMs: 0, tailUntilMs: 0, mode: 3, muted: false, keyPressed: true }).live,
    false,
  );
  assert.equal(
    computeVoiceGateState({ rms: 0.5, thresholdDb: -42, holdMs: 250, nowMs: 0, tailUntilMs: 0, mode: 0, muted: true, keyPressed: false }).live,
    false,
  );
});

test('linearResample smoothly interpolates between input samples', () => {
  const upsampled = linearResample([0, 1], 24000, 48000);
  assert.equal(upsampled.length, 4);
  assert.equal(upsampled[0], 0);
  assert.equal(upsampled[1], 0.5);
  assert.equal(upsampled[2], 1);
  assert.equal(upsampled[3], 1);
});

test('sealAesGcmDemo and openAesGcmDemo round-trip encrypted messages', async () => {
  const key = generateInviteKey();
  const sealed = await sealAesGcmDemo(key, { type: 'offer', id: 'abc', text: 'v=0' });
  const opened = await openAesGcmDemo<{ type: string; id: string; text: string }>(key, sealed);
  assert.deepEqual(opened, { type: 'offer', id: 'abc', text: 'v=0' });

  const wrongKey = generateInviteKey();
  await assert.rejects(() => openAesGcmDemo(wrongKey, sealed));
});

test('formatBytes formats B, KB, and MB cleanly', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
});

test('clip duration clamping, formatting, and size estimates respect 3-minute cap', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(42), '0:42');
  assert.equal(formatDuration(180), '3:00');
  assert.equal(clampClipSeconds(2), 5);
  assert.equal(clampClipSeconds(90), 90);
  assert.equal(clampClipSeconds(400), 180);
  assert.equal(estimateClipSizeMb(12, 180), 270);
  assert.equal(estimateClipSizeMb(8, 30), 30);
});

test('trimRollingChunks preserves init chunk, trims older than window, and caps bytes', () => {
  const chunks = [
    { id: 'init', timestampMs: 0, size: 100, isInit: true },
    { id: 'old', timestampMs: 1000, size: 200 },
    { id: 'mid', timestampMs: 150000, size: 200 },
    { id: 'new', timestampMs: 190000, size: 200 },
  ];
  const byTime = trimRollingChunks(chunks, 60000, 200000, 1000);
  assert.deepEqual(
    byTime.map((c) => c.id),
    ['init', 'mid', 'new'],
  );

  const byBytes = trimRollingChunks(chunks, 200000, 200000, 350);
  assert.deepEqual(
    byBytes.map((c) => c.id),
    ['init', 'new'],
  );
});

test('stepAdaptiveBitrate lowers on overload and recovers gently after cooldown', () => {
  const initial = { currentMbps: 12, targetMbps: 12, minMbps: 3, lastChangeMs: 0, direction: 'steady' as const };
  const dropped = stepAdaptiveBitrate(initial, 2000, true);
  assert.equal(dropped.currentMbps, 8);
  assert.equal(dropped.direction, 'down');

  const cooled = stepAdaptiveBitrate(dropped, 3500, false);
  assert.equal(cooled.currentMbps, 8);

  const recovered = stepAdaptiveBitrate(dropped, 7000, false);
  assert.equal(recovered.currentMbps, 9);
  assert.equal(recovered.direction, 'up');
});

test('trimSdpCandidates removes loopback, link-local, WSL virtual, and duplicate candidates', () => {
  const sdp = [
    'v=0',
    'a=candidate:1 1 udp 2122260223 127.0.0.1 54321 typ host',
    'a=candidate:2 1 udp 2122260223 169.254.12.4 54322 typ host',
    'a=candidate:3 1 udp 2122260223 172.24.160.1 54323 typ host',
    'a=candidate:4 1 udp 2122260223 192.168.1.40 54324 typ host',
    'a=candidate:5 1 udp 2122260223 192.168.1.40 54324 typ host',
    'a=candidate:6 1 udp 1686052607 203.0.113.10 54324 typ srflx raddr 192.168.1.40 rport 54324',
  ].join('\r\n');
  const res = trimSdpCandidates(sdp);
  assert.equal(res.removedCandidates, 4);
  assert.equal(res.trimmedBytes < res.originalBytes, true);
  assert.equal(res.fitsNtfyLimit, true);
});

test('clampTrimRange keeps valid min 1s selection inside clip duration', () => {
  assert.deepEqual(clampTrimRange(-5, 999, 12), { start: 0, end: 12 });
  assert.deepEqual(clampTrimRange(10, 10, 12), { start: 10, end: 11 });
  assert.deepEqual(clampTrimRange(15, 18, 12), { start: 11, end: 12 });
});

test('isSafeHttpUrl allows http/https and blocks unsafe schemes', () => {
  assert.equal(isSafeHttpUrl('https://media.tenor.com/abc/demo.gif'), true);
  assert.equal(isSafeHttpUrl('http://example.com/a.webp'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);
  assert.equal(isSafeHttpUrl('not a url'), false);
});

test('detectGifSource and buildExternalGifSearchUrl map providers cleanly', () => {
  assert.equal(detectGifSource('https://media.tenor.com/x.gif'), 'tenor');
  assert.equal(detectGifSource('https://media.giphy.com/media/abc/giphy.gif'), 'giphy');
  assert.equal(detectGifSource('https://static.klipy.com/ii/1.webp'), 'klipy');
  assert.equal(detectGifSource('https://cdn.example.com/fun.gif'), 'url');

  assert.equal(
    buildExternalGifSearchUrl('tenor', 'high five'),
    'https://tenor.com/search/high%20five-gifs',
  );
  assert.equal(
    buildExternalGifSearchUrl('giphy', 'gg'),
    'https://giphy.com/search/gg',
  );
  assert.equal(
    buildExternalGifSearchUrl('klipy', 'wow'),
    'https://klipy.com/search/wow',
  );
});

test('getInitials generates compact profile monograms', () => {
  assert.equal(getInitials('Player One'), 'PO');
  assert.equal(getInitials('Beta'), 'BE');
  assert.equal(getInitials('   '), 'DS');
});


import { memo } from 'react';
import { VolumeX } from 'lucide-react';
import type { PeerMember } from '../types/app';
import { Avatar } from './Avatar';

const STREAM_LABELS: Record<string, { game: string; meta: string; tint: string }> = {
  'peer-beta': {
    game: 'Retro Co-op · 1080p60',
    meta: 'h264_nvenc · 10 Mbps',
    tint: 'linear-gradient(135deg, #0d1729 0%, #090c12 65%)',
  },
  'peer-sage': {
    game: 'Clip Review · 1440p60',
    meta: 'h264_qsv · 12 Mbps',
    tint: 'linear-gradient(135deg, #211509 0%, #0b0a09 65%)',
  },
  'peer-kyle': {
    game: 'Match Lobby · 1080p60',
    meta: 'h264_amf · 8 Mbps',
    tint: 'linear-gradient(135deg, #230c14 0%, #0a090b 65%)',
  },
};

interface PeerStreamTileProps {
  peer: PeerMember;
  compact?: boolean;
  full?: boolean;
  onClick?: () => void;
}

export const PeerStreamTile = memo(function PeerStreamTile({
  peer,
  compact = false,
  full = false,
  onClick,
}: PeerStreamTileProps) {
  const meta = STREAM_LABELS[peer.id] ?? {
    game: 'Shared screen · 1080p60',
    meta: 'h264 · 8 Mbps',
    tint: 'linear-gradient(135deg, #0d1a16 0%, #090b0d 65%)',
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`View ${peer.name}'s stream full screen`}
      style={{ backgroundImage: meta.tint }}
      className={`ds-contain group relative w-full h-full rounded-lg overflow-hidden border transition-colors text-left cursor-pointer bg-[#090b0d] ${
        peer.talking ? 'border-[var(--accent)]' : 'border-white/10 hover:border-[var(--accent)]/80'
      }`}
    >
      <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center">
        <Avatar
          name={peer.name}
          color={peer.avatarColor}
          size={compact ? 'xs' : full ? 'lg' : 'md'}
        />
        {!compact && (
          <>
            <p className={`font-semibold text-white mt-2.5 ${full ? 'text-xl' : 'text-sm'}`}>
              {peer.name}’s screen
            </p>
            <p className={`font-mono text-white/70 mt-0.5 tabular-nums ${full ? 'text-xs' : 'text-[11px]'}`}>
              {meta.game}
            </p>
            {full && (
              <p className="font-mono text-[11px] text-white/50 mt-1 tabular-nums">
                {meta.meta} · Demo stream tile (real peers stream over ch 3)
              </p>
            )}
          </>
        )}
      </div>

      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent flex items-end justify-between gap-2 ${
          compact ? 'px-2 pb-1.5 pt-4 text-[10px]' : 'px-3 pb-2 pt-5 text-xs'
        }`}
      >
        <span className="font-medium text-white truncate">
          {peer.name}
          {!compact && peer.talking ? ' · Speaking' : ''}
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-white/80 tabular-nums shrink-0">
          {peer.mutedLocal && <VolumeX className="w-3 h-3 text-[#ffb8c2]" />}
          {!compact && <span>{full ? 'Click for grid' : 'Click to enlarge'}</span>}
        </span>
      </div>
    </button>
  );
});

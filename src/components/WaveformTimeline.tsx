import React, { useRef } from 'react';
import type { AudioTrackMeta } from '../types/studio';
import { formatTime } from '../lib/slideshowHelpers';

interface WaveformTimelineProps {
  audioMeta: AudioTrackMeta | null;
  currentTime: number;
  energy: number;
  beatFlash: number;
  isPlaying: boolean;
  onSeek: (timeSec: number) => void;
}

export const WaveformTimeline: React.FC<WaveformTimelineProps> = ({
  audioMeta,
  currentTime,
  energy,
  beatFlash,
  isPlaying,
  onSeek,
}) => {
  const barRef = useRef<HTMLDivElement>(null);

  const duration = audioMeta?.duration || 0;
  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  const seekFromClientX = (clientX: number) => {
    if (!barRef.current || duration <= 0) return;
    const rect = barRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    seekFromClientX(e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 1) {
      seekFromClientX(e.clientX);
    }
  };

  const bars = audioMeta?.waveform || [];

  return (
    <div className="w-full rounded-xl bg-[#111114] border border-[#27272A] px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-4 text-xs">
        <div className="min-w-0 flex items-center gap-2 text-[#A1A1AA]">
          <span className="truncate font-medium text-[#F4F4F5]">
            {audioMeta ? audioMeta.name : 'Walang audio na napili'}
          </span>
          {audioMeta && (
            <>
              {audioMeta.sourceType === 'video' && (
                <>
                  <span aria-hidden="true" className="text-[#52525B]">·</span>
                  <span className="text-[#F2B705] whitespace-nowrap shrink-0">
                    Video audio
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                {audioMeta.bpm} BPM
              </span>
              <span aria-hidden="true" className="text-[#52525B] hidden sm:inline">·</span>
              <span className="whitespace-nowrap shrink-0 hidden sm:inline">
                {audioMeta.beatTimes.length} beats
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 font-mono tabular-nums text-[#A1A1AA] shrink-0">
          <span className="text-[#F4F4F5]">{formatTime(currentTime)}</span>
          <span aria-hidden="true" className="text-[#52525B]">/</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      {/* Interactive waveform scrubber */}
      <div
        ref={barRef}
        role="slider"
        tabIndex={0}
        aria-label="Timeline ng audio"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeek(currentTime + 2);
          if (e.key === 'ArrowLeft') onSeek(currentTime - 2);
        }}
        className="relative h-12 w-full flex items-center cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] rounded-md"
      >
        {/* Subtle beat grid tick marks */}
        {audioMeta &&
          duration > 0 &&
          audioMeta.beatTimes.slice(0, 180).map((t, i) => {
            const left = (t / duration) * 100;
            return (
              <span
                key={i}
                aria-hidden="true"
                style={{ left: `${left}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/[0.04]"
              />
            );
          })}

        {/* Waveform bars */}
        <div className="relative flex h-full w-full items-center justify-between gap-[2px]">
          {bars.length > 0 ? (
            bars.map((amp, i) => {
              const barRatio = i / bars.length;
              const isPlayed = barRatio <= progress;
              const liveBoost =
                isPlaying && Math.abs(barRatio - progress) < 0.045
                  ? energy * 0.3 + beatFlash * 0.2
                  : 0;
              const heightPct = Math.min(100, Math.max(12, (amp + liveBoost) * 92));

              return (
                <div
                  key={i}
                  style={{ height: `${heightPct}%` }}
                  className={`flex-1 rounded-full transition-colors duration-75 ${
                    isPlayed ? 'bg-[#F2B705]' : 'bg-[#27272A]'
                  }`}
                />
              );
            })
          ) : (
            <div className="h-[2px] w-full bg-[#27272A] rounded-full" />
          )}
        </div>

        {/* Playhead line */}
        <div
          aria-hidden="true"
          style={{ left: `${progress * 100}%` }}
          className="pointer-events-none absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[#F4F4F5] shadow-[0_0_8px_rgba(244,244,245,0.6)]"
        />
      </div>
    </div>
  );
};

import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Square,
  Upload,
  X,
} from 'lucide-react';
import type {
  AnimationStyle,
  AspectRatioPreset,
  AudioTrackMeta,
  DescriptionStyle,
  ExportState,
  FitMode,
  FocusAnchorPreset,
  StudioSettings,
  SyncMode,
  TransitionStyle,
  VisualEffect,
  WatermarkPosition,
  WatermarkSize,
} from '../types/studio';
import { ASPECT_DIMENSIONS } from '../types/studio';
import { formatFileSize, formatTime } from '../lib/slideshowHelpers';

type PanelTab = 'audio' | 'effects' | 'overlay';

interface ControlPanelProps {
  audioMeta: AudioTrackMeta | null;
  audioLoading: boolean;
  audioError?: string;
  settings: StudioSettings;
  exportState: ExportState;
  hasSlides: boolean;
  onUploadAudio: (file: File) => void;
  onUseDemoAudio: () => void;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onUploadWatermarkImage: (file: File) => void;
  onClearWatermarkImage: () => void;
  onStartExport: () => void;
  onCancelExport: () => void;
}

const TRANSITION_OPTIONS: { value: TransitionStyle; label: string }[] = [
  { value: 'random', label: 'Random' },
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'slide', label: 'Slide' },
  { value: 'pushup', label: 'Push Up' },
  { value: 'dissolve', label: 'Dissolve' },
  { value: 'wipe', label: 'Wipe' },
  { value: 'iris', label: 'Iris' },
  { value: 'split', label: 'Split' },
  { value: 'blurfade', label: 'Blur Fade' },
  { value: 'rotatezoom', label: 'Rotate' },
  { value: 'flash', label: 'Flash' },
  { value: 'collage', label: 'Collage' },
  { value: 'polaroid', label: 'Polaroid' },
  { value: 'filmstrip', label: 'Filmstrip' },
  { value: 'mosaic', label: 'Mosaic' },
  { value: 'flip', label: '3D Flip' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'curtain', label: 'Curtain' },
  { value: 'blinds', label: 'Blinds' },
  { value: 'spin', label: 'Swirl' },
];

const ANIMATION_OPTIONS: { value: AnimationStyle; label: string }[] = [
  { value: 'random', label: 'Random' },
  { value: 'zoom', label: 'Slow Zoom' },
  { value: 'pan', label: 'Pan' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'tilt', label: 'Tilt Drift' },
  { value: 'still', label: 'Still' },
];

const EFFECT_OPTIONS: { value: VisualEffect; label: string }[] = [
  { value: 'none', label: 'Natural' },
  { value: 'warm', label: 'Warm Film' },
  { value: 'bw', label: 'Moody BW' },
  { value: 'cool', label: 'Cool Teal' },
  { value: 'vintage', label: 'Vintage' },
  { value: 'dreamy', label: 'Dreamy' },
  { value: 'vivid', label: 'Vivid' },
];

const SYNC_OPTIONS: { value: SyncMode; label: string }[] = [
  { value: 'beat', label: 'Beat Sync' },
  { value: 'smooth', label: 'Smooth' },
  { value: 'dynamic', label: 'Dynamic' },
];

const WM_POSITIONS: { value: WatermarkPosition; label: string }[] = [
  { value: 'top-left', label: 'Top L' },
  { value: 'center', label: 'Center' },
  { value: 'top-right', label: 'Top R' },
  { value: 'bottom-left', label: 'Bot L' },
  { value: 'bottom-right', label: 'Bot R' },
];

export const ControlPanel: React.FC<ControlPanelProps> = ({
  audioMeta,
  audioLoading,
  audioError,
  settings,
  exportState,
  hasSlides,
  onUploadAudio,
  onUseDemoAudio,
  onUpdateSettings,
  onUploadWatermarkImage,
  onClearWatermarkImage,
  onStartExport,
  onCancelExport,
}) => {
  const [activeTab, setActiveTab] = useState<PanelTab>('audio');
  const audioInputRef = useRef<HTMLInputElement>(null);
  const wmInputRef = useRef<HTMLInputElement>(null);

  const isRecording = exportState.status === 'recording';
  const isProcessing = exportState.status === 'processing';

  const updateDesc = (patch: Partial<StudioSettings['description']>) => {
    onUpdateSettings({
      description: { ...settings.description, ...patch },
    });
  };

  const updateWm = (patch: Partial<StudioSettings['watermark']>) => {
    onUpdateSettings({
      watermark: { ...settings.watermark, ...patch },
    });
  };

  return (
    <aside
      id="controls-panel"
      className="w-full lg:w-[350px] shrink-0 rounded-xl bg-[#111114] border border-[#27272A] flex flex-col overflow-hidden"
    >
      {/* Top 3-Tab Studio Switcher */}
      <div className="p-2.5 border-b border-[#27272A] bg-[#0D0D10]">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#09090B] p-1 border border-[#27272A]">
          {(
            [
              { id: 'audio', label: 'Audio' },
              { id: 'effects', label: 'Effects' },
              { id: 'overlay', label: 'Overlay' },
            ] as { id: PanelTab; label: string }[]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md py-1.5 px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] ${
                  active
                    ? 'bg-[#F2B705] text-[#09090B]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto filmstrip-scroll">
        {activeTab === 'audio' && (
          <>
            {/* Audio or Video Upload */}
            <section className="p-5 border-b border-[#27272A]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-sm font-semibold text-[#F4F4F5]">
                  Musika / Audio o Video
                </h2>
                {audioMeta && !audioMeta.isDemo && (
                  <button
                    type="button"
                    onClick={onUseDemoAudio}
                    className="text-xs text-[#A1A1AA] hover:text-[#F2B705] transition-colors whitespace-nowrap shrink-0"
                  >
                    Demo beat
                  </button>
                )}
              </div>

              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.aac,.mp4,.mov,.webm,.mkv,.m4v"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadAudio(file);
                    e.target.value = '';
                  }
                }}
              />

              <button
                type="button"
                disabled={audioLoading}
                onClick={() => audioInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#3F3F46] bg-[#18181B] px-4 py-2.5 text-sm font-medium text-[#F4F4F5] hover:border-[#F2B705] hover:text-[#F2B705] transition-colors disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
              >
                {audioLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Kinukuha ang audio at beat…</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>Upload Audio o Video</span>
                  </>
                )}
              </button>

              <p className="mt-2 text-[11px] text-[#71717A] leading-relaxed">
                MP3, WAV, M4A, o kahit video (MP4, MOV, WebM) — audio lang ang gagamitin.
              </p>

              {audioMeta && (
                <div className="mt-3 flex items-start gap-2.5 text-xs text-[#A1A1AA]">
                  {audioMeta.sourceType === 'video' ? (
                    <Film className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#F2B705]" />
                  ) : (
                    <Music className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#F2B705]" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#E4E4E7]">{audioMeta.name}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 font-mono tabular-nums text-[#71717A]">
                      {audioMeta.sourceType === 'video' && (
                        <>
                          <span className="font-sans text-[#D4D4D8]">Video audio</span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{audioMeta.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTime(audioMeta.duration)}</span>
                      {audioMeta.fileSizeBytes ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatFileSize(audioMeta.fileSizeBytes)}</span>
                        </>
                      ) : null}
                    </p>
                  </div>
                </div>
              )}

              {audioError && <p className="mt-2 text-xs text-[#FB7185]">{audioError}</p>}
            </section>

            {/* Sync Mode & Pacing */}
            <section className="p-5 border-b border-[#27272A]">
              <h2 className="font-display text-sm font-semibold text-[#F4F4F5] mb-3">
                Pacing at Sync
              </h2>

              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#09090B] p-1 border border-[#27272A]">
                {SYNC_OPTIONS.map((opt) => {
                  const active = settings.syncMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateSettings({ syncMode: opt.value })}
                      className={`rounded-md py-1.5 px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#F2B705] text-[#09090B]'
                          : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {settings.syncMode === 'beat' && (
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="text-[#A1A1AA]">Palit ng larawan bawat</span>
                    <span className="font-mono tabular-nums text-[#F4F4F5]">
                      {settings.beatsPerSlide} {settings.beatsPerSlide === 1 ? 'beat' : 'beats'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([1, 2, 4, 8] as const).map((b) => {
                      const active = settings.beatsPerSlide === b;
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() => onUpdateSettings({ beatsPerSlide: b })}
                          className={`rounded-md border py-1.5 text-xs font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'border-[#F2B705] bg-[#F2B705]/15 text-[#F2B705]'
                              : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5]'
                          }`}
                        >
                          {b === 1 ? '1 beat' : `${b} beats`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {settings.syncMode === 'smooth' && (
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <label htmlFor="seconds-slider" className="text-[#A1A1AA]">
                      Tagal ng bawat larawan
                    </label>
                    <span className="font-mono tabular-nums text-[#F4F4F5]">
                      {settings.secondsPerSlide.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    id="seconds-slider"
                    type="range"
                    min={1.8}
                    max={8}
                    step={0.2}
                    value={settings.secondsPerSlide}
                    onChange={(e) =>
                      onUpdateSettings({ secondsPerSlide: parseFloat(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </div>
              )}

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs mb-2">
                  <label htmlFor="pulse-slider" className="text-[#A1A1AA]">
                    Lakasan ng beat pulse
                  </label>
                  <span className="font-mono tabular-nums text-[#F4F4F5]">
                    {Math.round(settings.beatIntensity * 100)}%
                  </span>
                </div>
                <input
                  id="pulse-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.beatIntensity}
                  onChange={(e) =>
                    onUpdateSettings({ beatIntensity: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>
            </section>

            {/* Frame Aspect & Face-Safe Framing */}
            <section className="p-5">
              <h2 className="font-display text-sm font-semibold text-[#F4F4F5] mb-3">
                Sukat at Face-Safe Framing
              </h2>

              <div className="grid grid-cols-4 gap-1.5 mb-3">
                {(Object.keys(ASPECT_DIMENSIONS) as AspectRatioPreset[]).map((ratio) => {
                  const active = settings.aspectRatio === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => onUpdateSettings({ aspectRatio: ratio })}
                      className={`rounded-md border py-1.5 text-xs font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#F2B705] bg-[#F2B705]/15 text-[#F2B705]'
                          : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {ratio}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#09090B] p-1 border border-[#27272A]">
                {(
                  [
                    { value: 'smart', label: 'Smart Safe' },
                    { value: 'blur', label: 'Full Photo' },
                    { value: 'cover', label: 'Edge Fill' },
                  ] as { value: FitMode; label: string }[]
                ).map((fm) => {
                  const active = settings.fitMode === fm.value;
                  return (
                    <button
                      key={fm.value}
                      type="button"
                      onClick={() => onUpdateSettings({ fitMode: fm.value })}
                      className={`rounded-md py-1.5 px-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#27272A] text-[#F4F4F5]'
                          : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {fm.label}
                    </button>
                  );
                })}
              </div>

              {settings.fitMode !== 'blur' && (
                <div className="mt-3.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#A1A1AA]">Focus anchor</span>
                  <div className="flex items-center gap-1 rounded-md bg-[#09090B] p-0.5 border border-[#27272A]">
                    {(
                      [
                        { value: 'auto', label: 'Auto' },
                        { value: 'top', label: 'Top' },
                        { value: 'center', label: 'Center' },
                      ] as { value: FocusAnchorPreset; label: string }[]
                    ).map((anchor) => (
                      <button
                        key={anchor.value}
                        type="button"
                        onClick={() => onUpdateSettings({ focusAnchor: anchor.value })}
                        className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          settings.focusAnchor === anchor.value
                            ? 'bg-[#27272A] text-[#F4F4F5]'
                            : 'text-[#71717A] hover:text-[#D4D4D8]'
                        }`}
                      >
                        {anchor.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === 'effects' && (
          <>
            {/* Transitions (20 + Random) */}
            <section className="p-5 border-b border-[#27272A]">
              <h2 className="font-display text-sm font-semibold text-[#F4F4F5] mb-1">
                Transitions (20 + Random)
              </h2>
              <p className="text-[11px] text-[#71717A] leading-relaxed mb-3">
                Kasama ang Collage, Polaroid, Filmstrip, at Mosaic kung saan magsasama-sama ang mga larawan sa iisang page.
              </p>

              <div className="grid grid-cols-3 gap-1.5">
                {TRANSITION_OPTIONS.map((opt) => {
                  const active = settings.transition === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateSettings({ transition: opt.value })}
                      className={`rounded-md border py-1.5 px-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#F2B705] bg-[#F2B705]/15 text-[#F2B705]'
                          : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs mb-2">
                  <label htmlFor="fade-slider" className="text-[#A1A1AA]">
                    Smoothness ng palit
                  </label>
                  <span className="font-mono tabular-nums text-[#F4F4F5]">
                    {settings.transitionDuration.toFixed(2)}s
                  </span>
                </div>
                <input
                  id="fade-slider"
                  type="range"
                  min={0.25}
                  max={1.6}
                  step={0.05}
                  value={settings.transitionDuration}
                  onChange={(e) =>
                    onUpdateSettings({ transitionDuration: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>
            </section>

            {/* Animations / Motion Styles */}
            <section className="p-5 border-b border-[#27272A]">
              <h2 className="font-display text-sm font-semibold text-[#F4F4F5] mb-3">
                Animation / Galaw ng Larawan
              </h2>
              <div className="grid grid-cols-3 gap-1.5">
                {ANIMATION_OPTIONS.map((opt) => {
                  const active = settings.animationStyle === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          animationStyle: opt.value,
                          kenBurnsEnabled: opt.value !== 'still',
                        })
                      }
                      className={`rounded-md border py-1.5 px-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#F2B705] bg-[#F2B705]/15 text-[#F2B705]'
                          : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Visual Color Effects & Texture */}
            <section className="p-5">
              <h2 className="font-display text-sm font-semibold text-[#F4F4F5] mb-3">
                Color Effects at Filter
              </h2>
              <div className="grid grid-cols-3 gap-1.5">
                {EFFECT_OPTIONS.map((opt) => {
                  const active = settings.visualEffect === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateSettings({ visualEffect: opt.value })}
                      className={`rounded-md border py-1.5 px-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#F2B705] bg-[#F2B705]/15 text-[#F2B705]'
                          : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-col gap-2.5 text-xs">
                <label className="flex items-center justify-between cursor-pointer text-[#D4D4D8]">
                  <span>Light leaks (warm beat glow)</span>
                  <input
                    type="checkbox"
                    checked={settings.lightLeaks}
                    onChange={(e) => onUpdateSettings({ lightLeaks: e.target.checked })}
                    className="h-4 w-4 accent-[#F2B705] rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer text-[#D4D4D8]">
                  <span>Film grain texture</span>
                  <input
                    type="checkbox"
                    checked={settings.filmGrain}
                    onChange={(e) => onUpdateSettings({ filmGrain: e.target.checked })}
                    className="h-4 w-4 accent-[#F2B705] rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer text-[#D4D4D8]">
                  <span>Auto-shuffle pagkatapos ng loop</span>
                  <input
                    type="checkbox"
                    checked={settings.autoShuffleLoop}
                    onChange={(e) =>
                      onUpdateSettings({ autoShuffleLoop: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#F2B705] rounded cursor-pointer"
                  />
                </label>
              </div>
            </section>
          </>
        )}

        {activeTab === 'overlay' && (
          <>
            {/* Top-Center Description */}
            <section className="p-5 border-b border-[#27272A]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-sm font-semibold text-[#F4F4F5]">
                  Description (Center Top)
                </h2>
                <label className="flex items-center gap-1.5 text-xs text-[#A1A1AA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.description.enabled}
                    onChange={(e) => updateDesc({ enabled: e.target.checked })}
                    className="h-4 w-4 accent-[#F2B705] rounded cursor-pointer"
                  />
                  <span>Show</span>
                </label>
              </div>

              <div className="space-y-2.5">
                <input
                  type="text"
                  maxLength={80}
                  value={settings.description.title}
                  onChange={(e) =>
                    updateDesc({ title: e.target.value, enabled: true })
                  }
                  placeholder="Hal. Summer Memories 2026"
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#F2B705] focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={100}
                  value={settings.description.subtitle}
                  onChange={(e) =>
                    updateDesc({ subtitle: e.target.value, enabled: true })
                  }
                  placeholder="Subtitle (optional, hal. Palawan · Dec)"
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#F2B705] focus:outline-none"
                />
              </div>

              <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-[#09090B] p-1 border border-[#27272A]">
                {(
                  [
                    { value: 'clean', label: 'Clean' },
                    { value: 'softbox', label: 'Soft Box' },
                    { value: 'minimal', label: 'Minimal' },
                  ] as { value: DescriptionStyle; label: string }[]
                ).map((st) => (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => updateDesc({ style: st.value })}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      settings.description.style === st.value
                        ? 'bg-[#27272A] text-[#F4F4F5]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Watermark Section */}
            <section className="p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-sm font-semibold text-[#F4F4F5]">
                  Watermark
                </h2>
                <label className="flex items-center gap-1.5 text-xs text-[#A1A1AA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.watermark.enabled}
                    onChange={(e) => updateWm({ enabled: e.target.checked })}
                    className="h-4 w-4 accent-[#F2B705] rounded cursor-pointer"
                  />
                  <span>Show</span>
                </label>
              </div>

              <input
                type="text"
                maxLength={40}
                value={settings.watermark.text}
                onChange={(e) =>
                  updateWm({ text: e.target.value, enabled: true })
                }
                placeholder="Hal. @mychannel o pangalan mo"
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#F2B705] focus:outline-none"
              />

              <input
                ref={wmInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadWatermarkImage(file);
                    e.target.value = '';
                  }
                }}
              />

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => wmInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs font-medium text-[#E4E4E7] hover:border-[#F2B705] hover:text-[#F2B705] transition-colors whitespace-nowrap"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>
                    {settings.watermark.imageSrc ? 'Palitan ang Logo' : 'Upload Logo (PNG)'}
                  </span>
                </button>
                {settings.watermark.imageSrc && (
                  <button
                    type="button"
                    onClick={onClearWatermarkImage}
                    aria-label="Tanggalin ang watermark logo"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#27272A] text-[#A1A1AA] hover:text-[#FB7185] hover:border-[#FB7185]/40 transition-colors shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Position */}
              <div className="mt-4">
                <p className="text-xs text-[#A1A1AA] mb-2">Pwesto</p>
                <div className="grid grid-cols-5 gap-1">
                  {WM_POSITIONS.map((p) => {
                    const active = settings.watermark.position === p.value;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => updateWm({ position: p.value })}
                        className={`rounded-md border py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'border-[#F2B705] bg-[#F2B705]/15 text-[#F2B705]'
                            : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Opacity & Size */}
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="wm-opacity" className="text-[#A1A1AA]">
                    Opacity
                  </label>
                  <span className="font-mono tabular-nums text-[#F4F4F5]">
                    {Math.round(settings.watermark.opacity * 100)}%
                  </span>
                </div>
                <input
                  id="wm-opacity"
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={settings.watermark.opacity}
                  onChange={(e) => updateWm({ opacity: parseFloat(e.target.value) })}
                  className="studio-slider"
                />
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#A1A1AA]">Laki</span>
                <div className="flex items-center gap-1 rounded-md bg-[#09090B] p-0.5 border border-[#27272A]">
                  {(
                    [
                      { value: 'sm', label: 'Small' },
                      { value: 'md', label: 'Med' },
                      { value: 'lg', label: 'Large' },
                    ] as { value: WatermarkSize; label: string }[]
                  ).map((sz) => (
                    <button
                      key={sz.value}
                      type="button"
                      onClick={() => updateWm({ size: sz.value })}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        settings.watermark.size === sz.value
                          ? 'bg-[#27272A] text-[#F4F4F5]'
                          : 'text-[#71717A] hover:text-[#D4D4D8]'
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
      </div>

      {/* Pinned Export Footer */}
      <section id="export-section" className="p-4 border-t border-[#27272A] bg-[#0D0D10]">
        {isRecording ? (
          <div className="space-y-2.5">
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#27272A]">
              <div
                style={{ width: `${Math.round(exportState.progress * 100)}%` }}
                className="h-full bg-[#F2B705] transition-all duration-150"
              />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono tabular-nums text-[#D4D4D8]">
                {Math.round(exportState.progress * 100)}% tapos
              </span>
              <button
                type="button"
                onClick={onCancelExport}
                className="inline-flex items-center gap-1.5 text-[#FB7185] hover:text-[#FDA4AF] font-medium whitespace-nowrap"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Ihinto at I-save</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={!hasSlides || !audioMeta || isProcessing}
            onClick={onStartExport}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#F2B705] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#F5C52E] transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {isProcessing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Inihahanda ang video…</span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                <span>Export Video (WebM)</span>
              </>
            )}
          </button>
        )}

        {exportState.status === 'done' && exportState.downloadUrl && (
          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-[#E4E4E7]">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Check className="h-3.5 w-3.5 text-[#F2B705] shrink-0" />
              <span className="truncate">Handa na ang video mo</span>
            </span>
            <a
              href={exportState.downloadUrl}
              download={exportState.fileName || 'myslideshow-player.webm'}
              className="font-medium text-[#F2B705] hover:underline whitespace-nowrap shrink-0"
            >
              I-download uli
            </a>
          </div>
        )}

        {exportState.status === 'error' && exportState.errorMessage && (
          <p className="mt-2 text-xs text-[#FB7185]">{exportState.errorMessage}</p>
        )}
      </section>
    </aside>
  );
};

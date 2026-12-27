import React, { useRef } from 'react';
import {
  Check,
  Download,
  Film,
  Loader2,
  Music,
  Square,
  Upload,
} from 'lucide-react';
import type {
  AspectRatioPreset,
  AudioTrackMeta,
  ExportState,
  FitMode,
  FocusAnchorPreset,
  StudioSettings,
  SyncMode,
  TransitionStyle,
} from '../types/studio';
import { ASPECT_DIMENSIONS } from '../types/studio';
import { formatFileSize, formatTime } from '../lib/slideshowHelpers';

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
  onStartExport: () => void;
  onCancelExport: () => void;
}

const TRANSITION_OPTIONS: { value: TransitionStyle; label: string }[] = [
  { value: 'random', label: 'Random' },
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'slide', label: 'Slide' },
  { value: 'dissolve', label: 'Dissolve' },
  { value: 'wipe', label: 'Wipe' },
];

const SYNC_OPTIONS: { value: SyncMode; label: string }[] = [
  { value: 'beat', label: 'Beat Sync' },
  { value: 'smooth', label: 'Smooth' },
  { value: 'dynamic', label: 'Dynamic' },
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
  onStartExport,
  onCancelExport,
}) => {
  const audioInputRef = useRef<HTMLInputElement>(null);

  const isRecording = exportState.status === 'recording';
  const isProcessing = exportState.status === 'processing';

  return (
    <aside
      id="controls-panel"
      className="w-full lg:w-[340px] shrink-0 rounded-xl bg-[#111114] border border-[#27272A] flex flex-col"
    >
      {/* 1. Audio or Video Sound Input Section */}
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
          Pwede ang MP3, WAV, M4A, o kahit video file (MP4, MOV, WebM) — audio lang ang gagamitin.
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

        {audioError && (
          <p className="mt-2 text-xs text-[#FB7185]">{audioError}</p>
        )}
      </section>

      {/* 2. Sync Mode & Timing */}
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
                className={`rounded-md py-1.5 px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] ${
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

        <p className="mt-2.5 text-xs text-[#71717A] leading-relaxed">
          {settings.syncMode === 'beat' &&
            'Kusang nagpapalit ng larawan tuwing eksaktong bilang ng beat sa kanta.'}
          {settings.syncMode === 'smooth' &&
            'Kalmadong fixed interval na may banayad na galaw sa tugtog.'}
          {settings.syncMode === 'dynamic' &&
            'Mas mabilis ang palit kapag malakas ang chorus, mas kalmado kapag tahimik.'}
        </p>

        {settings.syncMode === 'beat' && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-[#A1A1AA]">Palit ng larawan bawat</span>
              <span className="font-mono tabular-nums text-[#F4F4F5]">
                {settings.beatsPerSlide} beats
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

        {/* Beat pulse intensity */}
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

      {/* 3. Transitions & Motion */}
      <section className="p-5 border-b border-[#27272A]">
        <h2 className="font-display text-sm font-semibold text-[#F4F4F5] mb-3">
          Transition at Galaw
        </h2>

        <div className="grid grid-cols-3 gap-1.5">
          {TRANSITION_OPTIONS.map((opt) => {
            const active = settings.transition === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateSettings({ transition: opt.value })}
                className={`rounded-md border py-1.5 px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
            min={0.35}
            max={1.6}
            step={0.05}
            value={settings.transitionDuration}
            onChange={(e) =>
              onUpdateSettings({ transitionDuration: parseFloat(e.target.value) })
            }
            className="studio-slider"
          />
        </div>

        <div className="mt-4 flex flex-col gap-2.5 text-xs">
          <label className="flex items-center justify-between cursor-pointer text-[#D4D4D8]">
            <span>Smooth zoom &amp; pan (Ken Burns)</span>
            <input
              type="checkbox"
              checked={settings.kenBurnsEnabled}
              onChange={(e) =>
                onUpdateSettings({ kenBurnsEnabled: e.target.checked })
              }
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

      {/* 4. Frame Aspect & Smart Face-Safe Fit */}
      <section className="p-5 border-b border-[#27272A]">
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
                    ? 'bg-[#F2B705] text-[#09090B]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                {fm.label}
              </button>
            );
          })}
        </div>

        <p className="mt-2.5 text-xs text-[#71717A] leading-relaxed">
          {settings.fitMode === 'smart' &&
            'Kusang pinoprotektahan ang mga mukha. Kapag alanganin ang orientation, ipinapakita ang buong larawan sa malinis na blurred frame.'}
          {settings.fitMode === 'blur' &&
            'Palaging buong larawan — 100% walang napuputol na mukha o gilid.'}
          {settings.fitMode === 'cover' &&
            'Punong frame pero naka-align pa rin sa mukha at may headroom guard.'}
        </p>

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

      {/* 5. Export Section */}
      <section id="export-section" className="p-5 mt-auto">
        <h2 className="font-display text-sm font-semibold text-[#F4F4F5] mb-1">
          I-export bilang Video
        </h2>
        <p className="text-xs text-[#71717A] mb-3.5 leading-relaxed">
          I-record ang buong slideshow kasama ang audio sa WebM file.
        </p>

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
          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-[#E4E4E7]">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Check className="h-3.5 w-3.5 text-[#F2B705] shrink-0" />
              <span className="truncate">Handa na ang video mo</span>
            </span>
            <a
              href={exportState.downloadUrl}
              download={exportState.fileName || 'kumpas-slideshow.webm'}
              className="font-medium text-[#F2B705] hover:underline whitespace-nowrap shrink-0"
            >
              I-download uli
            </a>
          </div>
        )}

        {exportState.status === 'error' && exportState.errorMessage && (
          <p className="mt-2.5 text-xs text-[#FB7185]">{exportState.errorMessage}</p>
        )}
      </section>
    </aside>
  );
};

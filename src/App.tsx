import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StudioAudioEngine } from './lib/audioEngine';
import {
  SAMPLE_SLIDES,
  pickSupportedMimeType,
  shuffleSlides,
} from './lib/slideshowHelpers';
import {
  SlideshowStage,
  type SlideshowStageHandle,
} from './components/SlideshowStage';
import { WaveformTimeline } from './components/WaveformTimeline';
import { ControlPanel } from './components/ControlPanel';
import { PhotoQueue } from './components/PhotoQueue';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import type {
  AudioTrackMeta,
  ExportState,
  FocusPoint,
  SlideItem,
  StudioSettings,
} from './types/studio';

const DEFAULT_SETTINGS: StudioSettings = {
  syncMode: 'beat',
  beatsPerSlide: 2,
  secondsPerSlide: 3.4,
  transition: 'random',
  transitionDuration: 0.65,
  animationStyle: 'random',
  visualEffect: 'none',
  filmGrain: false,
  lightLeaks: false,
  beatIntensity: 0.6,
  aspectRatio: '16:9',
  fitMode: 'smart',
  focusAnchor: 'auto',
  autoShuffleLoop: true,
  kenBurnsEnabled: true,
  description: {
    enabled: false,
    title: '',
    subtitle: '',
    style: 'clean',
  },
  watermark: {
    enabled: true,
    text: 'myslideshow player',
    imageSrc: null,
    position: 'bottom-right',
    opacity: 0.65,
    size: 'md',
  },
};

export default function App() {
  const audioEngine = useMemo(() => new StudioAudioEngine(), []);
  const stageRef = useRef<SlideshowStageHandle>(null);
  const addPhotosInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const exportTimerRef = useRef<number | null>(null);
  const exportUrlRef = useRef<string | null>(null);

  const [slides, setSlides] = useState<SlideItem[]>(() => shuffleSlides(SAMPLE_SLIDES));
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);

  const [audioMeta, setAudioMeta] = useState<AudioTrackMeta | null>(null);
  const [audioLoading, setAudioLoading] = useState(true);
  const [audioError, setAudioError] = useState<string | undefined>();

  const [playbackTime, setPlaybackTime] = useState(0);
  const [liveEnergy, setLiveEnergy] = useState(0);
  const [beatFlash, setBeatFlash] = useState(0);

  const [notice, setNotice] = useState<string | null>(null);
  const [exportState, setExportState] = useState<ExportState>({
    status: 'idle',
    progress: 0,
  });

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  // Auto-hide subtle status toast
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Load built-in chill demo beat on mount so user can press Play instantly
  useEffect(() => {
    let active = true;
    audioEngine
      .loadDemoTrack()
      .then((meta) => {
        if (!active) return;
        setAudioMeta(meta);
        setAudioLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setAudioError('Hindi na-load ang demo beat. Mag-upload ng sariling audio file.');
        setAudioLoading(false);
      });

    return () => {
      active = false;
      if (exportTimerRef.current) window.clearInterval(exportTimerRef.current);
      if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
      audioEngine.dispose();
    };
  }, [audioEngine]);

  const handleUpdateSettings = useCallback((patch: Partial<StudioSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleTogglePlay = useCallback(async () => {
    if (slides.length === 0) {
      showNotice('Magdagdag muna ng larawan para mag-play.');
      return;
    }
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
      return;
    }

    // Unlock Web Audio synchronously inside user gesture (required on iOS Safari / Chrome)
    audioEngine.unlock();
    try {
      await audioEngine.play();
      stageRef.current?.resetPlaybackClock();
      setIsPlaying(true);

      if (audioEngine.getAudioState() !== 'running' && !audioEngine.isUsingElementFallback()) {
        showNotice('Na-block ng browser ang audio — pindutin ulit ang Play o i-unmute ang device.');
      }
    } catch {
      setIsPlaying(false);
      setAudioError('Hindi ma-play ang audio. Pindutin ulit ang Play o mag-upload ng ibang file.');
    }
  }, [audioEngine, isPlaying, showNotice, slides.length]);

  const handlePrev = useCallback(() => {
    if (slides.length === 0) return;
    setCurrentIndex((prev) => (prev - 1 + slides.length) % slides.length);
  }, [slides.length]);

  const handleNext = useCallback(() => {
    if (slides.length === 0) return;
    setCurrentIndex((prev) => (prev + 1) % slides.length);
  }, [slides.length]);

  const handleShuffle = useCallback(() => {
    if (slides.length <= 1) return;
    setSlides((prev) => shuffleSlides(prev));
    setCurrentIndex(0);
    stageRef.current?.resetPlaybackClock();
    showNotice('Na-shuffle na ang ayos ng mga larawan.');
  }, [showNotice, slides.length]);

  const handleIndexChange = useCallback(
    (nextIndex: number, loopedAround: boolean) => {
      if (loopedAround && settings.autoShuffleLoop && slides.length > 2) {
        setSlides((prev) => shuffleSlides(prev));
        setCurrentIndex(0);
      } else {
        setCurrentIndex(nextIndex);
      }
    },
    [settings.autoShuffleLoop, slides.length]
  );

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      audioEngine.setMuted(next);
      return next;
    });
  }, [audioEngine]);

  const handleVolumeChange = useCallback(
    (val: number) => {
      setVolume(val);
      audioEngine.setVolume(val);
      if (val > 0 && isMuted) {
        setIsMuted(false);
        audioEngine.setMuted(false);
      }
    },
    [audioEngine, isMuted]
  );

  const handleSeek = useCallback(
    (timeSec: number) => {
      audioEngine.seek(timeSec);
      setPlaybackTime(timeSec);
      stageRef.current?.resetPlaybackClock();
    },
    [audioEngine]
  );

  const handleUploadAudio = useCallback(
    async (file: File) => {
      setAudioLoading(true);
      setAudioError(undefined);
      setIsPlaying(false);
      setIsMuted(false);
      audioEngine.setMuted(false);
      try {
        const meta = await audioEngine.loadMediaFile(file);
        setAudioMeta(meta);
        setPlaybackTime(0);
        stageRef.current?.resetPlaybackClock();
        if (meta.sourceType === 'video') {
          showNotice(`Handa na ang audio sa "${meta.name}" — pindutin ang Play.`);
        } else {
          showNotice(`Na-detect ang ${meta.bpm} BPM — pindutin ang Play.`);
        }
      } catch {
        setAudioError(
          'Hindi mabasa ang file. Subukan ang MP3, WAV, M4A, MP4, MOV, o WebM na may audio.'
        );
      } finally {
        setAudioLoading(false);
      }
    },
    [audioEngine, showNotice]
  );

  const handleUseDemoAudio = useCallback(async () => {
    setAudioLoading(true);
    setAudioError(undefined);
    setIsPlaying(false);
    setIsMuted(false);
    audioEngine.setMuted(false);
    try {
      const meta = await audioEngine.loadDemoTrack();
      setAudioMeta(meta);
      setPlaybackTime(0);
      stageRef.current?.resetPlaybackClock();
      showNotice('Bumalik sa Sunset Groove demo beat — pindutin ang Play.');
    } catch {
      setAudioError('Hindi ma-load ang demo beat.');
    } finally {
      setAudioLoading(false);
    }
  }, [audioEngine, showNotice]);

  const handleAddFiles = useCallback(
    (fileList: FileList) => {
      const files = Array.from(fileList);
      const imageFiles = files.filter((f) => f.type.startsWith('image/'));
      const soundFile = files.find(
        (f) =>
          f.type.startsWith('audio/') ||
          f.type.startsWith('video/') ||
          /\.(mp3|wav|m4a|ogg|aac|mp4|mov|webm|mkv|m4v)$/i.test(f.name)
      );

      if (imageFiles.length > 0) {
        const newSlides: SlideItem[] = imageFiles.map((file, idx) => ({
          id: `user-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          src: URL.createObjectURL(file),
          name: file.name.replace(/\.[^/.]+$/, ''),
          isSample: false,
        }));

        setSlides((prev) => {
          // If the user was only viewing the built-in samples, offer seamless replacement
          // when dropping multiple personal photos so their reel feels immediately theirs.
          const onlySamples = prev.length > 0 && prev.every((s) => s.isSample);
          const merged = onlySamples
            ? shuffleSlides(newSlides)
            : [...prev, ...shuffleSlides(newSlides)];
          return merged;
        });
        setCurrentIndex(0);
        stageRef.current?.resetPlaybackClock();
        showNotice(
          imageFiles.length === 1
            ? 'Naidagdag ang 1 larawan sa slideshow.'
            : `Naidagdag ang ${imageFiles.length} larawan at naka-random na ang ayos.`
        );
      }

      if (soundFile) {
        void handleUploadAudio(soundFile);
      }
    },
    [handleUploadAudio, showNotice]
  );

  const handleRemoveSlide = useCallback((id: string) => {
    setSlides((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target && !target.isSample && target.src.startsWith('blob:')) {
        URL.revokeObjectURL(target.src);
      }
      const next = prev.filter((s) => s.id !== id);
      setCurrentIndex((cur) => (next.length === 0 ? 0 : Math.min(cur, next.length - 1)));
      return next;
    });
  }, []);

  const handleClearAll = useCallback(() => {
    setIsPlaying(false);
    audioEngine.pause();
    setSlides((prev) => {
      prev.forEach((s) => {
        if (!s.isSample && s.src.startsWith('blob:')) {
          URL.revokeObjectURL(s.src);
        }
      });
      return [];
    });
    setCurrentIndex(0);
    showNotice('Na-clear na ang lahat ng larawan.');
  }, [audioEngine, showNotice]);

  const handleRestoreSamples = useCallback(() => {
    setSlides(shuffleSlides(SAMPLE_SLIDES));
    setCurrentIndex(0);
    showNotice('Naibalik ang 5 sample photographs.');
  }, [showNotice]);

  const handleFocusDetected = useCallback((slideId: string, focus: FocusPoint) => {
    setSlides((prev) =>
      prev.map((s) => (s.id === slideId ? { ...s, focus } : s))
    );
  }, []);

  const handleUploadWatermarkImage = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) return;
      const url = URL.createObjectURL(file);
      setSettings((prev) => {
        if (prev.watermark.imageSrc && prev.watermark.imageSrc.startsWith('blob:')) {
          URL.revokeObjectURL(prev.watermark.imageSrc);
        }
        return {
          ...prev,
          watermark: {
            ...prev.watermark,
            enabled: true,
            imageSrc: url,
          },
        };
      });
      showNotice('Naidagdag na ang watermark logo.');
    },
    [showNotice]
  );

  const handleClearWatermarkImage = useCallback(() => {
    setSettings((prev) => {
      if (prev.watermark.imageSrc && prev.watermark.imageSrc.startsWith('blob:')) {
        URL.revokeObjectURL(prev.watermark.imageSrc);
      }
      return {
        ...prev,
        watermark: {
          ...prev.watermark,
          imageSrc: null,
        },
      };
    });
  }, []);

  const finishExportRecording = useCallback(() => {
    if (exportTimerRef.current) {
      window.clearInterval(exportTimerRef.current);
      exportTimerRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      setExportState((prev) => ({ ...prev, status: 'processing' }));
      rec.stop();
    }
  }, []);

  const handleStartExport = useCallback(async () => {
    const canvas = stageRef.current?.getCanvas();
    if (!canvas || !audioMeta || slides.length === 0) return;

    const mimeType = pickSupportedMimeType();
    if (!mimeType || typeof canvas.captureStream !== 'function') {
      setExportState({
        status: 'error',
        progress: 0,
        errorMessage: 'Hindi suportado ng browser na ito ang direct video export.',
      });
      return;
    }

    try {
      audioEngine.unlock();
      // Restart track from 0:00 so video and audio stay perfectly aligned
      audioEngine.seek(0);
      setPlaybackTime(0);
      await audioEngine.play();
      stageRef.current?.resetPlaybackClock();
      setIsPlaying(true);

      const canvasStream = canvas.captureStream(30);
      const audioTrack = audioEngine.getAudioStreamTrack();
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      if (audioTrack) tracks.push(audioTrack);
      const combined = new MediaStream(tracks);

      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(combined, {
        mimeType,
        videoBitsPerSecond: 4_500_000,
      });

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
        const url = URL.createObjectURL(blob);
        exportUrlRef.current = url;

        const fileName = `myslideshow-player-${Date.now()}.webm`;
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();

        setExportState({
          status: 'done',
          progress: 1,
          downloadUrl: url,
          fileName,
        });
        showNotice('Tapos na at na-download ang video mo.');
        audioEngine.setLoop(true);
      };

      recorderRef.current = recorder;
      audioEngine.setLoop(false);
      recorder.start(250);

      // Cap auto-stop duration nicely to track length (up to 60s for quick browser export)
      const targetDur = Math.min(60, Math.max(8, audioMeta.duration));
      const startWall = performance.now();

      setExportState({ status: 'recording', progress: 0 });

      exportTimerRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - startWall) / 1000;
        const pct = Math.min(1, elapsed / targetDur);
        setExportState((prev) =>
          prev.status === 'recording' ? { ...prev, progress: pct } : prev
        );
        if (elapsed >= targetDur) {
          finishExportRecording();
        }
      }, 120);
    } catch {
      setExportState({
        status: 'error',
        progress: 0,
        errorMessage: 'May error sa pag-record ng video. Subukan ulit.',
      });
      audioEngine.setLoop(true);
    }
  }, [audioEngine, audioMeta, finishExportRecording, showNotice, slides.length]);

  // Global keyboard shortcuts (Space, Arrows, R for Shuffle)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        void handleTogglePlay();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      } else if (e.key.toLowerCase() === 'r') {
        handleShuffle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext, handlePrev, handleShuffle, handleTogglePlay]);

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F4F5] flex flex-col">
      {/* Hidden multi-photo input wired to header primary CTA */}
      <input
        ref={addPhotosInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleAddFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-[#27272A] bg-[#09090B]/95 backdrop-blur-md px-5 sm:px-8 h-16">
        <a
          href="#stage"
          onClick={(e) => {
            e.preventDefault();
            scrollToSection('stage');
          }}
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] rounded-lg"
        >
          <img
            src="./icon.svg"
            alt="myslideshow player icon"
            className="h-8 w-8 rounded-lg shrink-0"
          />
          <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#F4F4F5] whitespace-nowrap shrink-0">
            myslideshow player
          </span>
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A1A1AA]">
          <button
            type="button"
            onClick={() => scrollToSection('stage')}
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0"
          >
            Stage
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('controls-panel')}
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0"
          >
            Controls
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('photo-queue')}
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0"
          >
            Photos
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('export-section')}
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0"
          >
            Export
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => addPhotosInputRef.current?.click()}
            className="rounded-lg bg-[#F2B705] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#F5C52E] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Add Photos
          </button>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main id="stage" className="flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-8 py-6 space-y-5">
        {/* Compact intro row */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F4F5] text-balance">
              Automatic slideshow na sumasabay sa musika
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Maglagay ng mga larawan at kahit audio o video bilang musika — naka-shuffle, face-safe, at sabay sa beat.
            </p>
          </div>
          {notice && (
            <p
              role="status"
              className="text-xs font-medium text-[#F2B705] whitespace-nowrap shrink-0"
            >
              {notice}
            </p>
          )}
        </div>

        {/* Dominant Stage + Right Inspector Panel */}
        <div className="flex flex-col lg:flex-row items-stretch gap-5">
          <div className="flex-1 min-w-0 flex flex-col gap-4">
            <SlideshowStage
              ref={stageRef}
              slides={slides}
              currentIndex={currentIndex}
              isPlaying={isPlaying}
              isMuted={isMuted}
              volume={volume}
              isRecording={exportState.status === 'recording'}
              audioEngine={audioEngine}
              audioMeta={audioMeta}
              settings={settings}
              onIndexChange={handleIndexChange}
              onTogglePlay={() => void handleTogglePlay()}
              onPrev={handlePrev}
              onNext={handleNext}
              onShuffle={handleShuffle}
              onToggleMute={handleToggleMute}
              onVolumeChange={handleVolumeChange}
              onBeatProgress={(time, energy, flash) => {
                setPlaybackTime(time);
                setLiveEnergy(energy);
                setBeatFlash(flash);
              }}
              onFocusDetected={handleFocusDetected}
              onDropFiles={handleAddFiles}
            />

            <WaveformTimeline
              audioMeta={audioMeta}
              currentTime={playbackTime}
              energy={liveEnergy}
              beatFlash={beatFlash}
              isPlaying={isPlaying}
              onSeek={handleSeek}
            />
          </div>

          <ControlPanel
            audioMeta={audioMeta}
            audioLoading={audioLoading}
            audioError={audioError}
            settings={settings}
            exportState={exportState}
            hasSlides={slides.length > 0}
            onUploadAudio={(f) => void handleUploadAudio(f)}
            onUseDemoAudio={() => void handleUseDemoAudio()}
            onUpdateSettings={handleUpdateSettings}
            onUploadWatermarkImage={handleUploadWatermarkImage}
            onClearWatermarkImage={handleClearWatermarkImage}
            onStartExport={() => void handleStartExport()}
            onCancelExport={finishExportRecording}
          />
        </div>

        {/* Photo Filmstrip Queue */}
        <PhotoQueue
          slides={slides}
          currentIndex={currentIndex}
          autoShuffleLoop={settings.autoShuffleLoop}
          onSelectSlide={(idx) => {
            setCurrentIndex(idx);
            stageRef.current?.resetPlaybackClock();
          }}
          onRemoveSlide={handleRemoveSlide}
          onShuffle={handleShuffle}
          onClearAll={handleClearAll}
          onRestoreSamples={handleRestoreSamples}
          onAddFiles={handleAddFiles}
        />
      </main>

      {/* Quiet studio footer */}
      <footer className="border-t border-[#27272A] px-5 sm:px-8 py-4 text-xs text-[#71717A] flex flex-wrap items-center justify-between gap-3">
        <span>myslideshow player · Local browser processing — hindi ina-upload sa server ang mga larawan, audio, at video mo.</span>
        <span className="font-mono text-[#52525B]">Space: Play/Pause · ←/→: Skip · R: Shuffle</span>
      </footer>

      <OfflineIndicator />
    </div>
  );
}

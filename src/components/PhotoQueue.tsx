import React, { useRef, useState } from 'react';
import { ImagePlus, Shuffle, Trash2, X } from 'lucide-react';
import type { SlideItem } from '../types/studio';

interface PhotoQueueProps {
  slides: SlideItem[];
  currentIndex: number;
  autoShuffleLoop: boolean;
  onSelectSlide: (index: number) => void;
  onRemoveSlide: (id: string) => void;
  onShuffle: () => void;
  onClearAll: () => void;
  onRestoreSamples: () => void;
  onAddFiles: (files: FileList) => void;
}

export const PhotoQueue: React.FC<PhotoQueueProps> = ({
  slides,
  currentIndex,
  autoShuffleLoop,
  onSelectSlide,
  onRemoveSlide,
  onShuffle,
  onClearAll,
  onRestoreSamples,
  onAddFiles,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <section
      id="photo-queue"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onAddFiles(e.dataTransfer.files);
        }
      }}
      className={`rounded-xl bg-[#111114] border transition-colors p-5 ${
        dragging ? 'border-[#F2B705]' : 'border-[#27272A]'
      }`}
    >
      {/* Header row with clean unboxed metadata */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 className="font-display text-base font-semibold text-[#F4F4F5]">
            Mga Larawan
          </h2>
          <span aria-hidden="true" className="text-[#52525B]">·</span>
          <span className="text-xs text-[#A1A1AA] font-mono tabular-nums">
            {slides.length} {slides.length === 1 ? 'photo' : 'photos'}
          </span>
          {autoShuffleLoop && (
            <>
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span className="text-xs text-[#71717A]">Auto shuffle loop</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {slides.length === 0 ? (
            <button
              type="button"
              onClick={onRestoreSamples}
              className="text-xs font-medium text-[#A1A1AA] hover:text-[#F2B705] transition-colors px-2 py-1.5 whitespace-nowrap shrink-0"
            >
              Ibalik ang sample photos
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onShuffle}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-xs font-medium text-[#E4E4E7] hover:border-[#F2B705] hover:text-[#F2B705] transition-colors whitespace-nowrap shrink-0"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>Shuffle</span>
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FB7185] transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            </>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onAddFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Filmstrip thumbnails + Add tile */}
      <div className="filmstrip-scroll flex items-stretch gap-3 overflow-x-auto pb-1.5">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="group flex h-24 w-32 shrink-0 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#3F3F46] bg-[#09090B] text-[#A1A1AA] hover:border-[#F2B705] hover:text-[#F2B705] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
        >
          <ImagePlus className="h-5 w-5" />
          <span className="text-xs font-medium whitespace-nowrap">Add Photos</span>
        </button>

        {slides.map((slide, idx) => {
          const isActive = idx === currentIndex;
          return (
            <div
              key={slide.id}
              className={`group relative h-24 w-36 shrink-0 overflow-hidden rounded-lg border transition-all ${
                isActive
                  ? 'border-[#F2B705] ring-1 ring-[#F2B705]'
                  : 'border-[#27272A] hover:border-[#52525B]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectSlide(idx)}
                className="relative block h-full w-full bg-[#18181B] focus-visible:outline-none"
                aria-label={`Piliin ang larawan ${idx + 1}: ${slide.name}`}
              >
                <img
                  src={slide.src}
                  alt={slide.name}
                  referrerPolicy="no-referrer"
                  className={`h-full w-full object-cover transition-transform duration-200 group-hover:scale-105 ${
                    slide.focus && slide.focus.cy > 0.56
                      ? 'object-bottom'
                      : slide.focus && slide.focus.cy < 0.36
                      ? 'object-top'
                      : 'object-[center_28%]'
                  }`}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-2 py-1 text-left">
                  <span className="font-mono tabular-nums text-[11px] font-medium text-[#F4F4F5]">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveSlide(slide.id);
                }}
                aria-label={`Tanggalin ang ${slide.name}`}
                className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/75 text-[#E4E4E7] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[#E11D48] hover:text-white transition-all"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {slides.length === 0 && (
        <p className="mt-3 text-xs text-[#71717A]">
          Mag-drag at mag-drop ng maraming larawan dito (JPG, PNG, WebP) para kusang gumawa ng random slideshow.
        </p>
      )}
    </section>
  );
};

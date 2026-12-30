import { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowIOSGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="I-install ang myslideshow player app"
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs font-medium text-[#F4F4F5] hover:border-[#F2B705]/70 hover:text-[#F2B705] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[#27272A] bg-[#111114] p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="./apple-touch-icon.png"
                  alt="myslideshow player icon"
                  className="h-11 w-11 rounded-xl border border-[#27272A] shrink-0"
                />
                <div>
                  <h2
                    id="ios-install-title"
                    className="font-display text-base font-semibold text-[#F4F4F5]"
                  >
                    I-install sa iPhone o iPad
                  </h2>
                  <p className="text-xs text-[#A1A1AA]">myslideshow player</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Isara"
                className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-[#1F1F24] hover:text-[#F4F4F5] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="mt-5 space-y-3.5 text-sm text-[#D4D4D8]">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#1F1F24] text-[#F2B705]">
                  <Share className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>
                  I-tap ang <strong className="font-semibold text-[#F4F4F5]">Share</strong> button sa ibaba o itaas ng Safari.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#1F1F24] text-[#F2B705]">
                  <PlusSquare className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>
                  Piliin ang <strong className="font-semibold text-[#F4F4F5]">Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#F2B705] text-xs font-bold text-[#09090B]">
                  3
                </span>
                <span>
                  I-tap ang <strong className="font-semibold text-[#F4F4F5]">Add</strong> para lumabas ito bilang standalone app sa Home Screen mo.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-6 w-full rounded-lg bg-[#F2B705] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#F5C52E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Sige, nakuha ko
            </button>
          </div>
        </div>
      )}
    </>
  );
}

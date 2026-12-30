import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 inline-flex items-center gap-2 rounded-lg border border-[#3F3F46] bg-[#18181B]/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-[#F4F4F5] shadow-lg whitespace-nowrap"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#F2B705] shrink-0" aria-hidden="true" />
      <span>Offline mode — gumagana pa rin ang app sa local files mo.</span>
    </div>
  );
}

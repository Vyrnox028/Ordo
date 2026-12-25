import { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] px-3 py-1.5 text-xs font-medium text-[#14213D] dark:text-[#E8EDF5] hover:bg-[#F3F1EC] dark:hover:bg-[#1B2740] transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-[#2F6652] dark:text-[#4F9B7F]" />
        <span>Install app</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-6">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-base font-semibold text-[#14213D] dark:text-[#E8EDF5]">
                Install Ordo on your device
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-[#52607A] dark:text-[#9AA7BE] hover:text-[#14213D] dark:hover:text-[#E8EDF5]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 text-sm text-[#52607A] dark:text-[#9AA7BE] leading-relaxed">
              {isIOS ? (
                <>
                  <p>1. Tap the <strong>Share</strong> icon in Safari.</p>
                  <p>2. Scroll down and select <strong>Add to Home Screen</strong>.</p>
                </>
              ) : (
                <>
                  <p>
                    Open this workspace in a supported browser (Chrome, Edge, or Safari), then use the browser menu and select <strong>Install Ordo</strong> or <strong>Add to Home Screen</strong>.
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-md bg-[#14213D] dark:bg-[#4F9B7F] px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-[#A16207]/40 bg-[#FEF9EC] dark:bg-[#2E2411] px-3 py-2 text-xs font-medium text-[#7C4A03] dark:text-[#F5CF7A]">
      <WifiOff className="h-3.5 w-3.5" />
      <span>Offline mode — cached workspace shown</span>
    </div>
  );
}

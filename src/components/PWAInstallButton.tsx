import { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton({
  className = '',
  label = 'Install app',
  onAfterOpen,
}: {
  className?: string;
  label?: string;
  onAfterOpen?: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    onAfterOpen?.();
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
        className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] px-3 py-1.5 text-xs font-medium text-[#14213D] dark:text-[#E9EEF6] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A] transition-colors whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="h-3.5 w-3.5 text-[#2C6550] dark:text-[#56A789]" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1422]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] p-6 shadow-lg">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-base font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                Install Ordo on your device
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-md p-1 text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A] hover:text-[#14213D] dark:hover:text-[#E9EEF6]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 text-sm text-[#4F5E78] dark:text-[#9AA8C0] leading-relaxed">
              {isIOS ? (
                <>
                  <p>
                    1. Tap the <strong>Share</strong> icon in Safari.
                  </p>
                  <p>
                    2. Scroll down and select <strong>Add to Home Screen</strong>.
                  </p>
                </>
              ) : (
                <p>
                  Open Ordo in Chrome, Edge, or Safari, then open the browser menu and select{' '}
                  <strong>Install Ordo</strong> or <strong>Add to Home Screen</strong>.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-md bg-[#2C6550] dark:bg-[#4E9F81] px-4 py-2 text-sm font-medium text-white dark:text-[#0B1612] hover:opacity-90 transition-opacity"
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
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-md border border-[#9A5B06]/35 bg-[#FEF9EC] dark:bg-[#2E2411] px-3 py-2 text-xs font-medium text-[#7C4A03] dark:text-[#E5B24D] shadow-sm lg:bottom-4">
      <WifiOff className="h-3.5 w-3.5" />
      <span>You are offline — showing saved workspace view</span>
    </div>
  );
}

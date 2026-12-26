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
        className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-sunken)] transition-colors whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040811]/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 shadow-lg">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-base font-semibold text-[var(--ink)]">
                Install Ordo on your device
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--ink)]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 text-sm text-[var(--ink-muted)] leading-relaxed">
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
              className="mt-5 w-full rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:opacity-90 transition-opacity"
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
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-md border border-[#F59E0B]/35 bg-[#FEF9EC] dark:bg-[#2E2411] px-3 py-2 text-xs font-medium text-[#7C4A03] dark:text-amber-400 shadow-sm lg:bottom-4">
      <WifiOff className="h-3.5 w-3.5" />
      <span>You are offline — showing saved workspace view</span>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Check if user already dismissed recently
    const isDismissed = localStorage.getItem('logisaar-pwa-dismissed');
    if (isDismissed) {
      setDismissed(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!deferredPrompt || dismissed) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    localStorage.setItem('logisaar-pwa-dismissed', 'true');
  };

  return (
    <div
      role="region"
      aria-label="Install Logisaar app"
      className="fixed bottom-18 left-3 right-3 z-50 flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-card/95 p-3.5 shadow-xl backdrop-blur-md md:bottom-4 md:left-auto md:right-4 md:max-w-md"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold shadow-sm">
          L
        </div>
        <div>
          <p className="text-xs font-semibold text-foreground">Install Logisaar CRM</p>
          <p className="text-[11px] text-muted-foreground">Add to home screen for fast mobile access</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Button size="sm" onClick={handleInstall} className="h-8 gap-1.5 px-3 text-xs">
          <Download className="h-3.5 w-3.5" />
          Install
        </Button>
        <Button size="icon" variant="ghost" onClick={handleDismiss} className="h-8 w-8 text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
          <span className="sr-only">Dismiss</span>
        </Button>
      </div>
    </div>
  );
}

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { APK_URL, canPrompt, isInstalled, onInstallChange, platform, promptInstall } from "@/lib/install";
import { cn } from "@/lib/utils";
import { Download, MoreVertical, Share, Smartphone, SquarePlus } from "lucide-react";
import { ReactNode, useEffect, useState } from "react";

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gold/20 text-xs font-bold text-gold">{n}</span>
      <span className="text-sm leading-6">{children}</span>
    </li>
  );
}

/** "Install the app": one tap where the browser allows it, otherwise the steps for this device. */
export function InstallApp({ compact = false }: { compact?: boolean }) {
  const [, rerender] = useState(0);
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(isInstalled);
  const device = platform();

  useEffect(() => onInstallChange(() => rerender((n) => n + 1)), []);
  useEffect(() => {
    const mq = window.matchMedia?.("(display-mode: standalone)");
    const update = () => setInstalled(isInstalled());
    mq?.addEventListener?.("change", update);
    return () => mq?.removeEventListener?.("change", update);
  }, []);

  if (installed) return null;

  const click = async () => {
    if (canPrompt()) {
      if (await promptInstall()) setInstalled(true);
      return;
    }
    setOpen(true);
  };

  return (
    <>
      <button
        onClick={() => void click()}
        data-testid="install-app"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-gold/40 text-gold hover:bg-gold/10",
          compact ? "px-3.5 py-2 text-xs font-semibold uppercase tracking-wide" : "px-4 py-2.5 text-sm font-semibold",
        )}
      >
        <Smartphone className="h-4 w-4" /> Install the app
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm rounded-2xl bg-surface border-border-strong" data-testid="install-steps">
          <DialogHeader className="text-left">
            <DialogTitle className="font-display text-2xl">Install Stackora</DialogTitle>
            <DialogDescription>It opens full screen from your home screen, like any other app.</DialogDescription>
          </DialogHeader>

          {device === "ios" && (
            <ol className="flex flex-col gap-3">
              <Step n={1}>
                Open this page in <b>Safari</b>.
              </Step>
              <Step n={2}>
                Tap <Share className="inline h-4 w-4 align-[-3px] text-gold" /> <b>Share</b> (bottom of the screen on iPhone,
                top right on iPad).
              </Step>
              <Step n={3}>
                Choose <SquarePlus className="inline h-4 w-4 align-[-3px] text-gold" /> <b>Add to Home Screen</b>, then <b>Add</b>.
              </Step>
              <li className="rounded-xl bg-surface-2 p-3 text-xs text-muted-foreground">
                On an iPad in the middle of the table, open <b>Table display</b> from the home screen for a big view of the pot
                and every stack.
              </li>
            </ol>
          )}

          {device === "android" && (
            <div className="flex flex-col gap-4">
              <ol className="flex flex-col gap-3">
                <Step n={1}>
                  In <b>Chrome</b>, tap <MoreVertical className="inline h-4 w-4 align-[-3px] text-gold" /> (top right).
                </Step>
                <Step n={2}>
                  Choose <b>Install app</b> (or <b>Add to Home screen</b>).
                </Step>
              </ol>
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="text-sm font-semibold">Prefer an APK?</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Download the Android app and open the file. Android asks once to allow installs from your browser.
                </p>
                <a
                  href={APK_URL}
                  download
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-gradient-gold px-4 py-2 text-xs font-bold uppercase tracking-wide text-gold-foreground"
                >
                  <Download className="h-3.5 w-3.5" /> Download the APK
                </a>
              </div>
            </div>
          )}

          {device === "desktop" && (
            <ol className="flex flex-col gap-3">
              <Step n={1}>
                In Chrome or Edge, click the install icon at the right end of the address bar, or open the menu and choose{" "}
                <b>Install Stackora</b>.
              </Step>
              <Step n={2}>
                On a phone, open <b>{window.location.host}</b> and tap <b>Install the app</b> there.
              </Step>
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

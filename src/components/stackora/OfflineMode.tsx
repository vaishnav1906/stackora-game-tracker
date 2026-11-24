import { toast } from "@/hooks/use-toast";
import { getBackend, resetBackend } from "@/lib/backend";
import { isOfflineMode, saveOfflineMode, warmOfflineCache } from "@/lib/offline";
import { clearSession } from "@/lib/session";
import { CloudOff, Loader2, Wifi } from "lucide-react";
import { useState } from "react";

/** Switch this device between the online game and an offline table that runs entirely on it. */
export function OfflineMode() {
  // read once: the switch only takes effect after setup finishes and the page reloads
  const [offline] = useState(isOfflineMode);
  const [busy, setBusy] = useState(false);

  const goOffline = async () => {
    setBusy(true);
    try {
      saveOfflineMode(true);
      resetBackend();
      const local = getBackend() as { ready?: () => Promise<void> } | null;
      await local?.ready?.(); // downloads the engine once and sets up the table storage on this device
      await warmOfflineCache(); // keep every file needed, so it opens with no network later
      clearSession(); // an online seat means nothing at the offline table
      window.location.assign("/");
    } catch (err) {
      saveOfflineMode(false);
      resetBackend();
      toast({
        title: "Couldn't set up the offline table",
        description: err instanceof Error ? err.message.slice(0, 140) : "Try again while you have internet.",
      });
      setBusy(false);
    }
  };

  const goOnline = () => {
    saveOfflineMode(false);
    resetBackend();
    clearSession();
    window.location.assign("/");
  };

  if (offline) {
    return (
      <div className="w-full rounded-2xl border border-gold/40 bg-surface p-4" data-testid="offline-banner">
        <p className="flex items-center gap-2 font-semibold text-gold">
          <CloudOff className="h-4 w-4" /> Offline table
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          The whole game runs on this device, with no internet. Add everyone playing, then pass the device to whoever's
          turn it is. Games are saved here.
        </p>
        <button
          onClick={goOnline}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-3 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide hover:border-gold/40"
        >
          <Wifi className="h-3.5 w-3.5" /> Back to online play
        </button>
      </div>
    );
  }

  return (
    <div className="w-full rounded-2xl border border-border bg-surface p-4" data-testid="offline-offer">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <CloudOff className="h-4 w-4 text-gold" /> No internet at the venue?
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Run the table on this one device, fully offline. Set it up while you still have internet: it saves about 5 MB
        once.
      </p>
      <button
        onClick={() => void goOffline()}
        disabled={busy}
        className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-gold/40 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide text-gold hover:bg-gold/10 disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudOff className="h-3.5 w-3.5" />}
        {busy ? "Getting the offline table ready…" : "Play offline on this device"}
      </button>
    </div>
  );
}

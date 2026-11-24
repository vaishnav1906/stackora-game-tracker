import { useTableContext } from "@/state/table";
import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

/** A clear "reconnecting" strip while this phone can't reach the table. Buttons stay safe: retries are repeat-proof. */
export function ConnectionBanner() {
  const { status, offline } = useTableContext();
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (offline || (online && status !== "error")) return null; // an offline table needs no network
  return (
    <div
      role="status"
      data-testid="connection-banner"
      className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-destructive px-4 py-2 text-xs font-semibold text-destructive-foreground shadow-elevated"
    >
      <WifiOff className="h-3.5 w-3.5" />
      {online ? "Can't reach the table. Reconnecting…" : "You're offline. Reconnecting when the network is back…"}
    </div>
  );
}

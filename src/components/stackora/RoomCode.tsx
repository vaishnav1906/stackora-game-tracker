import { Copy, Check } from "lucide-react";
import { useState } from "react";
import { toast } from "@/hooks/use-toast";

export function RoomCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast({ title: "Room code copied", description: code });
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast({ title: "Copy failed", description: "Please copy manually." });
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <span className="text-[10px] tracking-[0.3em] uppercase text-muted-foreground font-medium">
        Room Code
      </span>
      <button
        onClick={copy}
        className="group flex items-center gap-3 rounded-2xl pot-plate px-6 py-4 transition-all duration-200 ease-premium hover:scale-[1.02]"
      >
        <span className="font-mono-tabular tabular text-3xl sm:text-4xl font-bold gold-text tracking-[0.2em]">
          {code}
        </span>
        <span className="grid place-items-center h-9 w-9 rounded-full bg-surface-3 text-gold transition-colors group-hover:bg-gold/20">
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </span>
      </button>
    </div>
  );
}

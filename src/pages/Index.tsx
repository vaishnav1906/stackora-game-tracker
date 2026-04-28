import { useState } from "react";
import { Logo } from "@/components/stackora/Logo";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Users, Plus } from "lucide-react";
import { toast } from "@/hooks/use-toast";

const Index = () => {
  const nav = useNavigate();
  const [code, setCode] = useState("");

  const join = () => {
    if (code.trim().length < 4) {
      toast({ title: "Enter a room code", description: "Codes are 6 characters." });
      return;
    }
    nav("/lobby");
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-between px-6 py-10 sm:py-16">
      {/* SEO H1 (visually balanced as logo + tagline) */}
      <header className="w-full flex justify-center pt-6">
        <Logo size={48} />
      </header>

      <section className="w-full max-w-md flex flex-col items-center gap-10 my-10">
        <div className="text-center space-y-3 animate-fade-in">
          <h1 className="font-display text-4xl sm:text-5xl leading-tight">
            Track the table.
            <br />
            <span className="gold-text">Play the game.</span>
          </h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            Premium chip and pot tracking for real-life Texas Hold&apos;em.
            <br className="hidden sm:block" />
            No cards. Just chips, bets, and the pot.
          </p>
        </div>

        <div className="w-full flex flex-col gap-3 animate-fade-in">
          <button
            onClick={() => nav("/lobby")}
            className="group h-14 rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all duration-200 ease-premium hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.98] inline-flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" />
            Create Game
            <ArrowRight className="h-4 w-4 opacity-70 transition-transform group-hover:translate-x-0.5" />
          </button>

          <div className="relative flex items-center gap-2">
            <span className="h-px flex-1 bg-border" />
            <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">or join</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <div className="rounded-2xl border border-border bg-surface p-2 flex items-center gap-2 focus-within:border-gold/60 transition-colors">
            <Users className="h-5 w-5 text-muted-foreground ml-2" />
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 8))}
              placeholder="ROOM CODE"
              className="flex-1 bg-transparent outline-none font-mono-tabular tabular text-lg tracking-[0.25em] placeholder:text-muted-foreground/60 placeholder:tracking-[0.25em]"
              aria-label="Room code"
            />
            <button
              onClick={join}
              className="h-11 px-4 rounded-xl bg-surface-3 hover:bg-gold/15 hover:text-gold border border-border-strong text-sm font-semibold tracking-wide uppercase transition-colors"
            >
              Join
            </button>
          </div>
        </div>
      </section>

      <footer className="text-center text-xs text-muted-foreground/60">
        Stackora · Premium poker chip tracker
      </footer>
    </main>
  );
};

export default Index;

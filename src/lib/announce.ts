// Spoken announcements of what happens at the table ("Ann raises to 40"). Uses the browser's own speech engine
// (iPhone, iPad, Android and computers, offline too). Lines come from the table log the server already writes.

const names = (s: string) => s.replace(/ & /g, " and ");

/** How a table-log line is said out loud, or null for lines that aren't worth saying (joins, settings ...). */
export function toSpeech(message: string): string | null {
  const m = message.trim();
  let r: RegExpMatchArray | null;

  if ((r = m.match(/^(.+) folds$/))) return `${r[1]} folds`;
  if ((r = m.match(/^(.+) checks$/))) return `${r[1]} checks`;
  if ((r = m.match(/^(.+) calls (\d+) \(all-in\)$/))) return `${r[1]} calls ${r[2]}, all in`;
  if ((r = m.match(/^(.+) calls (\d+)$/))) return `${r[1]} calls ${r[2]}`;
  if ((r = m.match(/^(.+) (?:bets|raises to) (\d+) \(all-in\)$/))) return `${r[1]} is all in for ${r[2]}`;
  if ((r = m.match(/^(.+) bets (\d+)$/))) return `${r[1]} bets ${r[2]}`;
  if ((r = m.match(/^(.+) raises to (\d+)$/))) return `${r[1]} raises to ${r[2]}`;
  if ((r = m.match(/^(Flop|Turn|River)$/))) return `The ${r[1].toLowerCase()}`;
  if (m === "Showdown") return "Showdown";
  if (/^Everyone is all-in/.test(m)) return "Everyone is all in";
  if ((r = m.match(/^(.+) wins (\d+) \(everyone else folded\)$/))) return `${r[1]} wins ${r[2]}`;
  if ((r = m.match(/^(.+?) (wins?) (\d+)(?: \(side pot (\d+)\))?(?: \(run (\d)\))?$/))) {
    const extra = [r[4] ? `side pot ${r[4]}` : "", r[5] ? `run ${r[5]}` : ""].filter(Boolean).join(", ");
    return `${names(r[1])} ${r[2]} ${r[3]}${extra ? `, ${extra}` : ""}`;
  }
  if ((r = m.match(/^(.+) ran out of time$/))) return `${r[1]} ran out of time`;
  if ((r = m.match(/^Hand \d+: .+ deals a bomb pot/))) return "Bomb pot";
  if ((r = m.match(/^Host undid (.+)$/))) return `Undo: ${r[1]}`;
  if ((r = m.match(/^(.+) is out in place (\d+)$/))) return `${r[1]} is out in place ${r[2]}`;
  if ((r = m.match(/^Blinds go up to (\d+)\/(\d+)(?:, ante (\d+))?$/)))
    return `Blinds go up to ${r[1]} and ${r[2]}${r[3] ? `, ante ${r[3]}` : ""}`;
  if (m === "Break") return "Break time";
  if (m === "Game over") return "Game over";
  return null;
}

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function say(text: string) {
  if (!canSpeak()) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    u.lang = navigator.language || "en-US";
    window.speechSynthesis.speak(u);
  } catch {
    // no voice available: the screen still shows every move
  }
}

let primed = false;

/** iPhone and iPad only speak after a first tap on the page: say nothing on that tap, so later lines can play. */
export function primeSpeechOnFirstTap() {
  if (primed || !canSpeak()) return;
  primed = true;
  const unlock = () => {
    try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      window.speechSynthesis.speak(u);
    } catch {
      // nothing to unlock
    }
    window.removeEventListener("pointerdown", unlock);
  };
  window.addEventListener("pointerdown", unlock, { once: true });
}

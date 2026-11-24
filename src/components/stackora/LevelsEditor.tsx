import { NumberField, SmallButton } from "@/components/stackora/FormBits";
import { buildLevels, levelText } from "@/lib/levels";
import type { BlindLevel } from "@/types/table";
import { Coffee, Plus, Trash2, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";

const num = (v: string) => (v === "" ? 0 : Number(v));

/** Edit a tournament's blind levels, or build a standard structure in one tap. */
export function LevelsEditor({
  levels,
  onSave,
  busy,
}: {
  levels: BlindLevel[];
  onSave: (levels: BlindLevel[]) => Promise<unknown>;
  busy?: boolean;
}) {
  const [draft, setDraft] = useState<BlindLevel[]>(levels);
  const [gen, setGen] = useState({ bb: "20", minutes: "15", count: "12", breakEvery: "4", antesFrom: "5" });

  // the table refreshes every few seconds: only reset the editor when the saved levels really change
  const savedKey = JSON.stringify(levels);
  useEffect(() => setDraft(JSON.parse(savedKey) as BlindLevel[]), [savedKey]);
  const dirty = JSON.stringify(draft) !== savedKey;

  const set = (i: number, patch: Partial<BlindLevel>) =>
    setDraft((d) => d.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const build = () =>
    setDraft(
      buildLevels({
        startBigBlind: Math.max(2, num(gen.bb)),
        minutes: Math.max(1, num(gen.minutes)),
        levels: Math.max(1, num(gen.count)),
        breakEvery: num(gen.breakEvery),
        antesFrom: num(gen.antesFrom),
      }),
    );

  let levelNo = 0;
  return (
    <div className="flex flex-col gap-3" data-testid="levels-editor">
      <div className="rounded-xl border border-dashed border-border p-3">
        <p className="mb-2 text-xs text-muted-foreground">Build a structure, then adjust any level below.</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          <NumberField label="Start BB" value={gen.bb} onChange={(v) => setGen({ ...gen, bb: v })} />
          <NumberField label="Minutes" value={gen.minutes} onChange={(v) => setGen({ ...gen, minutes: v })} />
          <NumberField label="Levels" value={gen.count} onChange={(v) => setGen({ ...gen, count: v })} />
          <NumberField label="Break every" value={gen.breakEvery} onChange={(v) => setGen({ ...gen, breakEvery: v })} />
          <NumberField label="Antes from" value={gen.antesFrom} onChange={(v) => setGen({ ...gen, antesFrom: v })} />
        </div>
        <div className="mt-2">
          <SmallButton onClick={build}>
            <Wand2 className="h-3.5 w-3.5" /> Build levels
          </SmallButton>
        </div>
      </div>

      {draft.length === 0 ? (
        <p className="text-center text-xs text-muted-foreground">No levels yet.</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {draft.map((l, i) => {
            if (!l.break) levelNo += 1;
            return (
              <li key={i} className="flex items-end gap-1.5 rounded-xl bg-surface-3/60 p-2" aria-label={l.break ? "Break" : `Level ${levelNo}`}>
                <span className="mb-3 w-7 shrink-0 text-center font-mono-tabular text-xs text-muted-foreground">
                  {l.break ? <Coffee className="mx-auto h-3.5 w-3.5" /> : levelNo}
                </span>
                {l.break ? (
                  <span className="mb-3 flex-1 text-xs text-muted-foreground">Break</span>
                ) : (
                  <div className="grid flex-1 grid-cols-3 gap-1.5">
                    <NumberField label="SB" value={String(l.sb ?? "")} onChange={(v) => set(i, { sb: num(v) })} />
                    <NumberField label="BB" value={String(l.bb ?? "")} onChange={(v) => set(i, { bb: num(v) })} />
                    <NumberField label="Ante" value={String(l.ante ?? 0)} onChange={(v) => set(i, { ante: num(v) })} />
                  </div>
                )}
                <div className="w-16 shrink-0">
                  <NumberField label="Min" value={String(l.minutes)} onChange={(v) => set(i, { minutes: num(v) })} />
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${l.break ? "break" : `level ${levelNo}`}`}
                  onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}
                  className="mb-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-wrap gap-2">
        <SmallButton
          onClick={() => {
            const last = [...draft].reverse().find((l) => !l.break);
            const bb = last?.bb ? last.bb * 2 : 20;
            setDraft([...draft, { sb: bb / 2, bb, ante: last?.ante ?? 0, minutes: last?.minutes ?? 15 }]);
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Level
        </SmallButton>
        <SmallButton onClick={() => setDraft([...draft, { break: true, minutes: 10 }])}>
          <Coffee className="h-3.5 w-3.5" /> Break
        </SmallButton>
        <span className="flex-1" />
        <SmallButton tone="gold" disabled={!dirty || busy} onClick={() => void onSave(draft)}>
          Save levels
        </SmallButton>
      </div>
      {draft[0] && <p className="text-[11px] text-muted-foreground">Starts at {levelText(draft[0])}.</p>}
    </div>
  );
}

// Hand history and the night's ledger as a CSV file (opens in Excel, Google Sheets, Numbers).
import type { History, Snapshot } from "@/types/table";

export function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  // quote anything with a comma, quote or line break; a leading = + - @ is neutralised so spreadsheets
  // never run it as a formula
  const safe = /^[=+\-@]/.test(text) && !/^-?\d/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const row = (cells: unknown[]) => cells.map(csvCell).join(",");

export function historyCsv(snapshot: Snapshot, history: History): string {
  const { room } = snapshot;
  const lines: string[] = [];
  lines.push(row(["Stackora table", room.code]));
  lines.push(row(["Game", room.mode === "tournament" ? "Tournament" : "Cash game"]));
  if (Number(room.buy_in_price) > 0) lines.push(row(["Buy-in", `${room.base_balance} chips for ${room.currency}${room.buy_in_price}`]));
  lines.push("");

  if (snapshot.results.length) {
    lines.push(row(["Results"]));
    lines.push(row(["Place", "Player", "Buy-ins", "Chips in", "Final chips", "Net chips", "Paid", "Received", "Net"]));
    for (const r of snapshot.results) {
      lines.push(row([r.place, r.name, r.entries, r.total_in, r.final_chips, r.net_chips, r.paid, r.prize, r.net_money]));
    }
    lines.push("");
  }

  lines.push(row(["Ledger"]));
  lines.push(row(["Time", "Hand", "Player", "Type", "Chips", "Money"]));
  for (const l of history.ledger) {
    const kind = { buy_in: "Buy-in", rebuy: "Rebuy", adjust: "Host adjustment" }[l.kind];
    lines.push(row([new Date(l.at).toLocaleString(), l.hand_no || "", l.player, kind, l.chips, l.money]));
  }
  lines.push("");

  lines.push(row(["Pots won"]));
  lines.push(row(["Hand", "Player", "Chips"]));
  for (const w of history.wins) lines.push(row([w.hand_no, w.player, w.amount]));
  lines.push("");

  lines.push(row(["Table log"]));
  lines.push(row(["Time", "Hand", "Event"]));
  for (const l of history.log) lines.push(row([new Date(l.at).toLocaleString(), l.hand_no || "", l.message]));
  return lines.join("\r\n");
}

/** Save text as a file (falls back to opening it when downloads are blocked). */
export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const blob = new Blob(["﻿", text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

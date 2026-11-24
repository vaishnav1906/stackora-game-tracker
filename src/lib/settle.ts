// Money and settling up. Pure functions: the server records chips; these turn them into "who pays whom".
import type { GameResult, Snapshot, TableRoom } from "@/types/table";

/** Money per chip (0 when the table plays for chips only). */
export const chipValue = (room: Pick<TableRoom, "buy_in_price" | "base_balance">) =>
  room.base_balance > 0 ? Number(room.buy_in_price) / room.base_balance : 0;

const cents = (n: number) => Math.round(n * 100) / 100;

export function formatMoney(amount: number, currency = "₹") {
  const n = cents(amount);
  const sign = n < 0 ? "−" : "";
  const abs = Math.abs(n);
  const text = abs.toLocaleString(undefined, { minimumFractionDigits: abs % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return `${sign}${currency}${text}`;
}

export const signedMoney = (amount: number, currency = "₹") =>
  (cents(amount) > 0 ? "+" : "") + formatMoney(amount, currency);

export type Transfer = { from: string; to: string; amount: number };

/**
 * The fewest simple payments that settle everyone: the biggest loser pays the biggest winner, and so on.
 * `nets` are each person's result (positive: they are owed). Totals that don't add up to zero (rounding,
 * chips that left with a player) are reported in `unsettled` instead of being guessed.
 */
export function settleUp(nets: { name: string; net: number }[], unit = 0.01): { transfers: Transfer[]; unsettled: number } {
  const round = (n: number) => Math.round(n / unit) * unit;
  const creditors = nets.filter((x) => round(x.net) > 0).map((x) => ({ name: x.name, left: round(x.net) }));
  const debtors = nets.filter((x) => round(x.net) < 0).map((x) => ({ name: x.name, left: -round(x.net) }));
  creditors.sort((a, b) => b.left - a.left || a.name.localeCompare(b.name));
  debtors.sort((a, b) => b.left - a.left || a.name.localeCompare(b.name));

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = round(Math.min(debtors[i].left, creditors[j].left));
    if (amount > 0) transfers.push({ from: debtors[i].name, to: creditors[j].name, amount });
    debtors[i].left = round(debtors[i].left - amount);
    creditors[j].left = round(creditors[j].left - amount);
    if (debtors[i].left <= unit / 2) i++;
    if (creditors[j].left <= unit / 2) j++;
  }
  const unsettled = round(
    creditors.reduce((a, c) => a + c.left, 0) - debtors.reduce((a, d) => a + d.left, 0),
  );
  return { transfers, unsettled: Math.abs(unsettled) < unit / 2 ? 0 : unsettled };
}

/** Each player's result "if we stopped now": stack minus chips bought, in money when the table has a price. */
export function liveNets(snapshot: Snapshot) {
  const value = chipValue(snapshot.room);
  return snapshot.players
    .filter((p) => p.status !== "pending" && p.total_in > 0)
    .map((p) => {
      const chips = p.balance + p.committed - p.total_in;
      return { id: p.id, name: p.name, chips, money: cents(chips * value) };
    });
}

/** Final results: money when there was a price, otherwise chips. */
export function finalNets(results: GameResult[], room: TableRoom) {
  const money = Number(room.buy_in_price) > 0;
  return results.map((r) => ({ name: r.name, net: money ? Number(r.net_money) : r.net_chips }));
}

// @vitest-environment jsdom
// The whole app (real screens, real hooks) running against the real SQL engine: create a table, let two
// players join, play a hand and award the pot, all through clicks.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { Backend, setBackendForTests, toBackendError } from "@/lib/backend";
import { Engine, startEngine } from "./engineHarness";

let engine: Engine;
beforeAll(async () => {
  engine = await startEngine();
  // The fake server pushes updates at any moment, like a real one; the test waits for them with findBy/waitFor.
  // React's "not wrapped in act()" notice is noise in that setup, so hide just that message.
  const original = console.error;
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("not wrapped in act")) return;
    original(...args);
  });
}, 60_000);

/** The engine behind the same interface the app uses for Supabase / the local server. */
function fakeBackend(): Backend {
  const listeners = new Map<string, Set<() => void>>();
  return {
    kind: "http",
    async rpc<T>(name: string, args: Record<string, unknown> = {}) {
      let result: unknown;
      try {
        result = await engine.rpc(name, args);
      } catch (err) {
        throw toBackendError(err instanceof Error ? err.message : undefined);
      }
      const roomId = (args.p_room ?? (result as { room_id?: string } | null)?.room_id) as string | undefined;
      if (name !== "get_table" && name !== "tick" && roomId) listeners.get(roomId)?.forEach((cb) => cb());
      return result as T;
    },
    subscribe(roomId, onChange) {
      const set = listeners.get(roomId) ?? new Set();
      set.add(onChange);
      listeners.set(roomId, set);
      return () => set.delete(onChange);
    },
  };
}

type Seat = { room_id: string; code: string; player_id: string; token: string };

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState({}, "", "/");
  setBackendForTests(fakeBackend());
});

afterEach(() => {
  cleanup();
  setBackendForTests(undefined);
});

const pot = () => Number(screen.getByTestId("pot").getAttribute("data-pot"));

describe("the app, end to end", () => {
  it("plays a whole hand: create, join, bet, approve, showdown, award", async () => {
    const user = userEvent.setup();
    const backend = fakeBackend();
    setBackendForTests(backend);
    render(<App />);

    // --- the host creates a table
    await user.type(screen.getByLabelText("Your name"), "Host");
    await user.click(screen.getByRole("button", { name: /create game/i }));
    const code = await screen.findByText(/^\d{6}$/);
    expect(screen.getByRole("button", { name: /waiting for players/i })).toBeDisabled(); // needs two players

    // --- two friends join from their own phones (direct calls: they are not this browser)
    const join = (name: string) => backend.rpc<Seat>("join_room", { p_code: code.textContent, p_name: name });
    const ann = await join("Ann");
    const bob = await join("Bob");
    expect(await screen.findByTestId("player-Ann")).toBeInTheDocument();
    expect(screen.getByTestId("player-Bob")).toBeInTheDocument();

    // --- start
    await user.click(screen.getByRole("button", { name: /start game/i }));
    await waitFor(() => expect(screen.getByTestId("pot")).toBeInTheDocument());
    expect(pot()).toBe(30);
    expect(screen.getByTestId("stage")).toHaveTextContent(/hand 1/i);

    // --- the host is first to act: call (the host's own actions apply at once)
    await user.click(await screen.findByRole("button", { name: /^call/i }));
    await waitFor(() => expect(pot()).toBe(50));

    // --- Ann raises from her phone: a raise waits for the host (checks, calls and folds never do)
    const act = (seat: Seat, type: string, amount = 0) =>
      backend.rpc("submit_action", { p_room: seat.room_id, p_player: seat.player_id, p_token: seat.token, p_type: type, p_amount: amount });
    await act(ann, "raise", 40);
    const hostButton = await screen.findByRole("button", { name: /host controls/i });
    await waitFor(() => expect(within(hostButton).getByTestId("pending-count")).toHaveTextContent("1"));
    expect(pot()).toBe(50);

    await user.click(hostButton);
    await user.click(await screen.findByRole("button", { name: /approve ann/i }));
    await waitFor(() => expect(pot()).toBe(80));

    // --- turn approvals off from the host panel; Bob calls, the host calls
    await user.click(screen.getByRole("switch", { name: /approve bets and raises/i }));
    await waitFor(() => expect(screen.getByRole("switch", { name: /approve bets and raises/i })).not.toBeChecked());
    await user.keyboard("{Escape}");
    await act(bob, "call");
    await user.click(await screen.findByRole("button", { name: /^call/i }));
    await user.click(await screen.findByRole("button", { name: /deal the flop/i }));
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveTextContent(/flop/i));

    // --- check it down to the showdown (Ann and Bob act from their phones; the dealer, Host, acts last)
    for (const next of [/deal the turn/i, /deal the river/i, /go to showdown/i]) {
      await act(ann, "check");
      await act(bob, "check");
      await user.click(await screen.findByRole("button", { name: /^check$/i }));
      await user.click(await screen.findByRole("button", { name: next }));
    }

    // --- the host picks the winner
    const showdown = await screen.findByTestId("showdown");
    const award = within(showdown).getByRole("button", { name: /award the pot/i });
    expect(award).toBeDisabled();
    await user.click(within(screen.getByTestId("pot-0")).getByRole("button", { name: "Bob" }));
    expect(award).toBeEnabled();
    await user.click(award);

    expect(await screen.findByTestId("hand-result")).toHaveTextContent("Bob wins 120");
    expect(pot()).toBe(0);
    expect(within(screen.getByTestId("player-Bob")).getByText("1,080")).toBeInTheDocument();

    // --- and on to the next hand
    await user.click(screen.getByRole("button", { name: /deal the next hand/i }));
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveTextContent(/hand 2/i));
    expect(pot()).toBe(30);
  }, 60_000);

  it("the lobby asks only for the buy-in; everything else is under Additional settings", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Your name"), "Host");
    await user.click(screen.getByRole("button", { name: /create game/i }));
    const buyIn = await screen.findByLabelText("Buy-in chips");
    expect(screen.queryByLabelText("Small blind")).not.toBeInTheDocument(); // folded away

    await user.clear(buyIn);
    await user.type(buyIn, "2500{Enter}");
    await waitFor(() => expect(within(screen.getByTestId("player-Host")).getByText("2,500")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "500" })); // quick picks
    await waitFor(() => expect(within(screen.getByTestId("player-Host")).getByText("500")).toBeInTheDocument());

    await user.click(screen.getByTestId("additional-settings"));
    expect(await screen.findByLabelText("Small blind")).toBeInTheDocument();
    expect(screen.queryAllByLabelText("Buy-in chips")).toHaveLength(1); // not repeated inside
  });

  it("shows a friendly message for a wrong room code", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Your name"), "Zed");
    await user.type(screen.getByLabelText("Room code"), "000000");
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByText("No table with that code.")).toBeInTheDocument();
  });

  it("asks for a 6-digit code before calling the server", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Room code"), "123");
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByText(/codes are 6 digits/i)).toBeInTheDocument();
  });

  it("explains how to connect a server when none is configured", () => {
    setBackendForTests(null);
    render(<App />);
    expect(screen.getByTestId("not-configured")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create game/i })).toBeDisabled();
  });

  it("offers to resume a seat after a reload", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await user.type(screen.getByLabelText("Your name"), "Host");
    await user.click(screen.getByRole("button", { name: /create game/i }));
    await screen.findByText(/^\d{6}$/);
    unmount();

    window.history.replaceState({}, "", "/");
    render(<App />); // a fresh page load: the seat comes from this device's storage
    const resume = await screen.findByTestId("resume");
    expect(resume).toHaveTextContent(/you're host/i);
    await user.click(resume);
    expect(await screen.findByText(/^\d{6}$/)).toBeInTheDocument();
  });
});

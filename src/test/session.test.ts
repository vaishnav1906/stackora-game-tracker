import { beforeEach, describe, expect, it } from "vitest";
import { clearSession, isSession, loadName, loadSession, saveName, saveSession } from "@/lib/session";

const seat = { roomId: "r", playerId: "p", token: "t", code: "123456", name: "Ann" };

describe("session storage", () => {
  beforeEach(() => window.localStorage.clear());

  it("round-trips a seat and forgets it on request", () => {
    expect(loadSession()).toBeNull();
    saveSession(seat);
    expect(loadSession()).toEqual(seat);
    clearSession();
    expect(loadSession()).toBeNull();
  });

  it("ignores damaged or incomplete data", () => {
    window.localStorage.setItem("stackora.session.v2", "{not json");
    expect(loadSession()).toBeNull();
    window.localStorage.setItem("stackora.session.v2", JSON.stringify({ roomId: "r" }));
    expect(loadSession()).toBeNull();
    expect(isSession({ ...seat, token: "" })).toBe(false);
    expect(isSession(null)).toBe(false);
    expect(isSession(seat)).toBe(true);
  });

  it("removes the unauthenticated data older versions kept", () => {
    window.localStorage.setItem("stackora.currentRoom", "{}");
    window.localStorage.setItem("stackora.currentPlayer", "{}");
    loadSession();
    expect(window.localStorage.getItem("stackora.currentRoom")).toBeNull();
    expect(window.localStorage.getItem("stackora.currentPlayer")).toBeNull();
  });

  it("remembers the last name typed", () => {
    expect(loadName()).toBe("");
    saveName("Alex");
    expect(loadName()).toBe("Alex");
  });
});

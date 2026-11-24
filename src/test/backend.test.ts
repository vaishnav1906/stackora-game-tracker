// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { getBackend, setBackendForTests } from "@/lib/backend";

afterEach(() => {
  vi.unstubAllEnvs();
  setBackendForTests(undefined); // forget the cached choice
});

const pick = () => {
  setBackendForTests(undefined);
  return getBackend();
};

describe("which backend the app picks", () => {
  it("uses Supabase when its URL and anon key are set", () => {
    vi.stubEnv("VITE_BACKEND_URL", "");
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "sb_publishable_example");
    expect(pick()?.kind).toBe("supabase");
  });

  it("also accepts the 'publishable key' spelling", () => {
    vi.stubEnv("VITE_BACKEND_URL", "");
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_example");
    // an empty anon key must not hide the publishable one
    expect(pick()?.kind).toBe("supabase");
  });

  it("prefers the local server when one is configured", () => {
    vi.stubEnv("VITE_BACKEND_URL", "http://localhost:8787");
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "key");
    expect(pick()?.kind).toBe("http");
  });

  it("is null (the app shows setup help) when nothing is configured", () => {
    vi.stubEnv("VITE_BACKEND_URL", "");
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "");
    expect(pick()).toBeNull();
  });
});

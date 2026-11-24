// @vitest-environment jsdom
// Which install steps a device gets, and that the app files phones need are in place.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { platform } from "@/lib/install";

describe("install steps per device", () => {
  it("recognises iPhone, iPad (including iPadOS asking for the desktop site), Android and computers", () => {
    expect(platform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe("ios");
    expect(platform("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", 5)).toBe("ios");
    expect(platform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", 5)).toBe("ios");
    expect(platform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", 0)).toBe("desktop");
    expect(platform("Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0 Mobile", 5)).toBe("android");
    expect(platform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0", 0)).toBe("desktop");
  });
});

describe("app files", () => {
  const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));

  it("the manifest makes the app installable", () => {
    expect(manifest).toMatchObject({ name: "Stackora", display: "standalone", start_url: expect.stringMatching(/^\//) });
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
    for (const icon of manifest.icons) expect(existsSync(`public${icon.src}`)).toBe(true);
  });

  it("the page links the manifest, the iPhone icon and the favicon", () => {
    const html = readFileSync("index.html", "utf8");
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('name="apple-mobile-web-app-capable"');
    expect(html).toContain('href="/favicon.ico"');
    expect(existsSync("public/icons/apple-touch-icon.png")).toBe(true);
  });

  it("the service worker never caches game data", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain("if (url.origin !== self.location.origin) return;"); // Supabase is another origin: always the network
    expect(sw).not.toMatch(/supabase.co/i); // no game-data address is ever cached
    expect(sw).toContain('req.method !== "GET"');
  });
});

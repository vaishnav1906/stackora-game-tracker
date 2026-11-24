// Installing Stackora as an app: Chrome/Android hand us an install prompt; iPhone and iPad use Share > Add to Home Screen.

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

/** Call once at start-up: the browser offers the prompt early, before any screen is ready to show a button. */
export function captureInstallPrompt() {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we show our own button instead of the browser's mini bar
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

export function onInstallChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const canPrompt = () => deferred !== null;

/** Shows the browser's own install dialog. Returns true if the person installed. */
export async function promptInstall() {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  notify();
  return outcome === "accepted";
}

export type Platform = "ios" | "android" | "desktop";

export function platform(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints ?? 0): Platform {
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  if (/macintosh/i.test(ua) && touchPoints > 1) return "ios"; // iPadOS asks for the desktop site
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

/** Already running from the home screen (or as the Android app)? */
export function isInstalled() {
  if (typeof window === "undefined") return false;
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches;
  const iosStandalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
  return Boolean(standalone || iosStandalone || document.referrer.startsWith("android-app://"));
}

/** Where the Android app can be downloaded (served by the site itself). */
export const APK_URL = "/downloads/stackora.apk";

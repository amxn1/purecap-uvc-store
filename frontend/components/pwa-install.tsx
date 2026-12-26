"use client";

import { usePathname } from "next/navigation";
import { pageGroup } from "@/lib/measurement";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Download, Laptop, Monitor, RefreshCw, Share, Smartphone, Sparkles, X } from "lucide-react";

type InstallPlatform = "android" | "windows" | "mac" | "iphone";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type PwaContextValue = {
  isInstalled: boolean;
  isMobileDevice: boolean;
  canPromptNative: boolean;
  detectedPlatform: InstallPlatform;
  updateNotice: boolean;
  openModal: (initialPlatform?: InstallPlatform) => void;
};

const PwaContext = createContext<PwaContextValue | null>(null);

const PLATFORM_OPTIONS: { id: InstallPlatform; label: string; badge: string }[] = [
  { id: "android", label: "Android", badge: "Chrome · Edge" },
  { id: "windows", label: "Windows", badge: "Edge · Chrome" },
  { id: "mac", label: "Mac", badge: "Safari · Chrome" },
  { id: "iphone", label: "iPhone", badge: "iOS Safari" },
];

function detectPlatform(): { platform: InstallPlatform; isMobile: boolean } {
  if (typeof navigator === "undefined") return { platform: "android", isMobile: false };
  const ua = navigator.userAgent || "";
  const touchMac = /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || touchMac) {
    return { platform: "iphone", isMobile: true };
  }
  if (/Android/i.test(ua)) {
    return { platform: "android", isMobile: true };
  }
  if (/Mac OS X|Macintosh/i.test(ua)) {
    return { platform: "mac", isMobile: false };
  }
  if (/Windows/i.test(ua)) {
    return { platform: "windows", isMobile: false };
  }
  const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  return { platform: coarse ? "android" : "windows", isMobile: Boolean(coarse) };
}

function checkStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true);
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [detectedPlatform, setDetectedPlatform] = useState<InstallPlatform>("android");
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<InstallPlatform>("android");
  const [installing, setInstalling] = useState(false);
  const [installFeedback, setInstallFeedback] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [updateNotice, setUpdateNotice] = useState(false);
  const [mobileBannerDismissed, setMobileBannerDismissed] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pathname = usePathname();
  const showFloatingMobileBar = !isInstalled && !mobileBannerDismissed && isMobileDevice &&
    ["shop", "info", "product"].includes(pageGroup(pathname) ?? "");

  useEffect(() => {
    const info = detectPlatform();
    setDetectedPlatform(info.platform);
    setSelectedPlatform(info.platform);
    setIsMobileDevice(info.isMobile);
    setIsInstalled(checkStandalone());

    const mq = window.matchMedia?.("(display-mode: standalone)");
    const onDisplayChange = () => setIsInstalled(checkStandalone());
    mq?.addEventListener?.("change", onDisplayChange);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallFeedback("PureCap is installed on your device.");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      mq?.removeEventListener?.("change", onDisplayChange);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  // Register Service Worker and enable seamless automatic updates
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    let noticeTimer: number | undefined;
    let activeRegistration: ServiceWorkerRegistration | undefined;

    const hadController = Boolean(navigator.serviceWorker.controller);

    const onControllerChange = () => {
      // Never reload a checkout, login or unsaved form on a background update.
      if (!hadController) return;
      setUpdateNotice(true);
      window.clearTimeout(noticeTimer);
      noticeTimer = window.setTimeout(() => setUpdateNotice(false), 5000);
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        activeRegistration = registration;
        if (registration.waiting) {
          registration.waiting.postMessage({ type: "SKIP_WAITING" });
        }
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              worker.postMessage({ type: "SKIP_WAITING" });
            }
          });
        });
      })
      .catch(() => {});

    const checkForUpdates = () => {
      if (document.visibilityState === "visible") {
        activeRegistration?.update().catch(() => {});
      }
    };

    const interval = window.setInterval(checkForUpdates, 15 * 60 * 1000);
    document.addEventListener("visibilitychange", checkForUpdates);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(noticeTimer);
      document.removeEventListener("visibilitychange", checkForUpdates);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  const openModal = useCallback(
    (initial?: InstallPlatform) => {
      setSelectedPlatform(initial ?? detectedPlatform);
      setInstallFeedback("");
      setCopiedUrl(false);
      setModalOpen(true);
    },
    [detectedPlatform],
  );

  const closeModal = useCallback(() => {
    setModalOpen(false);
    dialogRef.current?.close();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!modalOpen && dialog.open) {
      dialog.close();
    }
  }, [modalOpen]);

  async function triggerNativeInstall() {
    if (!deferredPrompt || installing) return;
    // The browser consumes the prompt even when the user dismisses it.
    setDeferredPrompt(null);
    setInstalling(true);
    setInstallFeedback("");
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstallFeedback("PureCap is being added to your device.");
      } else {
        setInstallFeedback("Installation dismissed. You can install anytime from this menu.");
      }
    } catch {
      setInstallFeedback("Browser install prompt was unavailable. Follow the steps below.");
    } finally {
      setInstalling(false);
    }
  }

  async function copyInstallUrl() {
    const home = window.location.origin + "/";
    try {
      await navigator.clipboard.writeText(home);
      setInstallFeedback("");
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      setInstallFeedback(`Open ${home} in Safari to install PureCap.`);
    }
  }

  const nativeSupportedPlatform = selectedPlatform === "android" || selectedPlatform === "windows" || selectedPlatform === "mac";
  const showNativeButton = Boolean((deferredPrompt || installing) && nativeSupportedPlatform);

  return (
    <PwaContext.Provider
      value={{
        isInstalled,
        isMobileDevice,
        canPromptNative: Boolean(deferredPrompt),
        detectedPlatform,
        updateNotice,
        openModal,
      }}
    >
      {children}

      {/* Prominent floating mobile Install App pill */}
      {showFloatingMobileBar && (
        <div className="pwa-mobile-bar" role="region" aria-label="Install PureCap app">
          <button
            type="button"
            className="pwa-mobile-cta"
            onClick={() => openModal(detectedPlatform)}
          >
            <Download size={16} aria-hidden="true" />
            <span>Install PureCap App</span>
          </button>
          <button
            type="button"
            className="pwa-mobile-dismiss"
            aria-label="Dismiss install banner"
            onClick={() => setMobileBannerDismissed(true)}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Automatic update toast */}
      {updateNotice && (
        <div className="pwa-update-toast" role="status">
          <RefreshCw size={15} aria-hidden="true" />
          <span>PureCap will use the latest version on your next reload.</span>
        </div>
      )}

      {/* Multi-platform Install Modal (Android, Windows, Mac, iPhone) */}
      <dialog
        ref={dialogRef}
        className="pwa-modal"
        aria-labelledby="pwa-install-title"
        onCancel={(e) => {
          e.preventDefault();
          closeModal();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) closeModal();
        }}
      >
        <div className="pwa-modal-card">
          <div className="pwa-modal-header">
            <div className="pwa-modal-brand">
              <img src="/icons/icon-192.png" alt="" width={48} height={48} className="pwa-modal-icon" />
              <div>
                <p className="eyebrow">Direct Web Install</p>
                <h2 id="pwa-install-title">Install PureCap App</h2>
              </div>
            </div>
            <button type="button" className="icon-btn" aria-label="Close install dialog" onClick={closeModal}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <p className="pwa-modal-subtitle">
            Install directly from this URL—no app store needed. Choose your device below for 1-tap install or quick steps:
          </p>

          <div className="pwa-platform-tabs" role="tablist" aria-label="Choose device platform">
            {PLATFORM_OPTIONS.map((opt) => {
              const Icon =
                opt.id === "android" ? Smartphone :
                opt.id === "iphone" ? Smartphone :
                opt.id === "mac" ? Laptop : Monitor;
              const active = selectedPlatform === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  id={`pwa-tab-${opt.id}`}
                  aria-controls="pwa-platform"
                  tabIndex={active ? 0 : -1}
                  onKeyDown={event => {
                    const count = PLATFORM_OPTIONS.length;
                    const index = PLATFORM_OPTIONS.indexOf(opt);
                    const next = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count,
                      Home: 0, End: count - 1 }[event.key];
                    if (next === undefined) return;
                    event.preventDefault();
                    const platform = PLATFORM_OPTIONS[next].id;
                    setSelectedPlatform(platform);
                    document.getElementById("pwa-tab-" + platform)?.focus();
                  }}
                  aria-selected={active}
                  className={active ? "pwa-platform-tab active" : "pwa-platform-tab"}
                  onClick={() => setSelectedPlatform(opt.id)}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>
                    <strong>{opt.label}</strong>
                    <small>{opt.badge}</small>
                  </span>
                  {opt.id === detectedPlatform && <em className="pwa-detected-pill">Detected</em>}
                </button>
              );
            })}
          </div>

          <div className="pwa-platform-panel" role="tabpanel" id="pwa-platform" aria-labelledby={"pwa-tab-" + selectedPlatform} tabIndex={0}>
            {isInstalled ? (
              <p className="notice">
                <Check size={17} aria-hidden="true" /> PureCap is installed on this device.
              </p>
            ) : (
              <>
                {showNativeButton && (
                  <div className="pwa-native-box">
                    <button
                      type="button"
                      className="button"
                      disabled={installing}
                      onClick={triggerNativeInstall}
                    >
                      <Download size={17} aria-hidden="true" />
                      {installing ? "Opening prompt…" : `Install PureCap on ${PLATFORM_OPTIONS.find((p) => p.id === selectedPlatform)?.label}`}
                    </button>
                    <span className="muted">Instant home-screen / app install via your browser.</span>
                  </div>
                )}

                {selectedPlatform === "android" && (
                  <div className="pwa-steps">
                    <h3>Android (Chrome, Edge, or Samsung Internet)</h3>
                    <ol>
                      <li>{showNativeButton ? "Tap the Install PureCap button above, or open the browser menu (⋮)." : "Tap the browser menu icon (⋮) in the top-right corner."}</li>
                      <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                      <li>Tap <strong>Install</strong> to place the PureCap icon on your home screen.</li>
                    </ol>
                  </div>
                )}

                {selectedPlatform === "windows" && (
                  <div className="pwa-steps">
                    <h3>Windows (Chrome or Microsoft Edge)</h3>
                    <ol>
                      <li>{showNativeButton ? "Click the Install PureCap button above, or use the address bar icon." : "Click the Install app icon in the right side of the address bar."}</li>
                      <li>Or open the browser menu (<strong>⋮</strong> or <strong>⋯</strong>) → <strong>Apps</strong> → <strong>Install PureCap</strong>.</li>
                      <li>Confirm <strong>Install</strong> to launch PureCap as a standalone desktop window with Start Menu & taskbar pinning.</li>
                    </ol>
                  </div>
                )}

                {selectedPlatform === "mac" && (
                  <div className="pwa-steps">
                    <h3>Mac (Safari, Chrome, or Edge)</h3>
                    <ol>
                      <li><strong>Safari (macOS Sonoma+):</strong> Click <strong>File → Add to Dock</strong> in the menu bar (or the Share button → <strong>Add to Dock</strong>), then click <strong>Add</strong>.</li>
                      <li><strong>Chrome / Edge:</strong> {showNativeButton ? "Click the Install PureCap button above, or click the Install icon in the address bar." : "Click the Install icon in the right side of the address bar (or menu → Cast, save, and share → Install PureCap)."}</li>
                    </ol>
                  </div>
                )}

                {selectedPlatform === "iphone" && (
                  <div className="pwa-steps">
                    <h3>iPhone & iPad (iOS Safari)</h3>
                    <ol>
                      <li>Open the PureCap homepage in <strong>Safari</strong>.</li>
                      <li>Tap <strong>Share</strong> <Share size={14} style={{ verticalAlign: "-2px" }} aria-hidden="true" /> in the toolbar or menu.</li>
                      <li>Choose <strong>Add to Home Screen</strong>. Enable <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li>
                    </ol>
                    <button type="button" className="button secondary small" onClick={copyInstallUrl}>
                      {copiedUrl ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                      {copiedUrl ? "Link copied for Safari" : "Copy URL to open in Safari"}
                    </button>
                  </div>
                )}
              </>
            )}

            {installFeedback && <p className="notice" role="status">{installFeedback}</p>}

            <ul className="pwa-benefits">
              <li><Sparkles size={14} aria-hidden="true" /> Home-screen & Dock icon</li>
              <li><Smartphone size={14} aria-hidden="true" /> Standalone app-like UI</li>
              <li><RefreshCw size={14} aria-hidden="true" /> Automatic background updates</li>
            </ul>
          </div>
        </div>
      </dialog>
    </PwaContext.Provider>
  );
}

function usePwaInstall() {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error("PwaProvider is required.");
  return ctx;
}

export function InstallAppButton({ className = "button secondary small", label = "Install App" }: { className?: string; label?: string }) {
  const { isInstalled, openModal, detectedPlatform } = usePwaInstall();
  if (isInstalled) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={() => openModal(detectedPlatform)}
      aria-label="Install PureCap app"
    >
      <Download size={15} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

import { useEffect, useRef, useState } from "react";

type SendMode = "text" | "voice";
type Phase = "idle" | "to-cloud" | "at-cloud" | "from-cloud" | "direct" | "delivered";

const MINI_BARS = [30, 58, 82, 46, 92, 68, 40, 76, 54, 88, 38, 62];

export function AirplaneDemo() {
  // Default both ON so SSR / no-JS / reduced-motion immediately show the direct offline state
  const [airA, setAirA] = useState(true);
  const [airB, setAirB] = useState(true);
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<SendMode>("text");
  const [receivedCount, setReceivedCount] = useState(1);
  const [lastKind, setLastKind] = useState<SendMode>("text");
  const timersRef = useRef<number[]>([]);

  const bothOffline = airA && airB;
  const bothOnline = !airA && !airB;
  const isBusy = phase !== "idle" && phase !== "delivered";

  const clearTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const triggerSend = (nextMode: SendMode) => {
    if (isBusy) return;
    clearTimers();
    setMode(nextMode);
    setLastKind(nextMode);

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduced) {
      setPhase("delivered");
      setReceivedCount((c) => c + 1);
      schedule(() => setPhase("idle"), 1400);
      return;
    }

    if (bothOffline) {
      setPhase("direct");
      schedule(() => {
        setPhase("delivered");
        setReceivedCount((c) => c + 1);
      }, 720);
      schedule(() => setPhase("idle"), 2400);
    } else {
      setPhase("to-cloud");
      schedule(() => setPhase("at-cloud"), 520);
      schedule(() => setPhase("from-cloud"), 980);
      schedule(() => {
        setPhase("delivered");
        setReceivedCount((c) => c + 1);
      }, 1500);
      schedule(() => setPhase("idle"), 2900);
    }
  };

  const togglePhone = (which: "A" | "B") => {
    clearTimers();
    setPhase("idle");
    if (which === "A") setAirA((v) => !v);
    else setAirB((v) => !v);
  };

  const caption = bothOffline
    ? phase === "direct"
      ? "Sending straight from phone to phone…"
      : "Straight from phone to phone. No internet, no server."
    : bothOnline
      ? "Ordinary chat apps bounce every message through a cloud server."
      : "Turn on Airplane mode on both phones to test direct offline delivery.";

  return (
    <div
      className="airplane-demo"
      data-offline={bothOffline ? "true" : "false"}
      data-phase={phase}
    >
      <div className="airplane-stage">
        {/* Cloud server node (fades cleanly when both phones are in Airplane mode) */}
        <div
          className="cloud-layer"
          aria-hidden="true"
        >
          <div className="cloud-node">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
            </svg>
            <span>Cloud server</span>
          </div>
        </div>

        {/* SVG connection paths */}
        <svg
          className="demo-paths"
          viewBox="0 0 640 220"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* Dashed cloud paths */}
          <path className="demo-path-cloud" d="M 155 128 Q 210 46 320 42" />
          <path className="demo-path-cloud" d="M 485 128 Q 430 46 320 42" />

          {/* Direct phone-to-phone solid link */}
          <path className="demo-path-direct" d="M 205 144 L 435 144" />
        </svg>

        {/* Moving packet pill */}
        <div
          className={`demo-packet demo-packet--${phase}`}
          aria-hidden="true"
        >
          {mode === "voice" ? (
            <span className="packet-wave">
              <i />
              <i />
              <i />
              <i />
            </span>
          ) : (
            <span>Hey!</span>
          )}
        </div>

        {/* Phone A */}
        <div className="mini-phone">
          <div className="mini-phone-bar">
            <span>9:41</span>
            <span className="mini-status-glyph" aria-hidden="true">
              {airA ? (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                  <path d="M1.42 9a16 16 0 0 1 21.16 0" />
                  <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                  <line x1="12" y1="20" x2="12.01" y2="20" />
                </svg>
              )}
            </span>
          </div>
          <div className="mini-phone-screen">
            <div className="mini-peer-label">Phone A · You</div>
            <div className="mini-bubble mini-bubble--out">
              {lastKind === "voice" ? (
                <span className="mini-voice-row">
                  <span className="mini-play-dot" />
                  <span className="mini-bars">
                    {MINI_BARS.map((h, i) => (
                      <i key={i} style={{ height: `${h}%` }} />
                    ))}
                  </span>
                </span>
              ) : (
                "Meet at gate 4?"
              )}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={airA}
              aria-label="Phone A Airplane mode"
              className="mini-switch"
              onClick={() => togglePhone("A")}
            >
              <span>Airplane</span>
              <span className="switch-track" data-on={airA ? "true" : "false"}>
                <span className="switch-thumb" />
              </span>
            </button>
          </div>
        </div>

        {/* Phone B */}
        <div className="mini-phone">
          <div className="mini-phone-bar">
            <span>9:41</span>
            <span className="mini-status-glyph" aria-hidden="true">
              {airB ? (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                  <path d="M1.42 9a16 16 0 0 1 21.16 0" />
                  <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                  <line x1="12" y1="20" x2="12.01" y2="20" />
                </svg>
              )}
            </span>
          </div>
          <div className="mini-phone-screen">
            <div className="mini-peer-label">Phone B · Friend</div>
            <div
              className={`mini-bubble mini-bubble--in ${phase === "delivered" ? "is-arrived" : ""}`}
            >
              {lastKind === "voice" ? (
                <span className="mini-voice-row">
                  <span className="mini-play-dot" />
                  <span className="mini-bars">
                    {MINI_BARS.map((h, i) => (
                      <i key={i} style={{ height: `${h}%` }} />
                    ))}
                  </span>
                </span>
              ) : (
                "Meet at gate 4?"
              )}
              <span className="mini-ticks" aria-hidden="true">
                {bothOffline ? "✓✓" : "✓"}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={airB}
              aria-label="Phone B Airplane mode"
              className="mini-switch"
              onClick={() => togglePhone("B")}
            >
              <span>Airplane</span>
              <span className="switch-track" data-on={airB ? "true" : "false"}>
                <span className="switch-thumb" />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Controls & live caption */}
      <div className="demo-footer">
        <div className="demo-actions">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={isBusy}
            onClick={() => triggerSend("text")}
          >
            Send a message
          </button>
          <button
            type="button"
            className="btn btn-sm btn-white"
            disabled={isBusy}
            onClick={() => triggerSend("voice")}
          >
            Send a voice note
          </button>
        </div>
        <p className="demo-caption" aria-live="polite">
          {caption}
          <span className="demo-count"> · {receivedCount} delivered</span>
        </p>
      </div>
    </div>
  );
}

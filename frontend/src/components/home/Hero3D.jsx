import { Component, Suspense, lazy, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useReducedMotion } from "framer-motion";

/**
 * Loads the 3D scene only when the browser can draw it, as its own download
 * after the page, and stops it animating while it is scrolled out of view or
 * when the system asks for reduced motion. Anything else (no WebGL, an error,
 * still loading) shows the flat picture below.
 */

const HeroScene = lazy(() => import("./HeroScene"));

let webglSupport = null;
function detectWebGL() {
  if (webglSupport !== null) return webglSupport;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    webglSupport = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}
const noSubscription = () => () => {};

/** The same picture, flat: a bag with a parcel and a coin beside it. */
function HeroStill() {
  return (
    <div className="absolute inset-0 grid place-items-center" aria-hidden>
      <svg viewBox="0 0 400 400" className="h-[80%] w-[80%]" fill="none">
        <defs>
          <linearGradient id="se-bag" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#6d28d9" />
          </linearGradient>
        </defs>
        <ellipse cx="200" cy="330" rx="110" ry="14" fill="#1e1b4b" opacity="0.18" />
        <path d="M160 130 a40 40 0 0 1 80 0" stroke="#e0e7ff" strokeWidth="9" strokeLinecap="round" />
        <rect x="118" y="128" width="164" height="196" rx="16" fill="url(#se-bag)" />
        <rect x="114" y="122" width="172" height="18" rx="6" fill="#8b5cf6" />
        <circle cx="200" cy="222" r="30" fill="#fff" />
        <circle cx="200" cy="222" r="17" stroke="#3b82f6" strokeWidth="7" />
        <rect x="292" y="96" width="62" height="62" rx="8" fill="#3b82f6" transform="rotate(14 323 127)" />
        <path d="M296 127 h54 M323 100 v54" stroke="#fff" strokeWidth="7" transform="rotate(14 323 127)" />
        <ellipse cx="84" cy="262" rx="26" ry="26" fill="#fbbf24" />
        <ellipse cx="84" cy="262" rx="15" ry="15" stroke="#f59e0b" strokeWidth="4" />
      </svg>
    </div>
  );
}

class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <HeroStill /> : this.props.children;
  }
}

export default function Hero3D({ className = "" }) {
  const box = useRef(null);
  const [inView, setInView] = useState(true);
  const reducedMotion = useReducedMotion();
  const webgl = useSyncExternalStore(noSubscription, detectWebGL, () => null);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { rootMargin: "80px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} className={`relative ${className}`} aria-hidden>
      <div className="pointer-events-none absolute inset-[14%] rounded-full bg-white/25 blur-3xl dark:bg-indigo-400/20" />
      {webgl ? (
        <SceneBoundary>
          <Suspense fallback={<HeroStill />}>
            <HeroScene animate={inView && !reducedMotion} />
          </Suspense>
        </SceneBoundary>
      ) : (
        <HeroStill />
      )}
    </div>
  );
}

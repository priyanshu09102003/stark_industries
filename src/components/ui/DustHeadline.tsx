"use client";

import { useEffect, useRef, useState } from "react";

interface DustLine {
  text: string;
  accent?: boolean;
}

interface DustHeadlineProps {
  lines: DustLine[];
  visible: boolean;
  sizeClassName: string;
  className?: string;
  letterStaggerMs?: number;
  letterDurationMs?: number;
  foregroundColor?: string;
  accentColor?: string;
}

type Particle = {
  hx: number;
  hy: number;
  charIndex: number;
  angle: number;
  dist: number;
  size: number;
  glint: number;
};

type LineData = {
  particles: Particle[];
  width: number;
  height: number;
  y: number;
  color: string;
  charCount: number;
};

function parseRgb(input: string): [number, number, number] {
  const m = input.match(/(\d+(?:\.\d+)?)/g);
  if (!m || m.length < 3) return [228, 228, 231];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}

function mixWithWhite(rgb: [number, number, number], amt: number) {
  const [r, g, b] = rgb;
  return `rgb(${Math.round(r + (255 - r) * amt)}, ${Math.round(
    g + (255 - g) * amt,
  )}, ${Math.round(b + (255 - b) * amt)})`;
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function DustHeadline({
  lines,
  visible,
  sizeClassName,
  className = "",
  letterStaggerMs = 110,
  letterDurationMs = 700,
  foregroundColor = "#e4e4e7",
  accentColor = "#d4a22f",
}: DustHeadlineProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mirrorRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const linesDataRef = useRef<LineData[]>([]);
  const [boxSize, setBoxSize] = useState({ width: 0, height: 0 });

  const [phase, setPhase] = useState<"shown" | "hidden" | "transitioning">(
    visible ? "shown" : "hidden",
  );
  const prevVisibleRef = useRef(visible);
  const transitionFromRef = useRef(visible ? 1 : 0);
  const transitionToRef = useRef(visible ? 1 : 0);
  const transitionStartRef = useRef<number | null>(null);
  const phaseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const totalDurationRef = useRef(letterDurationMs);

  const measure = () => {
    const container = containerRef.current;
    if (!container) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let maxWidth = 0;
    let totalHeight = 0;
    let maxCharCount = 1;
    const newLines: LineData[] = [];

    lines.forEach((line, i) => {
      const mirror = mirrorRefs.current[i];
      if (!mirror) return;
      const cs = getComputedStyle(mirror);
      const fontSize = parseFloat(cs.fontSize) || 16;
      const lineHeight = parseFloat(cs.lineHeight) || fontSize * 1.1;
      const fontWeight = cs.fontWeight || "600";
      const fontFamily = cs.fontFamily || "system-ui, sans-serif";
      const color = line.accent ? accentColor : cs.color || foregroundColor;

      // Real rendered width (accounts for the DOM's actual letter-spacing/tracking),
      // used only to size the canvas box — the actual glyph placement below is
      // computed manually so it matches this exactly.
      const rect = mirror.getBoundingClientRect();
      const textWidth = Math.max(1, rect.width);

      // Canvas fillText ignores CSS letter-spacing entirely, so `tracking-tighter`
      // (a negative letter-spacing) was previously invisible to the sampler — the
      // offscreen text rendered wider/looser than the real DOM text, which is why
      // the dust cloud didn't line up with where the crisp letters actually sit.
      const letterSpacingRaw = cs.letterSpacing;
      const letterSpacingPx =
        letterSpacingRaw === "normal" ? 0 : parseFloat(letterSpacingRaw) || 0;

      const chars = line.text.split("");
      maxCharCount = Math.max(maxCharCount, chars.length);

      const off = document.createElement("canvas");
      off.width = Math.ceil(textWidth * dpr);
      off.height = Math.ceil(lineHeight * dpr);
      const octx = off.getContext("2d");
      if (!octx) return;
      octx.scale(dpr, dpr);
      octx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
      octx.fillStyle = "#fff";
      octx.textBaseline = "top";
      const verticalPad = Math.max(0, (lineHeight - fontSize) / 2);

      // Draw one character at a time, manually advancing the cursor by that
      // character's measured width PLUS the real letter-spacing — this is what
      // makes the sampled bitmap match the real tracked/tightened text exactly.
      let cursorX = 0;
      const boundaries: number[] = [0];
      for (const ch of chars) {
        octx.fillText(ch, cursorX, verticalPad);
        const chWidth = octx.measureText(ch).width;
        cursorX += chWidth + letterSpacingPx;
        boundaries.push(cursorX);
      }

      const imgData = octx.getImageData(0, 0, off.width, off.height);
      const step = Math.max(2.2, Math.round(fontSize / 11));
      const particles: Particle[] = [];

      const findCharIndex = (x: number) => {
        for (let ci = 0; ci < boundaries.length - 1; ci++) {
          if (x >= boundaries[ci] && x < boundaries[ci + 1]) return ci;
        }
        return Math.max(0, chars.length - 1);
      };

      for (let y = 0; y < off.height; y += step * dpr) {
        for (let x = 0; x < off.width; x += step * dpr) {
          const idx = (Math.floor(y) * off.width + Math.floor(x)) * 4;
          if (imgData.data[idx + 3] > 120) {
            const hx = x / dpr;
            const hy = y / dpr;
            const charIndex = findCharIndex(hx);
            const bigFleck = Math.random() < 0.12;
            particles.push({
              hx,
              hy,
              charIndex,
              angle: -Math.PI / 2 + (Math.random() - 0.5) * 1.1,
              dist: 40 + Math.random() * 90,
              size: bigFleck ? 2.4 + Math.random() * 2 : 1 + Math.random() * 1.5,
              glint: Math.random(),
            });
          }
        }
      }

      newLines.push({
        particles,
        width: textWidth,
        height: lineHeight,
        y: totalHeight,
        color,
        charCount: chars.length,
      });
      maxWidth = Math.max(maxWidth, textWidth);
      totalHeight += lineHeight;
    });

    linesDataRef.current = newLines;
    totalDurationRef.current = (maxCharCount - 1) * letterStaggerMs + letterDurationMs;
    setBoxSize({ width: maxWidth, height: totalHeight });
  };

  useEffect(() => {
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(measure);
      return () => cancelAnimationFrame(raf2);
    });
    const onResize = () => requestAnimationFrame(measure);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf1);
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, sizeClassName, letterStaggerMs, letterDurationMs]);

  useEffect(() => {
    if (prevVisibleRef.current === visible) return;
    prevVisibleRef.current = visible;

    if (phaseTimeoutRef.current) clearTimeout(phaseTimeoutRef.current);
    transitionFromRef.current = phase === "hidden" ? 0 : phase === "shown" ? 1 : transitionFromRef.current;
    transitionToRef.current = visible ? 1 : 0;
    transitionStartRef.current = null;
    setPhase("transitioning");

    phaseTimeoutRef.current = setTimeout(() => {
      setPhase(visible ? "shown" : "hidden");
    }, totalDurationRef.current + 60);

    return () => {
      if (phaseTimeoutRef.current) clearTimeout(phaseTimeoutRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (phase !== "transitioning") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf: number;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const totalDuration = totalDurationRef.current;

    const render = (ts: number) => {
      if (transitionStartRef.current === null) transitionStartRef.current = ts;
      const elapsed = ts - transitionStartRef.current;

      const w = boxSize.width;
      const h = boxSize.height;
      const targetW = Math.max(1, Math.ceil(w * dpr));
      const targetH = Math.max(1, Math.ceil(h * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const from = transitionFromRef.current;
        const to = transitionToRef.current;
        const direction = to > from ? 1 : -1;

        for (const line of linesDataRef.current) {
          const [r, g, b] = parseRgb(line.color);
          for (const p of line.particles) {
            const orderIndex = direction === 1 ? p.charIndex : line.charCount - 1 - p.charIndex;
            const letterStart = orderIndex * letterStaggerMs;
            const localT = Math.max(
              0,
              Math.min(1, (elapsed - letterStart) / letterDurationMs),
            );
            const eased = easeInOutCubic(localT);
            const value = from + (to - from) * eased;
            const scatter = 1 - value;

            const px = p.hx + Math.cos(p.angle) * p.dist * scatter;
            const py = line.y + p.hy + Math.sin(p.angle) * p.dist * scatter;
            const alpha = Math.max(0, Math.min(1, value));
            if (alpha <= 0.02) continue;

            ctx.globalAlpha = alpha;
            ctx.fillStyle = mixWithWhite([r, g, b], p.glint * 0.4 * scatter + 0.04);
            ctx.beginPath();
            ctx.arc(px, py, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }

      if (elapsed < totalDuration) {
        raf = requestAnimationFrame(render);
      }
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [phase, boxSize, letterStaggerMs, letterDurationMs]);

  const fullText = lines.map((l) => l.text).join(" ");

  return (
    <div
      ref={containerRef}
      className={`relative ${className}`}
      style={{ width: boxSize.width || undefined, height: boxSize.height || undefined }}
    >
      <span className="sr-only">{fullText}</span>

      <div
        aria-hidden
        style={{ opacity: phase === "shown" ? 1 : 0, pointerEvents: phase === "shown" ? "auto" : "none" }}
      >
        {lines.map((line, i) => (
          <div key={i} className={sizeClassName} style={{ color: line.accent ? accentColor : undefined }}>
            {line.text}
          </div>
        ))}
      </div>

      <canvas
        ref={canvasRef}
        aria-hidden
        className="pointer-events-none absolute left-0 top-0"
        style={{ display: phase === "transitioning" ? "block" : "none" }}
      />

      <div
        aria-hidden
        style={{ position: "absolute", visibility: "hidden", top: -9999, left: -9999, whiteSpace: "nowrap" }}
      >
        {lines.map((line, i) => (
          <span
            key={i}
            ref={(el) => {
              mirrorRefs.current[i] = el;
            }}
            className={sizeClassName}
          >
            {line.text}
          </span>
        ))}
      </div>
    </div>
  );
}
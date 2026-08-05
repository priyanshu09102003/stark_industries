"use client";

import { useEffect, useRef, useState } from "react";

interface DustTextProps {
  text: string;
  visible: boolean;
  width: number;
  fontSize?: number;
  lineHeight?: number;
  color?: string;
  fontFamily?: string;
  fontWeight?: string | number;
  align?: "left" | "center";
  gap?: number;
  durationMs?: number;
}

type Particle = { hx: number; hy: number; ang: number; dist: number; r: number };

export function DustText({
  text,
  visible,
  width,
  fontSize = 20,
  lineHeight = 1.35,
  color = "#e4e4e7",
  fontFamily = "system-ui, sans-serif",
  fontWeight = 500,
  align = "left",
  gap = 3,
  durationMs = 650,
}: DustTextProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const canvasHeightRef = useRef(fontSize * 2);
  const progressRef = useRef(visible ? 1 : 0);
  const targetRef = useRef(visible ? 1 : 0);
  const transitionStartRef = useRef<number | null>(null);
  const transitionFromRef = useRef(progressRef.current);
  const [, bump] = useState(0);

  // Build the particle field whenever the text/box/font changes
  useEffect(() => {
    if (!width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mcanvas = document.createElement("canvas");
    const mctx = mcanvas.getContext("2d");
    if (!mctx) return;
    mctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;

    const words = text.split(" ");
    const lines: string[] = [];
    let current = "";
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (current && mctx.measureText(test).width > width) {
        lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);

    const lh = fontSize * lineHeight;
    const totalHeight = Math.max(lh, lines.length * lh);
    canvasHeightRef.current = totalHeight;

    const off = document.createElement("canvas");
    off.width = Math.ceil(width * dpr);
    off.height = Math.ceil(totalHeight * dpr);
    const octx = off.getContext("2d");
    if (!octx) return;
    octx.scale(dpr, dpr);
    octx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    octx.fillStyle = "#fff";
    octx.textBaseline = "top";
    lines.forEach((line, i) => {
      const lineWidth = octx.measureText(line).width;
      const x = align === "center" ? (width - lineWidth) / 2 : 0;
      octx.fillText(line, x, i * lh);
    });

    const imgData = octx.getImageData(0, 0, off.width, off.height);
    const particles: Particle[] = [];
    const step = Math.max(2, gap) * dpr;
    for (let y = 0; y < off.height; y += step) {
      for (let x = 0; x < off.width; x += step) {
        const idx = (Math.floor(y) * off.width + Math.floor(x)) * 4;
        if (imgData.data[idx + 3] > 128) {
          particles.push({
            hx: x / dpr,
            hy: y / dpr,
            ang: Math.random() * Math.PI * 2,
            dist: 16 + Math.random() * 46,
            r: Math.max(1, gap * 0.4),
          });
        }
      }
    }
    particlesRef.current = particles;
    bump((n) => n + 1);
  }, [text, width, fontSize, lineHeight, fontFamily, fontWeight, align, gap]);

  // Kick off a new transition whenever `visible` flips
  useEffect(() => {
    transitionFromRef.current = progressRef.current;
    targetRef.current = visible ? 1 : 0;
    transitionStartRef.current = null;
  }, [visible]);

  // Continuous render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf: number;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const render = (ts: number) => {
      const h = canvasHeightRef.current;
      const targetW = Math.ceil(width * dpr);
      const targetH = Math.ceil(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${h}px`;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        raf = requestAnimationFrame(render);
        return;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, h);

      if (transitionStartRef.current === null) transitionStartRef.current = ts;
      const elapsed = ts - transitionStartRef.current;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const from = transitionFromRef.current;
      const to = targetRef.current;
      const progress = from + (to - from) * eased;
      progressRef.current = progress;

      for (const p of particlesRef.current) {
        const scatterX = Math.cos(p.ang) * p.dist;
        const scatterY = Math.sin(p.ang) * p.dist - 10;
        const px = p.hx + scatterX * (1 - progress);
        const py = p.hy + scatterY * (1 - progress);
        const alpha = Math.max(0, Math.min(1, progress));
        if (alpha <= 0.02) continue;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [width, color, durationMs]);

  return <canvas ref={canvasRef} aria-hidden style={{ display: "block" }} />;
}

/** Measures its own container and renders DustText at that width; keeps real text for screen readers. */
export function DustQuote({
  text,
  visible,
  fontSize = 20,
}: {
  text: string;
  visible: boolean;
  fontSize?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) setWidth(entry.contentRect.width);
    });
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="w-full">
      {width > 0 && (
        <DustText
          text={text}
          visible={visible}
          width={width}
          fontSize={fontSize}
          lineHeight={1.3}
          color="#e4e4e7"
          fontWeight={500}
          fontFamily="var(--font-geist-sans), system-ui, sans-serif"
        />
      )}
      <span className="sr-only">{text}</span>
    </div>
  );
}
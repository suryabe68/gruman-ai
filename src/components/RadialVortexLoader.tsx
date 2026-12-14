"use client";

import React, { useEffect, useRef } from "react";

interface RadialVortexLoaderProps {
  size?: number;
  className?: string;
}

export const RadialVortexLoader: React.FC<RadialVortexLoaderProps> = ({
  size = 400, // 240-லிருந்து 400 ஆகப் பெரிதாக்கப்பட்டுள்ளது
  className = "",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let time = 0;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    // Pure Lemon Yellow palette only
    const LEMON_RGB = "254, 240, 65";
    const LEMON_BRIGHT_RGB = "255, 250, 130";

    const numRings = 62;
    const pointsPerRing = 96;
    const baseRadius = size * 0.41; // Orb-ன் அளவு பெரிதாகத் தெரிய 0.34-லிருந்து 0.41 ஆக மாற்றப்பட்டுள்ளது

    const render = () => {
      time += 0.018;

      ctx.clearRect(0, 0, size, size);
      ctx.globalCompositeOperation = "lighter";

      const cx = size / 2;
      const cy = size / 2;

      for (let i = 0; i < numRings; i++) {
        const v = (i / numRings) * Math.PI;
        const sinV = Math.sin(v);
        const cosV = Math.cos(v);

        ctx.beginPath();

        for (let j = 0; j <= pointsPerRing; j++) {
          const u = (j / pointsPerRing) * Math.PI * 2;

          const wave1 = Math.sin(u * 3 + time * 1.4 + v * 4) * 0.13;
          const wave2 = Math.cos(v * 5 - time * 1.1 + u * 2) * 0.10;
          const flare =
            Math.pow(Math.abs(cosV), 3) *
            Math.sin(u * 4 + time * 2) *
            0.14;

          const r = baseRadius * (1 + wave1 + wave2 + flare);

          const x = r * sinV * Math.cos(u);
          const y = r * cosV;
          const z = r * sinV * Math.sin(u);

          const rotY = time * 0.45;
          const x1 = x * Math.cos(rotY) - z * Math.sin(rotY);
          const z1 = x * Math.sin(rotY) + z * Math.cos(rotY);

          const rotX = Math.sin(time * 0.3) * 0.35;
          const y2 = y * Math.cos(rotX) - z1 * Math.sin(rotX);
          const z2 = y * Math.sin(rotX) + z1 * Math.cos(rotX);

          const fov = size * 1.6;
          const scale = fov / (fov + z2);
          const px = cx + x1 * scale;
          const py = cy + y2 * scale;

          if (j === 0) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        }

        const edgeGlow = Math.pow(Math.abs(cosV), 1.5);
        const alpha = 0.05 + edgeGlow * 0.14;

        ctx.strokeStyle =
          edgeGlow > 0.65
            ? `rgba(${LEMON_BRIGHT_RGB}, ${alpha})`
            : `rgba(${LEMON_RGB}, ${alpha})`;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      ctx.globalCompositeOperation = "source-over";
      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [size]);

  return (
    <div
      className={`inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        className="block"
      />
    </div>
  );
};

export default RadialVortexLoader;
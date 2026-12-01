"use client";

import { useEffect, useRef, useState } from "react";
import Lightbox from "@/components/gallery/Lightbox";
import Polaroid from "@/components/gallery/Polaroid";

const PIECES = [
  { id: 0,  title: "Cassette",     medium: "Digital",  year: "2024", src: "/art/01-cassette.jpg",    w: 160, h: 200, x: 40,  y: 50,  rotate: -2.2 },
  { id: 1,  title: "Sakura",       medium: "Digital",  year: "2024", src: "/art/02-sakura.png",       w: 140, h: 190, x: 280, y: 30,  rotate:  1.8 },
  { id: 2,  title: "Photographer", medium: "Digital",  year: "2024", src: "/art/03-photographer.jpg", w: 165, h: 200, x: 500, y: 60,  rotate: -1.5 },
  { id: 3,  title: "Arcane",       medium: "Digital",  year: "2023", src: "/art/04-arcane.png",       w: 175, h: 200, x: 750, y: 40,  rotate:  2.0 },
  { id: 4,  title: "Sparkle",      medium: "Digital",  year: "2023", src: "/art/05-sparkle.jpg",      w: 145, h: 195, x: 60,  y: 310, rotate:  1.2 },
  { id: 5,  title: "Crimson",      medium: "Digital",  year: "2023", src: "/art/06-crimson.png",      w: 160, h: 205, x: 290, y: 290, rotate: -1.8 },
  { id: 6,  title: "Summer",       medium: "Digital",  year: "2023", src: "/art/07-summer.png",       w: 160, h: 200, x: 520, y: 300, rotate:  1.0 },
  { id: 7,  title: "Objects",      medium: "Digital",  year: "2022", src: "/art/08-objects.png",      w: 200, h: 155, x: 750, y: 310, rotate: -2.5 },
  { id: 8,  title: "Daydream",     medium: "Digital",  year: "2022", src: "/art/09-daydream.png",     w: 175, h: 175, x: 40,  y: 570, rotate:  2.2 },
  { id: 9,  title: "Glitch",       medium: "Digital",  year: "2022", src: "/art/10-glitch.png",       w: 145, h: 195, x: 290, y: 560, rotate: -1.2 },
  { id: 10, title: "Dock",         medium: "Digital",  year: "2022", src: "/art/11-dock.png",         w: 150, h: 205, x: 510, y: 575, rotate:  1.6 },
  { id: 11, title: "Rainy City",   medium: "Digital",  year: "2022", src: "/art/12-rainy-city.png",   w: 165, h: 200, x: 750, y: 565, rotate: -2.0 },
  { id: 12, title: "Dancer",       medium: "Digital",  year: "2021", src: "/art/13-dancer.jpg",       w: 130, h: 210, x: 60,  y: 840, rotate:  1.4 },
  { id: 13, title: "Commute",      medium: "Digital",  year: "2021", src: "/art/14-commute.jpg",      w: 155, h: 200, x: 270, y: 830, rotate: -1.6 },
  { id: 14, title: "Galaxy",       medium: "Digital",  year: "2021", src: "/art/15-galaxy.png",       w: 170, h: 200, x: 500, y: 845, rotate:  2.4 },
  { id: 15, title: "Space Dive",   medium: "Digital",  year: "2021", src: "/art/16-space-dive.png",   w: 165, h: 205, x: 750, y: 835, rotate: -1.0 },
  { id: 16, title: "Light",        medium: "Digital",  year: "2021", src: "/art/17-light.png",        w: 155, h: 205, x: 140, y: 1110, rotate:  1.8 },
  { id: 17, title: "Cafe",         medium: "Digital",  year: "2021", src: "/art/18-cafe.jpg",         w: 160, h: 210, x: 400, y: 1100, rotate: -2.2 },
];

export default function ArtGalleryWindow() {
  const [pan, setPan] = useState({ x: 40, y: 30 });
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [grabbing, setGrabbing] = useState(false);

  const isPanning = useRef(false);
  const hasDragged = useRef(false);
  const origin = useRef({ mx: 0, my: 0, px: 0, py: 0 });

  // ── canvas pan (mouse) ───────────────────────────────────────────
  const onCanvasDown = (e: React.MouseEvent) => {
    isPanning.current = true;
    hasDragged.current = false;
    origin.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
    setGrabbing(true);
  };

  const onCanvasTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    isPanning.current = true;
    hasDragged.current = false;
    origin.current = { mx: t.clientX, my: t.clientY, px: pan.x, py: pan.y };
    setGrabbing(true);
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isPanning.current) return;
      const dx = e.clientX - origin.current.mx;
      const dy = e.clientY - origin.current.my;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) hasDragged.current = true;
      setPan({ x: origin.current.px + dx, y: origin.current.py + dy });
    };
    const onUp = () => { isPanning.current = false; setGrabbing(false); };

    const onTouchMove = (e: TouchEvent) => {
      if (!isPanning.current) return;
      e.preventDefault();
      const t = e.touches[0];
      setPan({ x: origin.current.px + t.clientX - origin.current.mx, y: origin.current.py + t.clientY - origin.current.my });
    };
    const onTouchEnd = () => { isPanning.current = false; setGrabbing(false); };

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
    };
  }, []);


  const openPiece = (idx: number) => setLightbox(idx);

  return (
    <div className="relative h-full overflow-hidden select-none bg-background">

      {/* ── infinite canvas ── */}
      <div
        className="absolute inset-0"
        style={{ cursor: grabbing ? "grabbing" : "grab" }}
        onMouseDown={onCanvasDown}
        onTouchStart={onCanvasTouchStart}
      >
        <div
          style={{
            position: "absolute",
            width: 1050,
            height: 1400,
            transform: `translate(${pan.x}px, ${pan.y}px)`,
            willChange: "transform",
          }}
        >
          {PIECES.map((piece, idx) => (
            <button
              key={piece.id}
              data-piece
              onClick={() => { if (!hasDragged.current) openPiece(idx) }}
              className="absolute group focus:outline-none"
              style={{
                left: piece.x,
                top: piece.y,
                transform: `rotate(${piece.rotate}deg)`,
                cursor: "pointer",
              }}
            >
              {/* polaroid card */}
              <Polaroid
                src={piece.src}
                alt={piece.title}
                width={piece.w}
                height={piece.h}
                title={piece.title}
                meta={`${piece.medium} · ${piece.year}`}
                className="transition-transform duration-150 group-hover:-translate-y-1"
              />
            </button>
          ))}
        </div>
      </div>

      {/* hint */}
      <p className="absolute bottom-2 right-3 font-mono text-[9px] pointer-events-none" style={{ color: "var(--brand-primary)", opacity: 0.25 }}>
        drag to pan · click to view
      </p>

      {/* ── lightbox ── */}
      {lightbox !== null && (
        <Lightbox
          items={PIECES.map((p) => ({ src: p.src, title: p.title, meta: `${p.medium} · ${p.year}`, w: p.w, h: p.h }))}
          index={lightbox}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}

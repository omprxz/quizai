'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, Check } from 'lucide-react';

const VIEWPORT_SIZE = 260;
const OUTPUT_SIZE = 256;

export default function AvatarCropModal({ imageSrc, onCancel, onCropComplete }) {
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const dragStartRef = useRef(null);

  const [loaded, setLoaded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!imageSrc) return;
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setLoaded(true);
    };
    img.src = imageSrc;
  }, [imageSrc]);

  const getDrawMetrics = useCallback(() => {
    const img = imgRef.current;
    if (!img) return null;
    const baseScale = Math.max(VIEWPORT_SIZE / img.width, VIEWPORT_SIZE / img.height);
    const scale = baseScale * zoom;
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const maxOffsetX = Math.max(0, (drawW - VIEWPORT_SIZE) / 2);
    const maxOffsetY = Math.max(0, (drawH - VIEWPORT_SIZE) / 2);
    const clampedX = Math.max(-maxOffsetX, Math.min(maxOffsetX, offset.x));
    const clampedY = Math.max(-maxOffsetY, Math.min(maxOffsetY, offset.y));
    const dx = (VIEWPORT_SIZE - drawW) / 2 + clampedX;
    const dy = (VIEWPORT_SIZE - drawH) / 2 + clampedY;
    return { img, drawW, drawH, dx, dy, maxOffsetX, maxOffsetY };
  }, [zoom, offset]);

  useEffect(() => {
    if (!loaded || !canvasRef.current) return;
    const metrics = getDrawMetrics();
    if (!metrics) return;
    const ctx = canvasRef.current.getContext('2d');
    ctx.clearRect(0, 0, VIEWPORT_SIZE, VIEWPORT_SIZE);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, VIEWPORT_SIZE, VIEWPORT_SIZE);
    ctx.drawImage(metrics.img, metrics.dx, metrics.dy, metrics.drawW, metrics.drawH);
  }, [loaded, getDrawMetrics]);

  const handlePointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startOffset: { ...offset },
    };
  };

  const handlePointerMove = (e) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const metrics = getDrawMetrics();
    if (!metrics) return;
    setOffset({
      x: Math.max(
        -metrics.maxOffsetX,
        Math.min(metrics.maxOffsetX, dragStartRef.current.startOffset.x + dx)
      ),
      y: Math.max(
        -metrics.maxOffsetY,
        Math.min(metrics.maxOffsetY, dragStartRef.current.startOffset.y + dy)
      ),
    });
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  const handleApply = () => {
    const metrics = getDrawMetrics();
    if (!metrics) return;
    const out = document.createElement('canvas');
    out.width = OUTPUT_SIZE;
    out.height = OUTPUT_SIZE;
    const ctx = out.getContext('2d');
    const ratio = OUTPUT_SIZE / VIEWPORT_SIZE;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.drawImage(
      metrics.img,
      metrics.dx * ratio,
      metrics.dy * ratio,
      metrics.drawW * ratio,
      metrics.drawH * ratio
    );

    let dataUrl = out.toDataURL('image/webp', 0.88);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = out.toDataURL('image/jpeg', 0.88);
    }
    onCropComplete(dataUrl);
  };

  if (!imageSrc) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-crop-title"
    >
      <div className="bg-base-100 border border-base-300 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-base-300">
          <div>
            <h2 id="avatar-crop-title" className="text-base font-bold">
              Crop Profile Photo (1:1 Square)
            </h2>
            <p className="text-xs text-base-content/65">
              Drag to reposition and adjust zoom before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="btn btn-ghost btn-sm btn-circle"
            aria-label="Cancel crop"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4">
          <div className="relative rounded-2xl overflow-hidden border-2 border-primary/40 shadow-inner touch-none cursor-grab active:cursor-grabbing">
            <canvas
              ref={canvasRef}
              width={VIEWPORT_SIZE}
              height={VIEWPORT_SIZE}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="block"
            />
            {/* Square + subtle circle framing guide */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 border border-white/40 rounded-full"
            />
          </div>

          <div className="w-full flex items-center gap-3">
            <ZoomOut className="h-4 w-4 text-base-content/60 shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              aria-label="Zoom level"
              className="range range-primary range-xs flex-1"
            />
            <ZoomIn className="h-4 w-4 text-base-content/60 shrink-0" />
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              className="btn btn-ghost btn-xs gap-1"
              title="Reset crop"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-base-300 flex justify-end gap-2 bg-base-200/40">
          <button type="button" onClick={onCancel} className="btn btn-ghost btn-sm">
            Cancel
          </button>
          <button
            type="button"
            disabled={!loaded}
            onClick={handleApply}
            className="btn btn-primary btn-sm gap-1.5"
          >
            <Check className="h-4 w-4" /> Apply Square Crop
          </button>
        </div>
      </div>
    </div>
  );
}

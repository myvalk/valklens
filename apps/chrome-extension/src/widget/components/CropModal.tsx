import { useRef, useState } from 'react';
import { Crop, X } from 'lucide-react';

interface CropModalProps {
  dataUrl: string;
  subtitle?: string;
  onConfirmCrop: (normRect: { x: number; y: number; width: number; height: number }) => void;
  onScanFull: () => void;
  onClose: () => void;
}

export function CropModal({
  dataUrl,
  subtitle,
  onConfirmCrop,
  onScanFull,
  onClose,
}: CropModalProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const getRelPoint = (clientX: number, clientY: number) => {
    const el = wrapRef.current;
    if (!el) return { x: 0, y: 0 };
    const bounds = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pt = getRelPoint(e.clientX, e.clientY);
    setDragStart(pt);
    setRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = getRelPoint(e.clientX, e.clientY);
    setRect({
      x: Math.min(dragStart.x, pt.x),
      y: Math.min(dragStart.y, pt.y),
      w: Math.abs(pt.x - dragStart.x),
      h: Math.abs(pt.y - dragStart.y),
    });
  };

  const handlePointerUp = () => {
    setDragStart(null);
  };

  const hasValidSelection = Boolean(rect && rect.w > 0.04 && rect.h > 0.04);

  return (
    <div className="vl-modal-backdrop" role="dialog" aria-modal="true">
      <div className="vl-modal-card">
        <div className="vl-modal-head">
          <div>
            <div className="vl-modal-title">Crop chessboard</div>
            <div style={{ fontSize: 11.5, color: 'var(--vl-on-surface-variant)' }}>
              {subtitle || 'Drag across the chessboard to isolate it cleanly.'}
            </div>
          </div>
          <button
            type="button"
            className="vl-icon-btn"
            onClick={onClose}
            aria-label="Close cropper"
          >
            <X size={16} />
          </button>
        </div>

        <div className="vl-crop-stage">
          <div
            ref={wrapRef}
            className="vl-crop-img-wrap"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <img src={dataUrl} alt="Captured screen" className="vl-crop-img" draggable={false} />
            {rect && rect.w > 0.005 && rect.h > 0.005 && (
              <div
                className="vl-crop-rect"
                style={{
                  left: `${rect.x * 100}%`,
                  top: `${rect.y * 100}%`,
                  width: `${rect.w * 100}%`,
                  height: `${rect.h * 100}%`,
                }}
              />
            )}
          </div>
        </div>

        <div className="vl-modal-foot">
          <button type="button" className="vl-btn" onClick={onScanFull}>
            Scan full image
          </button>
          <button
            type="button"
            className="vl-btn vl-btn-primary"
            disabled={!hasValidSelection}
            onClick={() => {
              if (rect && hasValidSelection) {
                onConfirmCrop({ x: rect.x, y: rect.y, width: rect.w, height: rect.h });
              }
            }}
          >
            <Crop size={14} />
            Scan selection
          </button>
        </div>
      </div>
    </div>
  );
}

import { Crop, Grid2x2, Monitor, ScanSearch, Upload } from 'lucide-react';

interface EmptyDropzoneProps {
  hasExtensionApi: boolean;
  onUploadClick: () => void;
  onAutoScan: () => void;
  onSelectArea: () => void;
  onCaptureScreen: () => void;
  onOpenStartPosition: () => void;
}

export function EmptyDropzone({
  hasExtensionApi,
  onUploadClick,
  onAutoScan,
  onSelectArea,
  onCaptureScreen,
  onOpenStartPosition,
}: EmptyDropzoneProps) {
  return (
    <div className="vl-empty">
      <div className="vl-empty-hero">
        <h1 className="vl-empty-heading">Scan a chessboard</h1>
        <p className="vl-empty-copy">
          Capture from your active tab, any screen or app window, or drop a screenshot to convert into FEN.
        </p>
      </div>

      <div className="vl-capture-grid">
        {hasExtensionApi ? (
          <>
            <button
              type="button"
              className="vl-capture-tile vl-featured"
              onClick={onAutoScan}
            >
              <ScanSearch size={18} />
              <div>
                <div className="vl-tile-title">Auto scan tab</div>
                <div className="vl-tile-sub">Detect board on current page</div>
              </div>
            </button>

            <button type="button" className="vl-capture-tile" onClick={onSelectArea}>
              <Crop size={18} />
              <div>
                <div className="vl-tile-title">Select area</div>
                <div className="vl-tile-sub">Drag box on active tab</div>
              </div>
            </button>
          </>
        ) : null}

        <button
          type="button"
          className={`vl-capture-tile ${!hasExtensionApi ? 'vl-featured' : ''}`}
          onClick={onCaptureScreen}
        >
          <Monitor size={18} />
          <div>
            <div className="vl-tile-title">Capture screen</div>
            <div className="vl-tile-sub">Any window, PDF, or monitor</div>
          </div>
        </button>

        <button type="button" className="vl-capture-tile" onClick={onUploadClick}>
          <Upload size={18} />
          <div>
            <div className="vl-tile-title">Upload image</div>
            <div className="vl-tile-sub">PNG, JPG, WebP, or diagram</div>
          </div>
        </button>
      </div>

      <div
        className="vl-dropzone"
        role="button"
        tabIndex={0}
        onClick={onUploadClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onUploadClick();
          }
        }}
      >
        <div className="vl-dropzone-icon">
          <Upload size={18} />
        </div>
        <div className="vl-dropzone-heading">Drop a screenshot here</div>
        <div className="vl-dropzone-sub">
          Or press <span className="vl-kbd">⌘V</span> / <span className="vl-kbd">Ctrl+V</span> anywhere to paste
        </div>
      </div>

      <button type="button" className="vl-btn" onClick={onOpenStartPosition}>
        <Grid2x2 size={14} />
        Open board editor
      </button>
    </div>
  );
}

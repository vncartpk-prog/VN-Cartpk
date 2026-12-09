import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Crop, RotateCw, Sun, Upload, X } from 'lucide-react';

interface ImageEditorModalProps {
  title: string;
  initialImage?: string;
  onSaveDataUrl: (dataUrl: string) => void;
  onClose: () => void;
}

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  title,
  initialImage,
  onSaveDataUrl,
  onClose,
}) => {
  const [sourceUrl, setSourceUrl] = useState<string>(initialImage || '');
  const [rotation, setRotation] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [cropSquare, setCropSquare] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (!sourceUrl || !canvasRef.current) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = canvasRef.current!;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rad = (rotation * Math.PI) / 180;
      const rotatedW = rotation % 180 === 0 ? img.width : img.height;
      const rotatedH = rotation % 180 === 0 ? img.height : img.width;

      let outW = rotatedW;
      let outH = rotatedH;
      if (cropSquare) {
        const minSide = Math.min(rotatedW, rotatedH);
        outW = minSide;
        outH = minSide;
      }

      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(outW, outH));
      canvas.width = Math.round(outW * scale);
      canvas.height = Math.round(outH * scale);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rad);
      ctx.drawImage(
        img,
        -(img.width * scale) / 2,
        -(img.height * scale) / 2,
        img.width * scale,
        img.height * scale
      );
      ctx.restore();
    };
    img.src = sourceUrl;
  }, [sourceUrl, rotation, brightness, contrast, cropSquare]);

  const startWebcam = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Webcam is not available on this device. Please select an image from your computer.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError('No camera detected or permission denied. You can select any photo from your computer.');
    }
  };

  const captureFromWebcam = () => {
    if (!videoRef.current) return;
    const v = videoRef.current;
    const c = document.createElement('canvas');
    c.width = v.videoWidth || 800;
    c.height = v.videoHeight || 600;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.drawImage(v, 0, 0, c.width, c.height);
      setSourceUrl(c.toDataURL('image/jpeg', 0.9));
      setRotation(0);
    }
    stopCamera();
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceUrl(reader.result);
        setRotation(0);
        stopCamera();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    if (!canvasRef.current) return;
    onSaveDataUrl(canvasRef.current.toDataURL('image/jpeg', 0.9));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-semibold text-slate-900 dark:text-white">{title}</h3>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium cursor-pointer hover:bg-blue-700">
              <Upload className="w-4 h-4" />
              Choose From Computer
              <input type="file" accept="image/*" onChange={handleFilePick} className="hidden" />
            </label>
            <button
              type="button"
              onClick={cameraActive ? captureFromWebcam : startWebcam}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
            >
              <Camera className="w-4 h-4" />
              {cameraActive ? 'Capture Snapshot' : 'Use Webcam'}
            </button>
            {sourceUrl && (
              <>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RotateCw className="w-4 h-4" />
                  Rotate
                </button>
                <button
                  type="button"
                  onClick={() => setCropSquare((c) => !c)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm ${
                    cropSquare
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Crop className="w-4 h-4" />
                  1:1 Crop
                </button>
              </>
            )}
          </div>

          {cameraError && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
              {cameraError}
            </div>
          )}

          <div className="relative rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 min-h-[280px] flex items-center justify-center overflow-hidden p-3">
            {cameraActive ? (
              <video ref={videoRef} className="max-h-[320px] rounded-lg" muted playsInline />
            ) : sourceUrl ? (
              <canvas ref={canvasRef} className="max-h-[320px] max-w-full rounded-lg shadow-sm" />
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Select an image file from your computer or capture via webcam to preview and edit.
              </p>
            )}
          </div>

          {sourceUrl && !cameraActive && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                <Sun className="w-4 h-4 shrink-0" />
                <span className="w-20">Brightness</span>
                <input
                  type="range"
                  min={60}
                  max={150}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="font-mono w-10 text-right">{brightness}%</span>
              </label>
              <label className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span className="w-20">Contrast</span>
                <input
                  type="range"
                  min={60}
                  max={150}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="font-mono w-10 text-right">{contrast}%</span>
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!sourceUrl || cameraActive}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40"
          >
            <Check className="w-4 h-4" />
            Save Edited Picture
          </button>
        </div>
      </div>
    </div>
  );
};

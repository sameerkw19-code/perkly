"use client";

// Scanning a book's barcode with the camera: the browser's own reader when it has one (Chrome on Android),
// otherwise the ZXing reader (loaded only when needed). Reads ISBN barcodes (EAN-13), the library's own labels
// (Code 128, Code 39), and QR codes. A USB or Bluetooth scanner needs none of this: it types into the field.

import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

type T = (key: string, vars?: Record<string, string | number>) => string;
type Detector = { detect(src: HTMLVideoElement): Promise<{ rawValue: string }[]> };
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "codabar", "itf", "qr_code"];

export function BookScanner({ t, onCode, onClose, keepOpen = false }: {
  t: T;
  onCode: (code: string) => void;
  onClose: () => void;
  /** Keep scanning after a code (stock-taking): the same code is not read twice in a row. */
  keepOpen?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [last, setLast] = useState("");
  const onCodeRef = useRef(onCode);
  useEffect(() => { onCodeRef.current = onCode; }, [onCode]);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let stopZxing: (() => void) | null = null;
    let lastCode = "";
    let lastAt = 0;
    const found = (code: string) => {
      const now = Date.now();
      if (code === lastCode && now - lastAt < 2500) return;
      lastCode = code; lastAt = now;
      setLast(code);
      navigator.vibrate?.(60);
      onCodeRef.current(code);
      if (!keepOpen) { stopped = true; onClose(); }
    };
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError(t("cameraError")); return; }
      const Native = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
      if (Native) {
        try {
          const supported = (await Native.getSupportedFormats?.()) ?? FORMATS;
          const detector = new Native({ formats: FORMATS.filter((f) => supported.includes(f)) });
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
          if (stopped || !video.current) return;
          video.current.srcObject = stream;
          await video.current.play();
          const tick = async () => {
            if (stopped || !video.current) return;
            try {
              const codes = await detector.detect(video.current);
              if (codes[0]?.rawValue) found(codes[0].rawValue.trim());
            } catch {}
            if (!stopped) setTimeout(tick, 180);
          };
          tick();
          return;
        } catch {
          stream?.getTracks().forEach((x) => x.stop());
          stream = null;
        }
      }
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (stopped || !video.current) return;
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: "environment" }, audio: false }, video.current, (result) => {
          if (result && !stopped) found(result.getText().trim());
        });
        stopZxing = () => controls.stop();
        if (stopped) stopZxing();
      } catch {
        if (!stopped) setError(t("cameraError"));
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((x) => x.stop());
      stopZxing?.();
    };
  }, [t, onClose, keepOpen]);

  return (
    <div className="book-scan" role="dialog" aria-label={t("scanBook")}>
      <div className="book-scan-head">
        <strong><Camera size={16} /> {t("scanBook")}</strong>
        <button type="button" className="icon-btn" aria-label={t("close")} onClick={onClose}><X size={16} /></button>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : (
        <div className="book-scan-view">
          <video ref={video} playsInline muted />
          <span className="book-scan-line" aria-hidden="true" />
        </div>
      )}
      <small className="form-hint">{last ? t("scanRead", { code: last }) : t("scanBookHint")}</small>
    </div>
  );
}

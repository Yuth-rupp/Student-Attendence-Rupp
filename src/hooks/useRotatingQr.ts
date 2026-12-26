import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { getAuthoritativeNow } from '../lib/api';
import { clearSessionQr, generateQrCodeSecret, rotateSessionQr } from '../lib/firestoreService';

const ROTATION_INTERVAL_SEC = 30;
const ROTATION_INTERVAL_MS = ROTATION_INTERVAL_SEC * 1000;

/**
 * StrictMode-safe 30-second rotating QR generator.
 * Tracks `expiresAtMs` in a ref and uses an in-flight guard so rotation NEVER fires inside a React state updater.
 */
export function useRotatingQr(options: {
  sessionId: string | null;
  active: boolean;
  isDemoMode: boolean;
  onError?: (message: string) => void;
}) {
  const { sessionId, active, isDemoMode, onError } = options;
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrPayloadText, setQrPayloadText] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(ROTATION_INTERVAL_SEC);

  const inFlightRef = useRef(false);
  const expiresAtRef = useRef(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const generateQr = useCallback(async () => {
    if (!sessionId || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      let payload = '';
      if (isDemoMode) {
        const code = generateQrCodeSecret();
        payload = JSON.stringify({ sessionId, code });
        expiresAtRef.current = Date.now() + ROTATION_INTERVAL_MS;
      } else {
        const rotated = await rotateSessionQr(sessionId);
        payload = rotated.qrPayload;
        const authNowMs = getAuthoritativeNow().epochMs;
        const remainingMs = Math.max(1000, rotated.expiresAtMs - authNowMs);
        expiresAtRef.current = Date.now() + remainingMs;
      }

      const cssStyle = getComputedStyle(document.documentElement);
      const qrDark = cssStyle.getPropertyValue('--rc-qr-dark').trim() || '#17153B';
      const qrLight = cssStyle.getPropertyValue('--rc-qr-light').trim() || '#FFFFFF';
      const url = await QRCode.toDataURL(payload, {
        width: 340,
        margin: 2,
        color: { dark: qrDark, light: qrLight },
      });

      setQrPayloadText(payload);
      setQrDataUrl(url);
      setQrSecondsLeft(ROTATION_INTERVAL_SEC);
    } catch (err) {
      onErrorRef.current?.(err instanceof Error ? err.message : 'Unable to rotate QR code.');
    } finally {
      inFlightRef.current = false;
    }
  }, [isDemoMode, sessionId]);

  useEffect(() => {
    if (!active || !sessionId) {
      setQrDataUrl(null);
      setQrPayloadText('');
      expiresAtRef.current = 0;
      return;
    }

    // Immediate initial code generation on projector open
    void generateQr();

    const interval = window.setInterval(() => {
      if (!expiresAtRef.current) return;
      const remaining = Math.max(0, Math.ceil((expiresAtRef.current - Date.now()) / 1000));
      setQrSecondsLeft(remaining);
    }, 500);

    return () => {
      window.clearInterval(interval);
    };
  }, [active, generateQr, sessionId]);

  // Dedicated effect to trigger rotation when countdown reaches 0 (safe under React StrictMode)
  useEffect(() => {
    if (!active || !sessionId || !expiresAtRef.current) return;
    if (qrSecondsLeft === 0) {
      void generateQr();
    }
  }, [active, generateQr, qrSecondsLeft, sessionId]);

  const stopAndClear = useCallback(async () => {
    expiresAtRef.current = 0;
    setQrDataUrl(null);
    setQrPayloadText('');
    if (sessionId && !isDemoMode) {
      await clearSessionQr(sessionId);
    }
  }, [isDemoMode, sessionId]);

  return {
    qrDataUrl,
    qrPayloadText,
    qrSecondsLeft,
    refreshQr: generateQr,
    stopAndClear,
  };
}

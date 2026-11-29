// "Take a photo" on a laptop or desktop: browsers ignore `capture` there and open the file picker,
// so this opens the webcam in the page and snaps one picture. Phones use their own camera app instead.

import { useEffect, useRef, useState } from "react";
import { Button } from "./ui";
import { Icon } from "./Icon";
import { useT } from "../lib/i18n";

export function PhotoCamera({ onPhoto, onClose }: { onPhoto: (f: File) => void; onClose: () => void }) {
  const { t } = useT();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (stopped) { s.getTracks().forEach((tr) => tr.stop()); return; }
        stream.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play(); }
        setReady(true);
      } catch {
        if (!stopped) setFailed(true);
      }
    })();
    return () => { stopped = true; stream.current?.getTracks().forEach((tr) => tr.stop()); };
  }, []);

  const snap = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    c.toBlob((b) => {
      if (!b) return;
      stream.current?.getTracks().forEach((tr) => tr.stop());
      onPhoto(new File([b], `photo-${Date.now()}.jpg`, { type: "image/jpeg" }));
    }, "image/jpeg", 0.9);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/90 p-4">
      {failed ? (
        <p className="max-w-sm rounded-xl bg-sun-soft p-3 text-warn">{t("photoCameraFailed")}</p>
      ) : (
        <video ref={video} playsInline muted className="max-h-[70vh] w-full max-w-2xl rounded-xl bg-black object-contain" />
      )}
      <div className="flex gap-3">
        {!failed && <Button onClick={snap} disabled={!ready}><Icon name="camera" className="size-5" />{t("snapPhoto")}</Button>}
        <Button kind="ghost" onClick={onClose}><Icon name="x" className="size-5" />{t("cancel")}</Button>
      </div>
    </div>
  );
}

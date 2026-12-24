import { useEffect, useState } from "react";

export function PassPanel({ code }: { code: string }) {
  const url = `${location.origin}/r/${code}`;
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void import("qrcode").then(async (q) => {
      setQr(await q.toDataURL(url, { margin: 1, width: 320, color: { dark: "#050505", light: "#ffffff" } }));
    });
  }, [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="pass">
      <h2>Bring someone in</h2>
      {qr && <img src={qr} width={160} height={160} alt="QR code for this wall" />}
      <input readOnly value={url} aria-label="Link to this wall" data-testid="link" onFocus={(e) => e.target.select()} />
      <button className="strip strip-white strip-sm" onClick={() => void copy()}>{copied ? "Copied" : "Copy the link"}</button>
      <p>Anyone with the link can see this wall and rap on it.</p>
    </div>
  );
}

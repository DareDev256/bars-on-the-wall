import { useEffect, useState } from "react";

interface PassProps {
  url: string;
  title: string;
  note: string;
  /** What the QR code and link open, for screen readers. */
  what: string;
  testId?: string;
}

export function PassPanel({ url, title, note, what, testId = "link" }: PassProps) {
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
      <h2>{title}</h2>
      {qr && <img src={qr} width={160} height={160} alt={`QR code for ${what}`} />}
      <input readOnly value={url} aria-label={`Link to ${what}`} data-testid={testId} onFocus={(e) => e.target.select()} />
      <button className="strip strip-white strip-sm" onClick={() => void copy()}>{copied ? "Copied" : "Copy the link"}</button>
      <p>{note}</p>
    </div>
  );
}

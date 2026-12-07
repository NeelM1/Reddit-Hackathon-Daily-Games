/** Harness-only: render chosen catalog items side by side in all four scanner modes. */
import { createRoot } from 'react-dom/client';
import '../../src/client/index.css';
import { useEffect, useState } from 'react';
import type { PublicTray } from '../../src/shared/types';
import { XrayView, type ScanMode } from '../../src/client/components/XrayView';

const Lab = () => {
  const [tray, setTray] = useState<PublicTray | null>(null);
  useEffect(() => {
    void fetch(`/api/lab${location.search}`).then((r) => r.json()).then((t: PublicTray) => setTray(t));
  }, []);
  if (!tray) return <p>loading</p>;
  return (
    <div className="grid grid-cols-2 gap-2 p-2">
      {(['full', 'organic', 'metal', 'invert'] as ScanMode[]).map((m) => (
        <figure key={m}>
          <figcaption className="label text-[12px] text-ink-soft">{m}</figcaption>
          <XrayView tray={tray} mode={m} className="w-full rounded" />
        </figure>
      ))}
      <ol className="col-span-2 text-[11px] text-ink-soft">{tray.items.map((i) => <li key={i.uid}>{i.uid}: {i.name}</li>)}</ol>
    </div>
  );
};
createRoot(document.getElementById('root')!).render(<Lab />);

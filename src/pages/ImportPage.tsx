import { useRef, useState } from 'react';
import { deleteAllData, exportAll, importAll, importCsvFiles, type ImportSummary } from '../service';

export default function ImportPage({ txCount }: { txCount: number }) {
  const [drag, setDrag] = useState(false);
  const [result, setResult] = useState<ImportSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLInputElement>(null);

  const handle = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setError('');
    setBusy(true);
    try {
      setResult(await importCsvFiles([...list]));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const backup = async () => {
    const blob = new Blob([await exportAll()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `money-magic-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section>
      <h1>Import</h1>
      <div
        className={`card drop ${drag ? 'drag' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          handle(e.dataTransfer.files);
        }}
      >
        <p>Træk dine CSV-eksporter fra banken herhen, eller vælg filer.</p>
        <p className="muted small">Understøtter semikolon-separeret CSV med Dato, Tekst, Beløb, Saldo, Kontonummer m.m. Dubletter springes over, så filer må gerne overlappe.</p>
        <input ref={input} type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => handle(e.target.files)} />
        <button className="primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Importerer…' : 'Vælg CSV-filer'}
        </button>
        {result && (
          <p className="ok">
            Importerede {result.added} posteringer ({result.duplicates} dubletter, {result.skipped} ugyldige linjer sprunget over).
          </p>
        )}
        {error && <p className="error">{error}</p>}
        <p className="muted small">I alt {txCount} posteringer gemt på denne enhed.</p>
      </div>
      <div className="card">
        <h2>Sikkerhedskopi</h2>
        <div className="row">
          <button onClick={backup}>Download backup (JSON)</button>
          <input
            ref={restore}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f && confirm('Dette erstatter alle nuværende data. Fortsæt?')) {
                try {
                  await importAll(await f.text());
                } catch (err) {
                  setError((err as Error).message);
                }
              }
            }}
          />
          <button onClick={() => restore.current?.click()}>Gendan fra backup</button>
          <button
            className="danger"
            onClick={async () => {
              if (confirm('Slet alle posteringer og nulstil kategorier?')) {
                await deleteAllData();
                setResult(null);
              }
            }}
          >
            Slet alle data
          </button>
        </div>
      </div>
    </section>
  );
}

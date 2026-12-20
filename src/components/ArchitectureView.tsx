import { FILE_INVENTORY } from '../data/patches';

export function ArchitectureView() {
  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)]">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 space-y-10">
        <div className="space-y-1.5 pb-6 border-b border-[var(--border-line)]">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-heading)]">Source inventory</h1>
          <p className="text-sm text-[var(--text-muted)] max-w-[66ch]">
            How your 11 attached files fit together inside <span className="font-mono text-[var(--text-primary)]">Dicksword-Native.exe</span> — compiling via <span className="font-mono text-[var(--text-primary)]">csc.exe</span> with zero Electron runtime.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-base font-semibold text-[var(--text-heading)]">DataChannel layout (5 negotiated streams)</h2>
          <div className="overflow-x-auto border border-[var(--border-line)] rounded-lg bg-[var(--bg-panel)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-line)] text-xs text-[var(--text-muted)]">
                  <th className="py-2.5 px-4 font-medium">Channel</th>
                  <th className="py-2.5 px-4 font-medium">Payload</th>
                  <th className="py-2.5 px-4 font-medium">Delivery</th>
                  <th className="py-2.5 px-4 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                <tr>
                  <td className="py-2.5 px-4 font-mono text-[var(--accent)] tabular-nums">ch 0</td>
                  <td className="py-2.5 px-4 text-[var(--text-heading)]">Control & chat JSON</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">Reliable · ordered</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">hello, voice, ping/pong, chat, ack, file offers</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-mono text-[var(--accent)] tabular-nums">ch 1</td>
                  <td className="py-2.5 px-4 text-[var(--text-heading)]">Opus voice (mono 48 kHz)</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">Unreliable · retries=0</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">36 kbps VOIP mode, 20 ms frames</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-mono text-[var(--accent)] tabular-nums">ch 2</td>
                  <td className="py-2.5 px-4 text-[var(--text-heading)]">Opus stream audio (stereo)</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">Unreliable · retries=0</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">160 kbps AUDIO mode from WASAPI loopback</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-mono text-[var(--warn)] tabular-nums">ch 3</td>
                  <td className="py-2.5 px-4 text-[var(--text-heading)]">H.264 Annex-B video chunks</td>
                  <td className="py-2.5 px-4 text-[var(--warn)]">Reliable · ordered</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">Candidate for partial reliability / SRTP track</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-mono text-[var(--accent)] tabular-nums">ch 4</td>
                  <td className="py-2.5 px-4 text-[var(--text-heading)]">Chunked file transfer</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">Reliable · ordered</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">16 KB chunks, 50 MiB max, throttled during video</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-base font-semibold text-[var(--text-heading)]">Attached modules</h2>
          <div className="divide-y divide-[var(--border-subtle)] border-t border-b border-[var(--border-line)]">
            {FILE_INVENTORY.map((item) => (
              <div
                key={item.file}
                className="py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 items-baseline"
              >
                <div className="md:col-span-4 font-mono text-xs text-[var(--accent)]">{item.file}</div>
                <div className="md:col-span-8 text-sm text-[var(--text-secondary)]">{item.role}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

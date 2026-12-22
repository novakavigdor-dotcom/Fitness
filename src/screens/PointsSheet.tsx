import { Sheet } from '../components/ui';
import { bestMoves, breakdown, type BreakdownInput } from '../scoring/breakdown';
import { dayMax, dayTotal } from '../scoring/scoring';

/** One decimal when needed, so the rows visibly add up to the total. */
const pt = (n: number) => String(Math.round(n * 10) / 10);

/** Where today's points came from, and what adds more. */
export function PointsSheet({ input, watchOff, onClose }: { input: BreakdownInput; watchOff: string; onClose: () => void }) {
  const rows = breakdown(input);
  const best = bestMoves(rows);
  return (
    <Sheet title={input.isToday ? "Today's points" : "Yesterday's points"} onClose={onClose}>
      <div className="points">
        <div className="points-total num">
          {pt(dayTotal(input.effective, input.watchCounts))}
          <small> / {dayMax(input.watchCounts)}</small>
        </div>

        {best.length > 0 && (
          <div className="points-best">
            <div className="label-caps">{input.isToday ? 'Biggest points left' : 'Forgot to log something?'}</div>
            {best.map((b) => (
              <div key={b.label} className="points-step">
                <span>
                  <b>{b.label}:</b> {b.text}
                </span>
                <span className="plus num">+{pt(b.pts)}</span>
              </div>
            ))}
          </div>
        )}

        {rows.map((r) => (
          <section key={r.key} className="points-row">
            <div className="points-head">
              <div>
                <div className="metric-name">{r.label}</div>
                <div className="metric-detail num">{r.had}</div>
              </div>
              <div className="metric-pts num">
                {pt(r.pts)}
                <small>/{r.max}</small>
              </div>
            </div>
            {r.more.map((s) => (
              <div key={s.text} className="points-step">
                <span className="num">{s.text}</span>
                <span className="plus num">+{pt(s.pts)}</span>
              </div>
            ))}
            {r.pts >= r.max - 0.05 && <div className="points-full">✓ All points earned</div>}
            {r.note && <div className="hint">{r.note}</div>}
          </section>
        ))}
        {!input.watchCounts && <p className="hint">⌚ {watchOff}</p>}
      </div>
    </Sheet>
  );
}

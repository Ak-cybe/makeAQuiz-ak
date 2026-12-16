import { useCallback, useEffect, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  link,
  register,
  type Dashboard,
} from "./api";
export function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <label>
      {label}
      <span className="mq-row">
        <input readOnly value={value} onFocus={(e) => e.target.select()} />
        <button
          aria-label={"Copy " + label}
          onClick={() =>
            navigator.clipboard
              .writeText(value)
              .then(() => toast.success("Copied"))
              .catch(() => toast.error("Select and copy manually"))
          }
        >
          <Copy />
        </button>
      </span>
    </label>
  );
}
export function Teacher({
  admin,
  recovery,
}: {
  admin: string;
  recovery?: string;
}) {
  const [dash, setDash] = useState<Dashboard>();
  const [mode, setMode] = useState("individual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const d = await api<Dashboard>("dashboard", admin);
    setDash(d);
    register({ admin, id: d.id, name: d.paper.name });
  }, [admin]);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);
  async function change(action: string, code = "", data?: unknown) {
    setBusy(true);
    setError("");
    try {
      if (action) await api(action, admin, code, data);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function warning(skip = "") {
    return (
      !dash?.batches.some(
        (b) =>
          b.code !== skip &&
          !b.closed &&
          (!b.deadline || b.deadline > Date.now()),
      ) ||
      confirm(
        "Other tests may still be pending. Students could share solutions. Release anyway?",
      )
    );
  }
  return (
    <div className="stack">
      <div className="mq-row spread">
        <span className="eyebrow">Teacher dashboard</span>
        <button disabled={busy} onClick={() => change("")}>
          <RefreshCw /> Refresh
        </button>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <section className="mq-box stack">
        <h2>{dash?.paper.name || "Manage quiz"}</h2>
        {recovery && (
          <div className="notice">
            <CopyField
              label="Recovery key · save separately now"
              value={recovery}
            />
            This key appears only once. Keep it out of student messages.
          </div>
        )}
        <CopyField
          label="Private admin link · anyone with this link can manage the quiz"
          value={link("admin", admin)}
        />
        {dash &&
          (dash.practice ? (
            <>
              <CopyField
                label="Practice link · instant solutions"
                value={link("practice", dash.practice)}
              />
              <button
                disabled={busy}
                onClick={() => change("share", "", false)}
              >
                Disable practice link
              </button>
            </>
          ) : (
            <button
              disabled={busy}
              onClick={() => warning() && change("share", "", true)}
            >
              Enable practice link
            </button>
          ))}
      </section>
      {dash && (
        <>
          <form
            className="mq-box stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const start = f.get("start")
                ? Date.parse(String(f.get("start")))
                : 0;
              if (
                dash.practice &&
                !confirm(
                  "The practice link already shows correct answers. Create this batch anyway?",
                )
              )
                return;
              change("batch", "", {
                label: f.get("label"),
                start,
                deadline:
                  mode === "fixed" ? Date.parse(String(f.get("end"))) : null,
                duration:
                  mode === "individual"
                    ? Number(f.get("minutes")) * 60000
                    : null,
              });
            }}
          >
            <h2>Add a batch</h2>
            <div className="mq-fields">
              <label>
                Batch name
                <input
                  name="label"
                  placeholder="Morning batch"
                  required
                  maxLength={80}
                />
              </label>
              <label>
                Start (local time, blank for now)
                <input name="start" type="datetime-local" />
              </label>
              <label>
                Timer
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="individual">Individual timer</option>
                  <option value="fixed">Fixed deadline</option>
                  <option value="none">No timer</option>
                </select>
              </label>
              {mode === "individual" && (
                <label>
                  Minutes
                  <input
                    type="number"
                    name="minutes"
                    required
                    min={1}
                    max={1440}
                    defaultValue={30}
                  />
                </label>
              )}
              {mode === "fixed" && (
                <label>
                  End (local time)
                  <input type="datetime-local" name="end" required />
                </label>
              )}
            </div>
            <button className="primary" disabled={busy}>
              Create batch link
            </button>
          </form>
          {dash.batches.map((b) => {
            const rows = dash.rows.filter((r) => r.batch === b.code);
            const closed = b.closed || (b.deadline && b.deadline <= Date.now());
            return (
              <section className="mq-box stack" key={b.code}>
                <span className="eyebrow">
                  {closed
                    ? "Closed"
                    : b.locked
                      ? "Entries paused"
                      : b.start > Date.now()
                        ? "Scheduled"
                        : "Open"}{" "}
                  · {b.code}
                </span>
                <h2>{b.label}</h2>
                <p>
                  {b.start
                    ? "Starts " + new Date(b.start).toLocaleString() + " · "
                    : ""}
                  {b.duration
                    ? b.duration / 60000 + " min each"
                    : b.deadline
                      ? "Ends " + new Date(b.deadline).toLocaleString()
                      : "No timer"}
                </p>
                <CopyField label="Student link" value={link("join", b.code)} />
                {!closed && (
                  <div className="mq-row">
                    <button
                      disabled={busy}
                      onClick={() => change("lock", b.code, !b.locked)}
                    >
                      {b.locked ? "Reopen entries" : "Stop new entries"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        confirm(
                          "Submit all saved answers and close this batch permanently?",
                        ) && change("end", b.code)
                      }
                    >
                      End test for all
                    </button>
                  </div>
                )}
                <h3>Visible to students</h3>
                <div className="mq-row">
                  {["Score", "Correct answers", "Explanations"].map(
                    (name, i) => (
                      <label className="check" key={name}>
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={!!(b.release & (1 << i))}
                          onChange={(e) => {
                            if (!i || !e.target.checked || warning(b.code))
                              change("release", b.code, b.release ^ (1 << i));
                          }}
                        />
                        {name}
                      </label>
                    ),
                  )}
                </div>
                <h3>Attempts ({rows.length})</h3>
                {rows.length === 0 && (
                  <p>
                    Share the student link, then refresh to see submissions.
                  </p>
                )}
                {rows.map((r) => (
                  <details key={r.id}>
                    <summary>
                      {r.roll} · {r.name} · #{r.number} ·{" "}
                      {r.done
                        ? r.score + "/" + dash.paper.questions.length
                        : "In progress"}{" "}
                      {r.decision && " · Late answers " + r.decision}
                    </summary>
                    {dash.paper.questions.map((q) => (
                      <p key={q.id}>
                        {q.question} · Selected {r.answers[q.id] || "—"} · Key{" "}
                        {q.correctAnswer}{" "}
                        {r.late &&
                          r.late[q.id] !== r.answers[q.id] &&
                          " · Late change to " + (r.late[q.id] || "blank")}
                      </p>
                    ))}
                    <div className="mq-row">
                      {r.decision === "pending" && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => change("accept", b.code, r.id)}
                          >
                            Approve late changes
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => change("reject", b.code, r.id)}
                          >
                            Reject changes
                          </button>
                        </>
                      )}
                      {r.done && !closed && !b.locked && !r.retry && (
                        <button
                          disabled={busy}
                          onClick={() => change("retry", b.code, r.id)}
                        >
                          Allow reattempt
                        </button>
                      )}
                      {!!r.retry && <span>Reattempt approved</span>}
                    </div>
                  </details>
                ))}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

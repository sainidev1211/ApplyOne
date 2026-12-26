import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { archiveApi, type PrivateArchiveState } from "@/services/api/apiClient";
export default function PrivateArchive() {
  const [state, setState] = useState<PrivateArchiveState | null>(null),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    archiveApi
      .own()
      .then(setState)
      .catch((e) => setError(e.message));
  }, []);
  const act = async (fn: () => Promise<PrivateArchiveState>) => {
    setBusy(true);
    setError("");
    try {
      setState(await fn());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="p-5 md:p-6 space-y-4">
      <header>
        <p className="text-xs text-primary uppercase tracking-wider font-semibold">
          Optional data storage
        </p>
        <h2 className="text-lg font-bold">Private applicant archive</h2>
        <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">
          With your permission, ApplyOne keeps a current copy of your
          application-relevant details, matching preferences and default resume
          in the designated administrator’s private Google Drive, not a public
          link. This archive is used to prepare applications only.
        </p>
      </header>
      {error && (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      )}
      <ul className="list-disc pl-5 text-sm space-y-1 text-text-secondary-light dark:text-text-secondary-dark">
        <li>
          Only the designated administrator and the authorized server can access
          the Drive files. You can view your own record here.
        </li>
        <li>
          Passwords, verification codes, payment details and identity documents
          are not collected for this archive. Your chosen resume is copied as
          uploaded; remove sensitive content before consenting.
        </li>
        <li>
          Records are refreshed when your details change and during matching.
          The agent will not use stale or externally modified data.
        </li>
        <li>
          Withdraw permission and delete the archive at any time. Otherwise it
          expires 180 days after your last material update. Minimal access audit
          records are retained for 365 days.
        </li>
        <li>
          Application submission remains a separate authorization. Drive consent
          does not authorize sending your information to employers.
        </li>
      </ul>
      {state && !state.configured && (
        <p className="text-sm p-3 rounded-lg border border-border-light dark:border-border-dark">
          The private Drive connection is not configured by the administrator.
          Your ordinary account and agent still work using your private ApplyOne
          profile.
        </p>
      )}
      {state?.enabled ? (
        <div className="space-y-3">
          <p className="text-sm font-semibold" role="status">
            Archive: {state.status.replaceAll("_", " ")} ·{" "}
            {state.current ? "Current snapshot" : "Needs synchronization"}
          </p>
          {state.profile && (
            <details className="border border-border-light dark:border-border-dark rounded-lg p-3">
              <summary className="cursor-pointer text-sm font-semibold">
                View my application profile
              </summary>
              <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm break-words">
                {Object.entries({
                  ...state.profile.profile,
                  ...state.profile.matching,
                }).map(([key, value]) => (
                  <div key={key}>
                    <dt className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
                      {key}
                    </dt>
                    <dd>
                      {Array.isArray(value)
                        ? value.join(", ")
                        : String(value ?? "Not provided")}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm mt-3">
                Default resume:{" "}
                {state.profile.resume?.fileName || "Not uploaded"}
              </p>
            </details>
          )}
          <div className="rounded-lg border border-border-light dark:border-border-dark p-3 space-y-2">
            <h3 className="font-semibold text-sm">Private Google Sheets application log</h3>
            <p className="text-sm">Optional owner-only sheet: company, position, application date and actual state. No passwords, applicant contact details, or receipt text. Your ordinary dashboard remains the canonical record.</p>
            <p className="text-xs" role="status">{state.applicationLog?.configured ? state.applicationLog.status.replaceAll("_"," ") : "Google Sheets is not configured"}</p>
            <Button variant="outline" disabled={busy || !state.applicationLog?.configured} onClick={() => act(() => archiveApi.logConsent(!state.applicationLog?.enabled))}>{state.applicationLog?.enabled ? "Withdraw sheet permission" : "Authorize private application log"}</Button>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button
              onClick={() => act(archiveApi.sync)}
              disabled={busy || !state.configured}
            >
              Sync now
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (
                  window.confirm(
                    "Withdraw consent and permanently delete the private Drive archive? Your ApplyOne account remains.",
                  )
                )
                  act(archiveApi.revoke);
              }}
              disabled={busy}
            >
              Withdraw & delete archive
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {state?.status === "DELETE_PENDING" && (
            <p role="status" className="text-sm">
              Archive access is revoked. Deletion will retry once Drive is
              available.
            </p>
          )}
          <label className="flex gap-3 text-sm">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              I have read this notice and authorize the private Drive copy of my
              applicant profile and resume.
            </span>
          </label>
          <Button
            onClick={() => act(archiveApi.consent)}
            disabled={
              busy ||
              !state?.configured ||
              !consent ||
              state.status === "DELETE_PENDING"
            }
          >
            Enable private archive
          </Button>
        </div>
      )}
    </Card>
  );
}

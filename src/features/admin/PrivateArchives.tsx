import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import {
  archiveApi,
  type PrivateArchiveList,
  type PrivateArchiveState,
} from "@/services/api/apiClient";
export default function PrivateArchives() {
  const [data, setData] = useState<PrivateArchiveList | null>(null),
    [detail, setDetail] = useState<{
      key: string;
      data: NonNullable<PrivateArchiveState["profile"]>;
      resumePrivateLink: string | null;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const load = () =>
    archiveApi
      .adminList()
      .then(setData)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  const read = async (key: string) => {
    setBusy(true);
    setError("");
    setDetail(null);
    try {
      const result = await archiveApi.adminRead(key);
      setDetail({ key, ...result });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="bg-slate-900/80 border-slate-800">
      <CardContent className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-white">Private applicant records</h3>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            className="text-white"
            onClick={load}
          >
            Refresh
          </Button>
        </div>
        <p className="text-sm text-slate-400">
          Only the designated archive owner can inspect consented profiles and
          download archived résumés. Access is audited; files remain owner-only.
        </p>
        {error && (
          <p role="alert" className="text-sm text-slate-300">
            {error}
          </p>
        )}
        {data && !data.configured && (
          <p className="text-xs text-amber-400">
            Drive is not configured. Set the server-only archive variables and
            owner-only folder before enabling it.
          </p>
        )}
        {data?.records.map((r) => (
          <div
            key={r.recordKey}
            className="flex flex-wrap items-center gap-2 justify-between border-t border-slate-800 py-2"
          >
            <div className="text-xs text-slate-300">
              Applicant {r.recordKey.slice(0, 8)} · {r.status}
              <br />
              Synced:{" "}
              {r.syncedAt
                ? new Date(r.syncedAt).toLocaleString()
                : "Not synced"}
            </div>
            <Button
              size="sm"
              disabled={busy || r.status !== "SYNCED"}
              onClick={() => read(r.recordKey)}
            >
              View record
            </Button>
          </div>
        ))}
        {data?.configured && data.records.length === 0 && (
          <p className="text-xs text-slate-400">
            No active candidate archives.
          </p>
        )}
        {detail && (
          <div className="rounded-lg border border-slate-700 p-4 space-y-3">
            <div className="flex justify-between">
              <h4 className="font-semibold text-white">
                Consented current profile
              </h4>
              <Button variant="ghost" size="sm" onClick={() => setDetail(null)}>
                Close
              </Button>
            </div>
            <dl className="grid sm:grid-cols-2 gap-3 text-sm break-words">
              {Object.entries({
                ...detail.data.profile,
                ...detail.data.matching,
              }).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-slate-400">{k}</dt>
                  <dd className="text-slate-200">
                    {Array.isArray(v)
                      ? v.join(", ")
                      : String(v ?? "Not provided")}
                  </dd>
                </div>
              ))}
            </dl>
            {detail.data.resume && (
              <div className="flex gap-2 flex-wrap">
                <Button
                  size="sm"
                  onClick={() =>
                    archiveApi
                      .adminDownload(detail.key, detail.data.resume!.fileName)
                      .catch((e) => setError(e.message))
                  }
                >
                  Download private résumé
                </Button>
                {detail.resumePrivateLink && (
                  <a
                    className="text-sm underline text-cyan-300 self-center"
                    target="_blank"
                    rel="noreferrer noopener"
                    href={detail.resumePrivateLink}
                  >
                    Open owner-only Drive file ↗
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

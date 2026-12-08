import { useRef, useState, type ChangeEvent } from "react";
import button from "../components/Button.module.css";
import { ApiError } from "./api";
import { useAuth } from "./auth";
import { shortDate } from "./format";
import { useToast } from "./toast";
import type { PrivateFile } from "./types";
import { uiStyles } from "./ui";
import { useAction } from "./useApi";
import { uploadFile } from "./uploads";
import styles from "./PrivateFiles.module.css";

// Private files (property documents, inspection photos) as a ruled list. Each opens through a
// link that expires after a few minutes, so a stale page asks for a fresh one with "reload".

const MAX_BYTES = 10 * 1024 * 1024;

type Props = {
  files: PrivateFile[];
  // Where to sign an upload, save it, and remove one file.
  base: string;
  editable: boolean;
  max: number;
  accept?: string;
  addLabel: string;
  hint: string;
  onChange: () => void;
};

export function PrivateFiles({ files, base, editable, max, accept = "application/pdf,image/jpeg,image/png,image/webp", addLabel, hint, onChange }: Props) {
  const { token } = useAuth();
  const toast = useToast();
  const remove = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const room = max - files.length;

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = "";
    const tooBig = chosen.filter((f) => f.size > MAX_BYTES);
    if (tooBig.length) toast({ kind: "error", message: `${tooBig.map((f) => f.name).join(", ")} ${tooBig.length > 1 ? "are" : "is"} over 10 MB.` });
    const picked = chosen.filter((f) => f.size <= MAX_BYTES).slice(0, room);
    if (!picked.length) return;
    setUploading({ done: 0, total: picked.length });
    for (const [i, file] of picked.entries()) {
      try {
        await uploadFile({ signPath: `${base}/upload`, savePath: base, file, token });
      } catch (err) {
        toast(err instanceof ApiError && err.toast ? err.toast : { kind: "error", message: `${file.name}: ${(err as Error).message}` });
      }
      setUploading({ done: i + 1, total: picked.length });
    }
    setUploading(null);
    onChange();
  }

  return (
    <div className={styles.files}>
      {files.length > 0 && (
        <ul className={styles.list}>
          {files.map((f, i) => (
            <li key={f.id}>
              <span className={styles.kind} aria-hidden="true">
                {f.format.toUpperCase()}
              </span>
              <div className={styles.name}>
                <a href={f.url} target="_blank" rel="noopener noreferrer">
                  {f.name ?? `File ${i + 1}`}
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
                <span className={uiStyles.muted}>Added {shortDate(f.createdAt)}</span>
              </div>
              {editable && (
                <button type="button" className={uiStyles.linkButton} disabled={remove.pending} onClick={async () => (await remove.run(`${base}/${f.id}`, "DELETE")) && onChange()}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {remove.error && <p className={styles.error} role="alert">{remove.error}</p>}
      {editable && room > 0 && (
        <div className={styles.add}>
          <button type="button" className={`${button.button} ${button.small} ${files.length ? button.outline : ""}`} onClick={() => input.current?.click()} disabled={Boolean(uploading)}>
            {uploading ? `Uploading ${Math.min(uploading.done + 1, uploading.total)} of ${uploading.total}…` : addLabel}
          </button>
          <span className={`${uiStyles.small} ${uiStyles.muted}`}>{hint}</span>
          <input ref={input} type="file" accept={accept} multiple hidden onChange={handleFiles} />
        </div>
      )}
    </div>
  );
}

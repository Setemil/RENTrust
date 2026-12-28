import { useRef, useState, type ChangeEvent } from "react";
import button from "../components/Button.module.css";
import { uiStyles } from "./ui";
import styles from "./Selfie.module.css";

// A selfie for the identity check. On a phone the button opens the front camera; on a computer it
// opens a file picker. The photo is shrunk in the browser (a few hundred KB at most), sent once
// with the check, compared with the NIN photo, and never stored.

const MAX_SIDE = 720;

async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function SelfieField({ value, onChange, error }: { value: string; onChange: (dataUrl: string) => void; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return setProblem("Choose a photo, not another kind of file.");
    try {
      onChange(await shrink(file));
      setProblem("");
    } catch {
      setProblem("That photo couldn't be read. Try taking it again.");
    }
  }

  const message = problem || error;
  return (
    <div className={styles.field}>
      <p className={styles.label} id="selfie-label">
        Selfie
      </p>
      <div className={styles.body} data-invalid={Boolean(message) || undefined}>
        <figure className={styles.frame} aria-labelledby="selfie-label">
          {value ? (
            <img src={value} alt="Your selfie" />
          ) : (
            <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
              <path d="M18 8H8v10M78 8h10v10M18 88H8V78M78 88h10V78" fill="none" stroke="currentColor" strokeWidth="2" />
              <ellipse cx="48" cy="42" rx="17" ry="21" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" />
              <path d="M22 84c3-12 13-19 26-19s23 7 26 19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" />
            </svg>
          )}
        </figure>
        <div className={styles.side}>
          <p className={uiStyles.small}>
            Face the camera in good light, with nothing covering your face. It's compared with the photo on your NIN record, then discarded.
          </p>
          <button type="button" className={`${button.button} ${button.small} ${value ? button.outline : ""}`} onClick={() => input.current?.click()}>
            {value ? "Retake selfie" : "Take a selfie"}
          </button>
        </div>
      </div>
      {message && (
        <p className={styles.error} role="alert">
          {message}
        </p>
      )}
      <input ref={input} type="file" accept="image/*" capture="user" hidden onChange={handleFile} />
    </div>
  );
}

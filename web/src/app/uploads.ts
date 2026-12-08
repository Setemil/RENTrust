import { api } from "./api";

// Uploads one file straight from the browser to Cloudinary, then tells our server about it:
//
//   await uploadFile({ signPath: `/properties/${id}/photos/upload`, savePath: `/properties/${id}/photos`, file, token });
//
// 1. our server signs what may be uploaded and where, 2. the browser sends the file to Cloudinary,
// 3. our server checks Cloudinary's reply before it records the file. Files never pass through us.

type Signature = { uploadUrl: string; fields: Record<string, string | number> };

export async function uploadFile({ signPath, savePath, file, token }: { signPath: string; savePath: string; file: File; token: string | null }) {
  const { uploadUrl, fields } = await api<Signature>(signPath, { method: "POST", token });
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  form.append("file", file);
  const res = await fetch(uploadUrl, { method: "POST", body: form });
  const reply = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(reply.error?.message ? `Cloudinary: ${reply.error.message}` : "The file didn't upload. Try again.");
  return api(savePath, {
    method: "POST",
    token,
    body: { publicId: reply.public_id, version: reply.version, signature: reply.signature, format: reply.format, width: reply.width, height: reply.height, name: file.name },
  });
}

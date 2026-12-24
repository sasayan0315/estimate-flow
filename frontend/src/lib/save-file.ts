import type { DownloadedFile } from "@/lib/api-client";

/** 受け取ったファイルを、ブラウザのダウンロードとして保存する。 */
export function saveFile({ name, blob }: DownloadedFile) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // すぐに破棄すると、保存が始まる前に中身を読めなくなるブラウザがある。
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

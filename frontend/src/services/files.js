// Authenticated file download (materials, submissions): fetch as a blob, then save with the original name.
import api from "./api";

export async function downloadFile(path, fallbackName = "download") {
  const r = await api.get(path, { responseType: "blob" });
  const cd = r.headers["content-disposition"] || "";
  const m = cd.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
  const name = m ? decodeURIComponent(m[1] || m[2]) : fallbackName;
  const url = URL.createObjectURL(r.data);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

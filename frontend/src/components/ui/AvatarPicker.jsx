// Round profile picture with "change" and "remove". upload(file) / remove() return the new { avatarUrl }.
import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { squareImage } from "../../services/images";
import { useToast } from "../../context/ToastContext";
import { Avatar, Spinner } from "./ui";

export default function AvatarPicker({ name, src, size = 88, upload, remove, onChange }) {
  const ui = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setBusy(true);
    try { const r = await upload(await squareImage(f)); onChange?.(r.avatarUrl); ui.success("Picture updated."); }
    catch (x) { ui.error(x.response ? x : x.message); } finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true);
    try { const r = await remove(); onChange?.(r.avatarUrl); ui.success("Picture removed."); } catch (x) { ui.error(x); } finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-4">
      <div className="relative">
        <Avatar name={name} src={src} size={size} className="ring-4 ring-white shadow-lg" />
        <button type="button" onClick={() => input.current?.click()} disabled={busy} aria-label="Change picture"
          className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-white shadow-lg ring-4 ring-white transition hover:bg-accent-600">
          {busy ? <Spinner size={16} /> : <Camera size={16} />}
        </button>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pick} aria-label="Profile picture file" />
      </div>
      {src && remove && <button type="button" className="btn btn-ghost !h-9 text-slate-500" onClick={clear} disabled={busy}><Trash2 size={15} /> Remove</button>}
    </div>
  );
}

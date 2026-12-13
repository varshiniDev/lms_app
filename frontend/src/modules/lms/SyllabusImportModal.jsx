import { useState } from "react";
import Modal from "../../components/common/Modal";
import api, { errMsg } from "../../services/api";
import { loadAll } from "../../services/store";
import { useToast, confirmBox } from "../../context/ToastContext";

const EXAMPLE = `1. Programming Fundamentals
12 topics
1.1 Introduction to Programming & Python
1.2 Python Installation and IDE Setup
1.3 Variables and Data Types
2. Object Oriented Programming
2.1 Classes and Objects`;
// Paste a numbered outline (modules "1. Name", topics "1.1 Name", sub-topics "1.1.1 Name") and the tree is created.
export default function SyllabusImportModal({ course, onClose }) {
  const toast = useToast(); const [text, setText] = useState(""); const [mode, setMode] = useState("append"); const [busy, setBusy] = useState(false);
  const run = async () => {
    if (mode === "replace" && !(await confirmBox("Replace the whole syllabus?", "This deletes the current syllabus of this course and all topic-closure history.", "Yes, replace"))) return;
    setBusy(true);
    try { const { data } = await api.post(`/courses/${course.id}/syllabus-import/`, { text, mode }); await loadAll(); toast(`${data.modules} modules and ${data.topics} topics imported${data.skipped ? ` (${data.skipped} lines skipped)` : ""}`); onClose(); }
    catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Paste syllabus - ${course.name}`} size="lg" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !text.trim()} onClick={run}>{busy ? "Importing..." : "Import syllabus"}</button></>}>
      <p className="mb-2 text-sm text-slate-600">Paste your outline. Lines like <b>1. Module</b> become modules, <b>1.1 Topic</b> become topics and <b>1.1.1 Sub-topic</b> become sub-topics. Lines such as "12 topics" are ignored.</p>
      <textarea className="input font-mono text-xs" rows={14} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} />
      <div className="mt-3 flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={mode === "append"} onChange={() => setMode("append")} />Add to the existing syllabus</label>
        <label className="flex items-center gap-2"><input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} />Replace the whole syllabus</label>
      </div>
    </Modal>
  );
}

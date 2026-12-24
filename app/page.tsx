"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type FileRow = {
  id: string;
  name: string;
  size_bytes: number;
};

export default function Home() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [sharedFiles, setSharedFiles] = useState<FileRow[]>([]);
  const [storageUsed, setStorageUsed] = useState(0);
  const [storageRemaining, setStorageRemaining] = useState(100 * 1024 * 1024);
  const [storageLimit, setStorageLimit] = useState(100 * 1024 * 1024);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadFiles() {
    const response = await fetch("/api/files");
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    const data = await response.json();
    setFiles(data.files || []);
    setSharedFiles(data.sharedFiles || []);
    setStorageUsed(Number(data.storageUsed || 0));
    setStorageRemaining(Number(data.storageRemaining || 0));
    setStorageLimit(Number(data.storageLimit || 100 * 1024 * 1024));
  }

  useEffect(() => {
    void loadFiles().finally(() => setLoading(false));
  }, []);

  async function uploadFile(file: globalThis.File) {
    setBusy(true);
    setMessage("");
    try {
      const presignResponse = await fetch("/api/files/presign-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          mimeType: file.type,
        }),
      });
      const presign = await presignResponse.json();
      if (!presignResponse.ok) {
        throw new Error(presign.error || "Unable to start upload");
      }

      const uploadResponse = await fetch(presign.uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type || "application/octet-stream" },
      });
      if (!uploadResponse.ok) throw new Error("Upload to storage failed");

      const completeResponse = await fetch(
        `/api/files/${presign.fileId}/complete`,
        { method: "POST" },
      );
      if (!completeResponse.ok) {
        const error = await completeResponse.json();
        throw new Error(error.error || "Unable to complete upload");
      }

      await loadFiles();
      setMessage("Upload complete.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadFile(file: FileRow) {
    const response = await fetch(`/api/files/${file.id}/download`);
    const data = await response.json();
    if (response.ok) window.location.assign(data.downloadUrl);
    else setMessage(data.error || "Download failed");
  }

  async function deleteFile(file: FileRow) {
    if (!window.confirm(`Delete ${file.name}?`)) return;
    const response = await fetch(`/api/files/${file.id}`, { method: "DELETE" });
    if (!response.ok) {
      const data = await response.json();
      setMessage(data.error || "Delete failed");
      return;
    }
    await loadFiles();
  }

  async function shareFile(file: FileRow) {
    const input = window.prompt(
      "Enter recipient email addresses, separated by commas:",
    );
    if (!input) return;

    const emails = input
      .split(",")
      .map((email) => email.trim())
      .filter(Boolean);
    const response = await fetch(`/api/files/${file.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emails }),
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.error || "Sharing failed");
      return;
    }

    setMessage(
      data.missingEmails?.length
        ? `Shared with ${data.sharedWith} recipient(s). Missing: ${data.missingEmails.join(", ")}`
        : `Shared with ${data.sharedWith} recipient(s).`,
    );
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
  }

  function formatBytes(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <strong>DropKnox</strong>
        <button className="secondary" onClick={signOut}>Sign out</button>
      </header>
      <section className="card">
        <div className="storage-meter" aria-label="Storage usage">
          <div>
            <strong>{formatBytes(storageUsed)} used</strong>
            <span>{formatBytes(storageRemaining)} remaining</span>
          </div>
          <div className="storage-track">
            <div
              className="storage-fill"
              style={{
                width: `${Math.min(
                  (storageUsed / Math.max(storageLimit, 1)) * 100,
                  100,
                )}%`,
              }}
            />
          </div>
        </div>
        <div className="card-heading">
          <div>
            <p className="eyebrow">My files</p>
            <h1>Cloud storage</h1>
          </div>
          <button
            className="primary"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? "Uploading…" : "Upload file"}
          </button>
          <input
            ref={inputRef}
            type="file"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadFile(file);
              event.target.value = "";
            }}
          />
        </div>
        {message && <p className="notice">{message}</p>}
        {loading ? (
          <p>Loading files…</p>
        ) : files.length === 0 ? (
          <div className="empty-state">
            <h2>No files yet</h2>
            <p>Upload a file to start your DropKnox storage.</p>
          </div>
        ) : (
          <div className="file-list">
            {files.map((file) => (
              <div className="file-row" key={file.id}>
                <div className="file-icon" aria-hidden="true">D</div>
                <div className="file-details">
                  <strong>{file.name}</strong>
                  <span>{formatBytes(Number(file.size_bytes))}</span>
                </div>
                <button className="secondary" onClick={() => void downloadFile(file)}>Download</button>
                <button className="secondary" onClick={() => void shareFile(file)}>Share</button>
                <button className="danger" onClick={() => void deleteFile(file)}>Delete</button>
              </div>
            ))}
          </div>
        )}
        {sharedFiles.length > 0 && (
          <>
            <h2 className="shared-heading">Shared with me</h2>
            <div className="file-list">
              {sharedFiles.map((file) => (
                <div className="file-row" key={file.id}>
                  <div className="file-icon" aria-hidden="true">D</div>
                  <div className="file-details">
                    <strong>{file.name}</strong>
                    <span>{formatBytes(Number(file.size_bytes))}</span>
                  </div>
                  <button
                    className="secondary"
                    onClick={() => void downloadFile(file)}
                  >
                    Download
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
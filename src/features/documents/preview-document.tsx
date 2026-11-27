"use client";

import { useEffect, useRef, useState } from "react";
import type { OfficePreview } from "./preview-data";

export function DocumentPreview({
  url,
  mimeType,
  fileName,
}: {
  url: string;
  mimeType: string;
  fileName: string;
}) {
  return (
    <PreviewContent
      key={`${url}:${mimeType}:${fileName}`}
      url={url}
      mimeType={mimeType}
      fileName={fileName}
    />
  );
}

function PreviewContent({
  url,
  mimeType,
  fileName,
}: {
  url: string;
  mimeType: string;
  fileName: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<OfficePreview | null>(null);
  const [status, setStatus] = useState("Loading preview…");
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const image = mimeType === "image/png" || mimeType === "image/jpeg";
  useEffect(() => {
    let stopped = false;
    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let destroy: (() => void) | undefined;
    const controller = new AbortController();
    const fail = () => {
      if (!stopped) {
        setFailed(true);
        setStatus(
          "Preview unavailable. Download the original document to view it.",
        );
      }
    };
    const source = new URL(url, window.location.origin);
    if (source.origin !== window.location.origin) {
      fail();
      return;
    }
    if (image) return;
    void (async () => {
      if (mimeType === "application/pdf") {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const task = pdfjs.getDocument({
          url: source.href,
          enableXfa: false,
          stopAtErrors: true,
          disableAutoFetch: true,
          disableStream: true,
          maxImageSize: 16_000_000,
        });
        destroy = () => {
          void task.destroy();
        };
        timer = setTimeout(() => {
          destroy?.();
          fail();
        }, 15_000);
        const pdf = await task.promise;
        if (stopped) return;
        setPages(pdf.numPages);
        const selected = await pdf.getPage(Math.min(page, pdf.numPages));
        const natural = selected.getViewport({ scale: 1 });
        const viewport = selected.getViewport({
          scale: Math.min(1.5, 1200 / natural.width, 1600 / natural.height),
        });
        const target = canvas.current;
        if (stopped || !target) return;
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        await selected.render({ canvas: target, viewport }).promise;
        clearTimeout(timer);
        if (!stopped) setStatus("");
      } else {
        const kind = fileName.toLowerCase().endsWith(".docx")
          ? "docx"
          : fileName.toLowerCase().endsWith(".xlsx")
            ? "xlsx"
            : null;
        if (!kind) throw new Error("Unsupported preview");
        const response = await fetch(source, {
          signal: controller.signal,
          cache: "no-store",
          credentials: "same-origin",
        });
        if (
          !response.ok ||
          Number(response.headers.get("content-length")) > 50 * 1024 * 1024
        )
          throw new Error("Unable to load");
        const reader = response.body?.getReader();
        if (!reader) throw new Error("Unable to load");
        const chunks: Uint8Array[] = [];
        let length = 0;
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          length += chunk.value.length;
          if (length > 50 * 1024 * 1024) {
            await reader.cancel();
            throw new Error("File too large");
          }
          chunks.push(chunk.value);
        }
        const combined = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) {
          combined.set(chunk, offset);
          offset += chunk.length;
        }
        const bytes = combined.buffer;
        if (stopped) return;
        if (bytes.byteLength > 50 * 1024 * 1024)
          throw new Error("File too large");
        worker = new Worker(
          new URL("./preview-office.worker.ts", import.meta.url),
          { type: "module" },
        );
        timer = setTimeout(() => {
          worker?.terminate();
          fail();
        }, 15_000);
        worker.onerror = () => {
          clearTimeout(timer);
          worker?.terminate();
          fail();
        };
        worker.onmessage = (
          event: MessageEvent<OfficePreview | { error: string }>,
        ) => {
          clearTimeout(timer);
          worker?.terminate();
          if (stopped) return;
          if ("error" in event.data) fail();
          else {
            setData(event.data);
            setStatus("");
          }
        };
        worker.postMessage({ bytes, kind }, [bytes]);
      }
    })().catch(() => {
      if (!controller.signal.aborted) fail();
    });
    return () => {
      stopped = true;
      controller.abort();
      worker?.terminate();
      clearTimeout(timer);
      destroy?.();
    };
  }, [url, mimeType, fileName, image, page]);
  if (image)
    return (
      <div className="overflow-auto rounded-xl border bg-white p-4">
        {/* Native image decoding; authorized same-origin source. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url.startsWith("/") && !url.startsWith("//") ? url : undefined}
          alt={fileName}
          className="max-h-[640px] max-w-full object-contain"
          onError={() => {
            setFailed(true);
            setStatus(
              "Preview unavailable. Download the original document to view it.",
            );
          }}
        />
        {failed ? <p role="alert">{status}</p> : null}
      </div>
    );
  return (
    <div
      className="overflow-auto rounded-xl border bg-white p-4"
      aria-label={`Preview of ${fileName}`}
    >
      {status ? (
        <p
          role={failed ? "alert" : "status"}
          className={
            failed ? "text-destructive" : "animate-pulse text-muted-foreground"
          }
        >
          {status}
        </p>
      ) : null}
      {mimeType === "application/pdf" ? (
        <>
          <canvas ref={canvas} className="max-w-full" />
          <div className="flex items-center gap-4 pt-4">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous page
            </button>
            <span>
              Page {page} of {pages || "…"}
            </span>
            <button
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next page
            </button>
          </div>
        </>
      ) : null}
      {data?.truncated ? (
        <p role="status" className="pb-4 text-sm text-muted-foreground">
          This preview is truncated. Download the original for the complete
          document.
        </p>
      ) : null}
      {data?.kind === "text" ? (
        <pre className="whitespace-pre-wrap font-sans text-sm">{data.text}</pre>
      ) : null}
      {data?.kind === "sheets"
        ? data.sheets.map((sheet, index) => (
            <section key={index} className="pb-8">
              <h3 className="pb-4 text-lg font-semibold">{sheet.name}</h3>
              <div className="max-h-[640px] overflow-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {sheet.rows.map((row, r) => (
                      <tr key={r} className="h-11 border-b">
                        {row.map((cell, c) => (
                          <td key={c} className="border-r px-4 py-2">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))
        : null}
    </div>
  );
}

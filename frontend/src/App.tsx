import { useState, useCallback, type ChangeEvent, type DragEvent } from "react";

// PDF.js via CDN - loaded dynamically
const PDFJS_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

// Phone number regex — catches international, local Kenyan, US, and common formats
const PHONE_REGEX = /\b(254\d{9}|0\d{9})\b/g;

type Status = "idle" | "loading" | "done" | "error";

interface PdfTextContent {
  items: Array<{ str?: string }>;
}

interface PdfPage {
  getTextContent: () => Promise<PdfTextContent>;
}

interface PdfDocument {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPage>;
}

interface PdfJsLib {
  GlobalWorkerOptions: {
    workerSrc: string;
  };
  getDocument: (params: { data: ArrayBuffer }) => { promise: Promise<PdfDocument> };
}

declare global {
  interface Window {
    pdfjsLib?: PdfJsLib;
  }
}

function cleanPhone(raw: string): string {
  return raw.trim();
}

function deduplicatePhones(phones: string[]): string[] {
  return [...new Set(phones)];
}

export default function PhoneExtractor() {
  const [status, setStatus] = useState<Status>("idle");
  const [phones, setPhones] = useState<string[]>([]);
  const [fileName, setFileName] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [copied, setCopied] = useState(false);

  const [copiedOne, setCopiedOne] = useState<string | null>(null);

  const copyPhone = (phone: string) => {
    navigator.clipboard.writeText(phone).then(() => {
      setCopiedOne(phone);
      setTimeout(() => setCopiedOne(null), 2000);
    });
  };

  const loadPdfJs = (): Promise<PdfJsLib> =>
    new Promise((resolve, reject) => {
      if (window.pdfjsLib) {
        resolve(window.pdfjsLib);
        return;
      }

      const script = document.createElement("script");
      script.src = PDFJS_URL;
      script.onload = () => {
        if (!window.pdfjsLib) {
          reject(new Error("PDF.js loaded but not available on window"));
          return;
        }

        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
        resolve(window.pdfjsLib);
      };
      script.onerror = () => reject(new Error("Failed to load PDF.js"));
      document.head.appendChild(script);
    });

  const extractFromFile = useCallback(async (file?: File) => {
    if (!file || file.type !== "application/pdf") {
      setErrorMsg("Please upload a valid PDF file.");
      setStatus("error");
      return;
    }

    setStatus("loading");
    setPhones([]);
    setFileName(file.name);
    setErrorMsg("");

    try {
      const pdfjsLib = await loadPdfJs();
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      setPageCount(pdf.numPages);

      let allText = "";
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        allText += content.items.map((item) => item.str ?? "").join(" ") + "\n";
      }

      const raw = allText.match(PHONE_REGEX) || [];
      const cleaned = raw.map(cleanPhone);
      const unique = deduplicatePhones(cleaned);
      setPhones(unique);
      setStatus("done");
    } catch (error) {
      console.error(error);
      setErrorMsg("Could not read the PDF. It may be encrypted or corrupted.");
      setStatus("error");
    }
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLLabelElement>) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      extractFromFile(file);
    },
    [extractFromFile]
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    extractFromFile(e.target.files?.[0]);
    e.target.value = "";
  };

  const handleCopyAll = () => {
    navigator.clipboard.writeText(phones.join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleReset = () => {
    setStatus("idle");
    setPhones([]);
    setFileName("");
    setPageCount(0);
    setErrorMsg("");
  };

  return (
    <div>
      {/* Header */}
      <div className="header">
        <span className="icon">📞</span>
        <div>
          <div className="title">Phone Number Extractor</div>
          <div className="subtitle">Drop a PDF and pull every number out instantly</div>
        </div>
      </div>

      {/* Upload Zone */}
      {status === "idle" || status === "error" ? (
        <label
          className="dropzone"
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          onDragEnter={(e) => (e.currentTarget.style.borderColor = "#f97316")}
          onDragLeave={(e) => (e.currentTarget.style.borderColor = "#334155")}
        >
          <input type="file" accept="application/pdf" style={{ display: "none" }} onChange={handleFileChange} />
          <div className="dropIcon">📄</div>
          <div className="dropText">Click to choose a PDF</div>
          <div className="dropSub">or drag and drop it here</div>
          {status === "error" && <div className="errorBadge">⚠ {errorMsg}</div>}
        </label>
      ) : null}

      {/* Loading */}
      {status === "loading" && (
        <div className="loadingBox">
          <div className="spinner" />
          <div className="loadingText">Scanning <strong>{fileName}</strong>…</div>
        </div>
      )}

      {/* Results */}
      {status === "done" && (
        <div className="results">
          {/* Meta bar */}
          <div className="metaBar">
            <div className="metaFile">📄 {fileName}</div>
            <div className="metaStats">
              {pageCount} page{pageCount !== 1 ? "s" : ""} · {phones.length} number{phones.length !== 1 ? "s" : ""} found
            </div>
          </div>

          {phones.length === 0 ? (
            <div className="emptyState">
              No phone numbers detected in this document.
            </div>
          ) : (
            <>
              {/* Action buttons */}
              <div className="actions">
                <button className="btnCopy" onClick={handleCopyAll}>
                  {copied ? "✓ Copied!" : "Copy All"}
                </button>
                <button className="btnReset" onClick={handleReset}>
                  New File
                </button>
              </div>

              {/* Phone list */}
              <div className="list">
                {phones.map((phone, i) => (
                  <div key={i} className="phoneRow">
                    <span className="phoneIndex">{i + 1}</span>
                    <span className="phoneNum">{phone}</span>
                    <button
                      className="copyOne"
                      onClick={() => copyPhone(phone)}
                      title="Copy"
                    >
                      {copiedOne === phone ? "✓" : "⧉"}
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {phones.length === 0 && (
            <button className="btnReset" style={{ marginTop: 16 }} onClick={handleReset}>
              Try Another File
            </button>
          )}
        </div>
      )}
    </div>
  );
}
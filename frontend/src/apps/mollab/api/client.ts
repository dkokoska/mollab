export const IS_STANDALONE =
  import.meta.env.VITE_STANDALONE === "true" ||
  (typeof window !== "undefined" && window.location.protocol === "file:");

export async function downloadBinaryUrl(
  urlPath: string,
  filename: string,
  label: string
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const resp = await fetch(urlPath, { signal: controller.signal });
    if (!resp.ok) {
      let detail = `${label} failed (${resp.status})`;
      try {
        const j = await resp.json();
        if (j?.detail) detail = String(j.detail);
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(`${label} download timed out`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function triggerBrowserDownload(targetUrl: string): void {
  const clean = targetUrl.trim();
  if (!clean) return;
  const link = document.createElement("a");
  link.href = clean;
  link.rel = "noopener noreferrer";
  if (clean.startsWith("/")) {
    link.download = "";
  } else {
    link.target = "_blank";
  }
  document.body.appendChild(link);
  link.click();
  link.remove();
}

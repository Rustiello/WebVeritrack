export const downloadTextFile = (
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void => {
  const blob = new Blob([content], { type: mimeType });
  downloadBlob(blob, filename);
};

export const downloadBlob = (blob: Blob, filename: string): void => {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
};

export const downloadFileFromUrl = async (url: string, filename: string): Promise<void> => {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    downloadBlob(blob, filename);
  } catch {
    // If CORS blocks direct fetch, open in a new tab so the browser handles the PDF/file.
    window.open(url, '_blank', 'noopener,noreferrer');
  }
};

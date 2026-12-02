import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

const CERTIFICATE_WIDTH = 1123;
const CERTIFICATE_HEIGHT = 794;

const waitForImages = async (doc: Document) => {
  const images = Array.from(doc.querySelectorAll('img'));
  await Promise.all(
    images.map((img) => {
      if (img.complete) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 4000);
      });
    })
  );
};

const renderHtmlPageToCanvas = async (html: string): Promise<HTMLCanvasElement> => {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${CERTIFICATE_WIDTH}px`;
  iframe.style.height = `${CERTIFICATE_HEIGHT}px`;
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  document.body.appendChild(iframe);

  try {
    await new Promise<void>((resolve) => {
      iframe.onload = () => resolve();
      iframe.srcdoc = html;
    });

    const doc = iframe.contentDocument;
    if (!doc?.body) {
      throw new Error('Unable to initialize certificate PDF renderer.');
    }

    await waitForImages(doc);
    await new Promise((resolve) => setTimeout(resolve, 60));

    return await html2canvas(doc.body, {
      width: CERTIFICATE_WIDTH,
      height: CERTIFICATE_HEIGHT,
      windowWidth: CERTIFICATE_WIDTH,
      windowHeight: CERTIFICATE_HEIGHT,
      scale: 1.5,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
    });
  } finally {
    document.body.removeChild(iframe);
  }
};

export const renderCertificateHtmlPagesToPdfBlob = async (pagesHtml: string[]): Promise<Blob> => {
  if (!pagesHtml.length) {
    throw new Error('No certificate pages provided.');
  }

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'px',
    format: [CERTIFICATE_WIDTH, CERTIFICATE_HEIGHT],
    hotfixes: ['px_scaling'],
  });

  for (let index = 0; index < pagesHtml.length; index += 1) {
    const canvas = await renderHtmlPageToCanvas(pagesHtml[index]);
    const imageData = canvas.toDataURL('image/jpeg', 0.94);

    if (index > 0) {
      pdf.addPage([CERTIFICATE_WIDTH, CERTIFICATE_HEIGHT], 'landscape');
    }

    pdf.addImage(imageData, 'JPEG', 0, 0, CERTIFICATE_WIDTH, CERTIFICATE_HEIGHT);
  }

  return pdf.output('blob');
};

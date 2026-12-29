/**
 * Print helper using a hidden iframe so we never rely on window.open popups
 * (compatible with Chrome, Windows 10, and sandboxed iframe preview environments).
 */

export function printPdfBlob(blob: Blob): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = url;

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        URL.revokeObjectURL(url);
      }, 60000);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        resolve();
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Print dialog could not be opened.'));
      } finally {
        cleanup();
      }
    };

    iframe.onerror = () => {
      cleanup();
      reject(new Error('Failed to load PDF for printing.'));
    };

    document.body.appendChild(iframe);
  });
}

export function printImageWithSize(
  imageUrl: string,
  widthMm: number,
  heightMm: number,
  title = 'NS EDITOR Print'
): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      reject(new Error('Print frame unavailable.'));
      return;
    }

    const safeW = Math.max(5, Number(widthMm.toFixed(2)));
    const safeH = Math.max(5, Number(heightMm.toFixed(2)));
    const orientation = safeW > safeH ? 'landscape' : 'portrait';

    doc.open();
    doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${title.replace(/</g, '&lt;')}</title>
    <style>
      @page { size: ${orientation}; margin: 10mm; }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #ffffff;
      }
      img {
        width: ${safeW}mm;
        height: ${safeH}mm;
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
        display: block;
      }
    </style>
  </head>
  <body>
    <img id="print-target" src="${imageUrl}" alt="${title.replace(/"/g, '&quot;')}" />
  </body>
</html>`);
    doc.close();

    const img = doc.getElementById('print-target') as HTMLImageElement | null;
    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        resolve();
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Unable to open print dialog.'));
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 60000);
      }
    };

    if (img && img.complete) {
      setTimeout(triggerPrint, 120);
    } else if (img) {
      img.onload = () => setTimeout(triggerPrint, 120);
      img.onerror = () => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        reject(new Error('Image failed to load in print preview.'));
      };
    } else {
      setTimeout(triggerPrint, 150);
    }
  });
}

import { renderQrCode } from './locations.js';

export async function printLocationsPdf(locations, columns = 2) {
  const selected = locations.filter(Boolean);
  if (!selected.length) throw new Error('Selecione pelo menos um local.');
  const rows = columns === 2 ? 2 : 3;
  const cardsPerPage = columns * rows;
  if (window.jspdf?.jsPDF && window.QRCode) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const margin = 12;
    const cardWidth = (210 - margin * 2 - 8) / columns;
    const cardHeight = (297 - margin * 2 - 8) / rows;
    for (let index = 0; index < selected.length; index += 1) {
      const pageIndex = Math.floor(index / cardsPerPage);
      const indexOnPage = index % cardsPerPage;
      if (index > 0 && indexOnPage === 0) pdf.addPage();
      const col = indexOnPage % columns;
      const row = Math.floor(indexOnPage / columns);
      const x = margin + col * (cardWidth + 8);
      const y = margin + row * (cardHeight + 8);
      pdf.setDrawColor(210, 216, 222);
      pdf.roundedRect(x, y, cardWidth, cardHeight, 3, 3);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(15);
      pdf.text(selected[index].name, x + cardWidth / 2, y + 16, { align: 'center', maxWidth: cardWidth - 8 });
      const holder = document.createElement('div');
      renderQrCode(holder, selected[index].qrToken, 320);
      const canvas = holder.querySelector('canvas');
      if (canvas) {
        const qrSize = Math.min(cardWidth - 14, cardHeight - 30);
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', x + (cardWidth - qrSize) / 2, y + 23, qrSize, qrSize);
      }
      pdf.setFont('courier', 'normal');
      pdf.setFontSize(6);
      pdf.text(selected[index].id, x + cardWidth / 2, y + cardHeight - 6, { align: 'center' });
      void pageIndex;
    }
    pdf.save('operacao-infiltrado-qr-codes.pdf');
    return 'pdf';
  }
  const printWindow = window.open('', '_blank', 'noopener,noreferrer');
  if (!printWindow) throw new Error('Permita pop-ups para gerar a folha de impressão.');
  const html = selected.map((location) => `<article class="print-card"><h2>${escapeHtml(location.name)}</h2><div class="print-qr" data-token="${escapeHtml(location.qrToken)}"></div><small>${escapeHtml(location.id)}</small></article>`).join('');
  printWindow.document.write(`<!doctype html><html><head><title>QR Codes — OPERAÇÃO: INFILTRADO</title><style>@page{size:A4;margin:12mm}body{font-family:Arial;display:grid;grid-template-columns:repeat(${columns},1fr);gap:8mm}.print-card{border:1px solid #ccd2d9;border-radius:8px;min-height:125mm;text-align:center;padding:8mm;box-sizing:border-box}.print-qr{height:55mm;margin:8mm auto}.print-qr img{width:55mm;height:55mm}h2{font-size:16pt}small{font:7pt monospace}</style></head><body>${html}</body></html>`);
  printWindow.document.close();
  printWindow.addEventListener('load', () => {
    selected.forEach((location, index) => renderQrCode(printWindow.document.querySelectorAll('.print-qr')[index], location.qrToken, 220));
    printWindow.print();
  });
  return 'print';
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

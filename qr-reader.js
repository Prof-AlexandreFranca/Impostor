export async function startQrReader({ elementId, onScan, onError }) {
  if (!window.Html5Qrcode) {
    onError?.('Leitor de câmera indisponível neste navegador. Use a entrada de teste abaixo.');
    return null;
  }
  const scanner = new window.Html5Qrcode(elementId);
  try {
    await scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async (decodedText) => {
        try { await scanner.stop(); } catch { /* câmera já pode ter sido interrompida */ }
        onScan(decodedText);
      },
      () => {}
    );
    return scanner;
  } catch (error) {
    onError?.('Não foi possível abrir a câmera. Confira a permissão do navegador.');
    return null;
  }
}

export async function stopQrReader(scanner) {
  if (!scanner) return;
  try { await scanner.stop(); } catch { /* no-op */ }
}

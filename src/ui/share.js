// E1: Generazione immagine risultato su canvas + navigator.share / download fallback

// `avvisa(messaggio)` (facoltativo) dice all'utente cosa è successo quando manca la condivisione nativa
export async function shareRunResult({ meters, score, biomeName, skinName, isDaily = false, seed = null, avvisa = null }) {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 800;
  const ctx = canvas.getContext('2d');

  // Sfondo gradiente
  const grad = ctx.createLinearGradient(0, 0, 0, 800);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1e3a5f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 600, 800);

  // Torre stilizzata
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(210, 140, 180, 560);
  ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
  for (let y = 170; y < 680; y += 50) {
    ctx.fillRect(235, y, 36, 24);
    ctx.fillRect(329, y, 36, 24);
  }

  // Titolo
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TOWER CLIMB', 300, 78);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(isDaily ? 'SFIDA DEL GIORNO' : 'NUOVA SCALATA', 300, 114);

  // Altezza grande
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 104px system-ui, sans-serif';
  ctx.fillText(`${meters} m`, 300, 320);

  // Punteggio
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 38px system-ui, sans-serif';
  ctx.fillText(`${score.toLocaleString('it-IT')} pt`, 300, 390);

  // Dettagli
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(`Zona: ${biomeName}`, 300, 480);
  ctx.fillText(`Skin: ${skinName}`, 300, 520);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Riesci a battermi?', 300, 730);

  const shareUrl = seed ? `${window.location.origin}${window.location.pathname}?seed=${seed}` : window.location.href;
  const text = `Ho scalato ${meters} m (${score.toLocaleString('it-IT')} pt) su Tower Climb! Riesci a battermi?`;

  try {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const file = blob ? new File([blob], 'tower-climb-risultato.png', { type: 'image/png' }) : null;

    if (navigator.share && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title: 'Tower Climb', text, url: shareUrl, files: [file] });
      return 'shared';
    }
    if (navigator.share) {
      await navigator.share({ title: 'Tower Climb', text, url: shareUrl });
      return 'shared';
    }
  } catch (err) {
    if (err?.name === 'AbortError') return 'cancelled';
    // share non disponibile -> fallback download
  }

  // Fallback: scarica PNG + copia testo
  let scaricata = false;
  let copiata = false;
  try {
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `tower-climb-${meters}m.png`;
    a.click();
    scaricata = true;
  } catch {
    // Ignora
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(`${text} ${shareUrl}`);
      copiata = true;
    } catch {
      // Ignora
    }
  }
  if (scaricata && copiata) avvisa?.('Immagine scaricata e testo copiato');
  else if (scaricata) avvisa?.('Immagine scaricata');
  else if (copiata) avvisa?.('Testo copiato');
  else avvisa?.('Impossibile condividere su questo dispositivo');
  return 'downloaded';
}

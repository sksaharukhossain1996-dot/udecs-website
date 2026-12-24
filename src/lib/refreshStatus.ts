// Boss complaint: refresh/reload buttons looked dead because unchanged data left the screen identical.
// Every refresh control now reports when it ran and what it found.
export function refreshStamp(label: string, count?: number) {
  const time = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  const many = typeof count === 'number' && Number.isFinite(count) ? ' - ' + count + (count === 1 ? ' record' : ' records') : '';
  return label + ' at ' + time + many + '. Data reloaded from the server.';
}

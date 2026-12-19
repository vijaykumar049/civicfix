// Convert real browser fix timestamps into the API server's clock domain.
// This shifts timestamps by measured clock skew, never changes the age of a reading.
export async function getServerClockOffset(api) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const started = Date.now();
    const { data } = await api.get('/health', { params: { clock: started }, timeout: 30000 });
    const ended = Date.now();
    const server = Date.parse(data?.timestamp);
    if (Number.isFinite(server) && ended >= started && ended - started <= 10000) {
      return server - (started + ended) / 2;
    }
  }
  throw new Error('gpsFailed');
}

export function shiftGpsTimestamp(timestamp, offset) {
  const time = Date.parse(timestamp);
  if (!Number.isFinite(time) || !Number.isFinite(offset)) throw new Error('gpsFailed');
  return new Date(time + offset).toISOString();
}

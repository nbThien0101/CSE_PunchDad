const PING_TIMEOUT_MS = 25000;

async function pingHealth(url) {
  const startedAt = Date.now();
  const response = await fetch(url, {
    method: 'GET',
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(PING_TIMEOUT_MS),
  });
  return {
    ok: response.ok,
    status: response.status,
    latencyMs: Date.now() - startedAt,
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const now = new Date();
  const currentHourUTC = now.getUTCHours();
  const forcePing = req.query?.force === '1' || req.query?.force === 'true';

  // Keep Render awake during active Vietnam hours: 07:00 - 01:00 next day (00:00 - 17:59 UTC)
  const isAwakeTime = currentHourUTC >= 0 && currentHourUTC <= 17;

  if (!isAwakeTime && !forcePing) {
    console.log('[KeepAlive] Sleep window (1AM - 7AM VN), skipping ping.');
    return res.status(200).json({
      status: 'sleep',
      message: 'Outside of awake hours (1AM - 7AM VN). Let Render sleep.',
      timestamp: now.toISOString(),
    });
  }

  const renderApiUrl = (process.env.RENDER_API_URL || 'https://cse-punchdad-api.onrender.com').replace(/\/+$/, '');
  const healthUrl = `${renderApiUrl}/api/health`;

  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const result = await pingHealth(healthUrl);
      console.log(
        `[KeepAlive] Attempt ${attempt}: HTTP ${result.status} in ${result.latencyMs}ms (${healthUrl})`
      );

      if (result.ok) {
        return res.status(200).json({
          status: 'pinged',
          renderStatus: result.status,
          latencyMs: result.latencyMs,
          attempt,
          timestamp: new Date().toISOString(),
          message: 'Render server was successfully pinged to keep alive.',
        });
      }

      lastError = `HTTP ${result.status}`;
    } catch (error) {
      lastError = error?.message || 'Network/timeout error';
      console.error(`[KeepAlive] Attempt ${attempt} failed (${healthUrl}): ${lastError}`);
    }
  }

  return res.status(502).json({
    status: 'error',
    message: 'Failed to ping Render server.',
    detail: lastError,
    timestamp: new Date().toISOString(),
  });
}

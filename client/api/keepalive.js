export default async function handler(req, res) {
  const now = new Date();
  const currentHourUTC = now.getUTCHours();

  // Keep Render awake during active Vietnam hours: 07:00 - 01:00 next day (00:00 - 17:59 UTC)
  const isAwakeTime = currentHourUTC >= 0 && currentHourUTC <= 17;

  if (!isAwakeTime) {
    return res.status(200).json({
      status: 'sleep',
      message: 'Outside of awake hours (1AM - 7AM VN). Let Render sleep.',
    });
  }

  try {
    const renderApiUrl = process.env.RENDER_API_URL || 'https://cse-punchdad-api.onrender.com';
    const response = await fetch(`${renderApiUrl}/api/health`);

    if (response.ok) {
      return res.status(200).json({
        status: 'pinged',
        message: 'Render server was successfully pinged to keep alive.',
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Failed to ping Render server.',
    });
  } catch {
    return res.status(500).json({
      status: 'error',
      message: 'Network error when pinging Render.',
    });
  }
}

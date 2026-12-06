/**
 * Extracts the transaction amount (tag `54`) from an EMVCo VietQR TLV payload,
 * returning `null` for non-EMVCo URIs (`data:image/`, `http(s)://`) or static QRs without tag `54`.
 */
export function parseVietQrAmount(qrValue) {
  if (!qrValue || typeof qrValue !== 'string') return null;
  const trimmed = qrValue.trim();
  if (
    !trimmed ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return null;
  }
  if (!trimmed.startsWith('000201')) {
    return null;
  }

  let offset = 0;
  let foundAmount = null;
  while (offset + 4 <= trimmed.length) {
    const tag = trimmed.slice(offset, offset + 2);
    const lenStr = trimmed.slice(offset + 2, offset + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      return null;
    }
    const len = Number.parseInt(lenStr, 10);
    const valueStart = offset + 4;
    const valueEnd = valueStart + len;
    if (valueEnd > trimmed.length) {
      return null;
    }
    if (tag === '54') {
      const value = trimmed.slice(valueStart, valueEnd);
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed > 0) {
        foundAmount = Math.round(parsed);
      }
    }
    offset = valueEnd;
  }

  return offset === trimmed.length ? foundAmount : null;
}

/**
 * Checks whether an EMVCo QR payload matches the expected payment amount.
 * Non-EMVCo image URLs or static QRs without tag `54` return `true`.
 */
export function hasMatchingQrAmount(qrRaw, expectedAmount) {
  if (!qrRaw) return false;
  if (!expectedAmount || expectedAmount <= 0) return true;
  const qrAmount = parseVietQrAmount(qrRaw);
  return qrAmount === null || Math.round(qrAmount) === Math.round(expectedAmount);
}

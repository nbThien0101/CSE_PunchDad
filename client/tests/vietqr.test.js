import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasMatchingQrAmount, parseVietQrAmount } from '../src/utils/vietqr.js';

function tlv(tag, value) {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

test('parseVietQrAmount extracts tag 54 from valid EMVCo VietQR payload', () => {
  const payload = tlv('00', '01') + tlv('01', '12') + tlv('53', '704') + tlv('54', '50000') + tlv('58', 'VN') + tlv('63', 'ABCD');
  assert.equal(parseVietQrAmount(payload), 50000);
});

test('parseVietQrAmount returns null for static QR without tag 54, image URLs, and malformed TLV', () => {
  const staticPayload = tlv('00', '01') + tlv('01', '11') + tlv('53', '704') + tlv('58', 'VN') + tlv('63', 'ABCD');
  assert.equal(parseVietQrAmount(staticPayload), null);
  assert.equal(parseVietQrAmount('https://api.vietqr.io/image/970422-12345-compact2.png?amount=50000'), null);
  assert.equal(parseVietQrAmount('data:image/png;base64,iVBORw0KGgo='), null);
  assert.equal(parseVietQrAmount('000201010299'), null);
  assert.equal(parseVietQrAmount('00020154XX50000'), null);
  assert.equal(parseVietQrAmount(''), null);
});

test('hasMatchingQrAmount detects mismatched stale amounts and allows matching or static QRs', () => {
  const qr50k = tlv('00', '01') + tlv('01', '12') + tlv('54', '50000') + tlv('63', 'ABCD');
  const qrStatic = tlv('00', '01') + tlv('01', '11') + tlv('58', 'VN') + tlv('63', 'ABCD');

  assert.equal(hasMatchingQrAmount(qr50k, 50000), true);
  assert.equal(hasMatchingQrAmount(qr50k, 60000), false);
  assert.equal(hasMatchingQrAmount(qrStatic, 60000), true);
  assert.equal(hasMatchingQrAmount('https://img.example.com/qr.png', 60000), true);
  assert.equal(hasMatchingQrAmount('', 50000), false);
});

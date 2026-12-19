import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatCompactVnd,
  formatCurrencyVnd,
  filterManageMembers,
  filterManageSessions,
  filterMyPayments,
  getDateParts,
} from '../src/utils/paymentDashboard.js';

test('formatCurrencyVnd and formatCompactVnd format VND amounts cleanly', () => {
  assert.equal(formatCurrencyVnd(60000), '60.000đ');
  assert.equal(formatCurrencyVnd(0), '0đ');
  assert.equal(formatCompactVnd(1500000), '1,5tr');
  assert.equal(formatCompactVnd(2000000), '2tr');
  assert.equal(formatCompactVnd(75000), '75.000đ');
});

test('getDateParts extracts day and month label safely', () => {
  const parts = getDateParts('2026-12-05T10:00:00.000Z');
  assert.equal(parts.day, '05');
  assert.equal(parts.month, 'THG 12');
  assert.equal(getDateParts(null).day, '--');
});

test('filterMyPayments supports status filters including OPEN and ALL', () => {
  const list = [
    { id: '1', status: 'PENDING' },
    { id: '2', status: 'PAID' },
    { id: '3', status: 'CONFIRMED' },
  ];
  assert.deepEqual(filterMyPayments(list, 'PENDING').map((x) => x.id), ['1']);
  assert.deepEqual(filterMyPayments(list, 'OPEN').map((x) => x.id), ['1', '2']);
  assert.deepEqual(filterMyPayments(list, 'ALL').map((x) => x.id), ['1', '2', '3']);
});

test('filterManageMembers filters by status and searches member or session info', () => {
  const members = [
    {
      user: { id: 'u1', displayName: 'Nguyễn Minh', username: 'minh', phone: '090123' },
      payments: [
        { id: 'p1', status: 'PENDING', session: { title: 'Kèo thứ 4', location: 'Sân K34' } },
        { id: 'p2', status: 'CONFIRMED', session: { title: 'Kèo cũ', location: 'Sân B' } },
      ],
    },
    {
      user: { id: 'u2', displayName: 'Trần Hoàng', username: 'hoang', phone: '090999' },
      payments: [
        { id: 'p3', status: 'CONFIRMED', session: { title: 'Kèo thứ 4', location: 'Sân K34' } },
      ],
    },
  ];

  const openOnly = filterManageMembers(members, { statusFilter: 'OPEN', search: '' });
  assert.equal(openOnly.length, 1);
  assert.equal(openOnly[0].user.id, 'u1');
  assert.deepEqual(openOnly[0].visiblePayments.map((p) => p.id), ['p1']);

  const searchSession = filterManageMembers(members, { statusFilter: 'ALL', search: 'k34' });
  assert.equal(searchSession.length, 2);
});

test('filterManageSessions filters both member payments and guest players', () => {
  const sessions = [
    {
      id: 's1',
      title: 'Trận cuối tuần',
      location: 'Chảo Lửa',
      payer: { displayName: 'Admin' },
      payments: [
        { id: 'p1', status: 'CONFIRMED', user: { displayName: 'An', username: 'an' } },
      ],
      guests: [
        { id: 'g1', name: 'Khách Bình', phone: '0988', isPaid: false },
      ],
    },
  ];

  // Unpaid guest keeps session visible under OPEN / PENDING filter
  const pendingSessions = filterManageSessions(sessions, { statusFilter: 'PENDING', search: '' });
  assert.equal(pendingSessions.length, 1);
  assert.equal(pendingSessions[0].visiblePayments.length, 0);
  assert.equal(pendingSessions[0].visibleGuests.length, 1);

  // Search by guest name
  const searchGuest = filterManageSessions(sessions, { statusFilter: 'OPEN', search: 'bình' });
  assert.equal(searchGuest.length, 1);
  assert.equal(searchGuest[0].visibleGuests[0].id, 'g1');
});

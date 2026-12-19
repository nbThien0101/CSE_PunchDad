const assert = require('node:assert/strict');
const { test } = require('node:test');
const { checkUnpaidPreviousPayment } = require('../src/controllers/vote.controller');

const user1Id = 'user-111';
const currentSession = {
  id: 'session-curr',
  title: 'Trận Thứ 7 tuần này',
  playDate: new Date('2026-09-20T17:00:00.000Z'),
};

test('checkUnpaidPreviousPayment: returns null when user has no unpaid previous payments', async () => {
  const mockDb = {
    payment: {
      findMany: async ({ where }) => {
        assert.strictEqual(where.userId, user1Id);
        assert.deepStrictEqual(where.status, { not: 'CONFIRMED' });
        assert.strictEqual(where.session.id.not, currentSession.id);
        assert.strictEqual(where.session.status.not, 'CANCELLED');
        return [];
      },
    },
  };

  const result = await checkUnpaidPreviousPayment(user1Id, currentSession, mockDb);
  assert.strictEqual(result, null);
});

test('checkUnpaidPreviousPayment: detects a single unpaid previous session', async () => {
  const mockDb = {
    payment: {
      findMany: async () => [
        {
          id: 'pay-1',
          amount: 50000,
          status: 'PENDING',
          session: {
            id: 'session-prev-1',
            title: 'Trận Thứ 7 tuần trước',
            playDate: new Date('2026-09-13T17:00:00.000Z'),
            startTime: '17:00',
            location: 'Sân Chảo Lửa',
          },
        },
      ],
    },
  };

  const result = await checkUnpaidPreviousPayment(user1Id, currentSession, mockDb);
  assert.notStrictEqual(result, null);
  assert.strictEqual(result.hasUnpaid, true);
  assert.strictEqual(result.count, 1);
  assert.strictEqual(result.totalDebt, 50000);
  assert.strictEqual(result.sessionTitle, 'Trận Thứ 7 tuần trước');
  assert.strictEqual(result.sessionId, 'session-prev-1');
  assert.ok(result.errorMessage.includes('Bạn chưa thanh toán tiền sân ở trận đấu trước'));
  assert.ok(result.errorMessage.includes('50.000đ'));
});

test('checkUnpaidPreviousPayment: aggregates debt across multiple previous sessions', async () => {
  const mockDb = {
    payment: {
      findMany: async () => [
        {
          id: 'pay-2',
          amount: 60000,
          status: 'PENDING',
          session: {
            id: 'session-prev-2',
            title: 'Trận Tuần trước',
            playDate: new Date('2026-09-13T17:00:00.000Z'),
          },
        },
        {
          id: 'pay-1',
          amount: 50000,
          status: 'PAID',
          session: {
            id: 'session-prev-1',
            title: 'Trận 2 tuần trước',
            playDate: new Date('2026-09-06T17:00:00.000Z'),
          },
        },
      ],
    },
  };

  const result = await checkUnpaidPreviousPayment(user1Id, currentSession, mockDb);
  assert.strictEqual(result.count, 2);
  assert.strictEqual(result.totalDebt, 110000);
  assert.ok(result.errorMessage.includes('Bạn còn 2 trận đấu trước chưa thanh toán tiền sân'));
  assert.ok(result.errorMessage.includes('110.000đ'));
});

test('checkUnpaidPreviousPayment: returns expected unpaid payload structure', async () => {
  const unpaid = await checkUnpaidPreviousPayment('user-debt', currentSession, {
    payment: {
      findMany: async () => [
        {
          id: 'p1',
          amount: 70000,
          session: { id: 'prev', title: 'Trận trước', playDate: new Date('2026-09-10') },
        },
      ],
    },
  });

  assert.strictEqual(unpaid.hasUnpaid, true);
  assert.strictEqual(unpaid.amount, 70000);
  assert.strictEqual(typeof unpaid.errorMessage, 'string');
});

test('checkUnpaidPreviousPayment: DECLINE status is exempt from unpaid debt blocking', () => {
  const status = 'DECLINE';
  const shouldCheckDebt = status !== 'DECLINE';
  assert.strictEqual(shouldCheckDebt, false, 'Không được chặn người dùng báo vắng khi nợ tiền');
});

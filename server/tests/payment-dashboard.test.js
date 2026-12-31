const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPaymentController(db, { payosService = {}, notificationService = null } = {}) {
  const context = {
    console,
    Date,
    BigInt,
    Math,
    Number,
    String,
    Set,
    Map,
    Array,
    Object,
    Promise,
    module: { exports: {} },
    require(name) {
      if (name === '@prisma/client') return { PrismaClient: function () { return db; } };
      if (name === '../lib/prisma') return db;
      if (name === '../services/payos.service') return payosService;
      if (name === '../services/notification.service') {
        if (notificationService) return notificationService;
        throw new Error('notification service disabled');
      }
      throw new Error(`Unexpected module: ${name}`);
    },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../src/controllers/payment.controller.js'), 'utf8'),
    context
  );
  return context.module.exports;
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('getMyPaymentSummary: calculates member pending totals and admin management counts', async () => {
  const controller = loadPaymentController({
    payment: {
      async findMany() {
        return [
          {
            id: 'p1',
            amount: '60000',
            status: 'PENDING',
            orderCode: BigInt(1001),
            sessionId: 's1',
            userId: 'u-admin',
            session: {
              id: 's1',
              title: 'Kèo thứ 4',
              playDate: new Date('2026-12-10T10:00:00Z'),
              startTime: '19:00',
              endTime: '20:30',
              location: 'Sân K34',
              status: 'BOOKED',
              payerId: 'u-admin',
              payer: { id: 'u-admin', displayName: 'Admin', avatar: null },
            },
          },
          {
            id: 'p2',
            amount: '55000',
            status: 'PAID',
            orderCode: null,
            sessionId: 's2',
            userId: 'u-admin',
            session: {
              id: 's2',
              title: 'Kèo thứ 7',
              playDate: new Date('2026-12-12T10:00:00Z'),
              startTime: '17:00',
              endTime: '18:30',
              location: 'Sân Chảo Lửa',
              status: 'BOOKED',
              payerId: 'u-admin',
              payer: { id: 'u-admin', displayName: 'Admin', avatar: null },
            },
          },
        ];
      },
      async count({ where }) {
        if (where.status === 'PENDING') return 4;
        if (where.status === 'PAID') return 2;
        return 0;
      },
    },
    guestPlayer: {
      async count() {
        return 1;
      },
    },
  });

  const res = createMockRes();
  await controller.getMyPaymentSummary(
    { user: { id: 'u-admin', role: 'ADMIN' } },
    res,
    (err) => { throw err; }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.pendingCount, 1);
  assert.equal(res.body.pendingAmount, 60000);
  assert.equal(res.body.paidCount, 1);
  assert.equal(res.body.canManage, true);
  assert.equal(res.body.roleScope, 'ADMIN');
  assert.equal(res.body.managePendingCount, 4);
  assert.equal(res.body.manageAwaitingConfirmCount, 2);
  assert.equal(res.body.manageUnpaidGuestsCount, 1);
  assert.equal(res.body.nextPending.id, 'p1');
  assert.equal(res.body.nextPending.orderCode, 1001);
});

test('getPaymentDashboard: aggregates member debts and guest fees accurately for Admin', async () => {
  const controller = loadPaymentController({
    payment: {
      async findMany() {
        return [
          {
            id: 'my-2',
            amount: '50000',
            status: 'PENDING',
            orderCode: null,
            sessionId: 's-new',
            userId: 'u-admin',
            session: { id: 's-new', title: 'Trận mới', playDate: new Date('2026-12-18T10:00:00Z'), startTime: '19:00', endTime: '20:30', location: 'Sân A', status: 'BOOKED' },
          },
          {
            id: 'my-1',
            amount: '60000',
            status: 'PENDING',
            orderCode: null,
            sessionId: 's-old',
            userId: 'u-admin',
            session: { id: 's-old', title: 'Trận cũ', playDate: new Date('2026-12-11T10:00:00Z'), startTime: '19:00', endTime: '20:30', location: 'Sân A', status: 'BOOKED' },
          },
        ];
      },
    },
    session: {
      async findMany() {
        return [
          {
            id: 's-old',
            title: 'Trận cũ',
            playDate: new Date('2026-12-11T10:00:00Z'),
            startTime: '19:00',
            endTime: '20:30',
            location: 'Sân A',
            status: 'BOOKED',
            totalCost: '300000',
            splitCount: 5,
            payerId: 'u-admin',
            payer: { id: 'u-admin', displayName: 'Admin', bankInfo: 'MB 123', phone: null, avatar: null },
            _count: { votes: 4 },
            payments: [
              {
                id: 'p-bob-1',
                amount: '60000',
                status: 'PENDING',
                sessionId: 's-old',
                userId: 'u-bob',
                user: { id: 'u-bob', displayName: 'Bob', username: 'bob', avatar: null, phone: '0901' },
              },
              {
                id: 'p-alice-1',
                amount: '60000',
                status: 'CONFIRMED',
                sessionId: 's-old',
                userId: 'u-alice',
                user: { id: 'u-alice', displayName: 'Alice', username: 'alice', avatar: null, phone: null },
              },
            ],
            guests: [
              { id: 'g1', name: 'Khách An', phone: '0909', status: 'PLAYING', isPaid: false },
            ],
          },
        ];
      },
    },
  });

  const res = createMockRes();
  await controller.getPaymentDashboard(
    { user: { id: 'u-admin', role: 'ADMIN' }, query: {} },
    res,
    (err) => { throw err; }
  );

  assert.equal(res.statusCode, 200);
  // My PENDING sorted oldest-first
  assert.equal(res.body.my.payments[0].id, 'my-1');
  assert.equal(res.body.my.summary.pendingAmount, 110000);

  // Manage aggregations include member payments + guest fee (300000 / 5 = 60000)
  assert.equal(res.body.canManage, true);
  assert.equal(res.body.manage.summary.totalExpectedAmount, 180000);
  assert.equal(res.body.manage.summary.totalCollectedAmount, 60000);
  assert.equal(res.body.manage.summary.totalOutstandingAmount, 120000);
  assert.equal(res.body.manage.summary.unpaidMembersCount, 1);
  assert.equal(res.body.manage.summary.unpaidGuestsCount, 1);
  assert.equal(res.body.manage.summary.unpaidGuestsAmount, 60000);
  // Member with highest pending debt comes first
  assert.equal(res.body.manage.members[0].user.id, 'u-bob');
  assert.equal(res.body.manage.sessions[0].guests[0].amount, 60000);
});

test('remindUnpaidPayments: enforces permissions and 60-minute anti-spam cooldown', async () => {
  const sentTo = [];
  const controller = loadPaymentController(
    {
      session: {
        async count() {
          return 0;
        },
      },
      payment: {
        async findMany() {
          return [
            {
              id: 'p1',
              amount: '60000',
              status: 'PENDING',
              userId: 'u-1',
              sessionId: 's1',
              user: { id: 'u-1', displayName: 'User 1' },
              session: { id: 's1', title: 'Trận 1', playDate: new Date('2026-12-15T10:00:00Z'), payerId: 'u-admin' },
            },
            {
              id: 'p2',
              amount: '60000',
              status: 'PENDING',
              userId: 'u-2',
              sessionId: 's1',
              user: { id: 'u-2', displayName: 'User 2' },
              session: { id: 's1', title: 'Trận 1', playDate: new Date('2026-12-15T10:00:00Z'), payerId: 'u-admin' },
            },
          ];
        },
      },
      notification: {
        async findMany() {
          // u-2 was recently reminded -> should be skipped by cooldown
          return [{ userId: 'u-2' }];
        },
      },
    },
    {
      notificationService: {
        async notifyPaymentReminder({ userId }) {
          sentTo.push(userId);
        },
      },
    }
  );

  // Non-admin non-payer gets 403
  const forbiddenRes = createMockRes();
  await controller.remindUnpaidPayments(
    { user: { id: 'u-member', role: 'MEMBER', displayName: 'Member' }, body: {} },
    forbiddenRes,
    (err) => { throw err; }
  );
  assert.equal(forbiddenRes.statusCode, 403);

  // Admin reminds -> sends to u-1, skips u-2
  const okRes = createMockRes();
  await controller.remindUnpaidPayments(
    { user: { id: 'u-admin', role: 'ADMIN', displayName: 'Admin' }, body: { sessionId: 's1' } },
    okRes,
    (err) => { throw err; }
  );
  assert.equal(okRes.statusCode, 200);
  assert.deepEqual(sentTo, ['u-1']);
  assert.equal(okRes.body.remindedCount, 1);
  assert.equal(okRes.body.skippedCooldownCount, 1);
});

test('syncPayOSPayments: reconciles PAID orders and completes session', async () => {
  const updatedIds = [];
  let sessionCompleted = false;

  const controller = loadPaymentController(
    {
      payment: {
        async findMany() {
          return [
            {
              id: 'p-paid',
              orderCode: BigInt(999001),
              status: 'PENDING',
              paidAt: null,
              sessionId: 's1',
              userId: 'u1',
              session: { id: 's1', title: 'Trận 1' },
            },
            {
              id: 'p-still-pending',
              orderCode: BigInt(999002),
              status: 'PENDING',
              paidAt: null,
              sessionId: 's2',
              userId: 'u1',
              session: { id: 's2', title: 'Trận 2' },
            },
          ];
        },
        async update({ where }) {
          updatedIds.push(where.id);
          return { id: where.id, userId: 'u1', sessionId: 's1', amount: 60000, status: 'CONFIRMED' };
        },
        async count() {
          return 0;
        },
      },
      session: {
        async updateMany({ where }) {
          if (where.id === 's1') {
            sessionCompleted = true;
            return { count: 1 };
          }
          return { count: 0 };
        },
      },
    },
    {
      payosService: {
        async getPaymentLinkInformation(orderCode) {
          return { status: orderCode === 999001 ? 'PAID' : 'PENDING' };
        },
      },
    }
  );

  const res = createMockRes();
  await controller.syncPayOSPayments(
    { user: { id: 'u1', role: 'MEMBER' }, body: { scope: 'my' } },
    res,
    (err) => { throw err; }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.checkedCount, 2);
  assert.equal(res.body.confirmedCount, 1);
  assert.deepEqual(updatedIds, ['p-paid']);
  assert.equal(sessionCompleted, true);
  assert.deepEqual(Array.from(res.body.completedSessionIds), ['s1']);
});

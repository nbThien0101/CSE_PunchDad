const assert = require('node:assert/strict');
const { test } = require('node:test');
const { adminAdjustVote } = require('../src/controllers/vote.controller');

const mockRes = () => ({
  statusCode: 200,
  data: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.data = payload;
    return this;
  },
});

const sampleSession = {
  id: 'session-123',
  title: 'Giao lưu FC HitDad',
  playDate: new Date('2026-09-30T17:00:00.000Z'),
  startTime: '17:00',
  minPlayers: 6,
  status: 'VOTING',
  isVoteLocked: true,
  voteDeadline: new Date('2026-09-20T17:00:00.000Z'),
};

const sampleUser = {
  id: 'user-456',
  displayName: 'Nguyễn Văn Test',
  avatar: null,
};

test('adminAdjustVote: returns 400 when sessionId, userId or status is missing', async () => {
  const req = { body: { sessionId: 'session-123', userId: '' } };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, {});
  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(res.data.error, 'sessionId, userId và status là bắt buộc');
});

test('adminAdjustVote: returns 400 when status is unsupported', async () => {
  const req = { body: { sessionId: 'session-123', userId: 'user-456', status: 'INVALID_STATUS' } };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, {});
  assert.strictEqual(res.statusCode, 400);
  assert.ok(res.data.error.includes('Status không hợp lệ'));
});

test('adminAdjustVote: returns 404 when session does not exist', async () => {
  const mockDb = { session: { findUnique: async () => null } };
  const req = { body: { sessionId: 'not-exist', userId: 'user-456', status: 'JOIN' } };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, mockDb);
  assert.strictEqual(res.statusCode, 404);
  assert.strictEqual(res.data.error, 'Không tìm thấy trận đấu');
});

test('adminAdjustVote: returns 400 when session is CANCELLED', async () => {
  const mockDb = {
    session: { findUnique: async () => ({ ...sampleSession, status: 'CANCELLED' }) },
  };
  const req = { body: { sessionId: 'session-123', userId: 'user-456', status: 'JOIN' } };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, mockDb);
  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(res.data.error, 'Không thể điều chỉnh bình chọn cho trận đấu đã hủy');
});

test('adminAdjustVote: returns 404 when target user does not exist', async () => {
  const mockDb = {
    session: { findUnique: async () => sampleSession },
    user: { findUnique: async () => null },
  };
  const req = { body: { sessionId: 'session-123', userId: 'user-not-found', status: 'JOIN' } };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, mockDb);
  assert.strictEqual(res.statusCode, 404);
  assert.strictEqual(res.data.error, 'Không tìm thấy người dùng');
});

test('adminAdjustVote: sets JOIN bypassing lock/deadline and auto-confirms when minPlayers is met', async () => {
  let sessionUpdatedStatus = null;
  const mockDb = {
    session: {
      findUnique: async () => sampleSession,
      update: async ({ data }) => {
        sessionUpdatedStatus = data.status;
        return { ...sampleSession, status: data.status };
      },
    },
    user: { findUnique: async () => sampleUser },
    vote: {
      findUnique: async () => null,
      upsert: async ({ create }) => ({
        id: 'vote-new',
        sessionId: create.sessionId,
        userId: create.userId,
        status: create.status,
        user: sampleUser,
      }),
      count: async () => 6,
    },
  };

  const req = { body: { sessionId: 'session-123', userId: 'user-456', status: 'JOIN' } };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, mockDb);

  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.data.vote.status, 'JOIN');
  assert.strictEqual(res.data.sessionConfirmed, true);
  assert.strictEqual(sessionUpdatedStatus, 'CONFIRMED');
  assert.ok(res.data.message.includes('Nguyễn Văn Test'));
});

test('adminAdjustVote: sets DECLINE, resets check-in, and records absenceLog', async () => {
  let createdAbsenceLog = null;
  let updatedVoteData = null;

  const mockDb = {
    session: { findUnique: async () => sampleSession },
    user: { findUnique: async () => sampleUser },
    absenceLog: {
      create: async ({ data }) => {
        createdAbsenceLog = data;
        return { id: 'absence-1', ...data };
      },
    },
    vote: {
      findUnique: async () => ({
        id: 'vote-old',
        sessionId: 'session-123',
        userId: 'user-456',
        status: 'JOIN',
        isCheckedIn: true,
      }),
      upsert: async ({ update }) => {
        updatedVoteData = update;
        return {
          id: 'vote-old',
          sessionId: 'session-123',
          userId: 'user-456',
          status: update.status,
          isCheckedIn: update.isCheckedIn,
          user: sampleUser,
        };
      },
      count: async () => 5,
    },
  };

  const req = {
    body: {
      sessionId: 'session-123',
      userId: 'user-456',
      status: 'DECLINE',
      reason: 'Bận việc gia đình đột xuất',
    },
  };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, mockDb);

  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.data.vote.status, 'DECLINE');
  assert.strictEqual(updatedVoteData.isCheckedIn, false);
  assert.strictEqual(updatedVoteData.checkedInAt, null);
  assert.ok(createdAbsenceLog);
  assert.strictEqual(createdAbsenceLog.reason, 'Bận việc gia đình đột xuất');
});

test('adminAdjustVote: removes vote when status is NONE', async () => {
  let deletedVoteId = null;

  const mockDb = {
    session: { findUnique: async () => sampleSession },
    user: { findUnique: async () => sampleUser },
    vote: {
      findUnique: async () => ({
        id: 'vote-to-delete',
        sessionId: 'session-123',
        userId: 'user-456',
        status: 'JOIN',
      }),
      delete: async ({ where }) => {
        deletedVoteId = where.id;
        return { id: where.id };
      },
      count: async () => 5,
    },
  };

  const req = { body: { sessionId: 'session-123', userId: 'user-456', status: 'NONE' } };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, mockDb);

  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.data.vote, null);
  assert.strictEqual(res.data.deleted, true);
  assert.strictEqual(deletedVoteId, 'vote-to-delete');
});

test('adminAdjustVote: updates multiple time slots for a joining member', async () => {
  const selectedSlots = ['slot-1', 'slot-2'];
  let deletedForVoteId = null;
  let createdTimeSlotVotes = [];
  const sessionWithTimeSlots = {
    ...sampleSession,
    timeSlots: [{ id: 'slot-1' }, { id: 'slot-2' }, { id: 'slot-3' }],
  };
  const mockDb = {
    session: { findUnique: async () => sessionWithTimeSlots },
    user: { findUnique: async () => sampleUser },
    vote: {
      findUnique: async () => ({
        id: 'vote-existing',
        sessionId: 'session-123',
        userId: 'user-456',
        status: 'JOIN',
      }),
      upsert: async () => ({
        id: 'vote-existing',
        sessionId: 'session-123',
        userId: 'user-456',
        status: 'JOIN',
        user: sampleUser,
      }),
      count: async () => 5,
    },
    timeSlotVote: {
      deleteMany: async ({ where }) => {
        deletedForVoteId = where.voteId;
      },
      createMany: async ({ data }) => {
        createdTimeSlotVotes = data;
      },
    },
  };

  const req = {
    body: {
      sessionId: 'session-123',
      userId: 'user-456',
      status: 'JOIN',
      timeSlotIds: selectedSlots,
    },
  };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, mockDb);

  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(deletedForVoteId, 'vote-existing');
  assert.deepStrictEqual(createdTimeSlotVotes, [
    { voteId: 'vote-existing', timeSlotId: 'slot-1' },
    { voteId: 'vote-existing', timeSlotId: 'slot-2' },
  ]);
  assert.deepStrictEqual(res.data.vote.timeSlotVotes, [
    { timeSlotId: 'slot-1' },
    { timeSlotId: 'slot-2' },
  ]);
});

test('adminAdjustVote: returns 400 when timeSlotIds do not belong to session', async () => {
  const mockDb = {
    session: {
      findUnique: async () => ({
        ...sampleSession,
        timeSlots: [{ id: 'slot-1' }, { id: 'slot-2' }],
      }),
    },
  };
  const req = {
    body: {
      sessionId: 'session-123',
      userId: 'user-456',
      status: 'JOIN',
      timeSlotIds: ['slot-other-session'],
    },
  };
  const res = mockRes();
  await adminAdjustVote(req, res, () => {}, mockDb);

  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(res.data.error, 'Vui lòng chọn ít nhất một khung giờ hợp lệ');
});

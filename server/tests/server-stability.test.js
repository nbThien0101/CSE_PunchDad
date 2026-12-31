const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function listJsFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(full);
    }
  }
  return results;
}

test('only server/src/lib/prisma.js instantiates PrismaClient across server/src', () => {
  const srcDir = path.join(__dirname, '../src');
  const files = listJsFiles(srcDir);
  const instantiators = files
    .filter((file) => /new\s+PrismaClient\s*\(/.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(srcDir, file));

  assert.deepEqual(instantiators, [path.join('lib', 'prisma.js')]);
});

test('server/src/lib/prisma.js returns a process-wide singleton instance', () => {
  const first = require('../src/lib/prisma');
  const second = require('../src/lib/prisma');
  assert.equal(first, second);
});

test('getSessions omits heavy teams JSON and Base64 avatars from list queries', async () => {
  let capturedArgs = null;
  const db = {
    session: {
      async findMany(args) {
        capturedArgs = args;
        return [];
      },
    },
  };
  const context = {
    module: { exports: {} },
    console,
    Date,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Promise,
    URL,
    require(name) {
      if (name === '../lib/prisma') return db;
      if (name === 'express-validator') return { validationResult: () => ({ isEmpty: () => true }) };
      if (name === '../services/team-balancer.service') return { balanceTeams: () => ({}), getSuggestedTeamCounts: () => ({}) };
      if (name === './vote.controller') return { checkUnpaidPreviousPayment: async () => null };
      throw new Error(`Unexpected module: ${name}`);
    },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../src/controllers/session.controller.js'), 'utf8'),
    context
  );

  let payload = null;
  await context.module.exports.getSessions(
    { query: {}, user: null },
    { json(data) { payload = data; } },
    (err) => { throw err; }
  );

  assert.deepEqual(JSON.parse(JSON.stringify(payload)), { sessions: [] });
  assert.ok(capturedArgs.select, 'getSessions should use select instead of broad include');
  assert.equal(Object.hasOwn(capturedArgs.select, 'teams'), false);
  assert.equal(Object.hasOwn(capturedArgs.select.createdBy.select, 'avatar'), false);
  assert.equal(Object.hasOwn(capturedArgs.select.payer.select, 'avatar'), false);
  assert.equal(Object.hasOwn(capturedArgs.select.votes.select.user.select, 'avatar'), false);
});

test('saveTeams strips Base64 avatars before persisting and re-hydrates avatars from votes in response', async () => {
  let persistedTeams = null;
  const db = {
    session: {
      async findUnique() { return { id: 's1' }; },
      async update({ data }) {
        persistedTeams = data.teams;
        return {
          id: 's1',
          teams: data.teams,
          votes: [
            { user: { id: 'u1', displayName: 'GK', avatar: 'data:image/jpeg;base64,AAA' } },
            { user: { id: 'u2', displayName: 'Field', avatar: 'data:image/jpeg;base64,BBB' } },
          ],
        };
      },
    },
  };
  const context = {
    module: { exports: {} },
    console,
    Date,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Promise,
    URL,
    require(name) {
      if (name === '../lib/prisma') return db;
      if (name === 'express-validator') return { validationResult: () => ({ isEmpty: () => true }) };
      if (name === '../services/team-balancer.service') return { balanceTeams: () => ({}), getSuggestedTeamCounts: () => ({}) };
      if (name === './vote.controller') return { checkUnpaidPreviousPayment: async () => null };
      throw new Error(`Unexpected module: ${name}`);
    },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../src/controllers/session.controller.js'), 'utf8'),
    context
  );

  let payload = null;
  await context.module.exports.saveTeams(
    {
      params: { id: 's1' },
      user: { id: 'admin-1' },
      body: {
        teams: {
          teamCount: 2,
          teams: [
            {
              id: 'team-1',
              goalkeeper: { userId: 'u1', displayName: 'GK', avatar: 'data:image/jpeg;base64,AAA' },
              players: [{ userId: 'u2', displayName: 'Field', avatar: 'data:image/jpeg;base64,BBB' }],
            },
          ],
          reserves: [{ userId: 'u2', displayName: 'Field', avatar: 'data:image/jpeg;base64,BBB' }],
        },
      },
    },
    { json(data) { payload = data; } },
    (err) => { throw err; }
  );

  assert.equal(Object.hasOwn(persistedTeams.teams[0].goalkeeper, 'avatar'), false);
  assert.equal(Object.hasOwn(persistedTeams.teams[0].players[0], 'avatar'), false);
  assert.equal(Object.hasOwn(persistedTeams.reserves[0], 'avatar'), false);

  assert.equal(payload.session.teams.teams[0].goalkeeper.avatar, 'data:image/jpeg;base64,AAA');
  assert.equal(payload.session.teams.teams[0].players[0].avatar, 'data:image/jpeg;base64,BBB');
  assert.equal(payload.session.teams.reserves[0].avatar, 'data:image/jpeg;base64,BBB');
});

test('auth middleware skips avatar column while getMe fetches avatar on demand', async () => {
  let middlewareSelect = null;
  let meSelect = null;
  const db = {
    user: {
      async findUnique({ select }) {
        if (select.authVersion) {
          middlewareSelect = select;
          return {
            id: 'u1',
            authVersion: 0,
            username: 'member1',
            email: 'm@example.com',
            displayName: 'Member 1',
            role: 'MEMBER',
            membershipStatus: 'APPROVED',
            tier: 'B',
            isGoalkeeper: false,
            phone: null,
            bankInfo: null,
          };
        }
        meSelect = select;
        return { avatar: 'data:image/png;base64,AVATAR' };
      },
    },
  };

  const loadModule = (relPath) => {
    const context = {
      module: { exports: {} },
      console,
      Promise,
      Object,
      require(name) {
        if (name === '../lib/prisma') return db;
        if (name === '../services/token.service') {
          return { verifyToken: () => ({ userId: 'u1', authVersion: 0 }), generateTokens: () => ({}) };
        }
        if (name === '../utils/membership') {
          return require('../src/utils/membership');
        }
        if (name === 'bcryptjs') return {};
        if (name === 'express-validator') return { validationResult: () => ({ isEmpty: () => true }) };
        throw new Error(`Unexpected module: ${name}`);
      },
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, relPath), 'utf8'), context);
    return context.module.exports;
  };

  const authMiddleware = loadModule('../src/middleware/auth.middleware.js');
  const authController = loadModule('../src/controllers/auth.controller.js');

  const req = { headers: { authorization: 'Bearer fake-token' } };
  let nextCalled = false;
  await authMiddleware.authenticateAccount(
    req,
    { status() { throw new Error('Should not fail auth'); } },
    (err) => {
      if (err) throw err;
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, true);
  assert.equal(Object.hasOwn(middlewareSelect, 'avatar'), false);
  assert.equal(req.user.avatar, undefined);

  let mePayload = null;
  await authController.getMe(
    req,
    { json(data) { mePayload = data; } },
    (err) => { throw err; }
  );
  assert.deepEqual(JSON.parse(JSON.stringify(meSelect)), { avatar: true });
  assert.equal(mePayload.user.avatar, 'data:image/png;base64,AVATAR');
});

test('security middleware exports dedicated refreshLimiter and prefers CF-Connecting-IP', () => {
  const security = require('../src/middleware/security.middleware');
  assert.equal(typeof security.refreshLimiter, 'function');
  assert.equal(typeof security.authLimiter, 'function');
  assert.notEqual(security.refreshLimiter, security.authLimiter);
  assert.equal(
    security.resolveClientIpKey({ headers: { 'cf-connecting-ip': '203.113.10.5' }, ip: '172.70.1.1' }),
    '203.113.10.5'
  );
  assert.equal(
    security.resolveClientIpKey({ headers: { 'true-client-ip': '118.70.1.9' }, ip: '10.0.0.2' }),
    '118.70.1.9'
  );
  assert.equal(
    security.resolveClientIpKey({ headers: {}, ip: '127.0.0.1' }),
    '127.0.0.1'
  );
});

test('app.js configures Render-safe keepAliveTimeout, headersTimeout, and 2-hop trust proxy', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  assert.match(appSource, /server\.keepAliveTimeout\s*=\s*120000/);
  assert.match(appSource, /server\.headersTimeout\s*=\s*125000/);
  assert.match(appSource, /process\.env\.NODE_ENV === 'production' \? 2 : 1/);
  assert.match(appSource, /process\.on\('SIGTERM'/);
  assert.match(appSource, /prisma\.\$disconnect\(\)/);
});

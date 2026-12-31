const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/controllers/user.controller.js'), 'utf8');

const cases = [
  { label: 'ADMIN', user: { role: 'ADMIN', membershipStatus: 'APPROVED' }, expectEmail: true, expectPhone: true },
  { label: 'MEMBER', user: { role: 'MEMBER', membershipStatus: 'APPROVED' }, expectEmail: false, expectPhone: true },
  { label: 'GUEST', user: { role: 'GUEST', membershipStatus: 'PENDING' }, expectEmail: false, expectPhone: false },
  { label: 'anonymous (null)', user: null, expectEmail: false, expectPhone: false },
];

for (const testCase of cases) {
  test(`member list privacy for ${testCase.label} (email=${testCase.expectEmail}, phone=${testCase.expectPhone})`, async () => {
    const records = [
      { id: 'registered', displayName: 'Registered member', email: 'member@example.com', phone: '0901234567' },
      { id: 'legacy', displayName: 'Legacy member', email: null, phone: null },
    ];
    const db = {
      user: {
        async findMany({ select }) {
          return records.map(record => Object.fromEntries(
            Object.entries(record).filter(([key]) => select[key] === true)
          ));
        },
      },
    };
    const context = {
      module: { exports: {} },
      require(name) {
        if (name === '@prisma/client') return { PrismaClient: function () { return db; } };
        if (name === '../lib/prisma') return db;
        if (name === 'bcryptjs') return {};
        throw new Error(`Unexpected module: ${name}`);
      },
    };
    vm.runInNewContext(source, context);
    let payload;
    await context.module.exports.getAllMembers(
      { user: testCase.user },
      { json(data) { payload = data; } },
      error => { throw error; }
    );
    assert.equal(payload.members.length, 2);
    if (testCase.expectEmail) {
      assert.equal(payload.members[0].email, 'member@example.com');
      assert.equal(payload.members[1].email, null);
    } else {
      for (const member of payload.members) assert.equal(Object.hasOwn(member, 'email'), false);
    }
    if (testCase.expectPhone) {
      assert.equal(payload.members[0].phone, '0901234567');
      assert.equal(payload.members[1].phone, null);
    } else {
      for (const member of payload.members) assert.equal(Object.hasOwn(member, 'phone'), false);
    }
  });
}

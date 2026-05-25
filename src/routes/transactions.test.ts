import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ACC_A = '11111111-1111-4111-8111-111111111111';
const ACC_B = '22222222-2222-4222-8222-222222222222';
const ACC_UNKNOWN = '44444444-4444-4444-8444-444444444444';
const TXN_ID = '55555555-5555-4555-8555-555555555555';
const ENTRY_1 = '66666666-6666-4666-8666-666666666666';
const ENTRY_2 = '77777777-7777-4777-8777-777777777777';
const UUID_V1 = '550e8400-e29b-11d4-a716-446655440000';

let app: FastifyInstance;

beforeEach(async () => {
  app = buildApp();
  await app.inject({
    method: 'POST',
    url: '/accounts',
    payload: { id: ACC_A, name: 'Cash', direction: 'debit' },
  });
  await app.inject({
    method: 'POST',
    url: '/accounts',
    payload: { id: ACC_B, name: 'Revenue', direction: 'credit' },
  });
});

afterEach(async () => {
  await app.close();
});

const postTxn = (body: object) =>
  app.inject({ method: 'POST', url: '/transactions', payload: body });
const getAcc = (id: string) => app.inject({ method: 'GET', url: `/accounts/${id}` });

describe('POST /transactions — happy path', () => {
  it('returns 201 with the unified envelope wrapping the wire transaction', async () => {
    const res = await postTxn({
      id: TXN_ID,
      name: 'sale',
      entries: [
        { id: ENTRY_1, direction: 'debit', account_id: ACC_A, amount: 1 },
        { id: ENTRY_2, direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      success: true,
      statusCode: 201,
      message: 'Created',
      data: {
        id: TXN_ID,
        name: 'sale',
        entries: [
          { id: ENTRY_1, direction: 'debit', account_id: ACC_A, amount: 1 },
          { id: ENTRY_2, direction: 'credit', account_id: ACC_B, amount: 1 },
        ],
      },
    });
  });

  it('emits name as null when the caller omits it', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.name).toBeNull();
    expect(Object.keys(res.json().data)).toContain('name');
  });

  it('generates a v4 UUID transaction id when omitted', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(res.json().data.id).toMatch(V4);
  });

  it('server-generates v4 entry ids when omitted', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    const entries = res.json().data.entries as Array<{ id: string }>;
    expect(entries[0]?.id).toMatch(V4);
    expect(entries[1]?.id).toMatch(V4);
    expect(entries[0]?.id).not.toBe(entries[1]?.id);
  });

  it('GET /accounts/:id reflects the updated balances after a successful POST', async () => {
    await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 7.5 },
        { direction: 'credit', account_id: ACC_B, amount: 7.5 },
      ],
    });
    expect((await getAcc(ACC_A)).json().data.balance).toBe(7.5);
    expect((await getAcc(ACC_B)).json().data.balance).toBe(7.5);
  });
});

describe('POST /transactions — idempotency (200 path)', () => {
  const payload = {
    id: TXN_ID,
    entries: [
      { id: ENTRY_1, direction: 'debit' as const, account_id: ACC_A, amount: 1 },
      { id: ENTRY_2, direction: 'credit' as const, account_id: ACC_B, amount: 1 },
    ],
  };

  it('a second identical POST returns 200 with the same data + message="OK"', async () => {
    const first = await postTxn(payload);
    const second = await postTxn(payload);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.json().success).toBe(true);
    expect(second.json().message).toBe('OK');
    expect(second.json().data).toEqual(first.json().data);
  });

  it('balances are NOT double-applied after an idempotent retry', async () => {
    await postTxn(payload);
    await postTxn(payload);
    expect((await getAcc(ACC_A)).json().data.balance).toBe(1);
    expect((await getAcc(ACC_B)).json().data.balance).toBe(1);
  });

  it('a retry with omitted entry ids still matches (200)', async () => {
    await postTxn(payload);
    const second = await postTxn({
      id: TXN_ID,
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(second.statusCode).toBe(200);
  });
});

describe('POST /transactions — 409 conflict', () => {
  it('same id, different amount → 409 with Duplicate message + data: null', async () => {
    await postTxn({
      id: TXN_ID,
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    const res = await postTxn({
      id: TXN_ID,
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 2 },
        { direction: 'credit', account_id: ACC_B, amount: 2 },
      ],
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().success).toBe(false);
    expect(res.json().message).toContain(TXN_ID);
    expect(res.json().data).toBeNull();
  });

  it('balances reflect only the first apply after a 409', async () => {
    await postTxn({
      id: TXN_ID,
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    await postTxn({
      id: TXN_ID,
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 5 },
        { direction: 'credit', account_id: ACC_B, amount: 5 },
      ],
    });
    expect((await getAcc(ACC_A)).json().data.balance).toBe(1);
    expect((await getAcc(ACC_B)).json().data.balance).toBe(1);
  });
});

describe('POST /transactions — 422 domain errors', () => {
  it('returns 422 for an entry referencing a well-formed unseeded account id', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_UNKNOWN, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().success).toBe(false);
    expect(res.json().message).toContain(ACC_UNKNOWN);
  });

  it('returns 422 when debits ≠ credits, with debit/credit cents in the message', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 0.5 },
      ],
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().message).toContain('debits=100c');
    expect(res.json().message).toContain('credits=50c');
  });

  it('returns 422 when a balance would go below zero', async () => {
    const ACC_SMALL = '88888888-8888-4888-8888-888888888888';
    await app.inject({
      method: 'POST',
      url: '/accounts',
      payload: { id: ACC_SMALL, direction: 'debit', balance: 0.5 },
    });
    const res = await postTxn({
      entries: [
        { direction: 'credit', account_id: ACC_SMALL, amount: 1 },
        { direction: 'debit', account_id: ACC_A, amount: 1 },
      ],
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().message).toContain('would go negative');
  });

  it('a 422 from any invariant leaves all balances unchanged (GET confirms)', async () => {
    await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 0.5 },
      ],
    });
    expect((await getAcc(ACC_A)).json().data.balance).toBe(0);
    expect((await getAcc(ACC_B)).json().data.balance).toBe(0);
  });
});

describe('POST /transactions — 400 validation', () => {
  it('400 on empty entries array', async () => {
    const res = await postTxn({ entries: [] });
    expect(res.statusCode).toBe(400);
    expect(res.json().success).toBe(false);
    expect(res.json().data).toBeNull();
  });

  it('400 on amount: 0', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 0 },
        { direction: 'credit', account_id: ACC_B, amount: 0 },
      ],
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 on negative amount', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: -1 },
        { direction: 'credit', account_id: ACC_B, amount: -1 },
      ],
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 on amount with 3 decimal places', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 0.001 },
        { direction: 'credit', account_id: ACC_B, amount: 0.001 },
      ],
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 on missing direction', async () => {
    const res = await postTxn({
      entries: [{ account_id: ACC_A, amount: 1 }],
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 on non-UUID account_id', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: 'not-a-uuid', amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 on v1 UUID for account_id (v4-only contract)', async () => {
    const res = await postTxn({
      entries: [
        { direction: 'debit', account_id: UUID_V1, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 on unknown top-level body field (strict mode)', async () => {
    const res = await postTxn({
      surprise: true,
      entries: [
        { direction: 'debit', account_id: ACC_A, amount: 1 },
        { direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 on duplicate explicit entry ids in the same body', async () => {
    const res = await postTxn({
      entries: [
        { id: ENTRY_1, direction: 'debit', account_id: ACC_A, amount: 1 },
        { id: ENTRY_1, direction: 'credit', account_id: ACC_B, amount: 1 },
      ],
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 on missing entries field', async () => {
    const res = await postTxn({ name: 'no entries' });
    expect(res.statusCode).toBe(400);
  });
});

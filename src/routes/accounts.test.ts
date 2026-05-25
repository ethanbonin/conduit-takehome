import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID_A = '71cde2aa-b9bc-496a-a6f1-34964d05e6fd';
const ID_B = 'fa967ec9-5be2-4c26-a874-7eeeabfc6da8';
const UUID_V1 = '550e8400-e29b-11d4-a716-446655440000';

let app: FastifyInstance;

beforeEach(() => {
  app = buildApp();
});

afterEach(async () => {
  await app.close();
});

const post = (body: object) =>
  app.inject({ method: 'POST', url: '/accounts', payload: body });
const get = (id: string) => app.inject({ method: 'GET', url: `/accounts/${id}` });

describe('POST /accounts — happy path', () => {
  it('201 with a generated v4 id when only direction is provided', async () => {
    const res = await post({ direction: 'debit' });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.statusCode).toBe(201);
    expect(body.message).toBe('Created');
    expect(body.data.id).toMatch(V4);
    expect(body.data.name).toBeNull();
    expect(body.data.direction).toBe('debit');
    expect(body.data.balance).toBe(0);
  });

  it('201 echoes the caller-supplied id, name, and balance (in USD)', async () => {
    const res = await post({
      id: ID_A,
      name: 'Cash',
      direction: 'debit',
      balance: 12.34,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      success: true,
      statusCode: 201,
      message: 'Created',
      data: {
        id: ID_A,
        name: 'Cash',
        direction: 'debit',
        balance: 12.34,
      },
    });
  });

  it('balance defaults to 0 when omitted', async () => {
    const res = await post({ id: ID_A, direction: 'credit' });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.balance).toBe(0);
  });

  it('omitted name is emitted as null on the wire (not absent)', async () => {
    const res = await post({ id: ID_A, direction: 'debit' });
    const body = res.json();
    expect(body.data.name).toBeNull();
    expect(Object.keys(body.data)).toContain('name');
  });
});

describe('POST /accounts — idempotency', () => {
  it('a retry with identical body returns 200 with success=true and the same data', async () => {
    const body = { id: ID_A, name: 'Cash', direction: 'debit', balance: 10 };
    const first = await post(body);
    const second = await post(body);
    expect(first.statusCode).toBe(201);
    expect(first.json().message).toBe('Created');
    expect(second.statusCode).toBe(200);
    expect(second.json().success).toBe(true);
    expect(second.json().message).toBe('OK');
    expect(second.json().data).toEqual(first.json().data);
  });

  it('after an idempotent retry, GET still returns one account', async () => {
    const body = { id: ID_A, direction: 'debit', balance: 5 };
    await post(body);
    await post(body);
    const fetched = await get(ID_A);
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().data).toEqual({
      id: ID_A,
      name: null,
      direction: 'debit',
      balance: 5,
    });
  });
});

describe('POST /accounts — 409 conflict', () => {
  it('mismatched direction → 409 with success=false and Duplicate-id message', async () => {
    await post({ id: ID_A, direction: 'debit' });
    const res = await post({ id: ID_A, direction: 'credit' });
    expect(res.statusCode).toBe(409);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.statusCode).toBe(409);
    expect(body.message).toContain(ID_A);
    expect(body.data).toBeNull();
  });

  it('mismatched name → 409', async () => {
    await post({ id: ID_A, name: 'A', direction: 'debit' });
    const res = await post({ id: ID_A, name: 'B', direction: 'debit' });
    expect(res.statusCode).toBe(409);
    expect(res.json().success).toBe(false);
  });

  it('mismatched balance → 409', async () => {
    await post({ id: ID_A, direction: 'debit', balance: 10 });
    const res = await post({ id: ID_A, direction: 'debit', balance: 11 });
    expect(res.statusCode).toBe(409);
    expect(res.json().success).toBe(false);
  });

  it('original record is intact after a 409 (GET returns the original body)', async () => {
    const original = await post({
      id: ID_A,
      name: 'Original',
      direction: 'debit',
      balance: 100,
    });
    await post({ id: ID_A, name: 'Other', direction: 'debit' });
    const fetched = await get(ID_A);
    expect(fetched.json().data).toEqual(original.json().data);
  });
});

describe('POST /accounts — 400 validation', () => {
  it('missing direction → 400 with success=false', async () => {
    const res = await post({ name: 'x' });
    expect(res.statusCode).toBe(400);
    expect(res.json().success).toBe(false);
    expect(res.json().data).toBeNull();
  });

  it('direction with bad casing → 400', async () => {
    const res = await post({ direction: 'DEBIT' });
    expect(res.statusCode).toBe(400);
  });

  it('balance: null → 400 (explicit null is rejected)', async () => {
    const res = await post({ direction: 'debit', balance: null });
    expect(res.statusCode).toBe(400);
  });

  it('negative balance → 400', async () => {
    const res = await post({ direction: 'debit', balance: -1 });
    expect(res.statusCode).toBe(400);
  });

  it('3-decimal balance → 400', async () => {
    const res = await post({ direction: 'debit', balance: 0.001 });
    expect(res.statusCode).toBe(400);
  });

  it('empty name → 400', async () => {
    const res = await post({ direction: 'debit', name: '' });
    expect(res.statusCode).toBe(400);
  });

  it('name longer than 200 chars → 400', async () => {
    const res = await post({ direction: 'debit', name: 'x'.repeat(201) });
    expect(res.statusCode).toBe(400);
  });

  it('unknown key → 400 (strict)', async () => {
    const res = await post({ direction: 'debit', extra: 'no' });
    expect(res.statusCode).toBe(400);
  });

  it('v1 uuid as id → 400 (v4 only)', async () => {
    const res = await post({ id: UUID_V1, direction: 'debit' });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /accounts/:id', () => {
  it('returns 200 with the stored record after POST', async () => {
    const posted = await post({ id: ID_A, name: 'Cash', direction: 'debit', balance: 7 });
    const res = await get(ID_A);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      success: true,
      statusCode: 200,
      message: 'OK',
      data: posted.json().data,
    });
  });

  it('emits name as null when the account was created without one', async () => {
    await post({ id: ID_A, direction: 'debit' });
    const body = (await get(ID_A)).json();
    expect(body.data.name).toBeNull();
    expect(Object.keys(body.data)).toContain('name');
  });

  it('returns 404 with the unified envelope for a well-formed but unknown v4 id', async () => {
    const res = await get(ID_B);
    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.statusCode).toBe(404);
    expect(body.message).toContain(ID_B);
    expect(body.data).toBeNull();
  });

  it('returns 400 for a v1 uuid in the path', async () => {
    const res = await get(UUID_V1);
    expect(res.statusCode).toBe(400);
  });

  it('returns 400 for a non-uuid string in the path', async () => {
    const res = await get('not-a-uuid');
    expect(res.statusCode).toBe(400);
  });
});

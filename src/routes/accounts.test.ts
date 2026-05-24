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
    expect(body.id).toMatch(V4);
    expect(body.name).toBeNull();
    expect(body.direction).toBe('debit');
    expect(body.balance).toBe(0);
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
      id: ID_A,
      name: 'Cash',
      direction: 'debit',
      balance: 12.34,
    });
  });

  it('balance defaults to 0 when omitted', async () => {
    const res = await post({ id: ID_A, direction: 'credit' });
    expect(res.statusCode).toBe(201);
    expect(res.json().balance).toBe(0);
  });

  it('omitted name is emitted as null on the wire (not absent)', async () => {
    const res = await post({ id: ID_A, direction: 'debit' });
    const body = res.json();
    expect(body.name).toBeNull();
    expect(Object.keys(body)).toContain('name');
  });
});

describe('POST /accounts — idempotency', () => {
  it('a retry with identical body returns 200 with the same body', async () => {
    const body = { id: ID_A, name: 'Cash', direction: 'debit', balance: 10 };
    const first = await post(body);
    const second = await post(body);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
  });

  it('after an idempotent retry, GET still returns one account', async () => {
    const body = { id: ID_A, direction: 'debit', balance: 5 };
    await post(body);
    await post(body);
    const fetched = await get(ID_A);
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json()).toEqual({
      id: ID_A,
      name: null,
      direction: 'debit',
      balance: 5,
    });
  });
});

describe('POST /accounts — 409 conflict', () => {
  it('mismatched direction → 409 with {code: DUPLICATE_ID}', async () => {
    await post({ id: ID_A, direction: 'debit' });
    const res = await post({ id: ID_A, direction: 'credit' });
    expect(res.statusCode).toBe(409);
    const body = res.json();
    expect(body.code).toBe('DUPLICATE_ID');
    expect(body.message).toContain(ID_A);
  });

  it('mismatched name → 409', async () => {
    await post({ id: ID_A, name: 'A', direction: 'debit' });
    const res = await post({ id: ID_A, name: 'B', direction: 'debit' });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('DUPLICATE_ID');
  });

  it('mismatched balance → 409', async () => {
    await post({ id: ID_A, direction: 'debit', balance: 10 });
    const res = await post({ id: ID_A, direction: 'debit', balance: 11 });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('DUPLICATE_ID');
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
    expect(fetched.json()).toEqual(original.json());
  });
});

describe('POST /accounts — 400 validation', () => {
  it('missing direction → 400', async () => {
    const res = await post({ name: 'x' });
    expect(res.statusCode).toBe(400);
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
    expect(res.json()).toEqual(posted.json());
  });

  it('emits name as null when the account was created without one', async () => {
    await post({ id: ID_A, direction: 'debit' });
    const body = (await get(ID_A)).json();
    expect(body.name).toBeNull();
    expect(Object.keys(body)).toContain('name');
  });

  it('returns 404 for a well-formed but unknown v4 id', async () => {
    const res = await get(ID_B);
    expect(res.statusCode).toBe(404);
    expect(res.json().message).toContain(ID_B);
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

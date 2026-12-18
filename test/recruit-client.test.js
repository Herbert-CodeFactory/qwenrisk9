'use strict';

let createClient;
try { ({ createClient } = require('../public/js/recruit-client')); } catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

test('retains the same recruitment request after an ambiguous failure and clears it after success', async () => {
  expect(typeof createClient).toBe('function');
  const store = storage();
  const sent = [];
  let fail = true;
  const client = createClient({ storage: store, randomId: () => 'request-1', fetch: async (_url, options) => {
    sent.push(JSON.parse(options.body));
    if (fail) throw new Error('connection lost');
    return { ok: true, status: 200, json: async () => ({ unit: { id: 'unit-1' } }) };
  } });
  const input = { gameId: 'game-1', ownerId: 'owner-1', provinceId: 'SWE', token: 'test-token' };
  await expect(client.submit(input)).rejects.toThrow('connection lost');
  fail = false;
  expect(await client.submit(input)).toMatchObject({ ok: true, data: { unit: { id: 'unit-1' } } });
  expect(sent).toEqual([{ provinceId: 'SWE', requestId: 'request-1' }, { provinceId: 'SWE', requestId: 'request-1' }]);
  expect(store.getItem('qwenrisk9.pendingRecruit.["game-1","owner-1"]')).toBeNull();
});

test('preserves pending orders across client recreation and ambiguous server failures', async () => {
  const store = storage();
  const sent = [];
  const input = { gameId: 'game-1', ownerId: 'owner-1', provinceId: 'SWE', token: 'test-token' };
  const create = () => createClient({ storage: store, randomId: () => 'stable-id', fetch: async (_url, options) => {
    sent.push(JSON.parse(options.body));
    return { ok: false, status: 500, json: async () => ({ error: 'server error' }) };
  } });
  expect((await create().submit(input)).status).toBe(500);
  await expect(create().submit({ ...input, provinceId: 'CAN' })).rejects.toThrow('SWE');
  expect((await create().submit(input)).status).toBe(500);
  expect(sent).toEqual([{ provinceId: 'SWE', requestId: 'stable-id' }, { provinceId: 'SWE', requestId: 'stable-id' }]);
});

test('does not send if pending state cannot be stored', async () => {
  const send = jest.fn();
  const client = createClient({ storage: { getItem: () => null, setItem: () => { throw new Error('storage unavailable'); } }, randomId: () => 'id', fetch: send });
  await expect(client.submit({ gameId: 'g', ownerId: 'o', provinceId: 'SWE', token: 't' })).rejects.toThrow('storage unavailable');
  expect(send).not.toHaveBeenCalled();
});

test('does not send if pending state is silently discarded', async () => {
  const send = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ unit: { id: 'u' } }) }));
  const client = createClient({ storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, randomId: () => 'id', fetch: send });
  await expect(client.submit({ gameId: 'g', ownerId: 'o', provinceId: 'SWE', token: 't' })).rejects.toMatchObject({ message: 'Unable to store pending recruitment', requestNotSent: true });
  expect(send).not.toHaveBeenCalled();
});

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { writeAtomicSave } = require('../src/atomic-save');
const xattr = require('fs-xattr');

let directory;
beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-save-test-')); });
afterEach(() => { jest.restoreAllMocks(); fs.rmSync(directory, { recursive: true, force: true }); });

test('creates and atomically replaces a regular UTF-8 save while preserving its mode', () => {
  const save = path.join(directory, 'save.json');
  writeAtomicSave(save, 'old åäö');
  fs.chmodSync(save, 0o640);
  const before = fs.statSync(save);
  writeAtomicSave(save, 'new åäö');
  const after = fs.statSync(save);
  expect(fs.readFileSync(save, 'utf8')).toBe('new åäö');
  expect(after.ino).not.toBe(before.ino);
  expect(after.mode & 0o777).toBe(0o640);
  expect([after.uid, after.gid]).toEqual([before.uid, before.gid]);
  expect(fs.readdirSync(directory)).toEqual(['save.json']);
});

test('preserves accessible extended attributes on atomic replacement', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'original');
  xattr.setSync(save, 'user.qwenrisk-test', Buffer.from([0, 1, 255]));
  writeAtomicSave(save, 'replacement');
  expect(fs.readFileSync(save, 'utf8')).toBe('replacement');
  expect(xattr.getSync(save, 'user.qwenrisk-test')).toEqual(Buffer.from([0, 1, 255]));
});

test('a metadata copy failure preserves the original contents and attributes', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'original');
  xattr.setSync(save, 'user.qwenrisk-test', 'keep');
  jest.spyOn(xattr, 'setSync').mockImplementation(() => { throw new Error('injected metadata failure'); });
  expect(() => writeAtomicSave(save, 'replacement')).toThrow('injected metadata failure');
  expect(fs.readFileSync(save, 'utf8')).toBe('original');
  expect(xattr.getSync(save, 'user.qwenrisk-test').toString()).toBe('keep');
  expect(fs.readdirSync(directory)).toEqual(['save.json']);
});

test('a silently discarded metadata write cannot replace the original save', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'original');
  xattr.setSync(save, 'user.qwenrisk-test', 'keep');
  jest.spyOn(xattr, 'setSync').mockImplementation(() => {});
  expect(() => writeAtomicSave(save, 'replacement')).toThrow('Extended metadata verification failed');
  expect(fs.readFileSync(save, 'utf8')).toBe('original');
  expect(xattr.getSync(save, 'user.qwenrisk-test').toString()).toBe('keep');
  expect(fs.readdirSync(directory)).toEqual(['save.json']);
});

test('refuses to replace an existing save when metadata support cannot load', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'original');
  const source = `
    const Module = require('module');
    const load = Module._load;
    Module._load = function(name, ...args) {
      if (name === 'fs-xattr') throw new Error('injected missing metadata support');
      return load.call(this, name, ...args);
    };
    try { require(process.env.MODULE_PATH).writeAtomicSave(process.env.SAVE_PATH, 'replacement'); }
    catch (error) { if (error.message.includes('metadata support is unavailable')) process.exit(0); }
    process.exit(1);
  `;
  const result = spawnSync(process.execPath, ['-e', source], { env: {
    ...process.env, MODULE_PATH: path.join(__dirname, '../src/atomic-save.js'), SAVE_PATH: save
  }, encoding: 'utf8', timeout: 5000 });
  expect(result.status).toBe(0);
  expect(fs.readFileSync(save, 'utf8')).toBe('original');
  expect(fs.readdirSync(directory)).toEqual(['save.json']);
});

test('completes short byte writes before replacement', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'original');
  const realWrite = fs.writeSync;
  let calls = 0;
  jest.spyOn(fs, 'writeSync').mockImplementation((fd, buffer, offset, length, position) => {
    calls++;
    return realWrite(fd, buffer, offset, Math.min(3, length), position);
  });
  writeAtomicSave(save, 'new åäö');
  expect(calls).toBeGreaterThan(1);
  expect(fs.readFileSync(save, 'utf8')).toBe('new åäö');
});

test('failed writes and zero progress leave the old file untouched and clean temporary files', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'original');
  for (const behavior of ['error', 'zero']) {
    const mock = jest.spyOn(fs, 'writeSync').mockImplementation(() => {
      if (behavior === 'zero') return 0;
      throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    });
    expect(() => writeAtomicSave(save, 'replacement')).toThrow(behavior === 'zero' ? 'no progress' : 'disk full');
    mock.mockRestore();
    expect(fs.readFileSync(save, 'utf8')).toBe('original');
    expect(fs.readdirSync(directory)).toEqual(['save.json']);
  }
});

test('rejects hard-linked saves without changing either path', () => {
  const save = path.join(directory, 'save.json');
  const other = path.join(directory, 'other.json');
  fs.writeFileSync(save, 'original');
  fs.linkSync(save, other);
  expect(() => writeAtomicSave(save, 'replacement')).toThrow('one hard link');
  expect(fs.readFileSync(save, 'utf8')).toBe('original');
  expect(fs.readFileSync(other, 'utf8')).toBe('original');
  expect(fs.statSync(save).ino).toBe(fs.statSync(other).ino);
});

test('preserves symlinks and refuses dangling or hard-linked symlink targets', () => {
  const target = path.join(directory, 'target.json');
  const link = path.join(directory, 'link.json');
  fs.writeFileSync(target, 'original');
  fs.symlinkSync('target.json', link);
  writeAtomicSave(link, 'replacement');
  expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
  expect(fs.readFileSync(target, 'utf8')).toBe('replacement');
  const hardlink = path.join(directory, 'hardlink.json');
  fs.linkSync(target, hardlink);
  expect(() => writeAtomicSave(link, 'other')).toThrow('one hard link');
  expect(fs.readFileSync(target, 'utf8')).toBe('replacement');
  const dangling = path.join(directory, 'dangling.json');
  fs.symlinkSync('missing.json', dangling);
  expect(() => writeAtomicSave(dangling, 'other')).toThrow();
  expect(fs.lstatSync(dangling).isSymbolicLink()).toBe(true);
  expect(fs.existsSync(path.join(directory, 'missing.json'))).toBe(false);
});

test('signals when directory fsync fails after replacement has happened', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'original');
  const realSync = fs.fsyncSync;
  jest.spyOn(fs, 'fsyncSync').mockImplementation(fd => {
    if (fs.fstatSync(fd).isDirectory()) throw Object.assign(new Error('directory sync failed'), { code: 'EIO' });
    return realSync(fd);
  });
  let failure;
  try { writeAtomicSave(save, 'replacement'); } catch (error) { failure = error; }
  expect(failure).toMatchObject({ message: 'directory sync failed', saveRenamed: true });
  expect(fs.readFileSync(save, 'utf8')).toBe('replacement');
});

test('signals when cleanup fails after replacement has happened', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'original');
  const realRemove = fs.rmSync;
  jest.spyOn(fs, 'rmSync').mockImplementation((target, options) => {
    if (String(target).includes('.qwenrisk-save-')) throw new Error('cleanup failed');
    return realRemove(target, options);
  });
  let failure;
  try { writeAtomicSave(save, 'replacement'); } catch (error) { failure = error; }
  expect(failure).toMatchObject({ message: 'cleanup failed', saveRenamed: true });
  expect(fs.readFileSync(save, 'utf8')).toBe('replacement');
});

test.each(['before', 'after'])('process termination %s rename leaves a complete old or new snapshot', boundary => {
  const save = path.join(directory, 'save.json');
  const original = JSON.stringify({ version: 'old', text: 'åäö' });
  const replacement = JSON.stringify({ version: 'new', text: 'åäö' });
  fs.writeFileSync(save, original);
  const source = `
    const fs = require('fs');
    const rename = fs.renameSync;
    fs.renameSync = function(...args) {
      if (process.env.BOUNDARY === 'before') process.kill(process.pid, 'SIGKILL');
      rename.apply(this, args);
      if (process.env.BOUNDARY === 'after') process.kill(process.pid, 'SIGKILL');
    };
    require(process.env.MODULE_PATH).writeAtomicSave(process.env.SAVE_PATH, process.env.REPLACEMENT);
  `;
  const result = spawnSync(process.execPath, ['-e', source], { env: {
    ...process.env, BOUNDARY: boundary, MODULE_PATH: path.join(__dirname, '../src/atomic-save.js'),
    SAVE_PATH: save, REPLACEMENT: replacement
  }, encoding: 'utf8', timeout: 5000 });
  expect(result.signal).toBe('SIGKILL');
  expect(fs.readFileSync(save, 'utf8')).toBe(boundary === 'before' ? original : replacement);
});

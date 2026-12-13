'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const xattr = require('fs-xattr');
const { writeAtomicSave } = require('../src/atomic-save');

let directory;
beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-save-test-')); });
afterEach(() => { jest.restoreAllMocks(); fs.rmSync(directory, { recursive: true, force: true }); });

test('replacement preserves visible metadata, permissions, owner and Unicode content', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'old');
  fs.chmodSync(save, 0o640);
  xattr.setSync(save, 'user.qwenrisk-test', Buffer.from([0, 1, 255]));
  const before = fs.statSync(save);
  writeAtomicSave(save, 'new åäö');
  const after = fs.statSync(save);
  expect(fs.readFileSync(save, 'utf8')).toBe('new åäö');
  expect([after.uid, after.gid, after.mode & 0o7777]).toEqual([before.uid, before.gid, before.mode & 0o7777]);
  expect(xattr.getSync(save, 'user.qwenrisk-test')).toEqual(Buffer.from([0, 1, 255]));
  expect(fs.readdirSync(directory)).toEqual(['save.json']);
});

test('metadata write failure or a silently discarded attribute leaves the old save intact', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'old');
  xattr.setSync(save, 'user.qwenrisk-test', 'keep');
  for (const behavior of ['throw', 'discard']) {
    const spy = jest.spyOn(xattr, 'setSync').mockImplementation(() => { if (behavior === 'throw') throw new Error('injected metadata failure'); });
    expect(() => writeAtomicSave(save, 'new')).toThrow(behavior === 'throw' ? 'injected metadata failure' : 'Extended metadata verification failed');
    spy.mockRestore();
    expect(fs.readFileSync(save, 'utf8')).toBe('old');
    expect(xattr.getSync(save, 'user.qwenrisk-test').toString()).toBe('keep');
    expect(fs.readdirSync(directory)).toEqual(['save.json']);
  }
});

test('refuses hard-linked saves and dangling symlinks but preserves a valid symlink', () => {
  const save = path.join(directory, 'save.json');
  const link = path.join(directory, 'link.json');
  const other = path.join(directory, 'other.json');
  fs.writeFileSync(save, 'old');
  fs.symlinkSync('save.json', link);
  writeAtomicSave(link, 'new');
  expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
  fs.linkSync(save, other);
  expect(() => writeAtomicSave(link, 'invalid')).toThrow('one hard link');
  expect(fs.readFileSync(other, 'utf8')).toBe('new');
  const missing = path.join(directory, 'missing-link');
  fs.symlinkSync('missing-target', missing);
  expect(() => writeAtomicSave(missing, 'invalid')).toThrow();
  expect(fs.existsSync(path.join(directory, 'missing-target'))).toBe(false);
});

test('refuses replacement if extended metadata support is unavailable', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'old');
  const source = `const Module=require('module'); const load=Module._load; Module._load=function(name,...args){if(name==='fs-xattr') throw new Error('unavailable');return load.call(this,name,...args)}; try{require(process.env.MODULE_PATH).writeAtomicSave(process.env.SAVE_PATH,'new')}catch(e){if(e.message.includes('metadata support is unavailable'))process.exit(0)}process.exit(1);`;
  const result = spawnSync(process.execPath, ['-e', source], { env: { ...process.env, MODULE_PATH: path.join(__dirname, '../src/atomic-save.js'), SAVE_PATH: save }, timeout: 5000 });
  expect(result.status).toBe(0);
  expect(fs.readFileSync(save, 'utf8')).toBe('old');
});

test('failure after rename reports that the new save is visible', () => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'old');
  const sync = fs.fsyncSync;
  jest.spyOn(fs, 'fsyncSync').mockImplementation(fd => {
    if (fs.fstatSync(fd).isDirectory()) throw new Error('directory sync failed');
    return sync(fd);
  });
  let failure;
  try { writeAtomicSave(save, 'new'); } catch (error) { failure = error; }
  expect(failure).toMatchObject({ message: 'directory sync failed', saveRenamed: true });
  expect(fs.readFileSync(save, 'utf8')).toBe('new');
});

test.each(['before', 'after'])('termination %s rename leaves a complete snapshot', boundary => {
  const save = path.join(directory, 'save.json');
  fs.writeFileSync(save, 'old');
  const source = `const fs=require('fs');const rename=fs.renameSync;fs.renameSync=function(...args){if(process.env.BOUNDARY==='before')process.kill(process.pid,'SIGKILL');rename.apply(this,args);if(process.env.BOUNDARY==='after')process.kill(process.pid,'SIGKILL')};require(process.env.MODULE_PATH).writeAtomicSave(process.env.SAVE_PATH,'new');`;
  const result = spawnSync(process.execPath, ['-e', source], { env: { ...process.env, BOUNDARY: boundary, MODULE_PATH: path.join(__dirname, '../src/atomic-save.js'), SAVE_PATH: save }, timeout: 5000 });
  expect(result.signal).toBe('SIGKILL');
  expect(fs.readFileSync(save, 'utf8')).toBe(boundary === 'before' ? 'old' : 'new');
});

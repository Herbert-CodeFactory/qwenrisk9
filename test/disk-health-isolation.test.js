'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkDiskHealth, safeWriteFile } = require('../src/disk-health');
let directory;

beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'disk-health-regression-')); });
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(directory, { recursive: true, force: true });
});

test('health checks use and clean a unique probe in the requested filesystem', () => {
  const write = jest.spyOn(fs, 'writeFileSync');
  const realWrite = write.getMockImplementation();
  write.mockImplementation((file, ...args) => {
    if (!String(file).startsWith(`${directory}${path.sep}`)) throw new Error('probe escaped requested directory');
    return realWrite ? realWrite(file, ...args) : undefined;
  });
  expect(checkDiskHealth(directory).healthy).toBe(true);
  expect(write).toHaveBeenCalledTimes(1);
  expect(fs.readdirSync(directory)).toEqual([]);
});

test('failed health probes leave no temporary files', () => {
  jest.spyOn(fs, 'writeFileSync').mockImplementation(() => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); });
  expect(checkDiskHealth(directory)).toMatchObject({ healthy: false, error: 'ENOSPC' });
  expect(fs.readdirSync(directory)).toEqual([]);
});

test('a failed probe fsync reports degraded health and removes its temporary files', () => {
  jest.spyOn(fs, 'fsyncSync').mockImplementation(() => { throw Object.assign(new Error('sync failure'), { code: 'EIO' }); });
  expect(checkDiskHealth(directory)).toMatchObject({ healthy: false, error: 'EIO' });
  expect(fs.readdirSync(directory)).toEqual([]);
});

test('a failed target-directory probe leaves an existing state file unchanged', () => {
  const target = path.join(directory, 'state.json');
  fs.writeFileSync(target, 'original');
  jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
  });
  expect(safeWriteFile(target, { value: 1 })).toMatchObject({ success: false, errorCode: 'DISK_HEALTH_UNAVAILABLE' });
  expect(fs.readFileSync(target, 'utf8')).toBe('original');
  expect(fs.readdirSync(directory)).toEqual(['state.json']);
});

test('safe writes probe the target directory rather than the system temporary directory', () => {
  const target = path.join(directory, 'state.json');
  const write = jest.spyOn(fs, 'writeFileSync');
  const realWrite = write.getMockImplementation();
  write.mockImplementation((file, ...args) => {
    if (!String(file).startsWith(`${directory}${path.sep}`)) throw new Error('write escaped target directory');
    return realWrite ? realWrite(file, ...args) : undefined;
  });
  expect(safeWriteFile(target, { value: 1 })).toEqual({ success: true, written: true });
  expect(JSON.parse(fs.readFileSync(target, 'utf8'))).toEqual({ value: 1 });
  expect(fs.readdirSync(directory)).toEqual(['state.json']);
});

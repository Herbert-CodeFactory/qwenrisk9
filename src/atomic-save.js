'use strict';

const fs = require('fs');
const path = require('path');

// Single-writer atomic replacement. Existing hard links are rejected rather than broken.
function writeAtomicSave(filename, contents) {
  let target = path.resolve(filename);
  let original = null;
  let entry = null;
  try {
    entry = fs.lstatSync(target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (entry) {
    if (entry.isSymbolicLink()) target = fs.realpathSync(target);
    original = fs.statSync(target);
  }
  if (original && (!original.isFile() || original.nlink !== 1)) {
    const error = new Error('Save must be a regular file with one hard link');
    error.code = 'UNSAFE_SAVE_PATH';
    throw error;
  }

  const directory = path.dirname(target);
  const temporaryDirectory = fs.mkdtempSync(path.join(directory, '.qwenrisk-save-'));
  const temporary = path.join(temporaryDirectory, 'snapshot');
  let renamed = false;
  let failure;
  try {
    const fd = fs.openSync(temporary, 'wx', 0o600);
    try {
      if (original) {
        const created = fs.fstatSync(fd);
        if (created.uid !== original.uid || created.gid !== original.gid) fs.fchownSync(fd, original.uid, original.gid);
        fs.fchmodSync(fd, original.mode & 0o7777);
      }
      const bytes = Buffer.isBuffer(contents) ? contents : Buffer.from(contents, 'utf8');
      let offset = 0;
      while (offset < bytes.length) {
        const written = fs.writeSync(fd, bytes, offset, bytes.length - offset, null);
        if (written <= 0) throw new Error('Save write made no progress');
        offset += written;
      }
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (original) {
      const current = fs.statSync(target);
      if (!current.isFile() || current.nlink !== 1 || current.dev !== original.dev || current.ino !== original.ino) {
        const error = new Error('Save path changed during write');
        error.code = 'UNSAFE_SAVE_PATH';
        throw error;
      }
    } else {
      try {
        fs.lstatSync(target);
        const error = new Error('Save path appeared during write');
        error.code = 'UNSAFE_SAVE_PATH';
        throw error;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    fs.renameSync(temporary, target);
    renamed = true;
    const directoryFd = fs.openSync(directory, 'r');
    try { fs.fsyncSync(directoryFd); } finally { fs.closeSync(directoryFd); }
  } catch (error) {
    failure = error;
  } finally {
    try {
      fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    } catch (error) {
      if (!failure) failure = error;
    }
  }
  if (failure) {
    if (renamed) failure.saveRenamed = true;
    throw failure;
  }
}

module.exports = { writeAtomicSave };

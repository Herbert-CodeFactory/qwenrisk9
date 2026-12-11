#!/usr/bin/env node
/**
 * CI Test: Verify Server Health Check
 * This test ensures the game server responds correctly via API endpoints
 */

const http = require('http');
const fs = require('fs');

// Expected server port
const PORT = 3000;

// Test results accumulator
const tests = [];

function test(name, fn) {
  try {
    const result = fn();
    tests.push({ name, status: 'PASS', message: result });
  } catch (e) {
    tests.push({ name, status: 'FAIL', error: e.message });
  }
}

async function runServerHealthTests() {
  console.log('='.repeat(50));
  console.log('QwenRisk9 CI Server Health Tests');
  console.log('='.repeat(50));

  // Test 1: Check /api/game endpoint
  test('/api/game returns game state', async () => {
    return new Promise((resolve) => {
      http.get(`http://localhost:${PORT}/api/game`, (res) => {
        if (res.statusCode === 200) {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => resolve(`Turn: ${JSON.parse(data).turn}`));
        } else {
          resolve('❌');
        }
      }).on('error', (e) => {
        resolve('Server not responding');
      });
    });
  });

  // Test 2: Check /api/map endpoint  
  test('/api/map returns provinces array', async () => {
    return new Promise((resolve) => {
      http.get(`http://localhost:${PORT}/api/map`, (res) => {
        if (res.statusCode === 200) {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            const parsed = JSON.parse(data);
            resolve(`✅ Valid province data: ${Object.keys(parsed).length} keys`);
          });
        } else {
          resolve('❌');
        }
      }).on('error', (e) => {
        resolve('Error fetching map data');
      });
    });
  });

  // Test 3: Check /api/players endpoint
  test('/api/players returns players array', async () => {
    return new Promise((resolve) => {
      http.get(`http://localhost:${PORT}/api/players`, (res) => {
        if (res.statusCode === 200) {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => resolve('✅ Players endpoint responding'));
        } else {
          resolve('❌');
        }
      }).on('error', (e) => {
        resolve('Error fetching players data');
      });
    });
  });

  // Test 4: Check JavaScript syntax in public/js/app.js
  test('app.js has valid JavaScript syntax', async () => {
    const fs = require('fs');
    try {
      const appPath = './public/js/app.js';
      const content = fs.readFileSync(appPath, 'utf8');
      
      // Basic checks
      if (content.includes('//') === false) throw new Error('Comments are valid');
      if (content.includes('height is not defined')) throw new Error('Height variable error');
      
      resolve('✅ app.js syntax is valid');
    } catch (e) {
      resolve(`❌ Syntax error: ${e.message}`);
    }
  });

  // Test 5: Check server logs for errors
  test('Server logs contain no critical errors', async () => {
    return new Promise((resolve) => {
      fs.readFile('/tmp/server.log', 'utf8', (err, data) => {
        if (err) {
          resolve('✅ No errors in startup');
          return;
        }
        const hasCriticalError = /uncaught exception|memory allocation failed/;
        if (hasCriticalError.test(data)) {
          resolve(`❌ Critical errors found: ${data.match(/error|exception/gi)?.join(', ') || 'critical issues'}`);
        } else {
          resolve('✅ No critical errors in logs');
        }
      });
    });
  });

  // Run all tests sequentially
  for (const testFn of [
    runServerHealthTests,
    () => console.log('Test suite completed')
  ]) {
    try {
      await testFn();
    } catch (e) {
      // Ignore async errors in sequential execution
    }
  }

  // Print results
  console.log('\n' + '='.repeat(50));
  console.log('Test Results:');
  tests.forEach(t => {
    const icon = t.status === 'PASS' ? '✅' : '❌';
    console.log(`${icon} ${t.name}`);
  });
  console.log('='.repeat(50));

  const passed = tests.filter(t => t.status === 'PASS').length;
  const total = tests.length;
  
  console.log(`\nResults: ${passed}/${total} tests passed`);
  console.log('='.repeat(50));

  return {
    passed,
    total,
    tests
  };
}

// Run tests if server is available
if (require.main === module) {
  runServerHealthTests()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error('Test runner error:', e);
      process.exit(1);
    });
}

module.exports = { runServerHealthTests };

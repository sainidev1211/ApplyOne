'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
require('reflect-metadata');
const { MODULE_METADATA } = require('@nestjs/common/constants');

const root = path.resolve(__dirname, '../..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist', 'src');

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(filename);
    return /\.(?:ts|js)$/.test(entry.name) && !/\.(?:spec|d)\.ts$/.test(entry.name)
      ? [filename] : [];
  });
}

test('TypeScript and JavaScript backend files compile without output collisions', () => {
  const files = sourceFiles(src);
  const outputs = new Set();
  assert.ok(files.some(file => file.endsWith('.ts')));
  assert.ok(files.some(file => file.endsWith('.js')));
  for (const file of files) {
    const relative = path.relative(src, file).replace(/\.(?:ts|js)$/, '.js');
    assert.ok(!outputs.has(relative), 'Duplicate output path: ' + relative);
    outputs.add(relative);
    assert.ok(fs.existsSync(path.join(dist, relative)), 'Missing compiled file: ' + relative);
  }
  assert.ok(fs.existsSync(path.join(dist, 'main.js')));
  assert.ok(fs.existsSync(path.join(dist, 'agent-worker.js')));
});

test('compiled TypeScript Nest modules can register JavaScript service providers', () => {
  const { JobImportModule } = require(path.join(dist, 'job-import/job-import.module.js'));
  const { JobImportService } = require(path.join(dist, 'job-import/job-import.service.js'));
  const { PrismaService } = require(path.join(dist, 'database/prisma.service.js'));
  const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, JobImportModule);
  assert.ok(providers.includes(JobImportService));
  assert.ok(providers.includes(PrismaService));
  const { AgentModule, AgentService } = require(path.join(dist, 'agent/agent.module.js'));
  assert.ok(Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AgentModule).includes(AgentService));
  const { SavedJobsModule, SavedJobsService } = require(path.join(dist, 'saved-jobs/saved-jobs.module.js'));
  assert.ok(Reflect.getMetadata(MODULE_METADATA.PROVIDERS, SavedJobsModule).includes(SavedJobsService));
  const { entitlement } = require(path.join(dist, 'agent/entitlement.js'));
  assert.equal(typeof entitlement, 'function');
});

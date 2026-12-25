import {test} from 'node:test';import assert from 'node:assert/strict';import {previewTiers,dailyCost} from '../src/config/pricing.ts';
test('monthly pricing preview and 30-day approximate daily rates',()=>{assert.deepEqual(previewTiers.map(p=>p.monthlyPrice),[299,399,499]);assert.deepEqual(previewTiers.map(p=>dailyCost(p.monthlyPrice)),['9.97','13.30','16.63']);});

import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {PLAN_LIMITS}=require('../backend/src/agent/entitlement.js');
test('published caps match enforced backend plan limits',()=>{for(const p of previewTiers){assert.deepEqual({dailyMatches:p.dailyMatches,monthlyApplications:p.monthlyApplications},PLAN_LIMITS[p.id]);}});

test('daily prices and attempt caps match server',()=>{const {dayPrices,dayAttempts}=require('../backend/src/payments/test-checkout.js');for(const p of previewTiers){assert.equal(p.dayPrice,dayPrices[p.id]);assert.equal(p.dayAttempts,dayAttempts[p.id]);}});

import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { initializeIndexes } from '../../src/config/database.js';
import { createApp } from '../../src/app.js';
import { Monitor } from '../../src/modules/monitors/monitor.model.js';
import { HealthCheck } from '../../src/modules/health-checks/healthCheck.model.js';
import { Incident } from '../../src/modules/incidents/incident.model.js';
import { monitorAnalytics, overview, historicalAnalytics } from '../../src/modules/analytics/analytics.service.js';
import { createMonitoringEngine } from '../../src/monitoring/monitoringEngine.js';
import { reconcilePendingObservation } from '../../src/monitoring/observationPersistence.js';

const databaseName=`pulse_test_${randomUUID().replaceAll('-', '')}`;
const now=new Date('2030-01-02T12:03:00Z');
let ownerId,otherId,cookie,otherCookie;
const app=createApp();

beforeAll(async()=>{
 await mongoose.connect(env.MONGODB_URI,{dbName:databaseName,serverSelectionTimeoutMS:5000});
 if(mongoose.connection.name!==databaseName)throw Error('Unexpected integration database');
 await initializeIndexes();
 const register=(name,email)=>request(app).post('/api/auth/register').send({name,email,password:'test-password-123'});
 const a=await register('Analytics Owner','analytics@example.test');const b=await register('Other Owner','other-analytics@example.test');
 expect(a.status).toBe(201);expect(b.status).toBe(201);ownerId=a.body.user.id;otherId=b.body.user.id;cookie=a.headers['set-cookie'][0].split(';')[0];otherCookie=b.headers['set-cookie'][0].split(';')[0];
},20000);
beforeEach(async()=>{if(mongoose.connection.name!==databaseName)throw Error('Unexpected integration database');await Promise.all([Monitor.deleteMany({}),HealthCheck.deleteMany({}),Incident.deleteMany({})]);});
afterAll(async()=>{try{if(mongoose.connection.readyState===1&&mongoose.connection.name===databaseName)await mongoose.connection.dropDatabase();}finally{await mongoose.disconnect();}},20000);

const monitor=options=>Monitor.create({userId:ownerId,name:'Analytics API',url:'https://example.com/secret?token=hidden',...options});
const at=minutes=>new Date(now.getTime()-minutes*60000);
const sample=(monitorId,options={})=>HealthCheck.create({monitorId,success:true,isSlow:false,statusCode:200,responseTimeMs:10,checkedAt:at(1),...options});
const fail={success:false,statusCode:503,errorType:'HTTP_ERROR',responseTimeMs:9999};
const blocked={success:false,statusCode:null,errorType:'SSRF_BLOCKED',responseTimeMs:1};
const get=(path,credential=cookie)=>request(app).get(path).set('Cookie',credential);

describe('Analytics metrics',()=>{
 it('counts all successful and mixed observations and computes successful-only latency metrics',async()=>{
  const target=await monitor({});
  await sample(target.id,{responseTimeMs:10});await sample(target.id,{responseTimeMs:100});await sample(target.id,{responseTimeMs:600,isSlow:true});
  const all=await monitorAnalytics(ownerId,target.id,'1h',now);
  expect(all).toMatchObject({totalChecks:3,eligibleChecks:3,successfulChecks:3,failedChecks:0,slowChecks:1,uptimePercentage:100,successfulLatencySampleCount:3,minimumResponseTimeMs:10,maximumResponseTimeMs:600});
  expect(all.averageResponseTimeMs).toBeCloseTo(710/3);expect(all.p95ResponseTimeMs).toBe(600);
  await sample(target.id,fail);await sample(target.id,blocked);
  const mixed=await monitorAnalytics(ownerId,target.id,'24h',now);
  expect(mixed).toMatchObject({totalChecks:5,eligibleChecks:4,successfulChecks:3,failedChecks:1,excludedChecks:1,uptimePercentage:75,successfulLatencySampleCount:3});
  expect(mixed.averageResponseTimeMs).toBeCloseTo(710/3);
 });
 it('returns null latency and uptime for empty and excluded-only history and zero uptime for failed history',async()=>{
  const target=await monitor({});
  const empty=await monitorAnalytics(ownerId,target.id,'24h',now);
  expect(empty).toMatchObject({totalChecks:0,uptimePercentage:null,averageResponseTimeMs:null,p95ResponseTimeMs:null,successfulLatencySampleCount:0});
  await sample(target.id,blocked);const excluded=await monitorAnalytics(ownerId,target.id,'24h',now);
  expect(excluded).toMatchObject({totalChecks:1,eligibleChecks:0,excludedChecks:1,uptimePercentage:null});
  await sample(target.id,fail);const failed=await monitorAnalytics(ownerId,target.id,'24h',now);
  expect(failed).toMatchObject({uptimePercentage:0,failedChecks:1,successfulLatencySampleCount:0,averageResponseTimeMs:null,minimumResponseTimeMs:null,maximumResponseTimeMs:null,p95ResponseTimeMs:null});
 });
 it('uses half-open time boundaries and UTC buckets with legacy unknown classification and missing values',async()=>{
  const target=await monitor({latencyThresholdMs:100});
  await sample(target.id,{checkedAt:at(60),responseTimeMs:80,isSlow:true});
  await sample(target.id,{checkedAt:at(0),responseTimeMs:20});
  await sample(target.id,{checkedAt:at(61),responseTimeMs:20});
  await sample(target.id,{checkedAt:at(5),responseTimeMs:900,isSlow:false});
  const legacy=await sample(target.id,{checkedAt:at(20),responseTimeMs:700});
  await HealthCheck.collection.updateOne({_id:legacy._id},{$unset:{isSlow:1}});
  const latency=await historicalAnalytics(ownerId,target.id,'1h','latency',now);
  const history=await historicalAnalytics(ownerId,target.id,'1h','uptime',now);
  expect(latency.buckets).toHaveLength(13);
  expect(latency.buckets[0]).toMatchObject({bucketStart:at(60),partial:true,successfulSampleCount:1,averageResponseTimeMs:80});
  expect(history.buckets[0].classification).toBe('DEGRADED');
  expect(history.buckets.find(bucket=>bucket.unclassifiedSuccessfulChecks===1).classification).toBe('UNKNOWN');
  expect(history.buckets.some(bucket=>bucket.healthyChecks===1&&bucket.classification==='HEALTHY')).toBe(true);
  expect(latency.buckets.some(bucket=>bucket.successfulSampleCount===0&&bucket.averageResponseTimeMs===null)).toBe(true);
  expect(history.buckets.filter(bucket=>bucket.eligibleChecks===0).every(bucket=>bucket.uptimePercentage===null&&bucket.classification==='NO_DATA')).toBe(true);
  expect(latency.buckets.at(-1).bucketEnd).toEqual(now);
  expect(history.buckets.reduce((sum,bucket)=>sum+bucket.totalChecks,0)).toBe(3);
 });
 it('ignores incomplete journal records, explicit unpublished samples and duplicates by stable ID',async()=>{
  const target=await monitor({});
  const committed=await sample(target.id,{analyticsCommitted:true});
  const unpublished=await sample(target.id,{analyticsCommitted:false});
  const legacyPending=await sample(target.id,{responseTimeMs:400});
  await Monitor.updateOne({_id:target.id},{$set:{pendingObservation:{check:{_id:legacyPending._id}}}});
  const metrics=await monitorAnalytics(ownerId,target.id,'24h',now);
  expect(metrics).toMatchObject({totalChecks:1,eligibleChecks:1,averageResponseTimeMs:10});
  await expect(HealthCheck.create({_id:committed._id,monitorId:target.id,success:true,responseTimeMs:10,statusCode:200,checkedAt:at(1)})).rejects.toMatchObject({code:11000});
  await HealthCheck.updateOne({_id:unpublished._id},{$set:{analyticsCommitted:true}});
  expect((await monitorAnalytics(ownerId,target.id,'24h',now)).totalChecks).toBe(2);
 });
 it('publishes a staged sample only after state application and retries failed publication without repeating counters',async()=>{
  const target=await monitor({});
  const checker=vi.fn().mockResolvedValue({...fail,isSlow:false,errorMessage:'Unexpected HTTP status',checkedAt:at(1)});
  const engine=createMonitoringEngine({checker});
  const publication=vi.spyOn(HealthCheck,'updateOne').mockRejectedValueOnce(new Error('publication failed'));
  try {
    await expect(engine.manual(ownerId,target.id)).rejects.toThrow('publication failed');
    expect((await Monitor.findById(target.id)).consecutiveFailures).toBe(1);
    expect((await monitorAnalytics(ownerId,target.id,'1h',now)).totalChecks).toBe(0);
  } finally {publication.mockRestore();await engine.stop();}
  await reconcilePendingObservation(target.id);
  await reconcilePendingObservation(target.id);
  expect(await monitorAnalytics(ownerId,target.id,'1h',now)).toMatchObject({totalChecks:1,failedChecks:1,uptimePercentage:0});
  expect((await Monitor.findById(target.id)).consecutiveFailures).toBe(1);
  expect(await HealthCheck.countDocuments()).toBe(1);
 });
 it('calculates incident duration and confirmation delays from actual timestamps',async()=>{
  const target=await monitor({});
  await Incident.create({monitorId:target.id,status:'RESOLVED',reason:'HTTP_ERROR',startedAt:at(30),detectedAt:at(29),recoveredAt:at(20),resolvedAt:at(19),downtimeSeconds:600});
  await Incident.create({monitorId:target.id,status:'OPEN',reason:'TIMEOUT',startedAt:at(10),detectedAt:at(8)});
  const stats=await monitorAnalytics(ownerId,target.id,'1h',now);
  expect(stats).toMatchObject({incidentsStartedInRange:2,incidentsResolvedInRange:1,currentOpenIncident:true,averageObservedIncidentDurationSeconds:600,averageDetectionDelaySeconds:90,averageRecoveryConfirmationDelaySeconds:60});
 });
 it('overview excludes foreign/deleted monitors and keeps paused history separate from active state counts',async()=>{
  const a=await monitor({status:'UP'});const b=await monitor({status:'DOWN',isPaused:true});const foreign=await monitor({userId:otherId,status:'DOWN'});const deleted=await monitor({});
  await sample(a.id);await sample(b.id,fail);await sample(foreign.id,fail);await sample(deleted.id,fail);await Monitor.deleteOne({_id:deleted.id});
  const stats=await overview(ownerId,'24h',now);
  expect(stats).toMatchObject({totalMonitors:2,activeMonitors:1,pausedMonitors:1,upMonitors:1,downMonitors:0,totalChecks:2,uptimePercentage:50});
  expect(stats.monitorSummaries).toHaveLength(2);
  expect(stats.monitorSummaries.every(row=>row.endpoint==='https://example.com')).toBe(true);
  expect(stats.monitorSummaries.find(row=>String(row._id)===String(b._id)).uptimePercentage).toBe(0);
 });
});

describe('Analytics HTTP authorization and validation',()=>{
 it('rejects unauthenticated foreign or invalid resource requests and unsupported ranges',async()=>{
  const target=await monitor({});const foreign=await monitor({userId:otherId});
  for(const suffix of ['','/latency','/uptime']){
    const path='/api/monitors/'+target.id+'/analytics'+suffix;
    expect((await request(app).get(path)).status).toBe(401);
    expect((await get(path,otherCookie)).status).toBe(404);
    expect((await get('/api/monitors/'+foreign.id+'/analytics'+suffix)).status).toBe(404);
    expect((await get('/api/monitors/not-valid/analytics'+suffix)).status).toBe(400);
    expect((await get(path+'?range=90d')).status).toBe(400);
  }
  expect((await request(app).get('/api/analytics/overview')).status).toBe(401);
  expect((await get('/api/analytics/overview?range=invalid')).status).toBe(400);
  expect((await get('/api/analytics/overview?unknown=x')).status).toBe(400);
  const response=await get('/api/analytics/overview');
  expect(response.status).toBe(200);expect(response.body).toMatchObject({totalMonitors:1,effectiveRange:{range:'24h'},uptimePercentage:null});
  expect((await get('/api/monitors/'+target.id+'/analytics/latency')).body.buckets.length).toBeLessThanOrEqual(25);
 });
});

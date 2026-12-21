import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { beforeAll,afterAll,beforeEach,describe,it,expect,vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { initializeIndexes } from '../../src/config/database.js';
import { createApp } from '../../src/app.js';
import { Monitor } from '../../src/modules/monitors/monitor.model.js';
import { HealthCheck } from '../../src/modules/health-checks/healthCheck.model.js';
import { Incident } from '../../src/modules/incidents/incident.model.js';
import { createMonitoringEngine } from '../../src/monitoring/monitoringEngine.js';
import { reconcilePendingObservation } from '../../src/monitoring/observationPersistence.js';

const databaseName=`pulse_test_${randomUUID().replaceAll('-','')}`;
let ownerId,otherId,ownerCookie,otherCookie,engine,app;
let next;
const success=()=>({success:true,isSlow:false,statusCode:200,responseTimeMs:12,errorType:null,errorMessage:null,checkedAt:new Date()});
const failure=()=>({...success(),success:false,statusCode:503,errorType:'HTTP_ERROR',errorMessage:'Unexpected HTTP status'});

beforeAll(async()=>{
  await mongoose.connect(env.MONGODB_URI,{dbName:databaseName,serverSelectionTimeoutMS:5000});
  if(mongoose.connection.name!==databaseName)throw Error('Unexpected integration database');
  await initializeIndexes();
  const auth=createApp();
  const register=async (name,email)=>request(auth).post('/api/auth/register').send({name,email,password:'test-password-123'});
  const a=await register('Incident Owner','owner@example.test'); const b=await register('Other Owner','other@example.test');
  expect(a.status).toBe(201);expect(b.status).toBe(201);
  ownerId=a.body.user.id;otherId=b.body.user.id;ownerCookie=a.headers['set-cookie'][0].split(';')[0];otherCookie=b.headers['set-cookie'][0].split(';')[0];
},20000);
beforeEach(async()=>{
  if(engine)await engine.stop();
  if(mongoose.connection.name!==databaseName)throw Error('Unexpected integration database');
  await Promise.all([Monitor.deleteMany({}),HealthCheck.deleteMany({}),Incident.deleteMany({})]);
  next=success();engine=createMonitoringEngine({checker:async()=>next,pollIntervalMs:60000,onError:vi.fn()});app=createApp({monitoringEngine:engine});
});
afterAll(async()=>{
  if(engine)await engine.stop();
  try {if(mongoose.connection.readyState===1&&mongoose.connection.name===databaseName)await mongoose.connection.dropDatabase();}
  finally {await mongoose.disconnect();}
},20000);

async function monitor(options={}) {
  return Monitor.create({userId:ownerId,name:'Incident API',url:'https://example.com/health?token=hidden',failureThreshold:2,recoveryThreshold:2,...options});
}
async function observe(target,result) {next=result;return engine.manual(String(target.userId),target.id);}
const get=(path,cookie=ownerCookie)=>request(app).get(path).set('Cookie',cookie);

describe('Automatic incident processing',()=>{
  it('opens once at threshold, restarts interrupted recovery, resolves with observed downtime and creates a new outage identity',async()=>{
    const target=await monitor();
    await observe(target,success());const first=await observe(target,failure());
    expect((await Monitor.findById(target.id)).status).toBe('UP');expect(await Incident.countDocuments()).toBe(0);
    const second=await observe(target,failure());const opened=await Incident.findOne({monitorId:target.id});
    expect(opened).toMatchObject({status:'OPEN',reason:'HTTP_ERROR',startedAt:first.checkedAt,detectedAt:second.checkedAt});
    await observe(target,failure());expect(await Incident.countDocuments()).toBe(1);
    await observe(target,success());await observe(target,failure());
    expect((await Monitor.findById(target.id)).consecutiveSuccesses).toBe(0);
    const recovered=await observe(target,success());expect((await Monitor.findById(target.id)).status).toBe('DOWN');
    const resolved=await observe(target,{...success(),isSlow:true,responseTimeMs:600});
    const incident=await Incident.findById(opened.id);
    expect(incident).toMatchObject({status:'RESOLVED',recoveredAt:recovered.checkedAt,resolvedAt:resolved.checkedAt});
    expect(incident.downtimeSeconds).toBe(Math.max(0,(recovered.checkedAt-first.checkedAt)/1000));
    expect((await Monitor.findById(target.id)).status).toBe('DEGRADED');
    await observe(target,failure());await observe(target,failure());
    const nextIncident=await Incident.findOne({status:'OPEN'});
    expect(nextIncident.id).not.toBe(opened.id);expect(await Incident.countDocuments()).toBe(2);
  });

  it('invalidates failure progress for policy blocks without creating incidents',async()=>{
    const target=await monitor();await observe(target,failure());
    await observe(target,{...failure(),statusCode:null,errorType:'SSRF_BLOCKED',errorMessage:'Destination blocked by security policy'});
    expect((await Monitor.findById(target.id)).consecutiveFailures).toBe(0);
    expect((await Monitor.findById(target.id)).lastErrorType).toBe('SSRF_BLOCKED');
    await observe(target,failure());expect(await Incident.countDocuments()).toBe(0);
  });

  it('reconciles health history and incident creation after final monitor update fails without double counting',async()=>{
    const target=await monitor({failureThreshold:1});
    const original=Monitor.updateOne.bind(Monitor);
    const spy=vi.spyOn(Monitor,'updateOne').mockImplementationOnce((...args)=>original(...args)).mockRejectedValueOnce(new Error('final update failed'));
    try {await expect(observe(target,failure())).rejects.toThrow('final update failed');} finally {spy.mockRestore();}
    expect(await HealthCheck.countDocuments()).toBe(1);expect(await Incident.countDocuments()).toBe(1);
    expect((await Monitor.findById(target.id)).status).toBe('UNKNOWN');
    await reconcilePendingObservation(target.id);await reconcilePendingObservation(target.id);
    const updated=await Monitor.findById(target.id);
    expect(updated).toMatchObject({status:'DOWN',consecutiveFailures:1});
    expect(await HealthCheck.countDocuments()).toBe(1);expect(await Incident.countDocuments()).toBe(1);
  });

  it('retries failed incident creation using the staged observation and preserves timestamps',async()=>{
    const target=await monitor({failureThreshold:1});
    const spy=vi.spyOn(Incident,'updateOne').mockRejectedValueOnce(new Error('incident failure'));
    try {await expect(observe(target,failure())).rejects.toThrow('incident failure');}finally{spy.mockRestore();}
    const check=await HealthCheck.findOne({monitorId:target.id});
    expect(await Incident.countDocuments()).toBe(0);
    await reconcilePendingObservation(target.id);
    expect(await Incident.findOne()).toMatchObject({startedAt:check.checkedAt,detectedAt:check.checkedAt,status:'OPEN'});
    expect((await Monitor.findById(target.id)).status).toBe('DOWN');
  });

  it('replays an actual staged observation if health check insertion fails',async()=>{
    const target=await monitor({failureThreshold:1});
    const spy=vi.spyOn(HealthCheck,'create').mockRejectedValueOnce(new Error('history write failed'));
    try {await expect(observe(target,failure())).rejects.toThrow('history write failed');}finally{spy.mockRestore();}
    expect(await HealthCheck.countDocuments()).toBe(0);
    expect(await Incident.countDocuments()).toBe(0);
    const visible=(await get('/api/monitors/'+target.id)).body.monitor;
    expect(visible).not.toHaveProperty('pendingObservation');
    await reconcilePendingObservation(target.id);
    await reconcilePendingObservation(target.id);
    expect(await HealthCheck.countDocuments()).toBe(1);
    expect(await Incident.countDocuments()).toBe(1);
    expect((await Monitor.findById(target.id)).status).toBe('DOWN');
  });

  it('rejects an observation older than the last persisted check without changing tracking',async()=>{
    const target=await monitor();
    const first=await observe(target,success());
    await expect(observe(target,{...failure(),checkedAt:new Date(first.checkedAt.getTime()-1000)})).rejects.toMatchObject({status:409});
    expect((await Monitor.findById(target.id)).toObject()).toMatchObject({status:'UP',consecutiveFailures:0});
    expect(await HealthCheck.countDocuments()).toBe(1);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('retries recovery after incident resolved and final monitor write failed',async()=>{
    const target=await monitor({failureThreshold:1,recoveryThreshold:1});
    await observe(target,failure());const incident=await Incident.findOne();
    const original=Monitor.updateOne.bind(Monitor);
    const spy=vi.spyOn(Monitor,'updateOne').mockImplementationOnce((...args)=>original(...args)).mockRejectedValueOnce(new Error('final update failed'));
    try {await expect(observe(target,success())).rejects.toThrow('final update failed');}finally{spy.mockRestore();}
    const resolved=await Incident.findById(incident.id);expect(resolved.status).toBe('RESOLVED');
    await reconcilePendingObservation(target.id);await reconcilePendingObservation(target.id);
    expect((await Incident.findById(incident.id)).resolvedAt).toEqual(resolved.resolvedAt);
    expect((await Monitor.findById(target.id)).status).toBe('UP');
    expect(await Incident.countDocuments()).toBe(1);expect(await HealthCheck.countDocuments()).toBe(2);
  });

  it('resets recovery progress on pause/resume and relevant edits without resolving the open incident',async()=>{
    const target=await monitor({failureThreshold:1});
    await observe(target,failure());await observe(target,success());
    expect((await Monitor.findById(target.id)).consecutiveSuccesses).toBe(1);
    const path=`/api/monitors/${target.id}`;
    expect((await request(app).post(path+'/pause').set('Cookie',ownerCookie)).status).toBe(200);
    expect((await request(app).post(path+'/resume').set('Cookie',ownerCookie)).status).toBe(200);
    await observe(target,success());
    expect((await Monitor.findById(target.id)).status).toBe('DOWN');
    expect((await request(app).patch(path).set('Cookie',ownerCookie).send({recoveryThreshold:3})).status).toBe(200);
    expect((await Monitor.findById(target.id)).consecutiveSuccesses).toBe(0);
    expect((await Incident.findOne()).status).toBe('OPEN');
  });

  it('reconciles due pending observations on scheduler restart without making a new observation',async()=>{
    const target=await monitor({failureThreshold:1});
    const original=Monitor.updateOne.bind(Monitor);
    const spy=vi.spyOn(Monitor,'updateOne').mockImplementationOnce((...args)=>original(...args)).mockRejectedValueOnce(new Error('write failed'));
    try {await expect(observe(target,failure())).rejects.toThrow('write failed');}finally{spy.mockRestore();}
    await Monitor.updateOne({_id:target.id},{$set:{nextCheckAt:new Date(Date.now()-1000)}});
    await engine.stop();
    const checker=vi.fn().mockResolvedValue(success());
    engine=createMonitoringEngine({checker,pollIntervalMs:60000,onError:vi.fn()});
    engine.start({schedulerEnabled:true});await engine.poll();
    await vi.waitFor(()=>expect(engine.activeCount()).toBe(0));
    expect(checker).not.toHaveBeenCalled();
    expect((await Monitor.findById(target.id)).status).toBe('DOWN');
    expect(await HealthCheck.countDocuments()).toBe(1);
  });
});

describe('Incident APIs',()=>{
  it('enforces ownership, returns sanitized monitor information and deterministic pagination',async()=>{
    const target=await monitor({failureThreshold:1,recoveryThreshold:1});
    const other=await monitor({userId:otherId,failureThreshold:1});
    await observe(target,failure());const first=await Incident.findOne({monitorId:target.id});
    await observe(target,success());await observe(target,failure());const second=await Incident.findOne({monitorId:target.id,status:'OPEN'});
    await observe(other,failure());const foreign=await Incident.findOne({monitorId:other.id});
    expect((await request(app).get('/api/incidents')).status).toBe(401);
    const list=await get('/api/incidents?limit=1');expect(list.status).toBe(200);expect(list.body.pagination.total).toBe(2);
    expect(list.body.incidents[0]._id).toBe(second.id);
    expect(list.body.incidents[0].monitor.endpoint).toBe('https://example.com');
    expect((await get('/api/incidents?status=RESOLVED')).body.incidents[0]._id).toBe(first.id);
    expect((await get('/api/incidents?monitorId='+other.id)).body.incidents).toEqual([]);
    expect((await get('/api/incidents/'+foreign.id)).status).toBe(404);
    expect((await get('/api/incidents/'+first.id,otherCookie)).status).toBe(404);
    expect((await get('/api/monitors/'+other.id+'/incidents')).status).toBe(404);
    expect((await get('/api/monitors/'+target.id+'/incidents?status=OPEN')).body.incidents[0]._id).toBe(second.id);
    expect((await get('/api/incidents?limit=101')).status).toBe(400);
    expect((await get('/api/incidents/invalid')).status).toBe(400);
  });
});

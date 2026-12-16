import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { playUci } from '../src/lib/analysis';
import { freshProgress, STORAGE_KEY, recordAttempt } from '../src/lib/progress';
import { readBackup, parseProgress } from '../src/lib/backup';
import { practicalForms, nextPracticalForm, transferPuzzles } from '../src/lib/transfer';
import { recordPractical, validatePractical } from '../src/lib/learning';
import { persistProgress, readProgressStorage } from '../src/lib/storage';
import { mergeTrialReports, readTrialReport, trialPair, trialReport } from '../src/lib/pilot';
import type { PracticalAssessment } from '../src/lib/types';
const now=1797336000000;
const id='714bc74c-2c47-41b1-86a2-c5d29c0f5248';
function assessment(form:'A'|'B'|'C',at=now):PracticalAssessment {return{form,at,answers:practicalForms[form].map(p=>({taskId:p.id,skill:p.skill,played:p.solution,correct:true,loss:0}))};}
function memory(raw:string|null=null){let value=raw;return{getItem:vi.fn((_:string)=>value),setItem:vi.fn((_:string,next:string)=>{value=next;}),removeItem:vi.fn(()=>{value=null;})};}
afterEach(()=>vi.unstubAllGlobals());
describe('launch bank and alternative assessments',()=>{
  it('finishes an explicitly authorized replacement after an Android crash only when the old raw text matches',()=>{
    const corrupt='{broken';const checkpoint=JSON.stringify({...freshProgress(),_nativeRevision:5});const store=memory(corrupt);
    vi.stubGlobal('localStorage',store);vi.stubGlobal('location',{origin:'https://appassets.androidplatform.net'});vi.stubGlobal('window',{NaqlahProgressCheckpoint:checkpoint,NaqlahProgressReplacement:corrupt});
    expect(readProgressStorage()).toMatchObject({raw:checkpoint,issue:null});
    store.setItem(STORAGE_KEY,'{different-corruption');expect(readProgressStorage()).toMatchObject({raw:'{different-corruption',issue:'corrupt'});
  });
  it('restores only a newer validated native snapshot and never overwrites corrupt or newer browser data',()=>{
    const progress=recordAttempt(freshProgress(),transferPuzzles[0],true,false,now);
    const checkpoint=JSON.stringify({...progress,_nativeRevision:3});
    vi.stubGlobal('location',{origin:'https://appassets.androidplatform.net'});vi.stubGlobal('window',{NaqlahProgressCheckpoint:checkpoint});
    const store=memory(JSON.stringify({...freshProgress(),_nativeRevision:1}));vi.stubGlobal('localStorage',store);
    const restored=readProgressStorage();expect(restored.progress).toEqual(progress);expect(restored.raw).toBe(checkpoint);expect(restored.issue).toBeNull();
    const newer=JSON.stringify({...freshProgress(),_nativeRevision:4});store.setItem(STORAGE_KEY,newer);expect(readProgressStorage().raw).toBe(newer);
    for(const corrupt of ['{broken',JSON.stringify({...freshProgress(),reviews:[{fen:'illegal'}],_nativeRevision:1})]){store.setItem(STORAGE_KEY,corrupt);store.setItem.mockClear();const result=readProgressStorage();expect(result.issue).toBe('corrupt');expect(result.raw).toBe(corrupt);expect(store.setItem).not.toHaveBeenCalled();}
    store.setItem(STORAGE_KEY,newer);vi.stubGlobal('window',{NaqlahProgressCheckpoint:JSON.stringify({...freshProgress(),reviews:[{fen:'illegal'}],_nativeRevision:10})});expect(readProgressStorage().raw).toBe(newer);
  });
  it('checkpoints Android progress with increasing revisions and preserves explicit recovery of corrupt storage',()=>{
    const store=memory();const postMessage=vi.fn();vi.stubGlobal('localStorage',store);vi.stubGlobal('location',{origin:'https://appassets.androidplatform.net'});vi.stubGlobal('window',{NaqlahNative:{postMessage}});
    const progress=freshProgress();const first=persistProgress(progress,null);expect(first.issue).toBeNull();expect(JSON.parse(first.raw!)._nativeRevision).toBe(1);
    const second=persistProgress(progress,first.raw);expect(JSON.parse(second.raw!)._nativeRevision).toBe(2);expect(readProgressStorage().progress).toEqual(progress);
    expect(JSON.parse(postMessage.mock.calls.at(-1)![0])).toEqual({action:'checkpointProgress',text:second.raw});
    store.setItem(STORAGE_KEY,'{broken');expect(readProgressStorage().issue).toBe('corrupt');
    const recovered=persistProgress(progress,'{broken',true);expect(recovered.issue).toBeNull();expect(JSON.parse(recovered.raw!)._nativeRevision).toBe(3);expect(JSON.parse(postMessage.mock.calls.at(-1)![0]).previous).toBe('{broken');
    store.setItem.mockImplementation(()=>{throw new Error('quota');});const before=postMessage.mock.calls.length;expect(persistProgress(progress,recovered.raw).issue).toBe('unavailable');expect(postMessage).toHaveBeenCalledTimes(before);
  });
  it('keeps all 100 roots distinct and every assessment outside practice',()=>{
    expect(transferPuzzles).toHaveLength(60);
    const tasks=Object.values(practicalForms).flat();expect(tasks).toHaveLength(40);
    const roots=[...transferPuzzles,...tasks].map(p=>p.fen.split(' ').slice(0,4).join(' '));expect(new Set(roots).size).toBe(100);
    for(const form of Object.values(practicalForms))for(const skill of ['tactics','safety','calculation','endgame'])expect(form.filter(p=>p.skill===skill)).toHaveLength(2);
    for(const task of tasks){const game=new Chess(task.fen);for(const move of task.line)expect(playUci(game,move)).toBeTruthy();}
  });
  it('rotates forms, stores only finished results, and rejects a mixed form',()=>{
    let p=freshProgress();expect(nextPracticalForm(p)).toBe('A');
    for(const [index,form] of (['A','B','C'] as const).entries()){p=recordPractical(p,assessment(form,now+index));expect(p.practicalHistory).toHaveLength(index+1);}
    expect(nextPracticalForm(p)).toBe('A');expect(validatePractical({...assessment('B'),form:'C'})).toBe(false);
    for(let i=0;i<20;i++)p=recordPractical(p,assessment(i%2?'B':'C',now+100+i));expect(p.practicalHistory).toHaveLength(12);expect(readBackup(JSON.stringify(p))).toEqual(p);
  });
  it('preserves the newest completion even if the device clock moves backwards',()=>{
    let p=freshProgress();for(let i=0;i<12;i++)p=recordPractical(p,assessment('A',now+i));p=recordPractical(p,assessment('B',now-10000));expect(p.practicalHistory.at(-1)?.form).toBe('B');expect(readBackup(JSON.stringify(p))).toEqual(p);
    const reordered=JSON.parse(JSON.stringify(p));reordered.practical={answers:[...reordered.practical.answers].reverse(),at:reordered.practical.at,form:'B'};expect(parseProgress(reordered).practical?.form).toBe('B');
  });
  it('migrates a legacy result to form A without losing the baseline',()=>{
    const {practicalHistory:_history,onboarded:_onboard,feedback:_feedback,pilotId:_id,...old}=freshProgress();
    const {form:_form,...legacy}=assessment('A');
    const restored=parseProgress({...old,practical:legacy});expect(restored.practical?.form).toBe('A');expect(restored.practicalHistory).toEqual([{...legacy,form:'A'}]);expect(nextPracticalForm(restored)).toBe('B');
  });
});
describe('non-destructive browser storage',()=>{
  it('does not repair or overwrite corrupt originals on read',()=>{
    const store=memory('{broken JSON');vi.stubGlobal('localStorage',store);
    const result=readProgressStorage();expect(result.issue).toBe('corrupt');expect(result.raw).toBe('{broken JSON');expect(store.setItem).not.toHaveBeenCalled();expect(store.getItem(STORAGE_KEY)).toBe('{broken JSON');
  });
  it('detects stale tabs before saving and preserves newer data',()=>{
    const store=memory('newer');vi.stubGlobal('localStorage',store);expect(persistProgress(freshProgress(),'older').issue).toBe('conflict');expect(store.setItem).not.toHaveBeenCalled();expect(store.getItem(STORAGE_KEY)).toBe('newer');
  });
  it('handles disabled storage and quota failures without throwing or claiming a save',()=>{
    const store=memory();store.getItem.mockImplementation(()=>{throw new Error('disabled');});vi.stubGlobal('localStorage',store);expect(readProgressStorage().issue).toBe('unavailable');expect(persistProgress(freshProgress(),null).issue).toBe('unavailable');
    store.getItem.mockImplementation(()=>null);store.setItem.mockImplementation(()=>{throw new Error('quota');});expect(persistProgress(freshProgress(),null)).toEqual({raw:null,issue:'unavailable'});
  });
  it('round-trips supported progress and returns the raw value to guard the next save',()=>{
    const store=memory();vi.stubGlobal('localStorage',store);const p=recordAttempt(freshProgress(),transferPuzzles[0],true,false,now);const saved=persistProgress(p,null);expect(saved.issue).toBeNull();expect(readProgressStorage().progress).toEqual(p);expect(persistProgress(p,saved.raw).issue).toBeNull();
  });
});
describe('consensual local trial reports',()=>{
  it('excludes free text by default and never exports moves or games',()=>{
    let p=recordPractical(freshProgress(),assessment('B'));p.feedback=[{id,at:now,page:'play',category:'bug',rating:2,note:'private note'}];
    const report=trialReport(p,id,false,now);const raw=JSON.stringify(report);expect(raw).not.toContain('private note');expect(raw).not.toContain('played');expect(raw).not.toContain('fen');expect(raw).not.toContain('pgn');expect(trialReport(p,id,true).feedback[0].note).toBe('private note');expect(readTrialReport(raw)).toEqual(report);
  });
  it('deduplicates by participant id, keeps the newest export, and pairs B followed by C only',()=>{
    const p=recordPractical(recordPractical(freshProgress(),assessment('B')),assessment('C',now+86400000));const report=trialReport(p,id,false,now);const newer={...report,createdAt:now+1};expect(mergeTrialReports([newer],[report,newer])).toEqual([newer]);expect(trialPair(newer)).toEqual({before:100,after:100});expect(trialPair({...report,assessments:report.assessments.map(a=>({...a,form:'A'}))})).toBeNull();expect(trialPair({...report,assessments:[{form:'C',at:now-1,correct:8,total:8},report.assessments[0]]})).toBeNull();
  });
  it('rejects malformed and oversized files, and strips unsolicited data',()=>{
    const report=trialReport(freshProgress(),id,false,now);expect(()=>readTrialReport(JSON.stringify({...report,feedback:[{category:'bug',rating:8,note:''}]}))).toThrow();expect(()=>readTrialReport('x'.repeat(100001))).toThrow();expect(()=>readTrialReport(JSON.stringify({...report,assessments:[{form:'B',at:now,correct:9,total:8}]}))).toThrow();expect(readTrialReport(JSON.stringify({...report,pgn:'private',token:'private'}))).toEqual(report);
  });
  it('keeps trial settings in backups while accepting older backups',()=>{
    const p={...freshProgress(),pilotId:id,onboarded:true,feedback:[{id,at:now,page:'play',category:'clarity' as const,rating:4,note:'واضح'}]};expect(readBackup(JSON.stringify(p))).toEqual(p);expect(()=>parseProgress({...p,feedback:[{...p.feedback[0],note:'x'.repeat(1001)}]})).toThrow();
  });
});

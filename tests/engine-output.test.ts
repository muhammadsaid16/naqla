import {describe,expect,it} from 'vitest';
import {EngineOutput,parseInfo} from '../src/lib/engine-output';

const info=(depth:number,rank:number,move:string,score=0)=>`info depth ${depth} multipv ${rank} score cp ${score} nodes 200000 pv ${move}`;
describe('UCI analysis evidence',()=>{
  it('keeps the last complete iteration instead of mixing a partially searched depth',()=>{
    const output=new EngineOutput();
    for(const [depth,rank,move,score] of [[16,1,'e2e4',30],[16,2,'d2d4',20],[17,1,'e2e4',90]] as const)output.add(info(depth,rank,move,score),2);
    const lines=output.finish('e2e4',2);
    expect(lines.map(l=>[l.depth,l.score.value])).toEqual([[16,30],[16,20]]);
    expect(output.finish('e2e4',2,false,true).map(l=>[l.depth,l.score.value])).toEqual([[17,90],[16,20]]);
  });
  it('uses a new best root without attaching an older alternative at another depth',()=>{
    const output=new EngineOutput();
    output.add(info(16,1,'e2e4',30),2);output.add(info(16,2,'d2d4',20),2);
    output.add(info(17,1,'d2d4',50),2);
    expect(output.finish('d2d4',2)).toEqual([parseInfo(info(17,1,'d2d4',50))]);
  });
  it('never manufactures a score or PV for an unreported bestmove at full strength',()=>{
    const output=new EngineOutput();output.add(info(18,1,'e2e4',100),1);
    expect(()=>output.finish('d2d4',1)).toThrow('مطابقًا');
    expect(output.finish('d2d4',1,true)[0]).toMatchObject({move:'d2d4',pv:['d2d4'],depth:0,nodes:0});
    expect(()=>output.finish('(none)',1,true)).toThrow();
  });
  it('can retain a directly evaluated best root that was previously reported as another alternative',()=>{
    const output=new EngineOutput();output.add(info(18,1,'e2e4',30),2);output.add(info(18,2,'d2d4',20),2);
    output.add('info depth 19 multipv 1 score cp 40 lowerbound nodes 240000 pv d2d4',2);
    expect(output.finish('d2d4',2)).toEqual([parseInfo(info(18,2,'d2d4',20))]);
  });
  it('refuses bound scores, malformed tails, duplicate roots and unbounded integer fields',()=>{
    for(const bad of [info(18,1,'e2e4')+' e7e9',info(18,1,'e2e4').replace('score cp','lowerbound score cp'),info(18,1,'e2e4').replace('200000','99999999999999999999')])expect(parseInfo(bad)).toBeNull();
    const output=new EngineOutput();output.add(info(18,1,'e2e4'),2);output.add(info(18,2,'e2e4'),2);
    expect(output.finish('e2e4',2)).toHaveLength(1);
  });
});

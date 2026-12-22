import {describe,expect,it} from 'vitest';
import {BOT_POLICY_VERSION,calibratedBotElo,calibrationAnchor,validCalibration,type BotCalibration,type CalibrationPair} from '../src/lib/bot-calibration';
import measured from '../src/data/bot-calibration.json';
import {readFileSync} from 'node:fs';
import {Chess} from 'chess.js';

const pairs = (rank: number, white=0.5, black=0.5): CalibrationPair[] => Array.from({length:20},(_,i)=>({rank,pair:String(i),white,black}));
const model = (): BotCalibration => ({version:1,policy:BOT_POLICY_VERSION,referenceElo:1600,scale:'stockfish-uci',qualified:true,
  anchors:[calibrationAnchor(1,pairs(1,0,0),1600),calibrationAnchor(32,pairs(32),1600),calibrationAnchor(65,pairs(65,1,1),1600)]});
describe('measured, paired bot calibration',()=>{
  it('ships a qualified model backed by 240 legally replayable terminal games and balanced opening pairs',()=>{
    expect(validCalibration(measured as BotCalibration)).toBe(true);
    const rows=readFileSync(new URL('../'+measured.experiment.source,import.meta.url),'utf8').trim().split('\n').map(row=>JSON.parse(row));
    const settings=rows[0],games=rows.slice(1),observations:CalibrationPair[]=[];
    expect(settings.policy).toBe(BOT_POLICY_VERSION);expect(games).toHaveLength(240);
    expect(settings.history).toBe('root-and-moves');expect(measured.experiment.history).toBe('root-and-moves');
    const grouped=new Map<string, typeof games>();
    for(const row of games){
      const game=new Chess();game.loadPgn(row.pgn);
      const history=game.history({verbose:true});
      expect(history[0].before).toBe(row.startFen);expect(history).toHaveLength(row.plies);
      expect(game.isGameOver()).toBe(true);
      expect(row.result).toBe(game.isCheckmate()?(game.turn()==='w'?'0-1':'1-0'):'1/2-1/2');
      const key=row.rank+':'+row.pair;grouped.set(key,[...(grouped.get(key)??[]),row]);
    }
    for(const group of grouped.values()){
      expect(group).toHaveLength(2);expect(new Set(group.map(g=>g.color)).size).toBe(2);
      expect(group[0].startFen).toBe(group[1].startFen);
      const score=(color:string)=>{const row=group.find(g=>g.color===color)!;return row.result==='1/2-1/2'?0.5:row.result===(color==='w'?'1-0':'0-1')?1:0;};
      observations.push({rank:group[0].rank,pair:String(group[0].pair),white:score('w'),black:score('b')});
    }
    for(const anchor of measured.anchors)expect(calibrationAnchor(anchor.rank,observations,settings.referenceElo)).toEqual(anchor);
  },20000);
  it('estimates equal performance at the reference rating and bounds extreme scores finitely',()=>{
    const middle=calibrationAnchor(32,pairs(32),1600);
    expect(middle.elo).toBe(1600);expect(middle.low).toBeLessThan(1600);expect(middle.high).toBeGreaterThan(1600);
    for(const score of [0,1]){const a=calibrationAnchor(1,pairs(1,score,score),1600);expect([a.elo,a.low,a.high].every(Number.isFinite)).toBe(true);expect(a.low).toBeLessThan(a.elo);expect(a.high).toBeGreaterThan(a.elo);}
  });
  it('rejects duplicate pairs, invalid scores, insufficient evidence, and stale policies',()=>{
    expect(()=>calibrationAnchor(1,[...pairs(1),pairs(1)[0]],1600)).toThrow();
    expect(()=>calibrationAnchor(1,pairs(1,2),1600)).toThrow();
    expect(()=>calibrationAnchor(1,pairs(1),NaN)).toThrow();
    expect(validCalibration(model())).toBe(true);
    const short=model();short.anchors[0].pairs=19;expect(calibratedBotElo(12,short)).toBeNull();
    expect(calibratedBotElo(12,{...model(),policy:'obsolete'})).toBeNull();
    expect(calibratedBotElo(12,{...model(),qualified:false})).toBeNull();
    expect(calibratedBotElo(12,{...model(),anchors:model().anchors.slice(1)})).toBeNull();
  });
  it('interpolates the measured scale and pools noisy reversals without inventing strict rank separation',()=>{
    expect(calibratedBotElo(32,model())).toBe(1600);
    const noisy=model();noisy.anchors[0].elo=1700;noisy.anchors[0].low=1200;noisy.anchors[0].high=2000;
    expect(calibratedBotElo(1,noisy)).toBe(1650);expect(calibratedBotElo(32,noisy)).toBe(1650);
    for(let rank=2;rank<=65;rank++)expect(calibratedBotElo(rank,noisy)!).toBeGreaterThanOrEqual(calibratedBotElo(rank-1,noisy)!);
  });
});

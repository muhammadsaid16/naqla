import {describe,it,expect,vi} from 'vitest';
import {Chess} from 'chess.js';
import {bots,botCategories,botSettings,estimatedBotElo,botEloLabel,selectBotLine,recommendedRank,recommendBot,botMove} from '../src/lib/bots';
import type {StockfishEngine} from '../src/lib/engine';
import {freshProgress} from '../src/lib/progress';
import {parseProgress} from '../src/lib/backup';
import {recordMatch,toggleFavorite,newCup,variantWinner,variantChoice,matchResult,checkCounts} from '../src/lib/play-modes';
import {applyMove,settleClock,sideFor} from '../worker/index';
import type {EngineLine,MatchRecord} from '../src/lib/types';
const match=(extra:Partial<MatchRecord>={}):MatchRecord=>({id:'test-match',at:1,updatedAt:2,pgn:new Chess().pgn(),color:'w',mode:'bots',botId:'bot-12',botRank:12,result:'1-0',assisted:false,variant:'standard',...extra});
const line=(move:string,value:number):EngineLine=>({move,pv:[move],score:{kind:'cp',value},depth:15,nodes:60000});
describe('bot catalogue and bounded strength',()=>{
 it('uses engine search rather than an unrelated opening book for a custom FEN with empty history',async()=>{
  const game=new Chess('6k1/8/8/8/8/8/4P3/6K1 w - - 0 40');
  const searchMany=vi.fn().mockResolvedValue([line('g1f2',0)]);
  const choice=await botMove({searchMany} as unknown as StockfishEngine,game,bots[23],24,new AbortController().signal,()=>0);
  expect(searchMany).toHaveBeenCalled();expect(choice.move).toBe('g1f2');
 });
 it('has 70 named identities, 65 distinct fixed settings and five adaptive profiles',()=>{
  expect(bots).toHaveLength(70);expect(new Set(bots.map(b=>b.name)).size).toBe(70);expect(new Set(bots.map(b=>b.id)).size).toBe(70);expect(bots.filter(b=>b.adaptive)).toHaveLength(5);expect(new Set(bots.filter(b=>!b.adaptive).map(b=>JSON.stringify(botSettings(b.rank)))).size).toBe(65);
  for(const group of botCategories)expect(bots.filter(b=>b.category===group.id)).toHaveLength(group.count);
 });
 it('increases search effort and reduces permissible loss as fixed ranks rise',()=>{for(let rank=2;rank<=65;rank++){expect(botSettings(rank).nodes).toBeGreaterThan(botSettings(rank-1).nodes);expect(botSettings(rank).tolerance).toBeLessThanOrEqual(botSettings(rank-1).tolerance);}});
 it('shows a bounded nondecreasing estimated Elo scale while old ranks still drive adaptive results',()=>{
  expect(estimatedBotElo(1)).toBeGreaterThanOrEqual(100);expect(estimatedBotElo(65)).toBeLessThanOrEqual(3500);expect(estimatedBotElo(-1)).toBe(estimatedBotElo(1));expect(estimatedBotElo(100)).toBe(estimatedBotElo(65));
  for(let rank=2;rank<=65;rank++)expect(estimatedBotElo(rank)).toBeGreaterThanOrEqual(estimatedBotElo(rank-1));
  expect(botEloLabel(recommendedRank([]))).toBe(`≈ ${estimatedBotElo(12)} Elo`);expect(botEloLabel(recommendedRank([match({result:'0-1',botRank:12})]))).toBe(`≈ ${estimatedBotElo(9)} Elo`);
 });
 it('never selects illegal moves or sacrifices master strength for a personality bonus',()=>{const fen=new Chess().fen(),lines=[line('e2e4',100),line('d2d4',80),line('e2e5',1000)];for(const random of [0,.5,.999])expect(selectBotLine(fen,lines,bots[64],65,()=>random).move).toBe('e2e4');expect(()=>selectBotLine(fen,[line('e2e5',100)],bots[0],1)).toThrow();});
 it('allows a measured inferior choice at low ranks',()=>{const result=selectBotLine(new Chess().fen(),[line('e2e4',100),line('a2a3',-100)],bots[0],1,()=>.999);expect(result.move).toBe('a2a3');});
 it('uses completed independent results only for adaptive strength',()=>{expect(recommendedRank([])).toBe(12);expect(recommendedRank([match({assisted:true,botRank:65})])).toBe(12);expect(recommendedRank([match({result:'*',botRank:65})])).toBe(12);expect(recommendedRank([match({result:'0-1',botRank:12})])).toBe(9);expect(recommendBot(freshProgress()).rank).toBe(12);});
 it('never lowers the initial recommendation for a win or raises it for a loss, at any opponent strength or colour',()=>{
  for(let opponent=1;opponent<=65;opponent++)for(const color of ['w','b'] as const){
   expect(recommendedRank([match({color,botRank:opponent,result:color==='w'?'1-0':'0-1'})])).toBeGreaterThanOrEqual(12);
   expect(recommendedRank([match({color,botRank:opponent,result:color==='w'?'0-1':'1-0'})])).toBeLessThanOrEqual(12);
  }
 });
 it('weights surprise rather than pulling the learner toward the opponent after every result',()=>{
  const outcome=(botRank:number,result:MatchRecord['result'])=>recommendedRank([match({botRank,result})]);
  expect(outcome(1,'1-0')).toBeLessThan(outcome(65,'1-0'));
  expect(outcome(65,'0-1')).toBeGreaterThan(outcome(1,'0-1'));
  expect(outcome(1,'1/2-1/2')).toBeLessThanOrEqual(12);
  expect(outcome(65,'1/2-1/2')).toBeGreaterThanOrEqual(12);
  for(const result of ['1-0','0-1','1/2-1/2'] as const){
   const history=Array.from({length:100},(_,i)=>match({id:'adaptive-'+i,botRank:result==='1-0'?65:1,result}));
   expect(recommendedRank(history)).toBeGreaterThanOrEqual(1);expect(recommendedRank(history)).toBeLessThanOrEqual(65);
  }
 });
});
describe('history, cup and backup invariants',()=>{
 it('updates one active match and freezes its completed outcome',()=>{let p=recordMatch(freshProgress(),match({result:'*'}));p=recordMatch(p,match({result:'1-0',assisted:true}));p=recordMatch(p,match({result:'0-1',updatedAt:100}));expect(p.matches).toHaveLength(1);expect(p.matches[0].result).toBe('1-0');expect(p.matches[0].assisted).toBe(true);expect(parseProgress(p).matches).toEqual(p.matches);});
 it('keeps assistance after undo/resume and caps archives at 100',()=>{let p=recordMatch(freshProgress(),match({result:'*',assisted:true}));p=recordMatch(p,match({result:'*',assisted:false}));expect(p.matches[0].assisted).toBe(true);for(let i=0;i<102;i++)p=recordMatch(p,match({id:'game-'+i}));expect(p.matches).toHaveLength(100);});
 it('only advances a cup on an actual linked win and does not count a draw twice',()=>{const p=freshProgress();p.botCup=newCup();const cup=p.botCup;let next=recordMatch(p,match({mode:'cup',botId:cup.opponents[0],cupId:cup.id,result:'1/2-1/2'}));expect(next.botCup?.round).toBe(0);next=recordMatch(next,match({id:'win',mode:'cup',botId:cup.opponents[0],cupId:cup.id}));expect(next.botCup?.round).toBe(1);next=recordMatch(next,match({id:'win',mode:'cup',botId:cup.opponents[0],cupId:cup.id}));expect(next.botCup?.round).toBe(1);next=recordMatch(next,match({id:'loss',mode:'cup',botId:cup.opponents[1],cupId:cup.id,result:'0-1'}));expect(next.botCup?.failed).toBe(true);});
 it('validates favourites, online identity, old backups, and illegal archived PGNs',()=>{let p=toggleFavorite(freshProgress(),'bot-01');expect(parseProgress(p).favoriteBots).toEqual(['bot-01']);p=toggleFavorite(p,'bot-01');expect(p.favoriteBots).toEqual([]);expect(()=>parseProgress({...p,matches:[match({pgn:'1. e5'})]})).toThrow();expect(()=>parseProgress({...p,onlineToken:'bad'})).toThrow();const old={...p}as Record<string,unknown>;for(const key of ['matches','favoriteBots','botCup','onlineToken'])delete old[key];expect(parseProgress(old).matches).toEqual([]);});
});
describe('real variant rules',()=>{
 it('wins hill only by a legal central king arrival and detects the standard mate',()=>{const game=new Chess('7k/8/8/8/8/3K4/8/6R1 w - - 0 1');expect(variantWinner(game,'hill')).toBeNull();game.move('Kd4');expect(variantWinner(game,'hill')).toBe('w');expect(variantWinner(game,'standard')).toBeNull();});
 it('counts checks from full PGN and declares the third check',()=>{const g=new Chess('7k/8/5K2/3R4/8/8/8/8 w - - 0 1');for(const san of ['Rh5+','Kg8','Rg5+','Kh8'])g.move(san);expect(checkCounts(g).w).toBe(2);expect(variantWinner(g,'three-check')).toBeNull();g.move('Rh5+');expect(checkCounts(g).w).toBe(3);expect(variantWinner(g,'three-check')).toBe('w');});
 it('finds immediate variant wins even when the normal engine proposes another move',()=>{const game=new Chess('7k/8/8/8/8/3K4/8/6R1 w - - 0 1');const move=variantChoice(game,'hill','g1g2');game.move({from:move.slice(0,2),to:move.slice(2,4)});expect(variantWinner(game,'hill')).toBe('w');expect(matchResult(game,'hill',false,'w')).toBe('1-0');});
});
describe('authoritative online rules and clock',()=>{
 function room(){return{id:'0123456789abcdef',pgn:new Chess().pgn(),players:{w:{id:'white',name:'W',rating:1200},b:{id:'black',name:'B',rating:1200}},state:'active' as const,remaining:{w:300000,b:300000},time:300000,activeAt:1000,result:'*' as const,drawOffer:null,ready:{w:true,b:true}};}
 it('deducts server elapsed time on a legal move and rejects role spoofing or illegal movement',()=>{const r=room(),next=applyMove(r,'white','e2e4',3500);expect(next.remaining.w).toBe(297500);expect(next.activeAt).toBe(3500);expect(()=>applyMove(r,'black','e7e5',3500)).toThrow('استنى دورك');expect(()=>applyMove(r,'white','e2e5',3500)).toThrow('غير قانونية');expect(()=>sideFor(r,'spectator')).toThrow();});
 it('does not pause the clock while a client disconnects and returns a terminal flag result',()=>{const r=room(),expired=settleClock(r,301001);expect(expired.result).toBe('0-1');expect(expired.state).toBe('finished');expect(()=>applyMove(r,'white','e2e4',301001)).toThrow();});
 it('detects actual mate from legal moves and never accepts further moves',()=>{let r:ReturnType<typeof applyMove>=room();for(const [player,move]of[['white','f2f3'],['black','e7e5'],['white','g2g4'],['black','d8h4']])r=applyMove(r,player,move,1500);expect(r.result).toBe('0-1');expect(()=>applyMove(r,'white','a2a3',1600)).toThrow();});
});

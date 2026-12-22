import { Chess } from 'chess.js';
import { playUci, scoreValue, uci } from './analysis';
import { openings } from './openings';
import calibration from '../data/bot-calibration.json';
import { calibratedBotElo, type BotCalibration } from './bot-calibration';
import { engineHistory } from './engine-position';
import type { StockfishEngine } from './engine';
import type { EngineLine, MatchRecord, Progress } from './types';

export type BotStyle = 'balanced' | 'attacker' | 'defender' | 'tactician' | 'positional' | 'endgame';
export type Bot = { id: string; name: string; category: string; rank: number; style: BotStyle; bio: string; avatar: string; adaptive: boolean; book: number };
export const botCategories = [
  {id:'new',name:'أول خطواتك',count:5}, {id:'beginner',name:'مبتدئ',count:15}, {id:'intermediate',name:'متوسط',count:15},
  {id:'advanced',name:'متقدم',count:20}, {id:'master',name:'أستاذ',count:10}, {id:'adaptive',name:'يتأقلم معاك',count:5},
];
export const styleNames: Record<BotStyle,string> = {balanced:'متوازن',attacker:'هجومي',defender:'حذر',tactician:'تكتيكي',positional:'استراتيجي',endgame:'محب للنهايات'};
const names = ['آدم','لينا','بندق','نور','زيزو','سلمى','مازن','هنا','عمر','ملك','سيف','فرح','ياسين','جنى','نديم','ريم','كريم','تاليا','مروان','ليلى','فارس','داليا','حازم','روان','أنس','ياسمين','مالك','نادين','شادي','مريم','طارق','سارة','باسل','هاجر','رامي','علياء','زياد','نورا','هيثم','رنا','لؤي','بسمة','إياد','دينا','أمير','حنين','أدهم','هدى','تامر','شهد','شريف','آية','معتز','رحمة','عاصم','جود','فؤاد','نيللي','جلال','لمياء','سليم','أروى','رضوان','ميس','شاهين','رفيق','فطين','مرشد','سند','ميزان'];
const bios:Record<BotStyle,string> = {balanced:'أحب أجرّب خطط مختلفة وأوازن بين الهجوم وأمان الملك.',attacker:'أدوّر على المبادرة وخطوط مفتوحة ناحية ملكك. راقب التهديد قبل الأخذ.',defender:'أحافظ على قطعي وأصعّب عليك الهجوم. جرّب تحسّن أسوأ قطعة عندك.',tactician:'أراقب الكش والأخذ والشوك. احسب ردّي قبل ما تفرح بنقلتك.',positional:'أحب الوسط والمساحة والقطع النشيطة. كل نقلة صغيرة بتفرق.',endgame:'أرحّب بالتبديلات والنهايات. خليك متابع نشاط الملك والبيادق.'};
const styles = Object.keys(styleNames) as BotStyle[];
let offset=0;
export const bots: Bot[] = botCategories.flatMap(category=>Array.from({length:category.count},(_,i)=>{
  const index=offset++,style=styles[index%styles.length];
  return {id:`bot-${String(index+1).padStart(2,'0')}`,name:names[index],category:category.id,rank:Math.min(65,index+1),style,bio:bios[style],avatar:`/bots/${String(index+1).padStart(2,'0')}.svg`,adaptive:category.id==='adaptive',book:index%openings.length};
}));
export const botById = (id?: string) => bots.find(b=>b.id===id);

/** Prefer qualified paired-game measurements; retain a provisional scale until available.
 * Reference-engine Elo remains an estimate, not a human or federation rating.
 * Keep saved ranks and engine settings stable so existing games/backups still work.
 */
export function estimatedBotElo(rank:number):number {
  const bounded=Number.isFinite(rank)?Math.max(1,Math.min(65,Math.round(rank))):12;
  const measured = calibratedBotElo(bounded, calibration as BotCalibration);
  return measured === null ? 100+(bounded-1)*50 : Math.round(Math.max(100,Math.min(3500,measured))/25)*25;
}
export function botEloLabel(rank:number):string {return `≈ ${estimatedBotElo(rank)} Elo`;}


export function recommendedRank(matches: MatchRecord[]): number {
  const recent=matches.filter(m=>m.botId && m.variant==='standard' && m.mode!=='friend' && m.result!=='*' && !m.assisted).slice(-12);
  if(!recent.length)return 12;
  let rank=12;
  for(const match of recent){
    const score=match.result==='1/2-1/2'?.5:Number(match.result===(match.color==='w'?'1-0':'0-1'));
    const expected=1/(1+10**((estimatedBotElo(match.botRank)-estimatedBotElo(rank))/400));
    // Equal-strength wins/losses move three ranks; an expected result moves less.
    // Retain fractions until the final recommendation so small updates can accumulate.
    rank=Math.max(1,Math.min(65,rank+6*(score-expected)));
  }
  return Math.round(rank);
}
export function recommendBot(progress: Progress) { const rank=recommendedRank(progress.matches);return bots.find(b=>!b.adaptive&&b.rank===rank)!; }
export function botSettings(rank: number) {
  const strength=(Math.max(1,Math.min(65,rank))-1)/64;
  return {nodes:Math.round(3000*Math.pow(120,strength)),tolerance:Math.round(1100*Math.pow(1-strength,2)),temperature:Math.max(1,Math.round(350*Math.pow(1-strength,2))),skill:Math.floor(20*strength),count:strength>.9?3:6};
}
function styleBonus(fen:string,line:EngineLine,style:BotStyle) {
  const game=new Chess(fen),move=playUci(game,line.move);
  const center=3.5-Math.abs(move.to.charCodeAt(0)-97-3.5)+3.5-Math.abs(Number(move.to[1])-4.5);
  if(style==='attacker')return Number(game.isCheck())*30+Number(!!move.captured)*12;
  if(style==='tactician')return Number(game.isCheck())*20+Number(!!move.captured)*22;
  if(style==='defender')return Number(move.isKingsideCastle()||move.isQueensideCastle())*30-Number(move.piece==='k'&&Number(fen.split(' ')[5])<10 && game.board().flat().filter(p=>p&&!['p','k'].includes(p.type)).length>6)*5;
  if(style==='positional')return center*4+Number(['n','b'].includes(move.piece))*8;
  if(style==='endgame')return Number(!!move.captured)*18+Number(move.piece==='p')*8;
  return center*2;
}
/** Sampling is bounded by evaluated loss; personalities cannot override a forced win at master level. */
export function selectBotLine(fen:string,lines:EngineLine[],bot:Bot,rank:number,random=Math.random):EngineLine {
  const legal=lines.filter(l=>{try{playUci(new Chess(fen),l.move);return true;}catch{return false;}});
  if(!legal.length)throw new Error('المحرك لم يرجع نقلة قانونية للبوت.');
  const best=Math.max(...legal.map(l=>scoreValue(l.score))),settings=botSettings(rank);
  const options=legal.filter(l=>best-scoreValue(l.score)<=settings.tolerance);
  const weights=options.map(l=>Math.exp(Math.max(-30,(scoreValue(l.score)-best+styleBonus(fen,l,bot.style))/settings.temperature)));
  let sample=Math.max(0,Math.min(.999999,random()))*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<options.length;i++){sample-=weights[i];if(sample<=0)return options[i];}return options.at(-1)!;
}
export async function botMove(engine:StockfishEngine,game:Chess,bot:Bot,rank:number,signal:AbortSignal,random=Math.random) {
  const settings=botSettings(rank),history=game.history();
  const book=openings[(bot.book+Number(game.turn()==='b'))%openings.length];
  const expected=new Chess();
  const matchesBook=history.every((san,i)=>book.steps[i]?.san===san);
  if(matchesBook)history.forEach(san=>expected.move(san));
  if(history.length<Math.min(12,2+Math.floor(rank/8)) && matchesBook && game.fen().split(' ').slice(0,4).join(' ')===expected.fen().split(' ').slice(0,4).join(' ') && book.steps[history.length]) {
    const move=book.steps[history.length].uci;
    // Keep opening knowledge modest: later positions always use the engine policy.
    if(rank>=15)return {move,pv:[move],score:{kind:'cp' as const,value:0},depth:0,nodes:0};
  }
  const position=engineHistory(game);
  const lines=await engine.searchMany(game.fen(),{nodes:settings.nodes,count:settings.count,skill:20,signal,history:position,candidatePool:true});
  // Low ranks also consider one legal non-PV move, evaluated before selection.
  if(rank<20){const moves=game.moves({verbose:true}).map(uci).filter(m=>!lines.some(l=>l.move===m));if(moves.length)lines.push(await engine.search(game.fen(),{nodes:5000,move:moves[Math.floor(random()*moves.length)],signal,history:position}));}
  return selectBotLine(game.fen(),lines,bot,rank,random);
}

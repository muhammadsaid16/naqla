import { Chess } from 'chess.js';
import curated from '../data/curated-puzzles.json';
import advanced from '../data/advanced-assessments.json';
import { playUci } from './analysis';
import type { PracticalForm, Progress, Puzzle, Skill, Theme } from './types';

export const themeNames: Record<Theme, string> = { fork: 'الهجوم المزدوج', safety: 'فحص القطع المكشوفة', ladder: 'حساب شبكة المات', promotion: 'ترقية البيدق' };
const themes: Record<Theme, Skill> = { fork: 'tactics', safety: 'safety', ladder: 'calculation', promotion: 'endgame' };
type Input = [id: string, theme: Theme, fen: string, move: string];
function position([id, theme, fen, solution]: Input): Puzzle {
  const game = new Chess(fen); playUci(game, solution);
  return { id, theme, fen, solution, line: [solution], title: `${themeNames[theme]} · ${id.split('-').at(-1)}`, skill: themes[theme], source: 'starter', createdAt: 0, decisions: theme === 'fork' || theme === 'ladder' ? 2 : 1, description: `${game.turn() === 'b' ? 'الأبيض' : 'الأسود'} يلعب. ${theme === 'fork' ? 'احسب الكش والهدف التاني، وكمّل بعد رد الخصم.' : theme === 'ladder' ? 'احسب طريقة تضييق مساحة الملك والاستمرار لحد المات.' : theme === 'safety' ? 'افحص الأخذ والتهديدات قبل اختيار أقوى نقلة.' : 'اختار أقوى نقلة واستخدم اختيار قطعة الترقية لما تحتاجه.'}` };
}

const originalTransfer: Puzzle[] = ([
  ['transfer-fork-1','fork','8/6k1/8/8/3q1N2/8/8/7K w - - 0 1','f4e6'],
  ['transfer-fork-2','fork','7k/4q3/8/4N3/8/8/8/K7 w - - 0 1','e5g6'],
  ['transfer-fork-3','fork','8/7k/8/8/3Q1n2/8/8/6K1 b - - 0 1','f4e2'],
  ['transfer-safety-1','safety','6k1/8/8/5q2/8/8/2B5/K7 w - - 0 1','c2f5'],
  ['transfer-safety-2','safety','6k1/8/1q6/8/8/8/1R6/7K w - - 0 1','b2b6'],
  ['transfer-safety-3','safety','k7/2b5/8/8/5Q2/8/8/6K1 b - - 0 1','c7f4'],
  ['transfer-ladder-1','ladder','6k1/8/8/8/8/8/1R6/R6K w - - 0 1','b2b7'],
  ['transfer-ladder-2','ladder','k7/8/8/8/8/8/5R2/3K3R w - - 0 1','f2f7'],
  ['transfer-ladder-3','ladder','r6k/1r6/8/8/8/8/8/6K1 b - - 0 1','b7b2'],
  ['transfer-promotion-1','promotion','7k/P7/8/8/8/8/8/2K5 w - - 0 1','a7a8q'],
  ['transfer-promotion-2','promotion','7k/3P4/8/8/8/8/8/2K5 w - - 0 1','d7d8q'],
  ['transfer-promotion-3','promotion','2k5/8/8/8/8/8/5p2/7K b - - 0 1','f2f1q'],
] as Input[]).map(position);

// Held-out assessment positions are never included in the practice library.
export const practicalTasks: Puzzle[] = ([
  ['practical-fork-1','fork','8/5k2/8/1q3N2/8/8/8/K7 w - - 0 1','f5d6'],
  ['practical-safety-1','safety','k7/8/7q/8/8/8/7R/5K2 w - - 0 1','h2h6'],
  ['practical-ladder-1','ladder','7k/8/8/8/8/8/R7/1R4K1 w - - 0 1','a2a7'],
  ['practical-promotion-1','promotion','k7/6P1/8/8/8/8/8/2K5 w - - 0 1','g7g8q'],
  ['practical-fork-2','fork','7k/8/8/8/2Q3n1/8/8/5K2 b - - 0 1','g4e3'],
  ['practical-safety-2','safety','6k1/8/8/8/3q4/5N2/8/7K w - - 0 1','f3d4'],
  ['practical-ladder-2','ladder','6k1/r7/1r6/8/8/8/8/7K b - - 0 1','a7a2'],
  ['practical-promotion-2','promotion','2k5/8/8/8/8/8/1p6/7K b - - 0 1','b2b1q'],
] as Input[]).map(position);


function fromDatabase(row: typeof curated.positions[number]): Puzzle {
  const game = new Chess(row.fen); playUci(game, row.moves[0]);
  const theme = row.theme as Theme;
  return { rating: row.rating, id: `lichess-${row.id}`, theme, fen: game.fen(), solution: row.moves[1], line: row.moves.slice(1),
    title: `${themeNames[theme]} · ${row.id}`, skill: themes[theme], source: 'starter', createdAt: 0,
    decisions: Math.min(3, Math.ceil((row.moves.length - 1) / 2)),
    description: `${game.turn()==='w'?'الأبيض':'الأسود'} يلعب. موقف من مباراة حقيقية؛ اختار أقوى نقلة وكمّل بعد رد الخصم.` };
}
export const transferPuzzles: Puzzle[] = [...originalTransfer, ...curated.positions.filter(p=>p.use==='practice').map(fromDatabase)];
export const practicalForms: Record<PracticalForm, Puzzle[]> = { A: practicalTasks, B: [], C: [], D: [], E: [] };
for (const theme of Object.keys(themes) as Theme[]) {
  const rows=curated.positions.filter(p=>p.use==='assessment'&&p.theme===theme).sort((a,b)=>a.rating-b.rating);
  rows.forEach((row,i)=>practicalForms[i%2===0?'B':'C'].push(fromDatabase(row)));
}
for (const row of advanced.positions) {
  const game = new Chess(row.fen); playUci(game, row.moves[0]);
  practicalForms[row.form as 'D'|'E'].push({ id: `advanced-${row.form}-${row.id}`, fen: game.fen(), solution: row.moves[1], line: row.moves.slice(1),
    skill: row.skill as Skill, title: `تحدي ${row.id}`, description: 'احسب ثلاثة قرارات متتالية ضد ردود المحرك، من غير تلميحات.',
    source: 'starter', createdAt: 0, decisions: 3 });
}
export const practicalFormIds: PracticalForm[] = ['A','B','C','D','E'];
export const formNames: Record<PracticalForm,string> = { A: 'A · أساسيات', B: 'B · تطبيق', C: 'C · تطبيق', D: 'D · متقدم', E: 'E · خبير' };
export const practicalSettings: Record<PracticalForm,{decisions:number;nodes:number;description:string}> = {
  A: {decisions:1,nodes:160000,description:'مواقف تأسيسية، وقرار واحد في كل موقف.'},
  B: {decisions:1,nodes:160000,description:'مواقف تطبيقية من مباريات حقيقية، وقرار واحد في كل موقف.'},
  C: {decisions:1,nodes:160000,description:'نموذج تطبيقي بديل؛ ابدأ بـB ثم جرّب C بعد التدريب.'},
  D: {decisions:3,nodes:400000,description:'مواقف متقدمة في التكتيكات والدفاع والحساب والنهايات. ثلاثة قرارات صحيحة ضد ردود Stockfish لكل موقف.'},
  E: {decisions:3,nodes:700000,description:'تحدي خبير بمواقف أعقد وتضحيات ودفاع دقيق. ثلاثة قرارات صحيحة لكل موقف، وبحث أعمق للمحرك.'},
};
export function nextPracticalForm(progress: Progress): PracticalForm {
  const history=progress.practicalHistory;
  const last=history.at(-1)?.form;
  if(last==='D'||last==='E')return last;
  const forms=['A','B','C'] as const;
  return [...forms].sort((a,b)=>history.filter(r=>(r.form??'A')===a).length-history.filter(r=>(r.form??'A')===b).length ||
    Math.max(0,...history.filter(r=>(r.form??'A')===a).map(r=>r.at))-Math.max(0,...history.filter(r=>(r.form??'A')===b).map(r=>r.at)))[0];
}
export function puzzleSource(id: string): string | undefined { return curated.positions.find(p=>`lichess-${p.id}`===id)?.url ?? advanced.positions.find(p=>`advanced-${p.form}-${p.id}`===id)?.url; }

const legacyThemes: Record<string, Theme> = { 'knight-fork':'fork', 'course-fork':'fork', 'free-queen':'safety', 'rook-capture':'safety', 'course-safety':'safety', 'course-calculate':'safety', 'mate-back-rank':'ladder', 'course-rook':'ladder', 'queen-mate':'ladder', 'course-queen':'ladder', 'course-promotion':'promotion' };
export function puzzleTheme(puzzle: Puzzle): Theme | undefined { return puzzle.theme ?? legacyThemes[puzzle.id]; }
export function nextTransfer(progress: Progress, current: Puzzle): Puzzle | undefined {
  const theme = puzzleTheme(current);
  return transferPuzzles.filter(p => p.theme === theme && p.id !== current.id).sort((a,b) => {
    const sa=progress.schedules[a.id], sb=progress.schedules[b.id];
    return Number(!!sa)-Number(!!sb) || (sa?.successes??0)-(sb?.successes??0) || (sa?.due??0)-(sb?.due??0);
  })[0];
}
export function distinctSuccesses(progress: Progress, theme: Theme): number { return transferPuzzles.filter(p=>p.theme===theme && (progress.schedules[p.id]?.successes??0)>0).length; }

import type { Color } from 'chess.js';

export type Theme = 'fork' | 'safety' | 'ladder' | 'promotion';
export type Skill = 'tactics' | 'safety' | 'calculation' | 'endgame';
export type EngineScore = { kind: 'cp' | 'mate'; value: number };
export type EngineLine = { move: string; pv: string[]; score: EngineScore; depth: number; nodes: number };
export type TrickyAnalysis = { version: 1; responses: EngineLine[]; confirmation: EngineLine[] };
export type Grade = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type Motif = { kind: 'mate' | 'fork' | 'pin' | 'skewer' | 'discovered' | 'hanging' | 'capture' | 'promotion' | 'calculation' | 'unknown'; skill: Skill; title: string; explanation: string; squares: string[] };
export type Review = {
  tricky?: TrickyAnalysis;
  assisted?: boolean;
  alternatives?: EngineLine[];
  critical?: 'check' | 'promotion' | 'only-move' | 'narrow-choice';
  source?: 'import' | 'training';
  gameId?: string;
  id: string;
  fen: string;
  played: string;
  san: string;
  color: Color;
  ply: number;
  best: EngineLine;
  actual: EngineLine;
  loss: number;
  grade: Grade;
  motif: Motif;
  stable: boolean;
  createdAt: number;
};
export type Puzzle = {
  /** Library difficulty, or a provisional estimate for generated exercises. */
  rating?: number;
  /** Unknown explanations remain playable without diagnosing a skill weakness. */
  diagnostic?: boolean;
  theme?: Theme;
  id: string;
  fen: string;
  solution: string;
  line: string[];
  title: string;
  description: string;
  skill: Skill;
  source: 'starter' | 'game';
  createdAt: number;
  decisions?: number;
};
export type MemoryState = { version:1; stability:number; difficulty:number; elapsed_days:number; scheduled_days:number; learning_steps:number; reps:number; lapses:number; state:number; due:number; last_review:number };
export type PatternKind = 'fork'|'pin'|'skewer'|'discovered'|'hanging'|'mate'|'promotion'|'capture'|'reply';
export type PatternAttempt = { fen:string; pattern:PatternKind; correct:boolean; at:number };
export type Schedule = { due: number; interval: number; ease: number; repetitions: number; attempts: number; successes: number; memory?:MemoryState; position?: string; evidenceAt?: number; helpDay?: string; coachDay?: string; coachPosition?: string; coachHelpDay?: string; coachHintLevel?: number };
export type SkillRecord = { successes: number; failures: number; rating?: number; ratingDeviation?: number; ratedAttempts?: number };
export type OpeningRecord = {
  studied: boolean;
  attempts: number;
  cleanRuns: number;
  lastCompletedAt: number;
};
export type Assessment = { at: number; answers: { id: string; skill: Skill; correct: boolean }[] };
export type LessonRecord = { readAt: number; passedAt: number };
export type PracticalForm = 'A' | 'B' | 'C' | 'D' | 'E';
export type PracticalStep = { played: string; loss: number; reply: string | null };
export type PracticalAnswer = { taskId: string; skill: Skill; played: string | null; correct: boolean; loss: number | null; steps?: PracticalStep[]; skipped?: boolean };
export type PracticalAssessment = { form?: PracticalForm; at: number; answers: PracticalAnswer[] };
export type Feedback = { id: string; at: number; page: string; category: 'clarity' | 'bug' | 'suggestion'; rating: number; note: string };
export type EndgameRun = { id: string; drillId: string; pgn: string; assisted: boolean; finished: boolean };
export type EndgameRecord = { attempts: number; wins: number; cleanWins: number; bestMoves: number | null; lastAt: number };
export type CoachFocus = 'checks' | 'captures' | 'threats';
export type GameEvidence = { id: string; color: Color; sans: string[]; at: number; source: 'play' | 'import' };
export type PlayMode = 'bots' | 'coach' | 'friend' | 'variant' | 'cup' | 'online';
export type Variant = 'standard' | 'hill' | 'three-check';
export type MatchRecord = { id:string; at:number; updatedAt:number; pgn:string; color:Color; mode:PlayMode; botId:string|null; botRank:number; result:'*'|'1-0'|'0-1'|'1/2-1/2'; assisted:boolean; variant:Variant; cupId?:string };
export type BotCup = { id:string; opponents:string[]; round:number; assisted:boolean; failed:boolean };
export type CoachAttempt = {
  id: string; puzzleId: string; fen: string; skill: Skill; at: number;
  kind: 'review' | 'transfer'; sourceFen: string | null;
  candidates: string[]; played: string; prediction: string | null; focus: CoachFocus;
  hintLevel: number; loss: number; replyLoss: number | null; candidateLosses: number[]; counted: boolean;
};
export type PlanItem = { id: string; kind: 'puzzle' | 'lesson' | 'opening' | 'game' | 'endgame' | 'coach'; target: string; label: string };
export type DailyPlan = { items: PlanItem[]; done: string[] };
export type Progress = {
  patternAttempts?: PatternAttempt[];
  rushRuns: import('./training-types').RushRun[];
  visionRuns: import('./training-types').VisionRun[];
  version: 1;
  puzzles: Puzzle[];
  schedules: Record<string, Schedule>;
  skills: Record<Skill, SkillRecord>;
  reviews: Review[];
  highlights: Review[];
  calculations: CalculationResult[];
  coachAttempts: CoachAttempt[];
  games: GameEvidence[];
  onlineToken: string;
  matches: MatchRecord[];
  favoriteBots: string[];
  botCup: BotCup | null;
  sessions: string[];
  openings: Record<string, OpeningRecord>;
  assessment: Assessment | null;
  practical: PracticalAssessment | null;
  practicalHistory: PracticalAssessment[];
  onboarded: boolean;
  feedback: Feedback[];
  pilotId: string;
  endgames: Record<string, EndgameRecord>;
  endgameRun: EndgameRun | null;
  lessons: Record<string, LessonRecord>;
  plans: Record<string, DailyPlan>;
};

export type CalculationResult = { id: string; taskId: string; at: number; line: string[]; losses: number[]; bests: string[] };

export const skillNames: Record<Skill, string> = {
  tactics: 'رؤية التكتيكات',
  safety: 'حماية القطع',
  calculation: 'حساب النقلات',
  endgame: 'النهايات',
};
export const gradeNames: Record<Grade, string> = {
  best: 'نقلة ممتازة', good: 'نقلة جيدة', inaccuracy: 'عدم دقة', mistake: 'خطأ', blunder: 'خطأ كبير',
};

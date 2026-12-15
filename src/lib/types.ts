import type { Color } from 'chess.js';

export type Skill = 'tactics' | 'safety' | 'calculation' | 'endgame';
export type EngineScore = { kind: 'cp' | 'mate'; value: number };
export type EngineLine = { move: string; pv: string[]; score: EngineScore; depth: number; nodes: number };
export type Grade = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type Motif = { kind: 'mate' | 'fork' | 'hanging' | 'capture' | 'promotion' | 'calculation'; skill: Skill; title: string; explanation: string; squares: string[] };
export type Review = {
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
  id: string;
  fen: string;
  solution: string;
  line: string[];
  title: string;
  description: string;
  skill: Skill;
  source: 'starter' | 'game';
  createdAt: number;
};
export type Schedule = { due: number; interval: number; ease: number; repetitions: number; attempts: number; successes: number };
export type SkillRecord = { successes: number; failures: number };
export type OpeningRecord = {
  studied: boolean;
  attempts: number;
  cleanRuns: number;
  lastCompletedAt: number;
};
export type Progress = {
  version: 1;
  puzzles: Puzzle[];
  schedules: Record<string, Schedule>;
  skills: Record<Skill, SkillRecord>;
  reviews: Review[];
  sessions: string[];
  openings: Record<string, OpeningRecord>;
};

export const skillNames: Record<Skill, string> = {
  tactics: 'رؤية التكتيكات',
  safety: 'حماية القطع',
  calculation: 'حساب النقلات',
  endgame: 'النهايات',
};
export const gradeNames: Record<Grade, string> = {
  best: 'نقلة ممتازة', good: 'نقلة جيدة', inaccuracy: 'عدم دقة', mistake: 'خطأ', blunder: 'خطأ كبير',
};

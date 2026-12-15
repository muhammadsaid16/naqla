import type { Puzzle } from './types';

// Curated legal positions. Tests verify the intended motif and engine choice.
export const starterPuzzles: Puzzle[] = [
  { id: 'mate-back-rank', fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', solution: 'e1e8', line: ['e1e8'], title: 'الصف الأخير', description: 'الأبيض يلعب. دور على نقلة تنهي المباراة فورًا.', skill: 'tactics', source: 'starter', createdAt: 0 },
  { id: 'knight-fork', fen: '6k1/8/8/3q1N2/8/8/8/6K1 w - - 0 1', solution: 'f5e7', line: ['f5e7', 'g8f7', 'e7d5'], title: 'هجوم مزدوج', description: 'الأبيض يلعب. الحصان يقدر يهاجم قطعتين بنقلة واحدة.', skill: 'tactics', source: 'starter', createdAt: 0 },
  { id: 'free-queen', fen: '6k1/5ppp/8/8/4q3/8/4RPPP/6K1 w - - 0 1', solution: 'e2e4', line: ['e2e4'], title: 'بص على القطع المكشوفة', description: 'الأبيض يلعب. فيه قطعة مهمة متاحة للأخذ. تقدر تلاقيها؟', skill: 'safety', source: 'starter', createdAt: 0 },
  { id: 'queen-mate', fen: '7k/6pp/5KQ1/8/8/8/8/8 w - - 0 1', solution: 'g6g7', line: ['g6g7'], title: 'الملك والوزير', description: 'الأبيض يلعب. الملك بيساعد الوزير يقفل آخر طريق للهروب.', skill: 'endgame', source: 'starter', createdAt: 0 },
  { id: 'rook-capture', fen: '6k1/5ppp/8/8/q7/8/1P3PPP/R5K1 w - - 0 1', solution: 'a1a4', line: ['a1a4'], title: 'افحص العمود', description: 'الأبيض يلعب. الرخ عنده فرصة مهمة على نفس العمود.', skill: 'safety', source: 'starter', createdAt: 0 },
];

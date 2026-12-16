import { Chess, type Color } from 'chess.js';
import { scoreValue } from './analysis';
import type { Review } from './types';

function position(pgn: string) { const game = new Chess(); game.loadPgn(pgn); return game.fen(); }
export const trainingScenarios: { id: string; title: string; goal: string; fen: string; color: Color; kind: 'defend' | 'attack' | 'draw' | 'resist' }[] = [
  { id: 'exposed-king', title: 'احمِ الملك المكشوف', goal: 'العب بالأسود واحمِ ملكك لستة قرارات من غير انهيار التقييم. المحرك يبدأ بالهجوم.', fen: position('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6'), color: 'b', kind: 'defend' },
  { id: 'development', title: 'استغل تقدمك في التطوير', goal: 'قطعك أنشط، وملك الخصم في الوسط. حوّل المبادرة لهجوم ينتهي بكش مات.', fen: position('1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7'), color: 'w', kind: 'attack' },
  { id: 'save-draw', title: 'أنقذ التعادل', goal: 'معاك الملك فقط ضد بيدق رخ. حافظ على الركن المناسب لحد ما يتحقق تعادل فعلي.', fen: '8/8/8/8/1k6/p7/8/K7 w - - 0 1', color: 'w', kind: 'draw' },
  { id: 'resist-rook', title: 'أفضل مقاومة وأنت ناقص رخ', goal: 'أنت بالأبيض وناقص رخ. اختار دفاعًا قريبًا من أفضل مقاومة لأربع قرارات متتالية؛ ده هدف تدريب، مش وعد بإنقاذ المباراة.', fen: '6k1/5ppp/8/8/8/6PP/5PK1/3r4 w - - 0 1', color: 'w', kind: 'resist' },
  { id: 'save-draw-black', title: 'أنقذ التعادل بالأسود', goal: 'معاك الملك الأسود ضد بيدق رخ. تمسّك بالركن المناسب لحد تعادل فعلي، وراقب مربعات اقتراب الملك.', fen: 'k7/8/P7/1K6/8/8/8/8 b - - 0 1', color: 'b', kind: 'draw' },
  { id: 'punish-rook', title: 'حوّل غلطة الخصم لفوز', goal: 'الخصم ترك رخًا قابلًا للأخذ. افحص الكش والأخذ والتهديد، واستغل الفرصة لحد كش مات فعلي.', fen: '6k1/5ppp/8/8/8/6PP/5PK1/3r1R2 w - - 0 1', color: 'w', kind: 'attack' },
];
export function scenarioStatus(id: string, game: Chess, reviews: Review[], resigned = false) {
  const scenario = trainingScenarios.find(s => s.id === id);
  if (!scenario) return null;
  const moves = game.history({ verbose: true }).filter(m => m.color === scenario.color).length;
  const won = game.isCheckmate() && game.turn() !== scenario.color;
  const lost = resigned || (game.isCheckmate() && game.turn() === scenario.color);
  if (lost) return { state: 'retry', moves, message: 'المحاولة انتهت. راجع حماية الملك والقطع وجرّب تاني.' } as const;
  if (scenario.kind === 'resist') {
    if (won || game.isDraw()) return { state: 'success', moves, message: 'أنهيت المقاومة بنتيجة سليمة فعلًا. الهدف اتحقق.' } as const;
    if (moves >= 4 && reviews.length >= 4) {
      const held = reviews.slice(0,4).every(r => r.stable && r.loss <= 60);
      return { state: held ? 'success' : 'retry', moves, message: held ? 'أربع قرارات قريبة من أفضل مقاومة حسب البحث. الموقف قد يظل خاسرًا؛ تقدر تكمّل اللعب.' : 'راجع فرق نقلتك عن أفضل مقاومة وجرّب تاني. التحليل غير المستقر لا يكفي لإتمام الهدف.' } as const;
    }
  }
  if (scenario.kind === 'attack' && won) return { state: 'success', moves, message: 'حوّلت المبادرة لكش مات فعلي. الهدف اتحقق.' } as const;
  if (scenario.kind === 'draw' && game.isDraw()) return { state: 'success', moves, message: 'أنقذت تعادلًا فعليًا. الهدف اتحقق.' } as const;
  if (scenario.kind === 'defend' && (won || game.isDraw())) return { state: 'success', moves, message: 'دافعت عن الملك وأنهيت المباراة بنتيجة سليمة. الهدف اتحقق.' } as const;
  if (scenario.kind === 'defend' && moves >= 6 && reviews.length >= 6) {
    const first = reviews.slice(0, 6), last = first[5];
    const held = first.every(r => r.loss <= 100) && scoreValue(last.actual.score) >= scoreValue(first[0].best.score) - 100 && !(last.actual.score.kind === 'mate' && last.actual.score.value <= 0);
    return { state: held ? 'success' : 'retry', moves, message: held ? 'حافظت على موقفك لستة قرارات حسب البحث الحالي. تقدر تكمّل المباراة.' : 'الموقف اتراجع خلال الستة قرارات. راجع النقلات وجرّب دفاعًا أقوى.' } as const;
  }
  if (game.isGameOver()) return { state: 'retry', moves, message: 'المباراة انتهت من غير تحقيق الهدف المحدد. راجع الموقف وجرّب تاني.' } as const;
  return { state: 'playing', moves, message: scenario.goal } as const;
}

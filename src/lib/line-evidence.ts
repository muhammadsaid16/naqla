import { Chess, type Move } from 'chess.js';
import type { EngineLine } from './types';

/** Validate every raw move; explain only the prefix up to the first game ending.
 * Stockfish can legally extend its PV past a dead-material or claimable draw.
 */
export function replayEvidence(fen:string,line:EngineLine):{moves:Move[];game:Chess}|null {
  if(!line || !Array.isArray(line.pv) || !line.pv.length || line.pv.length>256 || line.pv[0]!==line.move || !Number.isFinite(line.score?.value) || !['cp','mate'].includes(line.score.kind))return null;
  try{
    const game=new Chess(fen),moves:Move[]=[];let terminal:number|undefined;
    if(game.isGameOver())return null;
    for(const raw of line.pv){
      if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(raw)||game.isCheckmate()||game.isStalemate())return null;
      moves.push(game.move({from:raw.slice(0,2),to:raw.slice(2,4),promotion:raw[4]}));
      if(terminal===undefined&&game.isDraw())terminal=moves.length;
    }
    if(terminal!==undefined&&terminal<moves.length){
      const prefix=new Chess(fen);for(const m of moves.slice(0,terminal))prefix.move(m.san);
      return {moves:moves.slice(0,terminal),game:prefix};
    }
    return {moves,game};
  }catch{return null;}
}

/** Shared confidence policy for learning and review; immediate mate is verifiable. */
export function reliableLine(fen:string,line:EngineLine):boolean {
  const evidence=replayEvidence(fen,line);
  if(!evidence||!Number.isFinite(line.depth)||line.depth<0||!Number.isFinite(line.nodes)||line.nodes<0)return false;
  if(line.score.kind==='mate'&&line.score.value===1&&new Chess(evidence.moves[0].after).isCheckmate())return true;
  const calculatedMate=line.score.kind==='mate'&&line.score.value!==0&&line.depth>=Math.max(20,2*Math.abs(line.score.value)-1);
  return line.depth>=12&&(line.nodes>=40000||calculatedMate);
}

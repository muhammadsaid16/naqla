import {describe,it,expect} from 'vitest';
import {Chess} from 'chess.js';
import {openings} from '../src/lib/openings';
import {openingBookMove,reviewBookMove} from '../src/lib/opening-book';

describe('verified local opening book',()=>{
 it('recognizes every taught continuation for both colors, including castling',()=>{
  for(const opening of openings)for(const step of opening.steps)expect(openingBookMove(step.before,step.uci)?.note).toBeTruthy();
 });
 it('does not classify arbitrary early moves, unknown positions or invalid input as book',()=>{
  const start=new Chess().fen();expect(openingBookMove(start,'e2e4')).not.toBeNull();expect(openingBookMove(start,'a2a3')).toBeNull();expect(openingBookMove(start,'e2e5')).toBeNull();
  const game=new Chess();game.move('a3');game.move('a6');expect(openingBookMove(game.fen(),'e2e4')).toBeNull();expect(openingBookMove('bad','e2e4')).toBeNull();
  expect(openingBookMove(start.replace(' 0 1',' 0 40'),'e2e4')).toBeNull();
 });
 it('matches transpositions and ignores move counters while preserving side and castling rights',()=>{
  const game=new Chess();for(const move of ['d4','Nf6','c4','e6','Nc3','d5'])game.move(move);expect(openingBookMove(game.fen(),'c1g5')).not.toBeNull();
  const step=openings[0].steps.find(step=>step.uci==='e1g1')!;
  expect(openingBookMove(step.before.replace(/\d+ \d+$/,'4 9'),'e1g1')).not.toBeNull();
  const fields=step.before.split(' ');fields[2]='-';expect(openingBookMove(fields.join(' '),'e1g1')).toBeNull();fields[1]='b';expect(openingBookMove(fields.join(' '),'e1g1')).toBeNull();
 });
 it('preserves engine error classifications and derives book status without changing saved reviews',()=>{
  const review={fen:new Chess().fen(),played:'e2e4',grade:'good' as const,loss:25};const copy=structuredClone(review);
  expect(reviewBookMove(review)).not.toBeNull();expect(review).toEqual(copy);
  for(const grade of ['inaccuracy','mistake','blunder'] as const)expect(reviewBookMove({...review,grade,loss:80})).toBeNull();
 });
});

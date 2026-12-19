import {afterEach,describe,it,expect,vi} from 'vitest';
import {BOARD_SETTINGS_KEY,readBoardSettings} from '../src/lib/board-tools';
afterEach(()=>vi.unstubAllGlobals());
function saved(value:unknown){vi.stubGlobal('localStorage',{getItem:(key:string)=>key===BOARD_SETTINGS_KEY?JSON.stringify(value):null});}
describe('classic green board preferences',()=>{
 it('uses the green board and classic pieces for a fresh installation',()=>{
  saved(null);expect(readBoardSettings()).toMatchObject({theme:'green',pieces:'classic',appearanceVersion:2});
 });
 it('replaces the previous blue default once without losing other saved preferences',()=>{
  saved({theme:'blue',pieces:'minimal',motion:'off',sound:true,coordinates:false,premoves:true});
  expect(readBoardSettings()).toMatchObject({theme:'green',pieces:'minimal',motion:'off',sound:true,coordinates:false,premoves:true,appearanceVersion:2});
 });
 it('retains other old themes and a blue theme explicitly chosen after the update',()=>{
  for(const theme of ['wood','slate']){saved({theme});expect(readBoardSettings().theme).toBe(theme);}
  saved({theme:'blue',appearanceVersion:2});expect(readBoardSettings().theme).toBe('blue');
 });
});

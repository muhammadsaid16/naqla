import {afterEach,describe,expect,it,vi} from 'vitest';
import {saveText} from '../src/lib/platform';
afterEach(()=>vi.unstubAllGlobals());
describe('Android document export bridge',()=>{
  it('sends text and filename to the local origin bridge without creating browser blobs',()=>{
    const postMessage=vi.fn();vi.stubGlobal('location',{origin:'https://appassets.androidplatform.net'});vi.stubGlobal('window',{NaqlahNative:{postMessage}});saveText('1. e4 *','naqlah-game.pgn','application/x-chess-pgn');expect(JSON.parse(postMessage.mock.calls[0][0])).toEqual({action:'saveText',filename:'naqlah-game.pgn',text:'1. e4 *'});
  });
  it('reports unsupported Android WebView export without crashing a lesson or game',()=>{
    const dispatchEvent=vi.fn();vi.stubGlobal('location',{origin:'https://appassets.androidplatform.net'});vi.stubGlobal('window',{dispatchEvent});expect(()=>saveText('{}','naqlah-progress.json')).not.toThrow();expect(dispatchEvent.mock.calls[0][0].detail).toContain('Android System WebView');
  });
});

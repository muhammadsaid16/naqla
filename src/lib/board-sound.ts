let context:AudioContext|undefined;
export function unlockBoardSound(){try{context??=new AudioContext();if(context.state==='suspended')void context.resume().catch(()=>{});}catch{/* Audio is optional. */}}
export function boardSound(kind:'move'|'capture'|'check'){
  try{if(!context||context.state!=='running')return;const now=context.currentTime,osc=context.createOscillator(),gain=context.createGain();osc.type=kind==='check'?'sine':'triangle';osc.frequency.setValueAtTime(kind==='check'?660:kind==='capture'?180:320,now);osc.frequency.exponentialRampToValueAtTime(kind==='check'?440:90,now+.09);gain.gain.setValueAtTime(.055,now);gain.gain.exponentialRampToValueAtTime(.001,now+.12);osc.connect(gain);gain.connect(context.destination);osc.start(now);osc.stop(now+.13);osc.onended=()=>{osc.disconnect();gain.disconnect();};}catch{/* Never interrupt a move for sound. */}
}

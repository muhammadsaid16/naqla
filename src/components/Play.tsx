import { PlayMenu, type MatchSetup, type PlayMenuPage } from './PlayMenu';
import { MatchHistory } from './MatchHistory';
import { botById, botEloLabel, recommendedRank, botMove as chooseBotMove } from '../lib/bots';
import { matchResult, variantChoice, variantWinner, variantNames, variantDescriptions, checkCounts } from '../lib/play-modes';
import { positionAdvice } from '../lib/position-coach';
import { coachHint } from '../lib/coach';
import { trainingScenarios, scenarioStatus } from '../lib/training-scenarios';
import { clockLabel, clockOptions, validClock, type DecisionClock } from '../lib/decision-clock';
import { useDecisionClock } from './useDecisionClock';
import { checkpointGame, saveText } from '../lib/platform';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess, type Color } from 'chess.js';
import { ArrowCounterClockwise, ArrowLineDown, CaretDown, Flag, Lightbulb, Plus, Robot, User, X } from '@phosphor-icons/react';
import { Board } from './Board';
import {threatDiagram,type BoardDiagram} from '../lib/board-tools';
import { Coach } from './Coach';
import { MoveGrade } from './MoveGrade';
import { CoachConversation } from './CoachConversation';
import { addComment, loadComments, opponentComment, playerComments, terminalComment, type CoachComment, type CommentaryFrequency } from '../lib/coach-commentary';
import { GameReport, PgnReview } from './GameReport';
import { openingEvidence } from '../lib/coach-insights';
import { recognizeOpening } from '../lib/openings';
import { validReview } from '../lib/backup';
import { Modal } from './Modal';
import { engine } from '../lib/engine';
import { strongestPlayBudget } from '../lib/search-policy';
import { engineHistory } from '../lib/engine-position';
import { brilliantEvidence, playUci, reviewMove, uci } from '../lib/analysis';
import type { GameEvidence, Review, Progress, MatchRecord, PlayMode, Variant } from '../lib/types';

function ChessFromPgn(pgn:string):Chess { const game=new Chess();game.loadPgn(pgn);return game; }
const GAME_KEY = 'naqlah:game:v1';
type SavedGame = { comments?:CoachComment[]; started?:boolean; mode?:PlayMode; botId?:string|null; botRank?:number; assisted?:boolean; assistance?:'auto'|'request'; variant?:Variant; cupId?:string; startedAt?:number; id?: string; pgn: string; color: Color; level: number; reviews: Review[]; resigned?: boolean; clock?: DecisionClock; scenario?: string; revision?: number };
function loadGame(): SavedGame {
  try {
    const saved = JSON.parse(localStorage.getItem(GAME_KEY) ?? 'null');
    if (saved && ['w', 'b'].includes(saved.color) && [0, 6, 14, 20].includes(saved.level) && typeof saved.pgn === 'string' && Array.isArray(saved.reviews) && saved.reviews.every(validReview)) { const test = new Chess(); test.loadPgn(saved.pgn);
      if(saved.mode!==undefined&&!['bots','coach','friend','variant','cup'].includes(saved.mode))delete saved.mode;
      if(saved.botId&&!botById(saved.botId))delete saved.botId;
      if(saved.botRank!==undefined&&(!Number.isInteger(saved.botRank)||saved.botRank<1||saved.botRank>65))delete saved.botRank;
      if (saved.clock !== undefined && !validClock(saved.clock)) delete saved.clock;
      const scenario = trainingScenarios.find(s=>s.id===saved.scenario);
      if (!scenario || scenario.color!==saved.color || (test.history({verbose:true})[0]?.before??test.fen())!==scenario.fen) delete saved.scenario;
      return saved; }
  } catch { /* A broken saved game must not break the app. */ }
  return { pgn: '', color: 'w', level: 6, reviews: [] };
}
export function Play({ ready, onReview, onTrain, notify, onOpening, onLesson, onImported, showScenarios = false, initialScenario, externalPaused = false, onCoach, progress, onMatch, onFavorite, onCup }: { progress:Progress; onMatch:(m:MatchRecord)=>void; onFavorite:(id:string)=>void; onCup:()=>void; onCoach: (id: string) => void; externalPaused?: boolean; initialScenario?: string; showScenarios?: boolean; onOpening: (id: string) => void; onLesson: (id: string) => void; onImported: (reviews: Review[], evidence?: GameEvidence) => void; ready: boolean; onReview: (review: Review, evidence?: GameEvidence) => void; onTrain: (id?: string) => void; notify: (text: string) => void }) {
  const selectedScenario = trainingScenarios.find(s => s.id === initialScenario) ?? trainingScenarios[0];
  const [analysisMode, setAnalysisMode] = useState(false);
  const [analysisPgn,setAnalysisPgn]=useState('');
  const [showReport, setShowReport] = useState(false);
  const [toolsOpen,setToolsOpen]=useState(false);
  const directGame = location.hash==='#play/game'||showScenarios||!!initialScenario;
  const [mobilePane,setMobilePane]=useState<'board'|'panel'>(directGame?'board':'panel');
  const [panelTab,setPanelTab]=useState<'game'|'moves'|'review'>('game');
  const [saved] = useState(loadGame);
  const hasSavedMatch=!!saved.started||!!saved.scenario||!!(saved.pgn&&(ChessFromPgn(saved.pgn).history().length||ChessFromPgn(saved.pgn).fen()!==new Chess().fen()));
  const matchStarted=useRef(hasSavedMatch||directGame);
  const [menu,setMenu]=useState<PlayMenuPage|'game'>(directGame?'game':'home');
  function openGame(){matchStarted.current=true;setMenu('game');setMobilePane('board');location.hash='play/game';}
  function openModes(){setMenu('home');setMobilePane('panel');location.hash='play';}
  useEffect(()=>{const changed=()=>{if(!location.hash||location.hash==='#play') {setMenu('home');setMobilePane('panel');}else if(location.hash==='#play/game'){matchStarted.current=true;setMenu('game');setMobilePane('board');}};window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[]);
  const [mode,setMode]=useState<PlayMode>(saved.mode??'coach');
  const [comments,setComments]=useState<CoachComment[]>(()=>loadComments(saved.comments,ChessFromPgn(saved.pgn).history().length));
  const commentsRef=useRef(comments);
  const [commentFrequency,setCommentFrequency]=useState<CommentaryFrequency>(()=>{try{const value=localStorage.getItem('naqlah:coach-comments:v1');return value==='brief'||value==='off'?value:'chatty';}catch{return 'chatty';}});
  const commentFrequencyRef=useRef(commentFrequency);
  function changeCommentFrequency(value:CommentaryFrequency){commentFrequencyRef.current=value;setCommentFrequency(value);try{localStorage.setItem('naqlah:coach-comments:v1',value);}catch{notify('تعذّر حفظ إعداد التعليقات.');}}
  function updateComments(value:CoachComment[]){commentsRef.current=value;setComments(value);}
  function comment(event:string,ply:number,spec:Parameters<typeof addComment>[3]){const previous=commentsRef.current;if(event.startsWith('opponent-')&&previous.some(c=>c.key.startsWith(`${gameId.current}:${event}:`)))return;const next=addComment(previous,`${gameId.current}:${event}`,ply,spec,commentFrequencyRef.current);if(next!==previous){updateComments(next);if(['threat','continuation','strategy'].includes(spec.kind))setAssisted(true);}}
  function resetComments(){updateComments([]);}

  const [botId,setBotId]=useState<string|null>(botById(saved.botId??undefined)?.id??null);
  const [botRank,setBotRank]=useState(saved.botRank??12);
  const [assisted,setAssisted]=useState(!!saved.assisted);
  const [assistance,setAssistance]=useState<'auto'|'request'>(saved.assistance??'request');
  const [variant,setVariant]=useState<Variant>(['hill','three-check'].includes(saved.variant??'')?saved.variant!:'standard');
  const [cupId,setCupId]=useState(saved.cupId);
  const startedAt=useRef(saved.startedAt??Date.now());
  const [historyOpen,setHistoryOpen]=useState(false);
  const [autoFlip,setAutoFlip]=useState(false);
  const [helpLevel,setHelpLevel]=useState(0);
  const [helpText,setHelpText]=useState('');
  const [pendingCoach,setPendingCoach]=useState<Review|null>(null);
  const pendingRef=useRef(false);
  const lastCoachPly=useRef(-4);
  const lastArchive=useRef('');
  const gameId = useRef(typeof saved.id === 'string' && saved.id.length <= 150 ? saved.id : crypto.randomUUID());
  const game = useRef<Chess>((() => { const chess = new Chess(); if (saved.pgn) chess.loadPgn(saved.pgn); return chess; })());
  const [fen, setFen] = useState(game.current.fen());
  const [color, setColor] = useState<Color>(saved.color);
  const [level, setLevel] = useState(saved.level);
  const [orientation, setOrientation] = useState<Color>(saved.color);
  const [reviews, setReviews] = useState<Review[]>(saved.reviews);
  const [freshBrilliant,setFreshBrilliant]=useState<Review|null>(null);
  const [busy, setBusy] = useState('');
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState<string>();
  const [explored, setExplored] = useState<string | null>(null);
  const [boardDiagram,setBoardDiagram]=useState<BoardDiagram|null>(null);
  useEffect(()=>setBoardDiagram(null),[fen]);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [newGame, setNewGame] = useState(showScenarios || !!initialScenario);
  const [scenario, setScenario] = useState(saved.scenario ?? '');
  const [newScenario, setNewScenario] = useState((showScenarios || initialScenario) ? selectedScenario.id : saved.scenario ?? '');
  const [newClock, setNewClock] = useState(saved.clock?.limitMs ?? 0);
  const [newColor, setNewColor] = useState<Color>((showScenarios || initialScenario) ? selectedScenario.color : color);
  const [newLevel, setNewLevel] = useState(level);
  const [coachExploring, setCoachExploring] = useState(false);
  const [boardExploring,setBoardExploring]=useState(false);
  const exploreBoard=useCallback((open:boolean)=>{setBoardExploring(open);if(open)setAssisted(true);},[]);
  const [resign, setResign] = useState(false);
  const [resigned, setResigned] = useState(!!saved.resigned);
  const [gameVersion, setGameVersion] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const history = game.current.history({ verbose: true });
  const historyEnd = useRef<HTMLDivElement>(null);
  const storageWarning = useRef(false);
  const clockControl = useDecisionClock(saved.clock ?? {limitMs:0,remainingMs:0}, ready && !busy && !resigned && !game.current.isGameOver() && game.current.turn()===color && explored===null && viewPly===null && !newGame && !resign && !analysisMode && !showReport && !externalPaused && !coachExploring && !boardExploring && menu==='game' && !pendingCoach && panelTab!=='review');
  const timedOut = clockControl.clock.limitMs > 0 && clockControl.clock.remainingMs === 0;
  const variantWon=variantWinner(game.current,variant);
  const isEnded = game.current.isGameOver() || resigned || timedOut || !!variantWon;
  useEffect(()=>{if(isEnded&&menu==='game')setMobilePane('panel');},[isEnded,menu]);
  const reviewMode=isEnded||panelTab==='review';
  const showMoveGrades=reviewMode||mode==='coach';
  const goal = scenarioStatus(scenario, game.current, reviews, resigned);
  const saveLatest = useRef<(force?: boolean)=>void>(()=>{});
  const revision = useRef(Number.isSafeInteger(saved.revision) && saved.revision! >= 0 ? saved.revision! : 0);
  const lastSaved = useRef({ payload: '', raw: '' });
  const nativeCheckpoint = useRef({ signature: '', at: -Infinity });
  const currentReview = viewPly !== null ? reviews.find(r => r.ply === viewPly) ?? null : reviews.at(-1) ?? null;

  saveLatest.current = (force = false) => {
    game.current.setHeader('Result', resigned || game.current.isCheckmate() ? (resigned ? color === 'w' : game.current.turn() === 'w') ? '0-1' : '1-0' : game.current.isDraw() ? '1/2-1/2' : '*');
    game.current.setHeader('Termination', timedOut ? 'training time expired' : isEnded ? 'normal' : 'unterminated');
    try {
      const data = {comments:commentsRef.current,started:matchStarted.current,mode,botId,botRank,assisted,assistance,variant,cupId,startedAt:startedAt.current,id:gameId.current,pgn:game.current.pgn(),color,level,reviews,resigned,scenario,clock:clockControl.snapshot()};
      const result=matchResult(game.current,variant,resigned,mode==='friend'?game.current.turn():color,timedOut);
      if(result!=='*')game.current.setHeader('Result',result);
      data.pgn=game.current.pgn();
      const archiveKey=JSON.stringify([gameId.current,data.pgn,assisted,mode,botId,variant]);
      if(game.current.history().length&&archiveKey!==lastArchive.current){lastArchive.current=archiveKey;onMatch({id:gameId.current,at:startedAt.current,updatedAt:Date.now(),pgn:data.pgn,color,mode,botId,botRank:botId?botRank:0,result,assisted,variant,...(cupId?{cupId}:{})});}
      const payload = JSON.stringify(data);
      let raw = lastSaved.current.raw;
      if (payload !== lastSaved.current.payload) {
        raw = JSON.stringify({...data,revision:++revision.current});
        localStorage.setItem(GAME_KEY, raw); lastSaved.current = {payload,raw};
      }
      const signature = [fen,color,level,reviews.length,resigned,scenario,clockControl.clock.limitMs,clockControl.paused,timedOut,commentsRef.current.at(-1)?.key].join(':');
      if (force || signature !== nativeCheckpoint.current.signature || performance.now() - nativeCheckpoint.current.at >= 5000) {
        checkpointGame(raw); nativeCheckpoint.current = { signature, at: performance.now() };
      }
    }
    catch { if (!storageWarning.current) { notify('تعذّر حفظ المباراة في المتصفح. تقدر تكمل اللعب، لكن الحفظ مش متاح.'); storageWarning.current = true; } }
  };
  useEffect(() => () => { controller.current?.abort(); saveLatest.current(true); }, []);
  useEffect(() => { saveLatest.current(); }, [fen,color,level,reviews,resigned,scenario,clockControl.clock,clockControl.paused,timedOut,mode,botId,botRank,assisted,variant,gameVersion,comments]);
  useEffect(() => { const list = historyEnd.current?.parentElement; if (list) list.scrollTop = list.scrollHeight; }, [history.length]);
  useEffect(() => { if (menu==='game' && !analysisMode && mode!=='friend' && ready && game.current.turn() !== color && !isEnded && !busyRef.current && !pendingRef.current) void botMove(); }, [ready, color, fen, isEnded, gameVersion, analysisMode, menu]);

  useEffect(()=>{
    if(mode!=='coach'||variant!=='standard'||menu!=='game'||!matchStarted.current)return;
    if(!commentsRef.current.length)comment('welcome',0,{kind:'welcome'});
    const spec=opponentComment(game.current,color,commentsRef.current);
    if(spec)comment(`opponent-${game.current.history().length}`,game.current.history().length,spec);
  },[mode,gameVersion,menu,commentFrequency]);
  useEffect(()=>{
    if(mode!=='coach'||variant!=='standard'||!isEnded||busy)return;
    const kind=terminalComment(game.current,color,resigned,timedOut);
    if(kind)comment('end',game.current.history().length,{kind});
  },[isEnded,busy,mode,variant,color,resigned,timedOut,gameVersion,commentFrequency]);

  useEffect(()=>{if(matchMedia('(max-width:760px)').matches)window.scrollTo({top:0,behavior:'instant'});},[mobilePane,menu]);

  async function botMove(existingSignal?: AbortSignal) {
    const own = !existingSignal;
    if (own) { controller.current?.abort(); controller.current = new AbortController(); }
    const signal = existingSignal ?? controller.current!.signal;
    if (game.current.isGameOver() || isEnded || !!variantWinner(game.current,variant) || mode==='friend' || game.current.turn() === color || signal.aborted || pendingRef.current) return;
    busyRef.current = true; setBusy('Stockfish بيفكّر في رده…');
    try {
      const selected=botById(botId??undefined);
      const result = selected ? await chooseBotMove(engine,game.current,selected,botRank,signal) : await engine.search(game.current.fen(), { ...(level===20?strongestPlayBudget:{nodes:120000,movetime:3000}), skill: level, signal, history: engineHistory(game.current) });
      if (signal.aborted) return;
      playUci(game.current, variantChoice(game.current,variant,result.move)); setFen(game.current.fen());
      if(mode==='coach'&&variant==='standard'){const spec=opponentComment(game.current,color,commentsRef.current);if(spec)comment(`opponent-${game.current.history().length}`,game.current.history().length,spec);}
      setError('');
    } catch (e) { if (!signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر إكمال نقلة المحرك.'); }
    finally { if (!signal.aborted) { busyRef.current = false; setBusy(''); } }
  }
  async function movePlayer(move: string) {
    if (busyRef.current || (mode!=='friend'&&!ready) || (mode!=='friend'&&game.current.turn() !== color) || pendingRef.current || isEnded || explored || viewPly !== null || (clockControl.snapshot().limitMs > 0 && clockControl.snapshot().remainingMs <= 0)) return;
    const before = game.current.fen();
    const previousMove=game.current.history({verbose:true}).at(-1);
    try { playUci(game.current, move); } catch { return; }
    matchStarted.current=true;setMenu('game');setPanelTab('game');setMobilePane('board');setHelpLevel(0);setHelpText('');setFreshBrilliant(null);
    if(mode==='friend'){setFen(game.current.fen());if(autoFlip)setOrientation(game.current.turn());return;}

    busyRef.current = true; setBusy('بنحلّل نقلتك ونراجع البدائل…'); setHint(undefined); setError('');
    controller.current?.abort(); controller.current = new AbortController(); const signal = controller.current.signal;
    const ply = game.current.history().length;
    setFen(game.current.fen());
    try {
      if(variant!=='standard'){await botMove(signal);return;}
      const review = await reviewMove(engine, before, move, ply, signal, engineHistory(game.current, ply - 1));
      if (signal.aborted) return;
      review.assisted=assisted;
      if(mode==='coach')for(const spec of playerComments(review,previousMove,commentsRef.current))comment(`player-${ply}`,ply,spec);
      review.gameId = gameId.current; if (scenario || variant!=='standard') review.source = 'training';
      setReviews(previous => [...previous, review]);
      if(mode==='coach'&&brilliantEvidence(review))setFreshBrilliant(review);
      onReview(review, openingEvidence(game.current, gameId.current, color, 'play'));
      if(mode==='coach'&&assistance==='auto'&&review.stable&&review.loss>=60&&ply-lastCoachPly.current>=4&&!game.current.isGameOver()){
        pendingRef.current=true;lastCoachPly.current=ply;setPendingCoach(review);setMobilePane('panel');
      }else await botMove(signal);
    } catch (e) { if (!signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر تحليل النقلة.'); }
    finally { if (!signal.aborted) { busyRef.current = false; setBusy(''); } }
  }
  async function getHint() {
    if (busyRef.current || !ready || isEnded || game.current.turn() !== color) return;
    setAssisted(true);busyRef.current = true; setBusy('بندور على تلميح…');
    controller.current?.abort(); controller.current = new AbortController(); const signal = controller.current.signal;
    try { const result = await engine.search(fen, { nodes: 240000, signal, history: engineHistory(game.current) }); if (!signal.aborted) { setHint(variantChoice(game.current,variant,result.move)); notify('فكّر في القطعة المظللة. اختار مربع الوصول بنفسك.'); } }
    catch (e) { if (!signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر عرض التلميح.'); }
    finally { if (!signal.aborted) { busyRef.current = false; setBusy(''); } }
  }
  function startGame() {
    location.hash='play/game';
    resetComments();
    controller.current?.abort(); controller.current = null;
    const start=trainingScenarios.find(s=>s.id===newScenario);
    matchStarted.current=true;gameId.current = crypto.randomUUID();startedAt.current=Date.now();setMenu('game');setPanelTab('game');setMobilePane('board');setMode('coach');setBotId(null);setVariant('standard');setAssisted(false);pendingRef.current=false;setPendingCoach(null);
    clockControl.reset(newClock); setScenario(start?.id??'');
    game.current = start ? new Chess(start.fen) : new Chess(); setColor(start?.color??newColor); setLevel(start ? 14 : newLevel); setOrientation(start?.color??newColor); setReviews([]);setFreshBrilliant(null); setHint(undefined); setError(''); setExplored(null); setViewPly(null); setResigned(false); setBusy(''); busyRef.current = false; setNewGame(false); setFen(game.current.fen());
    // Also trigger the opening when restarting with the same color and initial FEN.
    setGameVersion(previous => previous + 1);
  }
  function undoTurn() {
    if (busyRef.current || history.length === 0) return;

    controller.current?.abort();
    setAssisted(true);
    const last = game.current.undo();
    if (mode!=='friend' && last?.color !== color && game.current.history().length) game.current.undo();
    const length = game.current.history().length;
    pendingRef.current=false;setPendingCoach(null);lastCoachPly.current=Math.min(lastCoachPly.current,length-1);
    updateComments(commentsRef.current.filter(c=>c.ply<=length&&!c.key.includes(':end:')));
    if(mode==='coach')comment(`undo-${length}-${crypto.randomUUID()}`,length,{kind:'undo'});
    setPanelTab('game');setFreshBrilliant(null);setReviews(previous => previous.filter(r => r.ply <= length)); setFen(game.current.fen()); setHint(undefined); setViewPly(null); setExplored(null);
    notify('رجعنا للموقف السابق. سجل التدريب السابق محفوظ.');
  }
  function retryCoachMove(){
    if(!pendingRef.current||busyRef.current)return;
    undoTurn();setBoardDiagram(null);setHelpLevel(0);setHelpText('');setError('');setMobilePane('board');
  }
  function continueAfterCoach(){
    if(!pendingRef.current||busyRef.current)return;
    pendingRef.current=false;setPendingCoach(null);setPanelTab('game');setExplored(null);setViewPly(null);setBoardDiagram(null);setMobilePane('board');void botMove();
  }
  function launch(setup:MatchSetup){
    location.hash='play/game';
    resetComments();
    controller.current?.abort();controller.current=null;busyRef.current=false;pendingRef.current=false;
    matchStarted.current=true;gameId.current=crypto.randomUUID();startedAt.current=Date.now();game.current=new Chess();lastArchive.current='';
    const selected=botById(setup.botId??undefined);setMode(setup.mode);setBotId(selected?.id??null);setBotRank(selected?.adaptive?recommendedRank(progress.matches):selected?.rank??12);setVariant(setup.variant);setCupId(setup.cupId);setAssistance(setup.assistance);setAssisted(false);setHelpLevel(0);setHelpText('');setPendingCoach(null);lastCoachPly.current=-4;
    setColor(setup.color);setOrientation(setup.color);setLevel(6);setReviews([]);setFreshBrilliant(null);setResigned(false);setScenario('');setHint(undefined);setExplored(null);setViewPly(null);setError('');setBusy('');setShowReport(false);clockControl.reset(setup.time);setMenu('game');setPanelTab('game');setMobilePane('board');setFen(game.current.fen());setGameVersion(v=>v+1);
  }
  async function askCoach(){
    if(busyRef.current||isEnded||mode==='friend'||game.current.turn()!==color)return;
    const next=Math.min(4,helpLevel+1);setAssisted(true);setHelpLevel(next);
    if(next===1){setHelpText(positionAdvice(game.current).text);return;}
    controller.current?.abort();const ctrl=new AbortController();controller.current=ctrl;busyRef.current=true;setBusy('بنجهّز تلميح المدرب…');
    try{const best=await engine.search(game.current.fen(),{nodes:600000,movetime:8000,signal:ctrl.signal,history:engineHistory(game.current)});if(ctrl.signal.aborted)return;const help=coachHint(game.current.fen(),best,Math.min(3,next));setHelpText(next===4?`نقلة المحرك: ${new Chess(game.current.fen()).move({from:best.move.slice(0,2),to:best.move.slice(2,4),promotion:best.move[4]}).san}. جرّبها واحسب الرد.`:help.text);if(next>=3)setHint(best.move);}catch(e){if(!ctrl.signal.aborted)setError((e as Error).message);}finally{if(!ctrl.signal.aborted){busyRef.current=false;setBusy('');}}
  }
  function exportPgn() {
    saveText(game.current.pgn(), 'naqlah-game.pgn', 'application/x-chess-pgn');
  }
  function resumeMatch(){setPanelTab('game');setExplored(null);setViewPly(null);setBoardDiagram(null);setHint(undefined);setMobilePane('board');}
  function openReview(ply=viewPly??reviews.at(-1)?.ply??history.length,pane:'board'|'panel'='panel'){
    if(busyRef.current)return;
    setPanelTab('review');setBoardDiagram(null);setExplored(null);setViewPly(ply);setHint(undefined);setMobilePane(pane);
  }
  function showPly(ply:number){openReview(ply,'board');}
  const shownFen = explored ?? (viewPly !== null ? viewPly === 0 ? history[0]?.before ?? fen : history[viewPly - 1]?.after ?? fen : fen);
  const threat=mode==='coach'&&commentFrequency!=='off'&&explored===null&&viewPly===null?comments.slice().reverse().find(c=>c.kind==='threat'&&c.ply===history.length&&c.square):undefined;
  const liveDiagram=threat?.square?threatDiagram(fen,threat.square):null;
  const lastMove = viewPly !== null ? viewPly > 0 ? uci(history[viewPly - 1]) : undefined : history.length ? uci(history.at(-1)!) : undefined;
  let status = timedOut ? 'انتهى وقت تفكيرك في التدريب. راجع المباراة أو ابدأ محاولة جديدة.' : resigned ? 'أنهيت المباراة. تقدر تراجع نقلاتك أو تبدأ مباراة جديدة.' : game.current.isCheckmate() ? (game.current.turn() === color ? 'كش مات. راجع المواقف واتعلّم منها.' : 'كش مات. أحسنت اللعب.') : game.current.isStalemate() ? 'تعادل بالخنق. مفيش نقلة قانونية.' : game.current.isThreefoldRepetition() ? 'تعادل بتكرار الموقف ثلاث مرات.' : game.current.isDraw() ? 'انتهت المباراة بالتعادل.' : pendingCoach ? 'المباراة متوقفة للمراجعة. اختار ترجع وتجرب تاني أو تكمّل نقلتك.' : game.current.isCheck() ? 'كش. احمِ الملك أولًا.' : game.current.turn() === color ? 'دورك. فكّر قبل ما تحرّك.' : 'دور Stockfish.';

  if(variantWon&&variant!=='standard')status=`${variantWon==='w'?'الأبيض':'الأسود'} كسب في وضع ${variantNames[variant]}.`;
  if(mode==='friend'&&!isEnded)status=`دور ${game.current.turn()==='w'?'الأبيض':'الأسود'}.`;
  const opening = recognizeOpening(history.map(m => m.san),color);
  const moveHistory = <section className="move-history"><header><h2 className="title-4">سجل النقلات</h2><span className="caption-2 muted">{history.length} نصف نقلة</span></header><div className="history-list" dir="ltr">{history.length === 0 ? <p className="empty-history body-6" dir="rtl">لسه أول الطريق. نقلتك الأولى هتظهر هنا.</p> : Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => <div className="history-row" key={i}><span className="caption-2 muted">{i + 1}.</span>{history.slice(i * 2, i * 2 + 2).map((m, j) => { const ply = i * 2 + j + 1; const review = reviews.find(r => r.ply === ply); return <button type="button" key={ply} className={`history-move ${viewPly === ply ? 'active' : ''}`} onClick={() => showPly(ply)} disabled={!!busy}><span>{m.san}</span>{showMoveGrades&&review&&<MoveGrade review={review} compact/>}</button>; })}</div>)}<div ref={historyEnd} /></div></section>;
  const reportPanel = <GameReport onCoach={onCoach} reviews={reviews} sans={history.map(m => m.san)} pgn={game.current.pgn()} color={color} onPosition={r => { setExplored(r.fen); setViewPly(r.ply);setPanelTab('review');setShowReport(false);setMobilePane('board');window.scrollTo({top:0,behavior:'instant'}); }} onPractice={id => onTrain(id)} onOpening={onOpening} onLesson={onLesson} />;
  if (analysisMode) return <PgnReview initialPgn={analysisPgn} onCoach={onCoach} ready={ready} onBack={() => setAnalysisMode(false)} onSave={onImported} onPractice={id => onTrain(id)} onOpening={onOpening} onLesson={onLesson} />;
  return <div data-mobile-pane={mobilePane} className={`play-workspace ${menu!=='game'?'choosing-mode':''}`}>
    <div className="play-tools"><button type="button" className="text-button mobile-tools-button" onClick={()=>setToolsOpen(true)}>الأدوات</button><a className="text-button play-download" href="/downloads/naqlah-0.12.1.apk" aria-label="حمّل تطبيق أندرويد">حمّل أندرويد</a><button type="button" className="text-button" onClick={openModes}>أوضاع اللعب</button><button type="button" className="text-button" onClick={()=>setHistoryOpen(true)}>سجل المباريات</button><button type="button" className="button secondary" onClick={()=>{setNewScenario(trainingScenarios[0].id);setNewColor(trainingScenarios[0].color);setNewClock(clockControl.clock.limitMs);setNewGame(true);}}>مباريات بهدف</button><button type="button" className="button secondary" disabled={!!busy} onClick={() => {  setAnalysisMode(true); }}>حلّل مباراة PGN</button><button type="button" className="text-button report-toggle" disabled={!!busy || !reviews.length} onClick={() => setShowReport(value => !value)}>{showReport ? 'أخفي التقرير' : 'تقرير المباراة'}</button>{opening && <button type="button" className="text-button accent-text opening-link" onClick={() => onOpening(opening.id)}>خط قريب: {opening.name}</button>}</div>
    <nav className="mobile-pane-nav" aria-label="لوحة المباراة"><button type="button" aria-pressed={mobilePane==='board'} onClick={()=>setMobilePane('board')}>الرقعة</button>{menu==='game'?<><button type="button" aria-pressed={mobilePane==='panel'&&panelTab==='game'} aria-label="تعليقات مدربي" onClick={()=>{resumeMatch();setMobilePane('panel');}}>مدربي</button><button type="button" aria-pressed={mobilePane==='panel'&&panelTab==='moves'} onClick={()=>{setPanelTab('moves');setMobilePane('panel');}}>النقلات</button><button type="button" aria-pressed={mobilePane==='panel'&&panelTab==='review'} aria-label="تحليل نقلتي" onClick={()=>openReview()} disabled={!!busy}>التحليل</button></>:<button type="button" aria-pressed={mobilePane==='panel'} onClick={()=>setMobilePane('panel')}>اختيار الوضع</button>}</nav>
    {goal&&<section className={`course-card scenario-goal ${goal.state}`} role="status"><h2 className="title-2">{trainingScenarios.find(s=>s.id===scenario)!.title}</h2><p className="body-3">{goal.message}</p><span className="caption-2 muted">{goal.moves} قرارات للاعب{scenario==='exposed-king'?' · الهدف ٦':''} · التقييم محدود بالبحث. التلميح والتراجع مسموحين للتعلم.</span></section>}
    {clockControl.clock.limitMs>0&&<section className="decision-clock" aria-label="ساعة تفكيرك"><div><span className="body-6">وقت تفكيرك</span><strong className={timedOut?'danger-text':''} role="timer" aria-live="off" dir="ltr">{clockLabel(clockControl.clock.remainingMs)}</strong></div><p className="body-6 muted">{timedOut?'انتهى وقت التدريب':clockControl.paused?'الساعة متوقفة':'الساعة شغالة'} · التحليل ورد المحرك والمراجعة والخروج من الصفحة مش بيتخصموا. التراجع مش بيرجّع وقت.</p></section>}
    <div className="workspace-grid">
      <section className="game-column" aria-label="اللعب والتدريب">
        <div className="game-match-header"><div className="game-topline"><div className="section-label"><span className="live-dot" /><span className="title-4">{variant!=='standard'?variantNames[variant]:mode==='friend'?'صديق على نفس الجهاز':mode==='coach'?'Coach Mode':mode==='cup'?'كأس نقلة':'مباراة ضد بوت'}</span><span className="caption-2 muted">{clockControl.clock.limitMs ? 'بوقت تفكير' : 'بدون ساعة'}</span></div><button type="button" className="text-button" onClick={() => { setNewColor(color); setNewLevel(level); setNewScenario(scenario); setNewClock(clockControl.clock.limitMs); setNewGame(true); }}><Plus size={18} />مباراة جديدة</button></div>
        <div className="player-row"><div className="player-avatar bot">{botById(botId??undefined)?<img src={botById(botId??undefined)!.avatar} alt=""/>:mode==='friend'?<User size={26}/>:<Robot size={26} weight="duotone" />}</div><div className="player-details"><span className="title-3">{botById(botId??undefined)?.name??(mode==='friend'?'الأسود':'Stockfish 19')}</span><span className="caption-2 muted">{botId?<bdi dir="ltr" title="تصنيف Elo تقديري">{botEloLabel(botRank)}</bdi>:mode==='friend'?'لاعب محلي':level === 0 ? 'مبتدئ' : level === 6 ? 'متوازن' : level===20?'قوة كاملة':'تحدّي'} · {color === 'w' ? 'الأسود' : 'الأبيض'}</span></div><button className="difficulty-control" type="button" onClick={() => { setNewColor(color); setNewLevel(level); setNewScenario(scenario); setNewClock(clockControl.clock.limitMs); setNewGame(true); }}>مستوى اللعب<CaretDown size={14} /></button></div></div>
        <Board materialPgn={game.current.pgn()} diagram={boardDiagram??liveDiagram} allowExplore={menu==='game'&&!busy&&!pendingCoach&&(mode!=='friend'||isEnded)&&(isEnded||explored!==null||viewPly!==null||game.current.turn()===color)} exploreReady={ready} onExploringChange={exploreBoard} premoveColor={mode==='friend'?undefined:color} premoveScope={gameId.current} premoveWaiting={menu==='game'&&panelTab!=='review'&&!isEnded&&!pendingCoach&&explored===null&&viewPly===null&&game.current.turn()!==color} reserve={menu==='game'?164:56} fen={shownFen} orientation={orientation} onMove={movePlayer} disabled={panelTab==='review' || (mode!=='friend'&&!ready) || !!busy || (mode!=='friend'&&game.current.turn() !== color) || isEnded || !!pendingCoach || explored !== null || viewPly !== null} lastMove={lastMove} hint={hint}
          gradeReview={showMoveGrades&&explored===null?currentReview:null} brilliantReview={explored===null?(reviewMode?currentReview:mode==='coach'?freshBrilliant:null):null} celebrateBrilliant={showMoveGrades}
          onFlip={() => setOrientation(o => o === 'w' ? 'b' : 'w')} onPrevious={() => showPly(Math.max(0, (viewPly ?? history.length) - 1))} onNext={() => showPly(Math.min(history.length, (viewPly ?? history.length) + 1))} canPrevious={!busy && (viewPly ?? history.length) > 0} canNext={!busy && viewPly !== null && viewPly < history.length}>
          {panelTab==='review'||explored || viewPly !== null ? <button type="button" className="text-button accent-text" onClick={resumeMatch}>ارجع للمباراة <X size={14} /></button> : 'اختار القطعة وبعدين مربع الوصول'}
        </Board>

        <span className="sr-only" role="status">{showMoveGrades&&currentReview&&brilliantEvidence(currentReview)?`نقلة عبقرية. ${currentReview.san}. تضحية قوية حسب التحليل الحالي.`:''}</span>
        <div className="player-row human"><div className="player-avatar"><User size={24} weight="duotone" /></div><div className="player-details"><span className="title-3">{mode==='friend'?'الأبيض':'أنت'}</span><span className="caption-2 muted">{color === 'w' ? 'بتلعب بالأبيض' : 'بتلعب بالأسود'}</span></div><span className="turn-label">{busy ? 'بنراجع الموقف' : isEnded ? 'انتهت المباراة' : pendingCoach ? 'وقفة مع المدرب' : game.current.turn() === color ? 'دورك دلوقتي' : 'دور الخصم'}</span></div>
        <div className="game-status" aria-live="polite"><span className={`status-dot ${busy ? 'working' : ''}`} /><span className="body-6">{!ready ? 'بنحمّل محرك الشطرنج…' : busy || status}</span></div>
        {error && <div className="error-message" role="alert"><span>{error}</span>{game.current.turn() !== color && <button type="button" className="text-button" onClick={() => void botMove()}>كمل المباراة</button>}</div>}
        <div className="game-actions">{mode==='friend'?<label className="auto-flip"><input type="checkbox" checked={autoFlip} onChange={e=>setAutoFlip(e.target.checked)}/>اقلب الرقعة بين الأدوار</label>:<button type="button" className="button secondary" disabled={!!busy || !ready || isEnded || game.current.turn() !== color || explored !== null || viewPly !== null} onClick={() => void getHint()}><Lightbulb size={18} />تلميح صغير</button>}<button type="button" className="icon-button" aria-label="تراجع عن آخر دور" title="تراجع عن آخر دور" onClick={undoTurn} disabled={!!busy || !history.length}><ArrowCounterClockwise size={20} /></button><button type="button" className="icon-button" aria-label="نزّل المباراة PGN" title="نزّل المباراة PGN" onClick={exportPgn} disabled={!history.length}><ArrowLineDown size={20} /></button><button type="button" className="icon-button" aria-label="إنهاء المباراة" title="إنهاء المباراة" onClick={() => setResign(true)} disabled={!!busy || isEnded || !history.length}><Flag size={20} /></button></div>

      </section>
      {menu!=='game'?<PlayMenu progress={progress} ready={ready} page={menu} hasMatch={matchStarted.current} onResume={openGame} onPage={page=>{setMenu(page);setMobilePane('panel');}} onStart={launch} onFavorite={onFavorite} onCup={onCup} onHistory={()=>setHistoryOpen(true)} onScenarios={()=>{setNewScenario(trainingScenarios[0].id);setNewGame(true);}} onImport={()=>setAnalysisMode(true)} onOnline={()=>window.dispatchEvent(new Event('naqlah:online'))}/>:<div className="match-side-panel"><div className="match-panel-tabs"><button type="button" aria-pressed={panelTab==='game'} onClick={resumeMatch}>المباراة</button><button type="button" aria-pressed={panelTab==='moves'} onClick={()=>setPanelTab('moves')}>النقلات</button><button type="button" aria-pressed={panelTab==='review'} onClick={()=>openReview()} disabled={!!busy}>المراجعة</button></div>{pendingCoach&&<section className="coach-intervention" role="status"><h2 className="title-2">خلّينا نراجع القرار ده</h2><p className="body-6">تحب نراجع الموقف؟ تقدر ترجع قبل نقلتك وتجرب فكرة تانية، أو تكمّل المباراة.</p><div className="coach-intervention-actions"><button type="button" className="button primary" onClick={retryCoachMove} disabled={!!busy}>ارجع وجرّب نقلة تانية</button><button type="button" className="button secondary" onClick={continueAfterCoach} disabled={!!busy}>كمّل المباراة</button></div></section>}{isEnded&&reportPanel}{panelTab==='game'&&mode==='coach'&&<CoachConversation compact showMoveGrades={showMoveGrades} comments={comments} frequency={commentFrequency} onFrequency={changeCommentFrequency} busy={!!busy} canAsk={!isEnded&&game.current.turn()===color&&!pendingCoach} helpLevel={helpLevel} helpText={helpText} onAsk={()=>void askCoach()} automatic={assistance==='auto'}/>}{panelTab!=='moves'&&(variant!=='standard'?<section className="live-coach"><h2 className="title-2">{variantNames[variant]}</h2><p className="body-6 muted">{variantDescriptions[variant]}</p>{variant==='three-check'&&<p className="body-3">كشّات الأبيض: {checkCounts(game.current).w} / ٣ · الأسود: {checkCounts(game.current).b} / ٣</p>}<p className="caption-2 muted">النتيجة بقواعد الوضع. تحليل وتقييم الشطرنج العادي مش بيتحسب هنا.</p></section>:mode==='friend'&&!isEnded?<p className="inline-note body-3">التحليل متاح بعد نهاية المباراة. العبوا للطرفين من نفس الرقعة.</p>:<><Coach positionFen={fen} onExplain={()=>setAssisted(true)} onIllustrate={value=>{if(!busy){setAssisted(true);setExplored(value.fen);setBoardDiagram(value);setMobilePane('board');}}} compact onPauseChange={setCoachExploring} review={showMoveGrades?currentReview:null} busy={busy.startsWith('بنحلّل') ? busy : ''} onExplore={value => { if (!busy) { setBoardDiagram(null); setExplored(value);setMobilePane('board'); } }} onTrain={() => onTrain(currentReview?.stable && currentReview.loss >= 60 ? `game-${currentReview.id}` : undefined)} />{!reviewMode&&currentReview&&<button type="button" className="button secondary full" disabled={!!busy} onClick={()=>openReview()}>افتح مراجعة النقلات</button>}</>)}{moveHistory}</div>}
    </div>
    {mode==='friend'&&isEnded&&<button type="button" className="button primary" onClick={()=>{setAnalysisPgn(game.current.pgn());setAnalysisMode(true);}}>حلّل المباراة مع المدرب</button>}

    {newGame && <Modal title="مباراة جديدة، فرصة جديدة" onClose={() => setNewGame(false)}><p className="body-3 muted">اختار لونك ومستوى الخصم. هنراجع كل نقلة بتلعبها. بدء مباراة جديدة يستبدل المباراة الحالية.</p><label className="form-label" htmlFor="training-scenario">بداية المباراة</label><select id="training-scenario" value={newScenario} onChange={e=>{setNewScenario(e.target.value);const s=trainingScenarios.find(s=>s.id===e.target.value);if(s)setNewColor(s.color);}}><option value="">مباراة عادية من البداية</option>{trainingScenarios.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select>{newScenario&&<p className="body-3 muted">{trainingScenarios.find(s=>s.id===newScenario)?.goal} · ردود المحرك بمستوى التحدّي.</p>}<label className="form-label" htmlFor="decision-clock">وقت تفكيرك للمباراة</label><select id="decision-clock" value={newClock} onChange={e=>setNewClock(Number(e.target.value))}>{clockOptions.map(ms=><option key={ms} value={ms}>{ms?`${ms/60000} دقائق لتفكيرك`:'بدون ساعة'}</option>)}</select><p className="body-6 muted">ساعة تدريب للاعب فقط، مش ساعة بطولة. الوقت محفوظ، وبيتوقف أثناء التحليل والمراجعة وفي الخلفية.</p><fieldset className="choice-field" disabled={!!newScenario}><legend className="title-3">هتلعب بأنهي لون؟</legend><div className="choice-row">{(['w', 'b'] as Color[]).map(c => <button key={c} type="button" className={`choice ${newColor === c ? 'selected' : ''}`} onClick={() => setNewColor(c)} aria-pressed={newColor === c}><img src={`/pieces/${c}K.svg`} alt="" />{c === 'w' ? 'الأبيض' : 'الأسود'}</button>)}</div></fieldset><label className="form-label title-3" htmlFor="level">مستوى الخصم</label><select id="level" disabled={!!newScenario} value={newScenario?14:newLevel} onChange={e => setNewLevel(Number(e.target.value))}><option value={0}>مبتدئ · مساحة أكبر للتجربة</option><option value={6}>متوازن · تحدّي مناسب للتعلّم</option><option value={14}>تحدّي · خصم أصعب</option><option value={20}>أقصى قوة · Skill 20 وبحث أطول</option></select><p className="caption-2 muted">دي مستويات المحرك، مش تصنيف Elo معتمد.</p><button type="button" className="button primary full" onClick={startGame}>ابدأ المباراة</button></Modal>}
    {resign && <Modal title="تنهي المباراة هنا؟" onClose={() => setResign(false)}><p className="body-3 muted">تقدر تراجع أخطاءك في التمارين. المباراة هتفضل في الرقعة لحد ما تبدأ واحدة جديدة.</p><div className="modal-actions"><button type="button" className="button primary" onClick={() => { setResigned(true); game.current.setHeader('Result', color === 'w' ? '0-1' : '1-0'); setResign(false); }}>أنهي المباراة</button><button type="button" className="button secondary" onClick={() => setResign(false)}>كمّل اللعب</button></div></Modal>}
    {toolsOpen&&<Modal title="أدوات اللعب والتدريب" onClose={()=>setToolsOpen(false)}><div className="more-actions"><button type="button" className="button secondary" onClick={()=>{setToolsOpen(false);setNewScenario(trainingScenarios[0].id);setNewColor(trainingScenarios[0].color);setNewClock(clockControl.clock.limitMs);setNewGame(true);}}>مباريات بهدف</button><button type="button" className="button secondary" disabled={!!busy} onClick={()=>{setToolsOpen(false);setAnalysisMode(true);}}>حلّل مباراة PGN</button><button type="button" className="button secondary" disabled={!reviews.length} onClick={()=>{setToolsOpen(false);setShowReport(true);}}>تقرير المباراة</button>{opening&&<button type="button" className="button secondary" onClick={()=>{setToolsOpen(false);onOpening(opening.id);}}>خط قريب: {opening.name}</button>}<a className="button secondary" href="/downloads/naqlah-0.12.1.apk" aria-label="حمّل تطبيق أندرويد">حمّل أندرويد</a></div></Modal>}
    {showReport&&<Modal title="تقرير المباراة" onClose={()=>setShowReport(false)}>{reportPanel}</Modal>}
    {historyOpen&&<MatchHistory matches={progress.matches} onClose={()=>setHistoryOpen(false)}/>}
  </div>;
}

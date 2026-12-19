import {useLayoutEffect,useRef} from 'react';

/** Size from the board's real document position, not a guessed page-header height. */
export function useBoardFit(reserve:number) {
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const shell=ref.current;if(!shell)return;
    let frame=0;
    const measure=()=>{
      const parent=shell.parentElement;if(!parent)return;
      const viewport=window.visualViewport?.height??innerHeight;
      const mobile=matchMedia('(max-width:760px)').matches;
      const modal=shell.closest('dialog');
      const top=modal?Math.max(120,shell.getBoundingClientRect().top):shell.getBoundingClientRect().top+scrollY;
      const after=Array.from(parent.children).slice(Array.from(parent.children).indexOf(shell)+1);
      const controls=after.filter(el=>el.matches('.game-actions,.game-status,.player-row,.opening-learn-controls,.opening-train-controls,.learning-feedback,.error-message,.online-player'));
      const height=(el:Element)=>{if(!(el instanceof HTMLElement)||!el.offsetHeight)return 0;const css=getComputedStyle(el);return el.offsetHeight+parseFloat(css.marginTop)+parseFloat(css.marginBottom);};
      const toolbar=shell.querySelector('.board-toolbar');
      const additions=Array.from(shell.querySelectorAll('.board-material,.premove-notice,.diagram-caption')).reduce((sum,el)=>sum+height(el),0);
      const measured=additions+(toolbar?height(toolbar):44)+controls.reduce((sum,el)=>sum+height(el),0)+12;
      const compactLandscape=viewport<500&&innerWidth>=600;
      const sideControls=compactLandscape&&parent.matches('.game-column,.online-board');
      const onlineControls=sideControls&&parent.classList.contains('online-board')?(parseFloat(getComputedStyle(parent).getPropertyValue('--online-controls-width'))||0):0;
      const bottomReserve=sideControls?additions+(toolbar?height(toolbar):44)+12:Math.max(measured,mobile&&reserve>100?Math.max(88,reserve-40):reserve);
      const available=viewport-top-bottomReserve-(mobile&&!modal&&!compactLandscape?80:16);
      if(!parent.clientWidth)return; // A companion view or mode chooser may hide its board.
      const workspace=shell.closest<HTMLElement>('.workspace-grid,.practice-layout,.opening-lesson-grid,.lesson-layout,.coach-exercise-grid,.training-workspace,.online-room-layout');
      const paired=!mobile&&workspace?.children.length===2&&workspace.children[0].contains(parent);
      // Use the room available to both columns, so a fitted track can grow again
      // when the viewport gets taller instead of being capped by its old width.
      const trackWidth=paired?Math.max(0,workspace.clientWidth-(workspace.children[1] as HTMLElement).offsetWidth-parseFloat(getComputedStyle(workspace).columnGap)):parent.clientWidth;
      const width=Math.max(0,trackWidth-onlineControls);
      // Secondary boards below long evidence keep a useful size; primary boards
      // are placed at the top of each task by the page layout.
      const minimum=viewport<500?96:mobile&&viewport<740?192:224;
      const edge=Math.floor(Math.min(width,Math.max(Math.min(minimum,width),available)));
      if(shell.style.getPropertyValue('--board-edge')!==`${edge}px`)shell.style.setProperty('--board-edge',`${edge}px`);
      parent.style.setProperty('--fitted-board-edge',`${edge}px`);
      if(workspace){const room=Math.max(240,viewport-workspace.getBoundingClientRect().top-scrollY-16);workspace.style.setProperty('--workspace-room',`${Math.floor(room)}px`);if(paired)workspace.style.setProperty('--workspace-board-edge',`${edge+onlineControls}px`);}
    };
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
    const observer=new ResizeObserver(schedule);
    observer.observe(shell.parentElement!);
    const main=shell.closest('main')??shell.closest('dialog');if(main)observer.observe(main);
    window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);
    measure();
    return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);};
  },[reserve]);
  return ref;
}

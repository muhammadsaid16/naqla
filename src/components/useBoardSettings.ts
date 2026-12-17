import {useEffect,useState} from 'react';
import {BOARD_SETTINGS_KEY,readBoardSettings,type BoardSettings} from '../lib/board-tools';
export function useBoardSettings(){
  const [settings,setSettings]=useState(readBoardSettings),[error,setError]=useState('');
  useEffect(()=>{const sync=()=>setSettings(readBoardSettings());window.addEventListener('naqlah:board-settings',sync);window.addEventListener('storage',sync);return()=>{window.removeEventListener('naqlah:board-settings',sync);window.removeEventListener('storage',sync);};},[]);
  function update(next:BoardSettings){setSettings(next);setError('');try{localStorage.setItem(BOARD_SETTINGS_KEY,JSON.stringify(next));window.dispatchEvent(new Event('naqlah:board-settings'));}catch{setError('تعذّر حفظ الإعدادات. التغييرات متاحة لحد ما تقفل الصفحة.');}}
  return {settings,update,error};
}

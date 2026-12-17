export const puzzleLevels = [
  {id:'first-steps',name:'أول خطوات',min:0,max:800,range:'أقل من ٨٠٠',description:'ابدأ باكتشاف النقلات القوية.'},
  {id:'beginner',name:'مبتدئ',min:800,max:1200,range:'٨٠٠ إلى ١١٩٩',description:'درّب عينك على الفرص والتهديدات.'},
  {id:'intermediate',name:'متوسط',min:1200,max:1600,range:'١٢٠٠ إلى ١٥٩٩',description:'احسب رد الخصم قبل ما تلعب.'},
  {id:'advanced',name:'متقدم',min:1600,max:2000,range:'١٦٠٠ إلى ١٩٩٩',description:'اربط النقلات بفكرة كاملة.'},
  {id:'expert',name:'خبير',min:2000,max:2400,range:'٢٠٠٠ إلى ٢٣٩٩',description:'اختبر دقة حسابك في مواقف أصعب.'},
  {id:'master',name:'أستاذ',min:2400,max:Infinity,range:'٢٤٠٠ فأعلى',description:'خُد وقتك مع أصعب مواقف المكتبة.'},
] as const;
export type PuzzleLevelId=typeof puzzleLevels[number]['id'];
export const isPuzzleLevel=(value:unknown):value is PuzzleLevelId=>puzzleLevels.some(level=>level.id===value);
export const puzzleLevel=(id:PuzzleLevelId)=>puzzleLevels.find(level=>level.id===id)!;
export const levelForRating=(rating:number)=>puzzleLevels.find(level=>rating>=level.min&&rating<level.max)!;

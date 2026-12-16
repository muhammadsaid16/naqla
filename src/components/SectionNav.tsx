export function SectionNav<T extends string>({label,value,items,onChange}:{label:string;value:T;items:readonly {id:T;label:string}[];onChange:(value:T)=>void}) {
  return <nav className="section-nav" aria-label={label}>{items.map(item=><button type="button" key={item.id} aria-pressed={item.id===value} onClick={()=>onChange(item.id)}>{item.label}</button>)}</nav>;
}

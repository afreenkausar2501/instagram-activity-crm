import { createClient } from '@supabase/supabase-js'
import JSZip from 'jszip'
import Papa from 'papaparse'
export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
export const TYPES: Record<string,string> = { like:'Likes', comment:'Comments', video:'Videos watched', save:'Saves', follow:'Follows', unfollow:'Unfollows', profile_visit:'Profile visits', usage:'Minutes spent' }
export type Row = { id?:string; type:string; username?:string; url?:string; description?:string; notes?:string; minutes?:number; occurred_at:string; source:string; dedupe_key:string; created_at?:string }
export const key = (r:Omit<Row,'dedupe_key'>) => [r.type,r.occurred_at,r.url,r.username,r.description,r.minutes].join('|')

export async function loadAll(): Promise<Row[]> {
  const out: Row[] = []
  for (let i=0;;i+=1000) {
    const { data, error } = await db.from('activity_logs').select('*').order('occurred_at',{ascending:false}).order('id').range(i,i+999)
    if (error) throw error
    out.push(...data)
    if (data.length<1000) return out
  }
}
// Instagram exports often mis-encode UTF-8 as Latin-1
const fix = (s:any) => { if (typeof s!=='string') return undefined; try { return decodeURIComponent(escape(s)) } catch { return s } }

function typeOf(name:string): string|undefined {
  const n = name.split('/').pop()!.toLowerCase()
  if (/^liked_(posts|comments)/.test(n)) return n.includes('posts') ? 'like' : undefined
  if (/comments.*\.json$/.test(n)) return 'comment'
  if (n.startsWith('saved_posts')) return 'save'
  if (n.startsWith('videos_watched')) return 'video'
  if (n==='following.json') return 'follow'
  if (n.startsWith('recently_unfollowed')) return 'unfollow'
}
function scan(o:any, f:any={}) {
  if (Array.isArray(o)) o.forEach(x=>scan(x,f))
  else if (o && typeof o==='object') {
    f.ts ??= o.timestamp || o.timestamp_value || o.Time?.timestamp
    f.url ??= o.href || (/^https?:/.test(o.value) ? o.value : undefined)
    f.user ??= o['Media Owner']?.value || o.Author?.value || (/^(username|author)$/i.test(o.label) ? o.value : undefined)
    f.text ??= o.Comment?.value || (o.label==='Comment' ? o.value : undefined)
    f.val ??= o.href ? o.value : undefined
    Object.values(o).forEach(x=>scan(x,f))
  }
  return f
}
export type Parsed = { rows:Row[]; failed:string[] }
function add(p:Parsed, r:Omit<Row,'dedupe_key'|'occurred_at'>, when:any, where:string) {
  const d = new Date(typeof when==='number' ? when*1000 : when)
  if (!TYPES[r.type]) p.failed.push(`${where}: unknown activity type "${r.type}"`)
  else if (!when || isNaN(+d)) p.failed.push(`${where}: missing or invalid date`)
  else if (r.minutes!==undefined && !(r.minutes>=0)) p.failed.push(`${where}: invalid minutes`)
  else { const row = { ...r, occurred_at:d.toISOString() }; p.rows.push({ ...row, dedupe_key:key(row) }) }
}
function parseText(p:Parsed, name:string, text:string) {
  if (name.toLowerCase().endsWith('.csv')) {
    Papa.parse<any>(text,{header:true,skipEmptyLines:true}).data.forEach((c,i)=>
      add(p,{type:c.activity_type,username:c.username,url:c.url,description:c.description,minutes:c.minutes?Number(c.minutes):undefined,source:'imported'},c.occurred_at,`${name} row ${i+2}`))
    return
  }
  const type = typeOf(name)
  if (!type) { p.failed.push(`${name}: not a recognised activity file`); return }
  try {
    const j = JSON.parse(text)
    const list = Array.isArray(j) ? j : Object.values(j).find(Array.isArray) ?? [j]
    ;(list as any[]).forEach((item,i)=>{
      const f = scan(item)
      const user = f.user || item.title || (/follow/.test(type) ? f.val : undefined)
      add(p,{type,username:fix(user),url:f.url,description:fix(f.text),source:'imported'},f.ts,`${name} #${i+1}`)
    })
  } catch { p.failed.push(`${name}: invalid JSON`) }
}
export async function parseFile(file:File): Promise<Parsed> {
  const p: Parsed = { rows:[], failed:[] }
  if (file.size>100e6) return { rows:[], failed:['File is over 100 MB. Export a smaller date range.'] }
  if (file.name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file)
    for (const f of Object.values(zip.files)) if (!f.dir && typeOf(f.name) && f.name.endsWith('.json')) parseText(p,f.name,await f.async('string'))
    if (!p.rows.length && !p.failed.length) p.failed.push('No supported JSON files found. Choose JSON format when exporting.')
  } else parseText(p,file.name,await file.text())
  return p
}
export function csv(rows:Row[]) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([Papa.unparse(rows,{escapeFormulae:true})],{type:'text/csv'}))
  a.download = 'activity.csv'; a.click()
}

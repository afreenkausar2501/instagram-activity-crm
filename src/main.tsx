import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { db, TYPES, Row, key, loadAll, parseFile, Parsed, csv } from './lib'
import './index.css'

const day = (d:Date|string) => new Date(d).toLocaleDateString('en-CA')
const ago = (n:number) => { const d=new Date(); d.setDate(d.getDate()-n); return day(d) }
function preset(p:string): [string,string] {
  const n = new Date()
  if (p==='Today') return [ago(0),ago(0)]
  if (p==='Yesterday') return [ago(1),ago(1)]
  if (p==='This month') return [day(new Date(n.getFullYear(),n.getMonth(),1)),ago(0)]
  if (p==='Last month') return [day(new Date(n.getFullYear(),n.getMonth()-1,1)),day(new Date(n.getFullYear(),n.getMonth(),0))]
  return [ago(parseInt(p.split(' ')[1])-1),ago(0)]
}
const amount = (r:Row[],t:string) => r.filter(x=>x.type===t).reduce((s,x)=>s+(t==='usage'?Number(x.minutes||0):1),0)

function Login() {
  const [msg,setMsg]=useState('')
  return <form className="card max-w-sm mx-auto mt-24 grid gap-3" onSubmit={async e=>{e.preventDefault(); const f=new FormData(e.currentTarget)
    const {error}=await db.auth.signInWithPassword({email:String(f.get('email')),password:String(f.get('password'))}); setMsg(error?.message??'')}}>
    <h1 className="text-xl font-semibold">Sign in</h1>
    <input name="email" type="email" placeholder="Email" required/><input name="password" type="password" placeholder="Password" required/>
    <button className="btn">Sign in</button><p role="alert">{msg}</p></form>
}

function Dashboard({rows,from,to}:{rows:Row[];from:string;to:string}) {
  const days = Math.round((+new Date(to)-+new Date(from))/864e5)+1
  const shift = (s:string) => { const d=new Date(s+'T12:00'); d.setDate(d.getDate()-days); return day(d) }
  const between = (a:string,b:string) => rows.filter(r=>day(r.occurred_at)>=a && day(r.occurred_at)<=b)
  const now = between(from,to), prev = between(shift(from),shift(to))
  const count = (list:Row[], f:(r:Row)=>string|undefined) => { const m:Record<string,number>={}; list.forEach(r=>{const k=f(r); if(k) m[k]=(m[k]||0)+1}); return m }
  const acts = now.filter(r=>r.type!=='usage')
  const daily = Object.entries(count(acts,r=>day(r.occurred_at))).sort().map(([name,n])=>({name,n}))
  const top = Object.entries(count(acts,r=>r.username)).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([name,n])=>({name,n}))
  const week = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ').map((name,i)=>({name,n:acts.filter(r=>new Date(r.occurred_at).getDay()===i).length}))
  const cards = [...Object.entries(TYPES).map(([t,l])=>[l,amount(now,t),amount(prev,t)] as const), ['All activities',acts.length,prev.filter(r=>r.type!=='usage').length] as const]
  return <>
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">{cards.map(([l,a,b])=><div key={l} className="card">
      <p className="muted">{l}</p><p className="text-3xl font-semibold">{a}</p>
      <p className="muted text-sm">{b ? `${a>=b?'▲':'▼'} ${Math.abs(Math.round((a-b)/b*100))}% vs ${b} before` : 'No earlier data'}</p></div>)}</div>
    {!acts.length ? <p className="card">No activity in this period. Import your Instagram export or add an entry.</p> :
      [['Daily activity',daily],['By weekday',week],['Most interacted accounts',top]].map(([title,data]:any)=><div key={title} className="card h-72">
        <h2 className="font-medium mb-2">{title}</h2>
        <ResponsiveContainer width="100%" height="85%">{title==='Daily activity'
          ? <LineChart data={data}><XAxis dataKey="name"/><YAxis allowDecimals={false}/><Tooltip/><Line dataKey="n" name="Activities" stroke="#7c3a9e"/></LineChart>
          : <BarChart data={data}><XAxis dataKey="name"/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="n" name="Activities" fill="#7c3a9e"/></BarChart>}</ResponsiveContainer></div>)}
  </>
}

function History({rows,reload}:{rows:Row[];reload:()=>void}) {
  const [q,setQ]=useState(''), [type,setType]=useState(''), [asc,setAsc]=useState(false), [page,setPage]=useState(0)
  const list = rows.filter(r=>(!type||r.type===type) && `${r.username} ${r.description}`.toLowerCase().includes(q.toLowerCase()))
  if (asc) list.reverse()
  const pages = Math.max(1,Math.ceil(list.length/25)), p = Math.min(page,pages-1)
  return <div className="card overflow-x-auto">
    <div className="flex flex-wrap gap-2 mb-3"><input placeholder="Search username or text" onChange={e=>{setQ(e.target.value);setPage(0)}}/>
      <select onChange={e=>{setType(e.target.value);setPage(0)}}><option value="">All types</option>{Object.entries(TYPES).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
      <button onClick={()=>setAsc(!asc)}>{asc?'Oldest':'Newest'} first</button><button onClick={()=>csv(list)}>Export CSV</button></div>
    <table className="w-full text-sm text-left"><thead><tr>{['Type','Username','Link','Description','Date','Source','Added',''].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{list.slice(p*25,p*25+25).map(r=><tr key={r.id}><td>{TYPES[r.type]}</td><td>{r.username}</td>
        <td>{r.url?.startsWith('http')&&<a href={r.url} target="_blank" rel="noreferrer">Open</a>}</td><td>{r.description}{r.minutes!=null&&` ${r.minutes} min`}</td>
        <td>{new Date(r.occurred_at).toLocaleString()}</td><td>{r.source}</td><td>{day(r.created_at!)}</td>
        <td><button onClick={async()=>{if(!confirm('Delete this record?'))return; const {error}=await db.from('activity_logs').delete().eq('id',r.id!); error?alert(error.message):reload()}}>Delete</button></td></tr>)}</tbody></table>
    <div className="flex gap-2 mt-3 items-center"><button disabled={!p} onClick={()=>setPage(p-1)}>Previous</button>Page {p+1} of {pages}<button disabled={p>=pages-1} onClick={()=>setPage(p+1)}>Next</button></div>
  </div>
}

function Add({reload}:{reload:()=>void}) {
  const [msg,setMsg]=useState('')
  return <form className="card grid gap-3 max-w-lg" onSubmit={async e=>{e.preventDefault(); const form=e.currentTarget; const f=Object.fromEntries(new FormData(form)) as any
    if (f.type==='usage' && !f.minutes) return setMsg('Enter the minutes spent.')
    const {error}=await db.from('activity_logs').insert({...f,minutes:f.type==='usage'?Number(f.minutes):null,occurred_at:new Date(f.occurred_at).toISOString(),source:'manual',dedupe_key:crypto.randomUUID()})
    setMsg(error?.message??'Saved as a manual entry.'); if(!error){form.reset();reload()}}}>
    <select name="type">{Object.entries(TYPES).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
    <input name="username" placeholder="Instagram username"/><input name="url" type="url" placeholder="Post or reel URL"/>
    <input name="description" placeholder="Description"/><input name="occurred_at" type="datetime-local" required/>
    <input name="minutes" type="number" min="0" placeholder="Minutes (time spent only)"/><textarea name="notes" placeholder="Notes"/>
    <button className="btn">Save entry</button><p role="status">{msg}</p></form>
}

function Import({reload}:{reload:()=>void}) {
  const [p,setP]=useState<Parsed&{name:string}>(), [msg,setMsg]=useState(''), [busy,setBusy]=useState(false), [jobs,setJobs]=useState<any[]>([])
  const history = () => db.from('import_jobs').select('*').order('created_at',{ascending:false}).then(r=>setJobs(r.data??[]))
  useEffect(()=>{history()},[])
  async function save() {
    setBusy(true); let added=0, done=0, err=''
    for (let i=0;i<p!.rows.length;i+=500) {
      const batch=p!.rows.slice(i,i+500)
      const {data,error}=await db.from('activity_logs').upsert(batch,{onConflict:'user_id,dedupe_key',ignoreDuplicates:true}).select('id')
      if (error) { err=error.message; break }
      added+=data.length; done+=batch.length
    }
    const failed=p!.failed.length+p!.rows.length-done
    const {error}=await db.from('import_jobs').insert({file_name:p!.name,total:p!.rows.length+p!.failed.length,imported:added,skipped:done-added,failed})
    setMsg(`${added} imported, ${done-added} duplicates skipped, ${failed} failed. ${err||error?.message||''}`)
    setP(undefined); setBusy(false); history(); reload()
  }
  return <div className="card grid gap-3">
    <input type="file" accept=".json,.csv,.zip" onChange={async e=>{const f=e.target.files?.[0]; if(!f)return; setMsg('Reading file…')
      try { setP({...await parseFile(f),name:f.name}); setMsg('') } catch { setMsg('Could not read this file.') }}}/>
    <p role="status">{msg}</p>
    {p&&<><p>{p.rows.length} valid, {p.failed.length} failed</p>
      <ul className="text-sm max-h-60 overflow-auto">{p.rows.slice(0,20).map((r,i)=><li key={i}>{TYPES[r.type]} {r.username} {day(r.occurred_at)}</li>)}{p.failed.slice(0,50).map(f=><li key={f} className="text-red-600">{f}</li>)}</ul>
      <button className="btn" disabled={busy||!p.rows.length} onClick={save}>Import records</button></>}
    <h2 className="font-medium">Import history</h2>
    {jobs.map(j=><p key={j.id} className="text-sm">{j.file_name}, {day(j.created_at)}: {j.total} total, {j.imported} imported, {j.skipped} skipped, {j.failed} failed</p>)}
  </div>
}

function App() {
  const [authed,setAuthed]=useState<boolean>(), [rows,setRows]=useState<Row[]>(), [err,setErr]=useState('')
  const [tab,setTab]=useState('Dashboard'), [range,setRange]=useState(preset('Last 30 days')), [name,setName]=useState('Last 30 days')
  const reload = () => { loadAll().then(r=>{setRows(r);setErr('')}).catch(e=>setErr(e.message)) }
  useEffect(()=>{ const {data}=db.auth.onAuthStateChange((_,s)=>{setAuthed(!!s); if(!s)setRows(undefined)}); return ()=>data.subscription.unsubscribe() },[])
  useEffect(()=>{ if(authed) reload() },[authed])
  if (authed===undefined) return null
  if (!authed) return <Login/>
  return <div className="md:flex min-h-screen">
    <nav className="md:w-52 p-3 flex md:flex-col gap-1 overflow-x-auto">{['Dashboard','History','Add entry','Import data'].map(t=>
      <button key={t} className={tab===t?'btn':''} onClick={()=>setTab(t)}>{t}</button>)}<button onClick={()=>db.auth.signOut()}>Sign out</button></nav>
    <main className="flex-1 p-4 grid gap-4 content-start min-w-0">
      <header className="flex flex-wrap gap-2 items-center"><h1 className="text-2xl font-semibold mr-auto">{tab}</h1>
        {tab==='Dashboard'&&<><select value={name} onChange={e=>{setName(e.target.value); if(e.target.value!=='Custom')setRange(preset(e.target.value))}}>
          {['Today','Yesterday','Last 7 days','Last 30 days','Last 90 days','This month','Last month','Custom'].map(x=><option key={x}>{x}</option>)}</select>
          {name==='Custom'&&[0,1].map(i=><input key={i} type="date" value={range[i]} onChange={e=>{const r:[string,string]=[...range]; r[i]=e.target.value; if(r[0]&&r[1])setRange(r)}}/>)}</>}</header>
      {err&&<p role="alert" className="text-red-600">{err}</p>}
      {!rows ? <div className="card h-40 animate-pulse">Loading…</div>
       : tab==='Dashboard' ? <Dashboard rows={rows} from={range[0]} to={range[1]}/>
       : tab==='History' ? <History rows={rows} reload={reload}/>
       : tab==='Add entry' ? <Add reload={reload}/> : <Import reload={reload}/>}
    </main></div>
}
createRoot(document.getElementById('root')!).render(<App/>)

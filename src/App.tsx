import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Activity, ArrowLeft, ArrowRight, BarChart3, CalendarDays, Check, ChevronDown, CircleHelp, ClipboardList, CookingPot, Download, FileSpreadsheet, Home, LogOut, MoreHorizontal, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal, Trash2, Utensils, Users, UserPlus, X, ChevronUp, Eye, EyeOff } from 'lucide-react'
import { configured, supabase } from './lib/supabase'

type Page = 'dashboard' | 'add' | 'register' | 'reports' | 'settings' | 'users'
type UserRole = 'admin' | 'staff'
type StaffPermissions = { modules: { dashboard: boolean; entries: boolean; reports: boolean; dropdowns: boolean; team: boolean }; actions: { view: boolean; create: boolean; edit: boolean; delete: boolean; export: boolean; manage: boolean } }
type StaffProfile = { user_id: string; email: string | null; display_name: string | null; role: UserRole; active: boolean; permissions: StaffPermissions; created_at: string }
const DEFAULT_STAFF_PERMISSIONS: StaffPermissions = { modules: { dashboard: true, entries: true, reports: true, dropdowns: false, team: false }, actions: { view: true, create: true, edit: true, delete: false, export: false, manage: false } }
const can = (role: UserRole | null, permissions: StaffPermissions | null, module: keyof StaffPermissions['modules'], action: keyof StaffPermissions['actions']) => role === 'admin' || (!!permissions && permissions.modules[module] && permissions.actions[action])
type Category = 'food' | 'curry'
type Option = { id: string; name: string; category: Category; sort_order: number; active: boolean }
type Entry = { id: string; entry_date: string; area: string; food_name: string; curry_name: string; food_kg: number; curry_kg: number; total_plates: number | null; distributed_plates: number; water_cans: number; remarks: string | null; food_option_id?: string; curry_option_id?: string }
const AREAS = ['Miyapur', 'Chandanagar', 'Patancheru', 'Isnapur']
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
const nav: { id: Page; label: string; icon: typeof Home }[] = [{ id: 'dashboard', label: 'Overview', icon: Home }, { id: 'add', label: 'Add entry', icon: Plus }, { id: 'register', label: 'Register', icon: ClipboardList }, { id: 'reports', label: 'Reports', icon: BarChart3 }, { id: 'settings', label: 'Dropdown settings', icon: Settings2 }, { id: 'users', label: 'Team access', icon: Users }]
const moneyless = (n: number, unit: string) => `${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${unit}`
const prettyDate = (d: string) => d ? new Date(`${d}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—'
const currentMonth = TODAY.slice(0, 7)
const explainDatabaseError = (message: string) => /Could not find the table 'public\.(meal_options|meal_entries)'|schema cache/i.test(message)
  ? 'The register tables are missing from this Supabase project. Apply the reviewed migration in supabase/migrations/202612020001_meal_register.sql, then reload this page. Confirm it is the same project as your local Supabase URL.'
  : message

export default function App() {
  const [session, setSession] = useState<any>(null)
  const [page, setPage] = useState<Page>('dashboard')
  const [entries, setEntries] = useState<Entry[]>([])
  const [options, setOptions] = useState<Option[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [editEntry, setEditEntry] = useState<Entry | null>(null)
  const [userRole, setUserRole] = useState<UserRole | null>(null)
  const [userPermissions, setUserPermissions] = useState<StaffPermissions | null>(null)
  const [roleLoading, setRoleLoading] = useState(false)

  const refresh = useCallback(async () => {
    if (!supabase || !session) { setLoading(false); return }
    setLoading(true); setError('')
    const [o, first] = await Promise.all([supabase.from('meal_options').select('*').order('category').order('sort_order').order('name'), supabase.from('meal_entries').select('*').order('entry_date', { ascending: false }).order('created_at', { ascending: false }).range(0, 999)])
    if (o.error || first.error) setError(explainDatabaseError(o.error?.message || first.error?.message || 'Could not load your register.'))
    else {
      const allEntries = [...(first.data || [])]
      let offset = 1000
      while ((first.data || []).length === 1000) {
        const next = await supabase.from('meal_entries').select('*').order('entry_date', { ascending: false }).order('created_at', { ascending: false }).range(offset, offset + 999)
        if (next.error) { setError(next.error.message); break }
        allEntries.push(...(next.data || []))
        if ((next.data || []).length < 1000) break
        offset += 1000
      }
      setEntries(allEntries); setOptions(o.data || [])
    }
    setLoading(false)
  }, [session, userRole, userPermissions])

  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!supabase || !session) { setUserRole(null); setUserPermissions(null); setRoleLoading(false); return }
    let current = true
    setRoleLoading(true)
    supabase.from('meal_register_users').select('role,active,permissions').eq('user_id', session.user.id).maybeSingle().then(({ data, error: roleError }) => {
      if (!current) return
      const allowedRole = data?.role === 'admin' || data?.role === 'staff' ? data.role : null
      const hasAccess = allowedRole === 'admin' || !!data?.active
      setUserRole(hasAccess ? allowedRole : null)
      setUserPermissions(hasAccess ? (data?.permissions as StaffPermissions) : null)
      if (roleError) setError(roleError.message)
      else if (!data) setError('This account has not been added to the meal register. Ask the administrator to invite you.')
      else if (!data.active && allowedRole !== 'admin') setError('Your access to this meal register has been disabled. Contact an administrator.')
      setRoleLoading(false)
    })
    return () => { current = false }
  }, [session])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 2800); return () => clearTimeout(t) } }, [toast])

  async function signIn(e: FormEvent) { e.preventDefault(); if (!supabase) return; setSigningIn(true); setError(''); const { error: authError } = await supabase.auth.signInWithPassword({ email, password }); if (authError) setError(authError.message); setSigningIn(false) }
  async function signOut() { await supabase?.auth.signOut(); setUserRole(null); setPage('dashboard') }
  async function saveEntry(values: Omit<Entry, 'id'> & { id?: string }) {
    if (!supabase) return { error: 'Connect Supabase before saving.' }
    const { id, ...data } = values
    const result = id ? await supabase.from('meal_entries').update(data).eq('id', id) : await supabase.from('meal_entries').insert(data)
    if (result.error) return { error: result.error.message }
    await refresh(); setToast(id ? 'Entry updated' : 'Entry added'); setPage('register'); return { error: '' }
  }
  async function removeEntry(row: Entry) { if (!window.confirm(`Delete the ${prettyDate(row.entry_date)} entry for ${row.area}? This cannot be undone.`)) return; const { error: e } = await supabase!.from('meal_entries').delete().eq('id', row.id); if (e) setError(e.message); else { setEntries(v => v.filter(x => x.id !== row.id)); setToast('Entry deleted') } }
  async function saveOption(option: Partial<Option> & { name: string; category: Category }) {
    if (!supabase) return 'Connect Supabase before saving.'
    const result = option.id ? await supabase.from('meal_options').update({ name: option.name.trim(), active: option.active, sort_order: option.sort_order }).eq('id', option.id) : await supabase.from('meal_options').insert({ name: option.name.trim(), category: option.category, sort_order: option.sort_order ?? 0, active: true })
    if (result.error) return result.error.message
    await refresh(); setToast(option.id ? 'Option updated' : 'Option added'); return ''
  }

  if (!configured) return <SetupNotice />
  if (!session) return <SignIn email={email} password={password} setEmail={setEmail} setPassword={setPassword} onSubmit={signIn} busy={signingIn} error={error} />
  const visibleNav = nav.filter(n => n.id === 'dashboard' ? can(userRole,userPermissions,'dashboard','view') : n.id === 'add' ? can(userRole,userPermissions,'entries','create') : n.id === 'register' ? can(userRole,userPermissions,'entries','view') : n.id === 'reports' ? can(userRole,userPermissions,'reports','view') : n.id === 'settings' ? can(userRole,userPermissions,'dropdowns','manage') : userRole === 'admin')

  const currentPage = visibleNav.some(n => n.id === page) ? page : visibleNav[0]?.id ?? 'dashboard'

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><img className="brand-logo" src={`${import.meta.env.BASE_URL}ankita-logo.png`} alt="ANKITA organization logo"/><div className="brand-caption"><b>Meal Register</b><small>Distribution log</small></div></div><div className="side-label">WORKSPACE</div><nav>{visibleNav.map(n => <button key={n.id} className={`nav-item ${currentPage === n.id ? 'active' : ''}`} onClick={() => { setError(''); setPage(n.id) }}><n.icon size={18}/><span>{n.label}</span>{n.id === 'add' && <span className="nav-plus">+</span>}</button>)}</nav><div className="sidebar-foot"><div className="secure"><ShieldCheck size={16}/><span>Shared register · {userRole === 'admin' ? 'Administrator' : 'Staff'}</span></div><button className="profile" onClick={signOut}><span className="avatar">{session.user.email?.slice(0, 1).toUpperCase()}</span><span className="profile-copy"><b>{session.user.email?.split('@')[0]}</b><small>{userRole === 'admin' ? 'Administrator' : 'Staff'}</small></span><LogOut size={16}/></button></div></aside>
    <main className="main"><header className="topbar"><div className="crumb"><img className="topbar-logo" src={`${import.meta.env.BASE_URL}ankita-mark.png`} alt="" aria-hidden="true"/><span>Workspace</span><span className="crumb-dot">/</span><b>{nav.find(n => n.id === currentPage)?.label}</b></div><div className="top-actions"><span className="today"><CalendarDays size={15}/>{prettyDate(TODAY)}</span><button title="Refresh data" className="icon-btn" onClick={refresh}><Activity size={17}/></button></div></header>
      <div className="content">{error && <div className="alert error"><CircleHelp size={17}/><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss"><X size={16}/></button></div>}
      {roleLoading || loading ? <Loading /> : !userRole ? <div className="panel access-card"><ShieldCheck size={22}/><h2>Access not assigned</h2><p>Your account is signed in, but it has not been added to this register. Ask the administrator to send you an invitation.</p><button className="button secondary" onClick={signOut}>Sign out</button></div> : !visibleNav.length ? <div className="panel access-card"><ShieldCheck size={22}/><h2>No screens enabled</h2><p>Your profile does not have any register screens enabled yet. Ask an administrator to update your access.</p><button className="button secondary" onClick={signOut}>Sign out</button></div> : currentPage === 'dashboard' ? <Dashboard entries={entries} onNavigate={setPage} userRole={userRole} permissions={userPermissions}/> : currentPage === 'add' ? <EntryForm options={options} initial={editEntry || undefined} onSave={saveEntry} onCancel={() => { setEditEntry(null); setPage('dashboard') }}/> : currentPage === 'register' ? <Register entries={entries} onAdd={() => {setEditEntry(null);setPage('add')}} onEdit={e => { setEditEntry(e); setPage('add') }} onDelete={removeEntry} allowCreate={can(userRole,userPermissions,'entries','create')} allowEdit={can(userRole,userPermissions,'entries','edit')} allowDelete={can(userRole,userPermissions,'entries','delete')}/> : currentPage === 'reports' ? <Reports entries={entries} allowExport={can(userRole,userPermissions,'reports','export')}/> : currentPage === 'settings' ? <Settings options={options} onSave={saveOption}/> : currentPage === 'users' ? <TeamAccess currentUserId={session.user.id}/> : <Dashboard entries={entries} onNavigate={setPage} userRole={userRole} permissions={userPermissions}/>}
      </div><div className="bottom-nav">{visibleNav.map(n => <button key={n.id} className={`${currentPage === n.id ? 'active' : ''} ${n.id === 'add' ? 'bottom-add' : ''}`} onClick={() => setPage(n.id)}><n.icon size={19}/><span>{n.id === 'dashboard' ? 'Home' : n.id === 'register' ? 'Register' : n.id === 'reports' ? 'Reports' : n.id === 'settings' ? 'Lists' : n.id === 'users' ? 'Team' : 'Add'}</span></button>)}</div>
    </main>{toast && <div className="toast"><span className="toast-check"><Check size={14}/></span>{toast}</div>}
  </div>
}

function SetupNotice() { return <div className="setup-screen"><div className="setup-card"><img className="auth-logo" src={`${import.meta.env.BASE_URL}ankita-logo.png`} alt="ANKITA organization logo"/><p className="eyebrow">MEAL DISTRIBUTION REGISTER</p><h1>Your register,<br/>thoughtfully organized.</h1><p className="muted">Connect your Supabase project to get started. No sample records or placeholder totals will be shown.</p><div className="setup-steps"><div><span>1</span><p><b>Add your local settings</b><small>Copy .env.example to .env.local and enter the project URL and publishable key.</small></p></div><div><span>2</span><p><b>Apply the reviewed migration</b><small>Follow SUPABASE_SETUP.md to create the schema and owner-only policies.</small></p></div><div><span>3</span><p><b>Start the app</b><small>Run npm install, then npm run dev.</small></p></div></div><div className="setup-note"><ShieldCheck size={17}/> The browser key is public. Row Level Security protects your data.</div></div></div> }
function SignIn(p: {email:string;password:string;setEmail:(s:string)=>void;setPassword:(s:string)=>void;onSubmit:(e:FormEvent)=>void;busy:boolean;error:string}) { return <div className="signin-screen"><div className="signin-card"><img className="auth-logo" src={`${import.meta.env.BASE_URL}ankita-logo.png`} alt="ANKITA organization logo"/><p className="eyebrow">MEAL DISTRIBUTION REGISTER</p><h1>Good to see you.</h1><p className="muted">Sign in to manage your daily meal register.</p><form onSubmit={p.onSubmit} className="signin-form"><label>Email address<input type="email" autoComplete="username" required value={p.email} onChange={e=>p.setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" autoComplete="current-password" required value={p.password} onChange={e=>p.setPassword(e.target.value)}/></label>{p.error&&<div className="alert error">{p.error}</div>}<button className="button primary full" disabled={p.busy}>{p.busy?'Signing in…':'Sign in'}<ArrowRight size={17}/></button></form><div className="signin-foot"><ShieldCheck size={15}/>Private access for authorized team members</div></div><div className="signin-bottom">Meal Register <span>·</span> Daily operations</div></div> }

function plateTotals(rows:Entry[]){
  const known=rows.filter(row=>row.total_plates!==null)
  return {
    total:known.reduce((sum,row)=>sum+Number(row.total_plates||0),0),
    distributed:rows.reduce((sum,row)=>sum+Number(row.distributed_plates||0),0),
    balance:known.reduce((sum,row)=>sum+Number(row.total_plates||0)-Number(row.distributed_plates||0),0),
    unknown:rows.length-known.length,
  }
}
const plateDisplay=(value:number,unknown:number)=>`${value.toLocaleString('en-IN')}${unknown?'*':''}`

function Dashboard({entries,onNavigate,userRole,permissions}:{entries:Entry[];onNavigate:(p:Page)=>void;userRole:UserRole;permissions:StaffPermissions|null}){
  const today=entries.filter(entry=>entry.entry_date===TODAY)
  const plates=plateTotals(today)
  const sum=(key:'food_kg'|'curry_kg')=>today.reduce((total,entry)=>total+Number(entry[key]||0),0)
  const weekday=new Intl.DateTimeFormat('en-IN',{weekday:'long',timeZone:'Asia/Kolkata'}).format(new Date())
  const stats=[
    ['Meals recorded',String(today.length),'entries today',ClipboardList],
    ['Total plates',plateDisplay(plates.total,plates.unknown),plates.unknown?`${plates.unknown} record(s) missing totals`:'prepared today',Utensils],
    ['Distributed plates',plates.distributed.toLocaleString('en-IN'),'served today',Activity],
    ['Balance plates',plateDisplay(plates.balance,plates.unknown),'remaining today',Activity],
    ['Food prepared',moneyless(sum('food_kg'),'kg'),'across all areas',Utensils],
    ['Accompaniment',moneyless(sum('curry_kg'),'kg'),'across all areas',CookingPot],
  ] as const
  const shortcutsForUser=nav.filter(n=>n.id==='add'?can(userRole,permissions,'entries','create'):n.id==='register'?can(userRole,permissions,'entries','view'):n.id==='reports'?can(userRole,permissions,'reports','view'):n.id==='settings'?can(userRole,permissions,'dropdowns','manage'):false)
  return <>
    <div className="page-heading"><div><p className="eyebrow">{weekday.toUpperCase()}, {prettyDate(TODAY).toUpperCase()}</p><h1>Daily overview</h1><p className="muted">A clear view of today's meal distribution.</p></div>{can(userRole,permissions,'entries','create')&&<button className="button primary" onClick={()=>onNavigate('add')}><Plus size={17}/> Add entry</button>}</div>
    <section className="stats-grid">{stats.map(([label,value,sub,Icon])=><article className="stat-card" key={label}><div className="stat-top"><span>{label}</span><i><Icon size={17}/></i></div><strong>{value}</strong><small>{sub}</small></article>)}</section>
    <section className="dashboard-grid"><article className="panel area-panel"><div className="panel-heading"><div><h2>Today's distribution</h2><p>Activity by area · {prettyDate(TODAY)}</p></div>{can(userRole,permissions,'entries','view')&&<button className="text-button" onClick={()=>onNavigate('register')}>View register <ArrowRight size={15}/></button>}</div>
      <div className="area-list">{AREAS.map(area=>{const rows=today.filter(entry=>entry.area===area);const areaPlates=plateTotals(rows);return <div className="area-row" key={area}><div className="area-badge">{area.slice(0,1)}</div><div className="area-name"><b>{area}</b><small>{rows.length?`${rows.length} ${rows.length===1?'entry':'entries'}`:'No entries yet'}</small></div><div className="area-total area-plate-totals"><b>Total {areaPlates.unknown?'—':areaPlates.total.toLocaleString('en-IN')}</b><small>Distributed {areaPlates.distributed.toLocaleString('en-IN')} · Balance {areaPlates.unknown?'—':areaPlates.balance.toLocaleString('en-IN')}</small></div><ChevronDown className="area-chevron" size={16}/></div>})}</div>
      {!today.length&&<div className="empty-inline"><div className="empty-icon"><ClipboardList size={18}/></div><div><b>Your day starts here</b><p>No entries recorded for today yet.</p></div>{can(userRole,permissions,'entries','create')&&<button className="button secondary small" onClick={()=>onNavigate('add')}>Add first entry <ArrowRight size={14}/></button>}</div>}
    </article><aside className="panel shortcuts"><div className="panel-heading"><div><h2>Quick actions</h2><p>Keep your daily log moving</p></div></div>{shortcutsForUser.map(n=><button key={n.id} className="shortcut" onClick={()=>onNavigate(n.id)}><span className="shortcut-icon"><n.icon size={17}/></span><span><b>{n.label}</b><small>{n.id==='add'?'Record a distribution':n.id==='register'?'Find or update a record':n.id==='reports'?'Review your totals':'Manage list options'}</small></span><ArrowRight size={16}/></button>)}{userRole==='admin'&&<button className="shortcut" onClick={()=>onNavigate('users')}><span className="shortcut-icon"><Users size={17}/></span><span><b>Team access</b><small>Manage member access</small></span><ArrowRight size={16}/></button>}</aside></section>
    <section className="panel recent-panel"><div className="panel-heading"><div><h2>Recent entries</h2><p>Latest activity across all areas</p></div>{can(userRole,permissions,'entries','view')&&<button className="text-button" onClick={()=>onNavigate('register')}>See all <ArrowRight size={15}/></button>}</div>
      {entries.length?<div className="mini-table"><div className="mini-head"><span>DATE</span><span>AREA</span><span>MEAL</span><span>QUANTITY</span><span>TOTAL · DISTRIBUTED · BALANCE</span></div>{entries.slice(0,5).map(entry=>{const balance=entry.total_plates===null?null:entry.total_plates-entry.distributed_plates;return <div className="mini-row" key={entry.id}><span>{prettyDate(entry.entry_date)}</span><span><i className="area-dot"/>{entry.area}</span><span>{entry.food_name} <small>+ {entry.curry_name}</small></span><span>{moneyless(entry.food_kg,'kg')} <small>food</small></span><b>{entry.total_plates??'—'} · {entry.distributed_plates} · {balance??'—'}</b></div>})}</div>:<p className="muted empty-message">Your saved records will appear here.</p>}
    </section><footer className="footnote">Showing records for {TODAY} · India Standard Time{plates.unknown>0&&<span> <b>*</b> Historical plate totals are unavailable for {plates.unknown} record(s).</span>} {can(userRole,permissions,'reports','view')&&<>· <button onClick={()=>onNavigate('reports')}>View reports</button></>}</footer>
  </>
}
function EntryForm({options,onSave,onCancel,initial}:{options:Option[];onSave:(e:Omit<Entry,'id'>&{id?:string})=>Promise<{error:string}>;onCancel:()=>void;initial?:Entry}){
  const [date,setDate]=useState(initial?.entry_date||TODAY)
  const [area,setArea]=useState(initial?.area||'')
  const [food,setFood]=useState(initial?.food_option_id||'')
  const [curry,setCurry]=useState(initial?.curry_option_id||'')
  const [foodKg,setFoodKg]=useState(initial?.food_kg?.toString()||'')
  const [curryKg,setCurryKg]=useState(initial?.curry_kg?.toString()||'')
  const [totalPlates,setTotalPlates]=useState(initial?.total_plates?.toString()||'')
  const [distributedPlates,setDistributedPlates]=useState(initial?.distributed_plates?.toString()||'')
  const [water,setWater]=useState(initial?.water_cans?.toString()||'0')
  const [remarks,setRemarks]=useState(initial?.remarks||'')
  const [busy,setBusy]=useState(false)
  const [err,setErr]=useState('')
  const foods=options.filter(o=>o.category==='food'&&(o.active||o.id===food))
  const curries=options.filter(o=>o.category==='curry'&&(o.active||o.id===curry))
  const totalValue=Number(totalPlates)
  const distributedValue=Number(distributedPlates)
  const calculatedBalance=totalPlates.trim()&&distributedPlates.trim()&&Number.isInteger(totalValue)&&Number.isInteger(distributedValue)&&totalValue>=distributedValue?String(totalValue-distributedValue):'—'

  async function submit(ev:FormEvent){
    ev.preventDefault();setErr('')
    if(!area||!food||!curry){setErr('Choose an area, food item, and accompaniment.');return}
    if(!foodKg.trim()||!curryKg.trim()||!totalPlates.trim()||!distributedPlates.trim()){setErr('Enter food and accompaniment quantities, total plates, and distributed plates.');return}
    const nums=[foodKg,curryKg,totalPlates,distributedPlates,water].map(Number)
    if(nums.some(n=>!Number.isFinite(n)||n<0)){setErr('Quantities must be valid, nonnegative numbers.');return}
    if(nums.slice(2).some(n=>!Number.isInteger(n))){setErr('Plate and water-can counts must be whole numbers.');return}
    if(nums[3]>nums[2]){setErr('Distributed plates cannot be greater than total plates.');return}
    setBusy(true)
    const f=options.find(o=>o.id===food)!
    const c=options.find(o=>o.id===curry)!
    const result=await onSave({...(initial?{id:initial.id}:{}),entry_date:date,area,food_option_id:food,curry_option_id:curry,food_name:f.name,curry_name:c.name,food_kg:nums[0],curry_kg:nums[1],total_plates:nums[2],distributed_plates:nums[3],water_cans:nums[4],remarks:remarks.trim()||null})
    setBusy(false);if(result.error)setErr(result.error)
  }

  return <>
    <div className="page-heading"><div><p className="eyebrow">DAILY OPERATIONS</p><h1>{initial?'Edit entry':'Add an entry'}</h1><p className="muted">Capture what was prepared and distributed.</p></div><button className="button secondary" onClick={onCancel}><ArrowLeft size={16}/> Back</button></div>
    <form className="form-panel panel" onSubmit={submit}>
      <div className="form-section"><div className="form-section-title"><span className="section-number">01</span><div><h2>Distribution details</h2><p>Date and service area</p></div></div><div className="form-grid"><label>Date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label><label>Area<select required value={area} onChange={e=>setArea(e.target.value)}><option value="">Select area</option>{AREAS.map(item=><option key={item}>{item}</option>)}</select></label></div></div>
      <div className="form-section"><div className="form-section-title"><span className="section-number">02</span><div><h2>Meal quantities</h2><p>Choose menu items and enter amounts</p></div></div><div className="form-grid"><label>Food item<select required value={food} onChange={e=>setFood(e.target.value)}><option value="">Select food item</option>{foods.map(option=><option key={option.id} value={option.id}>{option.name}{!option.active?' · inactive (existing entry)':''}</option>)}</select></label><label>Accompaniment / curry<select required value={curry} onChange={e=>setCurry(e.target.value)}><option value="">Select accompaniment</option>{curries.map(option=><option key={option.id} value={option.id}>{option.name}{!option.active?' · inactive (existing entry)':''}</option>)}</select></label><label>Food quantity <span className="unit">kg</span><input type="number" min="0" step="0.01" required inputMode="decimal" placeholder="0.00" value={foodKg} onChange={e=>setFoodKg(e.target.value)}/></label><label>Accompaniment quantity <span className="unit">kg</span><input type="number" min="0" step="0.01" required inputMode="decimal" placeholder="0.00" value={curryKg} onChange={e=>setCurryKg(e.target.value)}/></label><label>Total plates<input type="number" min="0" step="1" required inputMode="numeric" placeholder="0" value={totalPlates} onChange={e=>setTotalPlates(e.target.value)}/></label><label>Distributed plates<input type="number" min="0" step="1" required inputMode="numeric" placeholder="0" value={distributedPlates} onChange={e=>setDistributedPlates(e.target.value)}/></label><label className="balance-input">Balance plates <span className="unit">Calculated</span><input type="text" value={calculatedBalance} readOnly aria-label="Calculated balance plates"/></label><label>Water cans<input type="number" min="0" step="1" inputMode="numeric" placeholder="0" value={water} onChange={e=>setWater(e.target.value)}/></label></div></div>
      <div className="form-section last"><div className="form-section-title"><span className="section-number">03</span><div><h2>Additional notes</h2><p>Anything useful to remember</p></div></div><label>Remarks <span className="optional">Optional</span><textarea rows={3} maxLength={500} placeholder="Add a note about this distribution…" value={remarks} onChange={e=>setRemarks(e.target.value)}/></label></div>
      {err&&<div className="alert error"><CircleHelp size={16}/>{err}</div>}<div className="form-actions"><span><span className="required-dot">*</span> Required fields</span><div><button type="button" className="button secondary" onClick={onCancel}>Cancel</button><button className="button primary" disabled={busy}>{busy?'Saving…':initial?'Save changes':'Save entry'}{!busy&&<ArrowRight size={16}/>}</button></div></div>
    </form>
  </>
}
function Register({entries,onEdit,onDelete,onAdd,allowCreate,allowEdit,allowDelete}:{entries:Entry[];onEdit:(e:Entry)=>void;onDelete:(e:Entry)=>void;onAdd:()=>void;allowCreate:boolean;allowEdit:boolean;allowDelete:boolean}){
  const [query,setQuery]=useState('')
  const [area,setArea]=useState('All areas')
  const [month,setMonth]=useState('')
  const [page,setPage]=useState(0)
  const limit=8
  const filtered=useMemo(()=>entries.filter(entry=>(area==='All areas'||entry.area===area)&&(!month||entry.entry_date.startsWith(month))&&(!query||[entry.area,entry.food_name,entry.curry_name,entry.remarks||''].join(' ').toLowerCase().includes(query.toLowerCase()))),[entries,area,month,query])
  const pages=Math.max(1,Math.ceil(filtered.length/limit))
  const visible=filtered.slice(page*limit,(page+1)*limit)
  useEffect(()=>setPage(0),[query,area,month])
  return <>
    <div className="page-heading"><div><p className="eyebrow">ALL RECORDS</p><h1>Meal register</h1><p className="muted">Search, review, and update daily distributions.</p></div>{allowCreate&&<button className="button primary" onClick={onAdd}><Plus size={17}/> Add entry</button>}</div>
    <div className="panel register-panel"><div className="filterbar"><div className="search-box"><Search size={16}/><input aria-label="Search register" placeholder="Search area, food, notes…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button onClick={()=>setQuery('')} aria-label="Clear search"><X size={15}/></button>}</div><label className="select-filter"><SlidersHorizontal size={15}/><select aria-label="Filter area" value={area} onChange={e=>setArea(e.target.value)}><option>All areas</option>{AREAS.map(item=><option key={item}>{item}</option>)}</select><ChevronDown size={14}/></label><label className="month-filter"><input type="month" aria-label="Filter month" value={month} onChange={e=>setMonth(e.target.value)}/></label></div>
      <div className="table-wrap"><table><thead><tr><th>Date</th><th>Area</th><th>Food & accompaniment</th><th>Quantities</th><th>Plates</th><th>Remarks</th><th>Actions</th></tr></thead><tbody>{visible.map(entry=>{const balance=entry.total_plates===null?null:entry.total_plates-entry.distributed_plates;return <tr key={entry.id}><td className="date-cell">{prettyDate(entry.entry_date)}</td><td><span className="area-tag"><i className="area-dot"/>{entry.area}</span></td><td><b>{entry.food_name}</b><small className="cell-sub">with {entry.curry_name}</small></td><td><span className="qty-pair">{moneyless(entry.food_kg,'kg')}<small>food</small></span><span className="qty-pair">{moneyless(entry.curry_kg,'kg')}<small>curry</small></span></td><td><div className="plate-counts"><span><small>Total</small><b>{entry.total_plates??'—'}</b></span><span><small>Distributed</small><b>{entry.distributed_plates}</b></span><span><small>Balance</small><b>{balance??'—'}</b></span></div><small className="cell-sub">{entry.water_cans} water cans</small></td><td className="remark-cell">{entry.remarks||'—'}</td><td><div className="row-actions">{allowEdit&&<button title="Edit entry" onClick={()=>onEdit(entry)}><MoreHorizontal size={17}/></button>}{allowDelete&&<button title="Delete entry" onClick={()=>onDelete(entry)}><Trash2 size={16}/></button>}</div></td></tr>})}</tbody></table>
      {visible.length===0&&<div className="empty-state"><div className="empty-icon"><Search size={19}/></div><b>{entries.length?'No matching entries':'No register entries yet'}</b><p>{entries.length?'Try changing your search or filters.':'Your saved distributions will show here.'}</p></div>}</div>
      <div className="table-footer"><span>Showing <b>{filtered.length?page*limit+1:0}–{Math.min((page+1)*limit,filtered.length)}</b> of <b>{filtered.length}</b> entries</span><div className="pagination"><button aria-label="Previous page" disabled={page===0} onClick={()=>setPage(value=>Math.max(0,value-1))}><ArrowLeft size={15}/></button><span>Page {page+1} of {pages}</span><button aria-label="Next page" disabled={page>=pages-1} onClick={()=>setPage(value=>Math.min(pages-1,value+1))}><ArrowRight size={15}/></button></div></div>
    </div>
  </>
}
function Reports({entries,allowExport}:{entries:Entry[];allowExport:boolean}){
  const [mode,setMode]=useState<'weekly'|'monthly'>('weekly')
  const [area,setArea]=useState('All areas')
  const [from,setFrom]=useState(()=>{const date=new Date(`${TODAY}T12:00:00+05:30`);const day=(date.getDay()+6)%7;date.setDate(date.getDate()-day);return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(date)})
  const [to,setTo]=useState(()=>{const date=new Date(`${TODAY}T12:00:00+05:30`);const day=(date.getDay()+6)%7;date.setDate(date.getDate()-day+6);return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(date)})
  const [month,setMonth]=useState(currentMonth)
  const filtered=useMemo(()=>entries.filter(entry=>(area==='All areas'||entry.area===area)&&(mode==='weekly'?entry.entry_date>=from&&entry.entry_date<=to:entry.entry_date.startsWith(month))),[entries,area,mode,from,to,month])
  const totals=useMemo(()=>({
    food:filtered.reduce((sum,entry)=>sum+Number(entry.food_kg),0),
    curry:filtered.reduce((sum,entry)=>sum+Number(entry.curry_kg),0),
    ...plateTotals(filtered),
    water:filtered.reduce((sum,entry)=>sum+Number(entry.water_cans),0),
    count:filtered.length,
  }),[filtered])
  const range=mode==='weekly'?`${prettyDate(from)} - ${prettyDate(to)}`:new Date(`${month}-01T12:00:00+05:30`).toLocaleDateString('en-IN',{month:'long',year:'numeric',timeZone:'Asia/Kolkata'})
  const totalLabel=plateDisplay(totals.total,totals.unknown)
  const balanceLabel=plateDisplay(totals.balance,totals.unknown)
  const unknownNote=totals.unknown?`* Partial totals: ${totals.unknown} historical record(s) have no total plate count.`:''

  async function exportFile(kind:'xlsx'|'pdf'){
    const title=`${mode==='weekly'?'Weekly':'Monthly'} meal distribution report`
    const data=filtered.map(entry=>({'Date':prettyDate(entry.entry_date),'Area':entry.area,'Food item':entry.food_name,'Accompaniment':entry.curry_name,'Food (kg)':entry.food_kg,'Accompaniment (kg)':entry.curry_kg,'Total plates':entry.total_plates,'Distributed plates':entry.distributed_plates,'Balance plates':entry.total_plates===null?null:entry.total_plates-entry.distributed_plates,'Water cans':entry.water_cans,'Remarks':entry.remarks||''}))
    const summary=[{Report:title,Period:range,Area:area,'Entry count':totals.count,'Food kg':totals.food,'Accompaniment kg':totals.curry,'Total plates':totals.total,'Distributed plates':totals.distributed,'Balance plates':totals.balance,'Entries missing total plate count':totals.unknown,'Water cans':totals.water,Note:unknownNote}]
    if(kind==='xlsx'){
      const XLSX=await import('xlsx')
      const workbook=XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.json_to_sheet(summary),'Summary')
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.json_to_sheet(data),'Entries')
      XLSX.writeFile(workbook,`meal-report-${mode}-${mode==='weekly'?from:month}.xlsx`)
      return
    }

    const {jsPDF}=await import('jspdf')
    const pdf=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'})
    const pageWidth=pdf.internal.pageSize.getWidth()
    const pageHeight=pdf.internal.pageSize.getHeight()
    const margin=14
    const fixedWidths=[20,22,32,35,18,18,32,18]
    const columns=[
      {label:'Date',width:fixedWidths[0]},{label:'Area',width:fixedWidths[1]},{label:'Food item',width:fixedWidths[2]},
      {label:'Accompaniment / curry',width:fixedWidths[3]},{label:'Food kg',width:fixedWidths[4]},
      {label:'Curry kg',width:fixedWidths[5]},{label:'Total / distributed / balance',width:fixedWidths[6]},
      {label:'Water cans',width:fixedWidths[7]},
      {label:'Remarks',width:pageWidth-margin*2-fixedWidths.reduce((sum,width)=>sum+width,0)},
    ]
    const number=(value:number)=>Number(value||0).toLocaleString('en-IN',{maximumFractionDigits:2})
    const stats=[
      ['Entries',String(totals.count)],['Food total',`${number(totals.food)} kg`],['Curry total',`${number(totals.curry)} kg`],
      ['Total plates',totalLabel],['Distributed plates',number(totals.distributed)],['Balance plates',balanceLabel],['Water cans',number(totals.water)],
    ]
    const tableTop=49
    const headerHeight=10
    const bottomLimit=pageHeight-15
    function drawHeader(){
      pdf.setFont('helvetica','bold');pdf.setFontSize(15);pdf.setTextColor(40,55,42);pdf.text(title,margin,15)
      pdf.setFont('helvetica','normal');pdf.setFontSize(8.5);pdf.setTextColor(90,99,89);pdf.text(`Date range: ${range}    Area: ${area}`,margin,22)
      if(unknownNote){pdf.setFontSize(7);pdf.setTextColor(120,93,54);pdf.text(unknownNote,margin,27)}
      const gap=3
      const boxWidth=(pageWidth-margin*2-gap*(stats.length-1))/stats.length
      stats.forEach(([label,value],index)=>{
        const x=margin+index*(boxWidth+gap)
        pdf.setFillColor(241,246,240);pdf.setDrawColor(221,231,220);pdf.roundedRect(x,30,boxWidth,13,1.5,1.5,'FD')
        pdf.setFont('helvetica','normal');pdf.setFontSize(6.4);pdf.setTextColor(91,105,91);pdf.text(label,x+2.5,35)
        pdf.setFont('helvetica','bold');pdf.setFontSize(8.2);pdf.setTextColor(40,76,49);pdf.text(value,x+2.5,40.5)
      })
      let x=margin
      pdf.setFillColor(42,82,53);pdf.setDrawColor(42,82,53);pdf.rect(margin,tableTop,pageWidth-margin*2,headerHeight,'FD')
      pdf.setFont('helvetica','bold');pdf.setFontSize(6.5);pdf.setTextColor(255,255,255)
      columns.forEach(column=>{const lines=pdf.splitTextToSize(column.label,column.width-4);pdf.text(lines,x+2,tableTop+4);x+=column.width})
    }
    drawHeader()
    let y=tableTop+headerHeight
    pdf.setFont('helvetica','normal');pdf.setFontSize(7.2)
    filtered.forEach((entry,index)=>{
      const balance=entry.total_plates===null?null:entry.total_plates-entry.distributed_plates
      const values=[prettyDate(entry.entry_date),entry.area,entry.food_name,entry.curry_name,number(entry.food_kg),number(entry.curry_kg),`${entry.total_plates??'—'} / ${entry.distributed_plates} / ${balance??'—'}`,String(entry.water_cans),entry.remarks||'—']
      const lines=values.map((value,columnIndex)=>pdf.splitTextToSize(value,columns[columnIndex].width-4))
      const lineCount=Math.max(1,...lines.map(item=>item.length))
      const rowHeight=Math.max(9,lineCount*3.7+3)
      if(y+rowHeight>bottomLimit){pdf.addPage();drawHeader();y=tableTop+headerHeight;pdf.setFont('helvetica','normal');pdf.setFontSize(7.2)}
      pdf.setFillColor(index%2===0?248:255,index%2===0?250:255,index%2===0?247:255);pdf.setDrawColor(222,228,221);pdf.rect(margin,y,pageWidth-margin*2,rowHeight,'FD')
      let x=margin
      columns.forEach((column,columnIndex)=>{if(columnIndex>0)pdf.line(x,y,x,y+rowHeight);pdf.setTextColor(45,52,44);pdf.text(lines[columnIndex],x+2,y+3.5);x+=column.width})
      y+=rowHeight
    })
    if(!filtered.length){pdf.setFillColor(248,250,247);pdf.setDrawColor(222,228,221);pdf.rect(margin,y,pageWidth-margin*2,12,'FD');pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.setTextColor(90,99,89);pdf.text('No entries match the selected report filters.',margin+3,y+7.5)}
    const pageCount=pdf.getNumberOfPages()
    for(let pageNumber=1;pageNumber<=pageCount;pageNumber++){pdf.setPage(pageNumber);pdf.setFont('helvetica','normal');pdf.setFontSize(7);pdf.setTextColor(115,123,113);pdf.text(`Meal Register - ${area} - ${range}`,margin,pageHeight-5);pdf.text(`Page ${pageNumber} of ${pageCount}`,pageWidth-margin,pageHeight-5,{align:'right'})}
    pdf.setProperties({title,subject:`${range} - ${area}`,creator:'Meal Register'})
    pdf.save(`meal-report-${mode}-${mode==='weekly'?from:month}.pdf`)
  }

  const reportStats=[['Food prepared',moneyless(totals.food,'kg'),Utensils],['Accompaniment',moneyless(totals.curry,'kg'),CookingPot],['Total plates',totalLabel,ClipboardList],['Distributed plates',totals.distributed.toLocaleString('en-IN'),Activity],['Balance plates',balanceLabel,Activity],['Water cans',totals.water.toLocaleString('en-IN'),Activity]] as const
  return <>
    <div className="page-heading"><div><p className="eyebrow">YOUR RECORDS, AT A GLANCE</p><h1>Reports</h1><p className="muted">Accurate totals for planning and review.</p></div>{allowExport&&<div className="export-actions"><button className="button secondary" onClick={()=>exportFile('xlsx')}><FileSpreadsheet size={16}/> Excel</button><button className="button primary" onClick={()=>exportFile('pdf')}><Download size={16}/> Export PDF</button></div>}</div>
    <div className="panel report-controls"><div className="segmented"><button className={mode==='weekly'?'selected':''} onClick={()=>setMode('weekly')}>Weekly</button><button className={mode==='monthly'?'selected':''} onClick={()=>setMode('monthly')}>Monthly</button></div><label className="report-area">Area<select value={area} onChange={e=>setArea(e.target.value)}><option>All areas</option>{AREAS.map(item=><option key={item}>{item}</option>)}</select></label>{mode==='weekly'?<div className="range-inputs"><label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><span className="week-definition"><CalendarDays size={14}/>Weeks run Monday - Sunday · India time</span></div>:<label className="month-report">Month<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>}</div>
    <div className="report-caption"><div><span className="caption-mark"/><span><b>{mode==='weekly'?'Weekly summary':'Monthly summary'}</b><small>{range} · {area}</small></span></div><span className="report-count">{totals.count} {totals.count===1?'entry':'entries'}</span></div>
    <section className="report-stats">{reportStats.map(([label,value,Icon])=><article className="report-stat panel" key={label}><div className="stat-top"><span>{label}</span><i><Icon size={17}/></i></div><strong>{value}</strong><small>in selected period</small></article>)}</section>
    <section className="panel report-breakdown"><div className="panel-heading"><div><h2>Entries in this period</h2><p>Plate values are shown as total · distributed · balance</p></div></div>{filtered.length?<div className="report-rows">{filtered.map(entry=>{const balance=entry.total_plates===null?null:entry.total_plates-entry.distributed_plates;return <div key={entry.id} className="report-row"><span className="report-date">{prettyDate(entry.entry_date)}</span><span className="area-tag"><i className="area-dot"/>{entry.area}</span><b>{entry.food_name}<small>with {entry.curry_name}</small></b><span>{entry.food_kg} kg <small>food</small></span><span>{entry.curry_kg} kg <small>curry</small></span><span className="report-plate-counts"><b>{entry.total_plates??'—'} · {entry.distributed_plates} · {balance??'—'}</b><small>Total · Distributed · Balance</small></span></div>})}</div>:<div className="empty-state"><div className="empty-icon"><BarChart3 size={19}/></div><b>No entries for this period</b><p>Try another date range or area.</p></div>}
      <div className="total-strip"><span>Total entries <b>{totals.count}</b></span><span>Food <b>{moneyless(totals.food,'kg')}</b></span><span>Accompaniment <b>{moneyless(totals.curry,'kg')}</b></span><span>Total plates <b>{totalLabel}</b></span><span>Distributed <b>{totals.distributed}</b></span><span>Balance <b>{balanceLabel}</b></span><span>Water <b>{totals.water}</b></span></div>
      {unknownNote&&<p className="plate-note">{unknownNote}</p>}
    </section><footer className="footnote">Report totals reflect the filters shown above. All dates use India Standard Time.</footer>
  </>
}
function Settings({options,onSave}:{options:Option[];onSave:(o:Partial<Option>&{name:string;category:Category})=>Promise<string>}) {const [draft,setDraft]=useState<Record<Category,string>>({food:'',curry:''});const [editing,setEditing]=useState<string|null>(null);const [names,setNames]=useState<Record<string,string>>({});const [error,setError]=useState('');const [busy,setBusy]=useState('');const lists:Category[]=['food','curry'];async function add(c:Category){const name=draft[c].trim();if(!name){setError(`Enter a ${c==='food'?'food item':'curry or accompaniment'} name.`);return}if(options.some(o=>o.category===c&&o.name.toLowerCase()===name.toLowerCase())){setError('That option already exists.');return}setBusy(c);setError('');const err=await onSave({name,category:c});if(err)setError(err);else setDraft(v=>({...v,[c]:''}));setBusy('')};async function update(o:Option,patch:Partial<Option>){const err=await onSave({...o,...patch,name:names[o.id]??o.name});if(err)setError(err);else{setEditing(null);setNames(v=>{const x={...v};delete x[o.id];return x})}}async function reorder(list:Option[],index:number,step:number){const target=index+step;if(target<0||target>=list.length)return;await update(list[index],{sort_order:list[target].sort_order});await update(list[target],{sort_order:list[index].sort_order})}return <><div className="page-heading"><div><p className="eyebrow">PERSONALIZE YOUR LISTS</p><h1>Dropdown settings</h1><p className="muted">Keep menu choices up to date for new entries.</p></div></div><div className="settings-notice"><ShieldCheck size={18}/><span><b>Historical records are preserved.</b> Renaming or deactivating an option will not change the saved name on earlier entries. Used options cannot be permanently deleted.</span></div>{error&&<div className="alert error"><CircleHelp size={16}/>{error}<button onClick={()=>setError('')}><X size={15}/></button></div>}<div className="settings-grid">{lists.map(category=>{const rows=options.filter(o=>o.category===category).sort((a,b)=>a.sort_order-b.sort_order||a.name.localeCompare(b.name));return <section className="panel option-panel" key={category}><div className="option-head"><div className="option-icon">{category==='food'?<Utensils size={18}/>:<CookingPot size={18}/>}</div><div><h2>{category==='food'?'Food items':'Accompaniments'}</h2><p>{category==='food'?'Main items served':'Curries and side dishes'}</p></div><span className="count-pill">{rows.length} options</span></div><div className="option-add"><input aria-label={`New ${category} option`} placeholder={category==='food'?'e.g. Rice':'e.g. Dal'} value={draft[category]} maxLength={80} onChange={e=>setDraft(v=>({...v,[category]:e.target.value}))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add(category)}}}/><button className="button primary small" disabled={busy===category} onClick={()=>add(category)}><Plus size={15}/>{busy===category?'Adding…':'Add'}</button></div><div className="option-list">{rows.map((o,i)=><div className={`option-row ${!o.active?'inactive':''}`} key={o.id}><div className="order-buttons"><button aria-label="Move up" disabled={i===0} onClick={()=>reorder(rows,i,-1)}>↑</button><button aria-label="Move down" disabled={i===rows.length-1} onClick={()=>reorder(rows,i,1)}>↓</button></div>{editing===o.id?<input className="inline-edit" autoFocus value={names[o.id]??o.name} maxLength={80} onChange={e=>setNames(v=>({...v,[o.id]:e.target.value}))} onKeyDown={e=>{if(e.key==='Enter')update(o,{});if(e.key==='Escape')setEditing(null)}}/>:<div className="option-name"><b>{o.name}</b>{!o.active&&<span>Inactive</span>}</div>}<div className="option-actions">{editing===o.id?<><button className="link-action" onClick={()=>update(o,{})}>Save</button><button className="link-action muted-link" onClick={()=>setEditing(null)}>Cancel</button></>:<><button className="link-action" onClick={()=>{setEditing(o.id);setNames(v=>({...v,[o.id]:o.name}))}}>Rename</button><button className={`toggle ${o.active?'on':''}`} role="switch" aria-checked={o.active} aria-label={`${o.active?'Deactivate':'Activate'} ${o.name}`} onClick={()=>update(o,{active:!o.active})}><i/></button></>}</div></div>)}{!rows.length&&<div className="option-empty"><div className="empty-icon"><Plus size={17}/></div><b>No {category==='food'?'food items':'accompaniments'} yet</b><p>Add an option above to make it available in entry forms.</p></div>}</div><div className="option-foot"><span><span className="active-dot"/> Available</span><span><span className="inactive-dot"/> Inactive</span></div></section>})}</div><div className="settings-footnote"><CircleHelp size={15}/> Options used by entries cannot be deleted. Deactivation keeps them out of new-entry dropdowns.</div></> }

function TeamAccess({currentUserId}:{currentUserId:string}) {
  const [members,setMembers]=useState<StaffProfile[]>([])
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [success,setSuccess]=useState('')
  const [expanded,setExpanded]=useState<string|null>(null)
  const [drafts,setDrafts]=useState<Record<string,StaffPermissions>>({})
  const [names,setNames]=useState<Record<string,string>>({})
  const [addOpen,setAddOpen]=useState(false)
  const [email,setEmail]=useState('')
  const [displayName,setDisplayName]=useState('')
  const [role,setRole]=useState<UserRole>('staff')

  const loadMembers=useCallback(async()=>{
    if(!supabase)return
    setLoading(true);setError('')
    const {data,error:loadError}=await supabase.from('meal_register_users').select('user_id,email,display_name,role,active,permissions,created_at').order('created_at')
    if(loadError)setError(loadError.message)
    else setMembers((data||[]) as StaffProfile[])
    setLoading(false)
  },[])
  useEffect(()=>{void loadMembers()},[loadMembers])

  async function explainEdgeError(error:{message:string;context?:unknown}) {
    if(error.context instanceof Response){
      try{const body=await error.context.clone().json() as {error?:unknown};if(typeof body.error==='string')return body.error}catch{/* Use SDK error text for non-JSON responses. */}
    }
    return error.message
  }
  async function addMember(ev:FormEvent){
    ev.preventDefault();if(!supabase)return
    setBusy(true);setError('');setSuccess('')
    const {data,error:invokeError}=await supabase.functions.invoke('admin-invite',{body:{email:email.trim(),display_name:displayName.trim(),role}})
    if(invokeError)setError(await explainEdgeError(invokeError))
    else if(data?.error)setError(data.error)
    else{setSuccess(data?.message||'Team member added.');setEmail('');setDisplayName('');setAddOpen(false);await loadMembers()}
    setBusy(false)
  }
  function openMember(member:StaffProfile){
    if(member.role==='admin')return
    if(expanded===member.user_id){setExpanded(null);return}
    setExpanded(member.user_id)
    setDrafts(current=>({...current,[member.user_id]:JSON.parse(JSON.stringify(member.permissions||DEFAULT_STAFF_PERMISSIONS))}))
    setNames(current=>({...current,[member.user_id]:member.display_name||member.email?.split('@')[0]||'Staff member'}))
  }
  function togglePermission(userId:string,group:'modules'|'actions',key:string,value:boolean){
    setDrafts(current=>{
      const next=JSON.parse(JSON.stringify(current[userId]||DEFAULT_STAFF_PERMISSIONS)) as StaffPermissions
      if(group==='modules')next.modules[key as keyof StaffPermissions['modules']]=value
      else next.actions[key as keyof StaffPermissions['actions']]=value
      if(group==='modules'&&key==='entries'&&!value){next.actions.edit=false;next.actions.delete=false}
      if(group==='modules'&&key==='reports'&&!value)next.actions.export=false
      if(group==='actions'&&key==='view'&&!value){next.actions.edit=false;next.actions.delete=false;next.actions.export=false}
      if(group==='actions'&&(key==='edit'||key==='delete')&&value){next.modules.entries=true;next.actions.view=true}
      if(group==='actions'&&key==='export'&&value){next.modules.reports=true;next.actions.view=true}
      return {...current,[userId]:next}
    })
  }
  async function updateMember(member:StaffProfile,patch:{active?:boolean;remove?:boolean}={}){
    if(!supabase)return
    if(patch.remove&&!window.confirm(`Permanently delete ${member.display_name||member.email||'this staff member'}'s Supabase account? They will no longer be able to sign in. Meal records will be kept.`))return
    setBusy(true);setError('');setSuccess('')
    const body=patch.remove?{action:'delete',user_id:member.user_id}:{action:'update',user_id:member.user_id,active:patch.active??member.active,display_name:names[member.user_id]??member.display_name??member.email?.split('@')[0]??'Staff member',permissions:drafts[member.user_id]||member.permissions}
    const {data,error:invokeError}=await supabase.functions.invoke('admin-team',{body})
    if(invokeError)setError(await explainEdgeError(invokeError))
    else if(data?.error)setError(data.error)
    else{setSuccess(data?.message||'Team profile updated.');if(patch.remove)setExpanded(null);await loadMembers()}
    setBusy(false)
  }
  async function promoteMember(member:StaffProfile){
    if(!supabase||!member.email)return
    if(!window.confirm(`Promote ${member.display_name||member.email} to administrator? Administrators have full access and can manage other team members.`))return
    setBusy(true);setError('');setSuccess('')
    const {data,error:invokeError}=await supabase.functions.invoke('admin-invite',{body:{email:member.email,display_name:member.display_name||member.email.split('@')[0],role:'admin'}})
    if(invokeError)setError(await explainEdgeError(invokeError))
    else if(data?.error)setError(data.error)
    else{setSuccess(`${member.display_name||member.email} is now an administrator.`);setExpanded(null);await loadMembers()}
    setBusy(false)
  }

  const moduleLabels:[keyof StaffPermissions['modules'],string][]=[['dashboard','Dashboard'],['entries','Add entry & register'],['reports','Reports'],['dropdowns','Dropdown settings'],['team','Team access · admins only']]
  const actionLabels:[keyof StaffPermissions['actions'],string][]=[['view','View'],['create','Create'],['edit','Edit'],['delete','Delete'],['export','Export'],['manage','Manage']]
  const admins=members.filter(member=>member.role==='admin')
  const staff=members.filter(member=>member.role==='staff')

  return <>
    <div className="page-heading team-page-heading"><div><p className="eyebrow">PEOPLE & PERMISSIONS</p><h1>Staff accounts & access</h1><p className="muted">Manage who can use the meal register and what they can do.</p></div><button className="button secondary" onClick={()=>{setAddOpen(v=>!v);setError('');setSuccess('')}}><UserPlus size={16}/>{addOpen?'Close':'Add staff profile'}</button></div>
    <section className="panel staff-access-panel">
      <div className="staff-panel-heading"><div className="staff-title-icon"><ShieldCheck size={19}/></div><div><h2>Team profiles</h2><p>Access settings apply to this register on every device.</p></div></div>
      {addOpen&&<form className="staff-add-form" onSubmit={addMember}><label>Full name<input required maxLength={80} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Staff member name"/></label><label>Email address<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label><label>Access level<select value={role} onChange={e=>setRole(e.target.value as UserRole)}><option value="staff">Staff</option><option value="admin">Administrator</option></select></label><button className="button primary" disabled={busy}>{busy?'Saving…':role==='admin'?'Add administrator':'Add staff member'}<ArrowRight size={16}/></button></form>}
      {error&&<div className="team-feedback error"><CircleHelp size={16}/>{error}</div>}{success&&<div className="team-feedback success"><Check size={16}/>{success}</div>}
      {loading?<div className="team-list-state"><span className="spinner"/>Loading team profiles…</div>:members.length===0?<div className="team-list-state"><Users size={20}/><b>No team profiles yet</b><span>Add a staff profile to begin sharing register access.</span></div>:<div className="staff-list">
        {admins.map(member=><div className="staff-row admin-row" key={member.user_id}><div className="staff-avatar">{(member.display_name||member.email||'A').slice(0,2).toUpperCase()}</div><div className="staff-identity"><b>{member.display_name||member.email||'Administrator'} <span>· Admin</span></b><small>{member.email||'Administrator controls always enabled'}</small></div><span className="staff-status active">Active</span><span className="admin-always">Admin controls always enabled</span></div>)}
        {staff.map(member=>{const isOpen=expanded===member.user_id;const permissions=drafts[member.user_id]||member.permissions||DEFAULT_STAFF_PERMISSIONS;return <article className={`staff-profile ${isOpen?'expanded':''}`} key={member.user_id}>
          <button className="staff-row staff-row-button" aria-expanded={isOpen} onClick={()=>openMember(member)}><span className="staff-avatar">{(member.display_name||member.email||'S').slice(0,2).toUpperCase()}</span><span className="staff-identity"><b>{member.display_name||member.email?.split('@')[0]||'Staff member'}</b><small>{member.email||'No email saved'} · {Object.values(permissions.modules).filter(Boolean).length} modules · {Object.values(permissions.actions).filter(Boolean).length} actions enabled</small></span><span className={`staff-status ${member.active?'active':'inactive'}`}>{member.active?'Active':'Disabled'}</span>{isOpen?<ChevronUp size={17}/>:<ChevronDown size={17}/>}</button>
          {isOpen&&<div className="staff-detail"><div className="staff-detail-title"><div><h3>Module access</h3><p>Choose screens available after sign-in.</p></div><label className="rename-field">Profile name<input maxLength={80} value={names[member.user_id]??member.display_name??''} onChange={e=>setNames(v=>({...v,[member.user_id]:e.target.value}))}/></label></div><div className="permission-grid module-grid">{moduleLabels.map(([key,label])=><label className="permission-check" key={key}><input type="checkbox" checked={permissions.modules[key]} disabled={key==='team'} onChange={e=>togglePermission(member.user_id,'modules',key,e.target.checked)}/><span>{label}</span></label>)}</div><div className="staff-detail-title action-title"><div><h3>Allowed actions</h3><p>Permissions apply across enabled modules.</p></div></div><div className="permission-grid action-grid">{actionLabels.map(([key,label])=><label className="permission-check" key={key}><input type="checkbox" checked={permissions.actions[key]} onChange={e=>togglePermission(member.user_id,'actions',key,e.target.checked)}/><span>{label}</span></label>)}</div><div className="staff-detail-footer"><button className="button danger-soft" disabled={busy||member.user_id===currentUserId} onClick={()=>void updateMember(member,{remove:true})}><Trash2 size={15}/>Delete staff account</button><div><button className="button secondary" disabled={busy||member.user_id===currentUserId} onClick={()=>void updateMember(member,{active:!member.active})}>{member.active?<EyeOff size={15}/>:<Eye size={15}/>} {member.active?'Disable account':'Enable account'}</button><button className="button secondary" disabled={busy||!member.active||member.user_id===currentUserId} onClick={()=>void promoteMember(member)}><ShieldCheck size={15}/>Promote to admin</button><button className="button primary" disabled={busy} onClick={()=>void updateMember(member)}>{busy?'Saving…':'Save access'}</button></div></div></div>}
        </article>})}
      </div>}
      <p className="staff-footnote">Disabling blocks register access across devices. Deleting a staff account removes its Supabase login but keeps historical meal records.</p>
    </section>
  </>
}
function Loading(){return <div className="loading-panel panel"><div className="spinner"/><b>Loading your register</b><p>Fetching your latest records…</p></div>}

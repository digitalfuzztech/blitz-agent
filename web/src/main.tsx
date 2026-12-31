import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { api, pretty, remember, restore, screenshot, snapshots } from './api'
import type { Conversation, Delivery, Project, Proposal, Provider, Snapshot, Task, Thread } from './api'
import './style.css'

const seconds=(ms:number)=>new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(ms/1000)+'s'
const last=(id?:string)=>id?.slice(-8)??'—'
const taskLabel=(state:string)=>state==='succeeded'?'Completed':pretty(state)
const tones:Record<string,string>={succeeded:'good',failed:'bad',cancelled:'muted',blocked:'bad',awaiting_review:'warn',running:'live',verifying:'live',PASS:'good',FAIL:'bad'}

function Brand() {return <span className="brand"><span className="mark" aria-hidden="true">ϟ</span><span>Blitz<span className="brand-light"> Agent</span></span></span>}
function Status({value}:{value:string}) {return <span className={'status '+(tones[value]??'muted')}><i/>{taskLabel(value)}</span>}
function Modal({title,children,close}:{title:string;children:ReactNode;close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close()},[])
  return <dialog ref={ref} onCancel={event=>{event.preventDefault();close()}}><div className="modal-head"><h2>{title}</h2><button className="icon" aria-label="Close dialog" onClick={close}>×</button></div>{children}</dialog>
}
function Asset({url,width,height}:{url:string;width:number;height:number}) {
  const [source,setSource]=useState('')
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    let local=''
    setSource('');setFailed(false)
    screenshot(url,controller.signal).then(blob=>{
      if(!controller.signal.aborted) {local=URL.createObjectURL(blob);setSource(local)}
    }).catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>{controller.abort();if(local)URL.revokeObjectURL(local)}
  },[url])
  return <figure>{source?<img src={source} alt={`Verified application at ${width} by ${height}`}/>:
    <div className="quiet">{failed?'Evidence unavailable':'Loading screenshot…'}</div>}
    <figcaption>{width} × {height}</figcaption></figure>
}

function App() {
  const [ready,setReady]=useState(false)
  const [booting,setBooting]=useState(true)
  const [connected,setConnected]=useState(false)
  const [light,setLight]=useState(localStorage.getItem('blitz.theme')==='light')
  const [sidebar,setSidebar]=useState(()=>!matchMedia('(max-width: 600px)').matches)
  const [panel,setPanel]=useState(false)
  const [projects,setProjects]=useState<Project[]>([])
  const [projectsLoaded,setProjectsLoaded]=useState(false)
  const [projectId,setProjectId]=useState('')
  const [conversationId,setConversationId]=useState('')
  const [threads,setThreads]=useState<Conversation[]>([])
  const [loadedThread,setThread]=useState<Thread>()
  const [selected,setSelected]=useState('')
  const [loadedDelivery,setDelivery]=useState<Delivery>()
  const [feed,setFeed]=useState<Snapshot>({tasks:[],scheduler:{state:'idle'}})
  const [editing,setEditing]=useState('')
  const [title,setTitle]=useState('')
  const [request,setRequest]=useState('')
  const [module,setModule]=useState<'add'|'account'|'project'|'conversation'|''>('')
  const [proposal,setProposal]=useState<{value:Proposal;kind:'onboard'|'task';root?:string}>()
  const [action,setAction]=useState<{mode:'review'|'effects'|'resume'|'cancel'|'run';decision?:'approve'|'reject';task:Task}>()
  const [note,setNote]=useState('')
  const [provider,setProvider]=useState<Provider>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [reload,setReload]=useState(0)
  const [pathInput,setPathInput]=useState('')
  const [selection,setSelection]=useState('')
  const [kind,setKind]=useState('existing')
  const [budget,setBudget]=useState(15)
  const [repairs,setRepairs]=useState(1)
  const [provision,setProvision]=useState(false)
  const [browser,setBrowser]=useState(false)
  const [skill,setSkill]=useState(true)
  const [exclude,setExclude]=useState(false)
  const [fileView,setFileView]=useState<{path:string;text:string|null;operation:string}>()
  const [preview,setPreview]=useState('')
  const fileRef=useRef<HTMLInputElement>(null)
  const thread=loadedThread?.id===conversationId?loadedThread:undefined
  const delivery=loadedDelivery?.id===selected && loadedDelivery.projectId===projectId?loadedDelivery:undefined
  const project=projects.find(item=>item.id===projectId)
  const turns=feed.tasks.filter(task=>task.projectId===projectId).reverse()
  const active=turns.find(task=>task.ownershipHeld)
  const task=turns.find(item=>item.id===selected)
  const conversationKey=projectId+'/conversations/'+conversationId
  const taskUrl=(id:string)=>'/api/projects/'+projectId+'/tasks/'+id
  function operation(fn:()=>Promise<void>) {
    setError('');setBusy(true)
    void fn().catch(cause=>setError(cause instanceof Error?cause.message:'Local action failed')).finally(()=>setBusy(false))
  }

  useEffect(()=>{
    function lock(){setReady(false);setConnected(false)}
    window.addEventListener('blitz-session-ended',lock)
    const bootstrap=location.hash.slice(1)
    if(bootstrap) {
      history.replaceState(null,'',location.pathname)
      api<{session:string;csrf:string}>('/api/session',{bootstrap}).then(value=>{remember(value);setReady(true)})
        .catch(()=>setError('This launch link has expired or was already used.')).finally(()=>setBooting(false))
    } else {setReady(restore());setBooting(false)}
    return ()=>window.removeEventListener('blitz-session-ended',lock)
  },[])
  useEffect(()=>{
    document.documentElement.dataset.theme=light?'light':'dark'
    localStorage.setItem('blitz.theme',light?'light':'dark')
  },[light])
  useEffect(()=>{
    if(!ready)return
    const abort=new AbortController()
    void snapshots(abort.signal,setFeed,setConnected)
    return ()=>abort.abort()
  },[ready])
  useEffect(()=>{
    if(!ready)return
    const abort=new AbortController()
    api<Project[]>('/api/projects',undefined,abort.signal).then(data=>{
      setProjects(data)
      setProjectsLoaded(true)
      setProjectId(current=>data.some(project=>project.id===current)?current:
        data.find(project=>project.id===localStorage.getItem('blitz.project'))?.id??data[0]?.id??'')
    }).catch(()=>{if(!abort.signal.aborted){setProjectsLoaded(true);setError('Project registry is unavailable.')}})
    return ()=>abort.abort()
  },[ready,reload])
  useEffect(()=>{
    if(!ready||!projectId)return
    const abort=new AbortController()
    localStorage.setItem('blitz.project',projectId)
    api<Conversation[]>('/api/projects/'+projectId+'/conversations',undefined,abort.signal).then(data=>{
      setThreads(data)
      setConversationId(current=>data.some(conversation=>conversation.id===current)?current:
        data.find(conversation=>conversation.id===localStorage.getItem('blitz.conversation.'+projectId))?.id??data[0]?.id??'')
    }).catch(()=>{if(!abort.signal.aborted)setError('Conversation history is unavailable.')})
    return ()=>abort.abort()
  },[ready,projectId,reload])
  useEffect(()=>{
    if(!ready||!projectId||!conversationId)return
    const abort=new AbortController()
    localStorage.setItem('blitz.conversation.'+projectId,conversationId)
    api<Thread>('/api/projects/'+conversationKey,undefined,abort.signal).then(setThread)
      .catch(()=>{if(!abort.signal.aborted)setError('Conversation could not be loaded.')})
    return ()=>abort.abort()
  },[ready,projectId,conversationId,reload,feed.operation,feed.operationIssue])
  useEffect(()=>{
    if(!ready||!projectId||!selected||!panel)return
    const abort=new AbortController()
    api<Delivery>(taskUrl(selected),undefined,abort.signal).then(setDelivery)
      .catch(()=>{if(!abort.signal.aborted)setError('Delivery evidence could not be loaded.')})
    return ()=>abort.abort()
  },[ready,projectId,selected,task?.state,task?.phase,task?.quality.length,panel,reload])
  useEffect(()=>{
    if(!ready||module!=='account')return
    const abort=new AbortController()
    api<Provider>('/api/provider',undefined,abort.signal).then(setProvider)
      .catch(()=>{if(!abort.signal.aborted)setError('Account status unavailable.')})
    return ()=>abort.abort()
  },[ready,module])
  function switchProject(id:string) {
    if(id===projectId)return
    setProjectId(id);setThreads([]);setConversationId('');setThread(undefined);setSelected('');setDelivery(undefined);setPreview('')
    if(matchMedia('(max-width: 600px)').matches)setSidebar(false)
    setRequest('');setExclude(false);setError('')
  }
  function selectThread(id:string) {
    if(id===conversationId)return
    setConversationId(id);setThread(undefined);setSelected('');setDelivery(undefined);setRequest('');setExclude(false)
    if(matchMedia('(max-width: 600px)').matches)setSidebar(false)
  }
  function newThread(rename=false) {
    setEditing(rename?conversationId:'');setTitle(rename?thread?.title??'':'');setModule('conversation')
  }
  function selectTask(id:string) {setSelected(id);setDelivery(undefined);setPreview('');setPanel(true)}
  function proposeTask(verifyOnly=false) {
    operation(async()=>{
      const value=await api<Proposal>('/api/projects/'+conversationKey+'/task',{request,verifyOnly,acknowledgeAttachments:exclude})
      setProposal({value,kind:'task'})
    })
  }
  function ask(mode:NonNullable<typeof action>['mode'],decision?:'approve'|'reject') {
    if(!task)return
    setNote('');setAction({mode,task,decision})
  }
  function applyAction() {
    if(!action)return
    const {task,mode,decision}=action
    operation(async()=>{
      await api(taskUrl(task.id)+'/'+mode,mode==='run'?{approved:true,revision:task.revision,contractHash:task.contractHash}:
        {approved:true,revision:task.revision,contractHash:task.contractHash,runId:task.runId,executionId:task.executionId,decision,reason:note})
      setAction(undefined);setReload(value=>value+1)
    })
  }
  const problem=error && <div className="error" role="alert">{error}<button className="icon" aria-label="Dismiss error" onClick={()=>setError('')}>×</button></div>
  if(!ready) return <div className="entry"><Brand/><div className="entry-card"><span className="eyebrow">LOCAL WORKSPACE</span>
    <h1>{booting?'Connecting your workspace':'Open your local workspace'}</h1>
    <p>{booting?'Establishing the local operator session.':'Start the Blitz Agent launcher and open its one-time link in this browser.'}</p>{problem}</div></div>

  return <div className={'layout '+(sidebar?'with-sidebar ':'')+(panel?'with-panel':'')}>
    <aside className="sidebar" aria-label="Workspace navigation">
      <div className="sidebar-head"><Brand/><button className="icon" aria-label="Collapse navigation" onClick={()=>setSidebar(false)}>‹</button></div>
      <div className="sidebar-body">
        <div className="nav-label"><span>PROJECTS</span><button className="icon small" title="Add project" aria-label="Add project" onClick={()=>{setPathInput('');setSelection('');setModule('add')}}>+</button></div>
        {!projects.length&&<div className="quiet">No projects yet</div>}
        <nav aria-label="Projects">{projects.map(item=><button key={item.id} className={'nav-item '+(projectId===item.id?'current':'')}
          aria-current={projectId===item.id?'page':undefined} onClick={()=>switchProject(item.id)}>
          <span className="project-icon" aria-hidden="true">{item.name.slice(0,2).toUpperCase()}</span><span>{item.name}</span>
          {item.status==='valid'&&<span className="dot"/>}</button>)}</nav>
        {project&&<><div className="nav-label conversation-label"><span>CONVERSATIONS</span><button className="icon small" aria-label="New conversation" title="New conversation" onClick={()=>newThread()}>+</button></div>
          {!threads.length&&<div className="quiet">No conversations yet</div>}
          <nav aria-label="Conversations">{threads.map(item=><button key={item.id} className={'nav-item conversation '+(item.id===conversationId?'current':'')}
            aria-current={item.id===conversationId?'page':undefined} onClick={()=>selectThread(item.id)}><span aria-hidden="true">◫</span><span>{item.title}</span></button>)}</nav></>}
      </div>
      <div className="sidebar-footer"><div className="presence"><i className={connected?'online':''}/>{connected?'Controller connected':'Reconnecting'}</div>
        <button className="nav-item" onClick={()=>setModule('account')}><span aria-hidden="true">⚙</span>Account & provider</button></div>
    </aside>
    <main className="workspace">
      <header className="topbar">
        <div className="crumb"><button className="icon" aria-label="Toggle navigation" onClick={()=>setSidebar(value=>!value)}>☰</button>
          <span>{project?.name??'Workspace'}</span>{thread&&<><span className="slash">/</span><button className="crumb-title" title="Rename conversation" onClick={()=>newThread(true)}>{thread.title}</button></>}</div>
        <div className="bar-actions">
          <button className="icon" title="Account & provider" aria-label="Account settings" onClick={()=>setModule('account')}>⚙</button>
          <button className="icon" title="Toggle theme" aria-label="Toggle theme" onClick={()=>setLight(value=>!value)}>{light?'☾':'☼'}</button>
          <button className={'icon '+(panel?'pressed':'')} title="Task inspector" aria-label="Toggle task inspector" onClick={()=>setPanel(value=>!value)}>▥</button>
        </div>
      </header>
      {!module&&!proposal&&!action&&!fileView&&problem}
      <div className="workspace-content">
        {!projectsLoaded?<section className="hero" role="status">Loading projects…</section>:
        !project?<section className="hero"><span className="hero-icon">ϟ</span><p className="eyebrow">BLITZ AGENT</p>
          <h1>Your development workspace</h1><p>Register a local project to start a reviewed development workflow.</p>
          <button className="primary" onClick={()=>setModule('add')}>Add project <span aria-hidden="true">↗</span></button></section>:
          <div className="conversation-space">
            <div className="project-bar"><button onClick={()=>setModule('project')} className="project-link"><span className="project-icon">{project.name.slice(0,2).toUpperCase()}</span><span><b>{project.name}</b><small>{project.stack.join(' · ')||'Project configuration'} </small></span><span aria-hidden="true">↗</span></button>
              <Status value={active?.state??project.status}/></div>
            {conversationId&&!thread?<section className="hero" role="status">Loading conversation…</section>:
            !thread?.requests.length&&<section className="hero">
              <span className="hero-icon">ϟ</span><p className="eyebrow">DEVELOPMENT WORKSPACE</p>
              <h1>{thread?'What are we building?':'Start a conversation'}</h1>
              <p>{thread?'Describe the change, constraints, and what should pass. You’ll review the execution scope before dispatch.':'Keep requirements, tasks, and delivery evidence together in this project.'}</p>
              {!thread&&<button className="primary" onClick={()=>newThread()}>New conversation <span aria-hidden="true">+</span></button>}
              {turns.length>0&&<button className="ghost" onClick={()=>selectTask(turns[0].id)}>Inspect latest task <span aria-hidden="true">↗</span></button>}
            </section>}
            {thread?.requests.map(item=>{
              const related=turns.find(task=>task.id===item.id)
              return <article className="turn" key={item.id}><div className="turn-label"><span className="avatar">Y</span><b>You</b><time>{new Date(item.created).toLocaleString()}</time></div>
                <div className="requirement">{item.text}</div>
                <button className="task-link" disabled={!related} onClick={()=>selectTask(item.id)}>
                  <span>{related?'Task '+last(item.id):item.issue?pretty(item.issue):'Preparing approved task'}</span>
                  <Status value={related?.state??item.status}/><span aria-hidden="true">↗</span></button></article>
            })}
          </div>}
      </div>
      {project&&thread&&thread.id===conversationId&&<footer className="compose-container">
        {thread.attachments.length>0&&<div className="attachments">
          {thread.attachments.map(item=><span className="chip" key={item.id}>{item.name} · Stored only</span>)}
          <label><input type="checkbox" checked={exclude} onChange={event=>setExclude(event.target.checked)}/> Submit text without attachments</label></div>}
        <form className="composer" onSubmit={event=>{event.preventDefault();proposeTask()}}>
          <textarea aria-label="Development requirement" rows={3} maxLength={6000}
            placeholder="Describe the change you want to make…" value={request} onChange={event=>setRequest(event.target.value)}/>
          <div className="composer-actions"><div>
            <input type="file" accept=".png,.jpg,.jpeg,.pdf,.txt,.md" className="visually-hidden" aria-label="Attach reference" ref={fileRef}
              onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;operation(async()=>{
                if(file.size>2*1024*1024)throw new Error('Attachments are limited to 2 MiB.')
                const bytes=new Uint8Array(await file.arrayBuffer())
                let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
                setThread(await api<Thread>('/api/projects/'+conversationKey+'/attachment',{name:file.name,base64:btoa(str)}))
              })}}/>
            <button type="button" className="ghost" onClick={()=>fileRef.current?.click()} disabled={busy} title="Store a reference for this conversation">＋ Reference</button>
            <button type="button" className="ghost" onClick={()=>proposeTask(true)} disabled={busy}>Verify project</button></div>
            <button className="primary" type="submit" disabled={busy||!request.trim()}>Review request <span aria-hidden="true">↑</span></button></div>
        </form>
        <p className="compose-caption">One managed execution at a time <span>·</span> Local workspace</p>
      </footer>}
    </main>
    {panel&&<aside className="inspector" aria-label="Task inspector"><div className="panel-title"><h2>Task inspector</h2><button className="icon" aria-label="Close inspector" onClick={()=>setPanel(false)}>×</button></div>
      {!turns.length?<div className="quiet panel-empty">Project tasks will appear here after approval.</div>:
        <div className="task-list">{turns.map(item=><button key={item.id} className={'task-row '+(selected===item.id?'chosen':'')} onClick={()=>selectTask(item.id)}>
          <code>{last(item.id)}</code><Status value={item.state}/></button>)}</div>}
      {task&&<div className="task-detail">
        <div className="eyebrow">EXECUTION</div><h3>{taskLabel(task.state)}</h3>
        {task.state==='running'&&task.repairs>0&&<p className="quiet">Repair attempt {task.repairs} is active.</p>}
        <dl><dt>Task</dt><dd><code>{task.id}</code></dd><dt>Execution</dt><dd><code>{task.executionId??'—'}</code></dd>
          <dt>Phase</dt><dd>{task.phase?pretty(task.phase):'—'}</dd><dt>Active time</dt><dd>{seconds(task.elapsedMs)} {task.approvedLimits&&' / '+task.approvedLimits.maxRunSeconds+'s'}</dd>
          <dt>Repairs</dt><dd>{task.repairs} {task.approvedLimits&&' / '+task.approvedLimits.maxRepairCycles}</dd>
          <dt>Delegation</dt><dd>{project?.delegation?pretty(project.delegation):'Unavailable'}</dd>
          {task.delegated&&<><dt>Specialists observed</dt><dd>{task.delegated.spawned??'—'} spawned · {task.delegated.completed??'—'} completed</dd></>}</dl>
        {task.scheduling.action&&<p className="quiet">{task.scheduling.action}</p>}
        {task.lastScheduleIssue&&<p className="quiet" role="status">{pretty(task.lastScheduleIssue.code)}</p>}
        {feed.operationIssue?.taskId===task.id&&<p className="quiet">{pretty(feed.operationIssue.code)}</p>}
        {delivery?.investigation&&<p className="quiet">{delivery.investigation}</p>}
        {task.usage.observations.length>0?<section className="details-section"><h4>Observed token usage</h4>{task.usage.observations.map((row,index)=><dl key={index}>
          <dt>Run</dt><dd>{last(row.executionId)} · {pretty(row.phase)}</dd>
          {Object.entries(row.tokens).map(([key,value])=><div className="list-pair" key={key}><dt>{pretty(key)}</dt><dd>{value.toLocaleString()}</dd></div>)}</dl>)}</section>:
          <p className="quiet">No token observations recorded.</p>}
        {(delivery?.gates.length||task.quality.length)>0&&<section className="details-section"><h4>Verification</h4>
          {(delivery?.gates??task.quality.map(gate=>({id:gate.gate,status:gate.status,screenshots:[]}))).map((gate,index)=><div className="gate" key={gate.id}>
            <div><span>{pretty(gate.id)}</span><Status value={gate.status}/></div>
            {gate.screenshots.map(shot=><Asset key={shot.sha256} url={taskUrl(task.id)+`/screen/${index}/${shot.index}`} width={shot.width} height={shot.height}/>)}</div>)}</section>}
        {delivery?.changedFiles.length? <section className="details-section"><h4>Verified changes</h4>
          {delivery.changedFiles.map(file=><button className="file-row" key={file.path} onClick={()=>operation(async()=>setFileView(
            await api(taskUrl(task.id)+'/file',{path:file.path})))}><code>{file.path}</code><span>{file.operation}</span></button>)}</section>:null}
        {delivery?.transitions.length? <details className="details-section"><summary>Controller activity</summary>
          {delivery.transitions.map((event,index)=><p key={index}><b>{taskLabel(event.to)}</b> · {event.reason}</p>)}</details>:null}
        <p className="quiet">The managed CLI provides structured activity. Live assistant text and provider account balances are unavailable here.</p>
        <div className="stack-actions">
          {['queued','ready'].includes(task.state)&&<button className="primary" onClick={()=>ask('run')}>Run queued task</button>}
          {task.state==='awaiting_review'&&<><button className="primary" onClick={()=>ask('review','approve')}>Approve delivery</button><button onClick={()=>ask('review','reject')}>Reject delivery</button></>}
          {task.scheduling.state==='quality-recovery-candidate'&&<button onClick={()=>ask('resume')}>Continue verified gates</button>}
          {task.scheduling.state==='held'&&<button onClick={()=>ask('effects')}>Review uncertain effects</button>}
          {task.ownershipHeld&&feed.operation===task.id&&<button onClick={()=>ask('cancel')}>Request cancellation</button>}
          {Boolean(delivery?.preview)&&<button onClick={()=>operation(async()=>{
            const result=await api<{url:string}>(taskUrl(task.id)+'/preview',{approved:true,revision:task.revision,contractHash:task.contractHash,runId:task.runId,executionId:task.executionId})
            setPreview(result.url)
          })}>Prepare verified preview</button>}
          {preview&&<a className="preview-link" href={preview} target="_blank" rel="noreferrer noopener">Open local preview ↗</a>}
        </div>
      </div>}
    </aside>}
    {module==='add'&&<Modal title="Add project" close={()=>setModule('')}><form className="form" onSubmit={event=>{event.preventDefault();operation(async()=>{
      const value=await api<Proposal>('/api/onboarding',{path:pathInput,selection:selection||undefined,kind,
        seconds:budget*60,repairs,provision,browser,skill})
      setModule('');setProposal({value,kind:'onboard',root:pathInput})
    })}}>
      <label>Local folder<div className="inline"><input required value={pathInput} onChange={event=>{setPathInput(event.target.value);setSelection('')}} placeholder="D:\Programming\my-project"/>
        <button type="button" disabled={busy} onClick={()=>operation(async()=>{
          const picked=await api<{id?:string;path?:string}>('/api/folder',{})
          if(picked.id&&picked.path){setPathInput(picked.path);setSelection(picked.id)}
        })}>Browse…</button></div></label>
      <label>Project source<select value={kind} onChange={event=>{
        const value=event.target.value;setKind(value);setProvision(value==='react');setBrowser(value==='react')
      }}><option value="existing">Existing application</option><option value="node">Empty folder · Node.js</option><option value="react">Empty folder · React / Vite / TypeScript</option></select></label>
      <div className="inline"><label>Runtime (minutes)<input type="number" min={3} max={60} value={budget} onChange={event=>setBudget(Number(event.target.value))}/></label>
        <label>Eligible repairs<select value={repairs} onChange={event=>setRepairs(Number(event.target.value))}><option value={0}>0</option><option value={1}>1</option></select></label></div>
      <label className="check"><input type="checkbox" checked={provision} onChange={event=>setProvision(event.target.checked)}/> Allow locked public npm provisioning</label>
      <label className="check"><input type="checkbox" checked={browser} onChange={event=>setBrowser(event.target.checked)}/> Allow supervised host Edge verification for trusted static output</label>
      {kind==='react'&&<label className="check"><input type="checkbox" checked={skill} onChange={event=>setSkill(event.target.checked)}/> Include reviewed responsive-interface skill</label>}
      {problem}<div className="modal-actions"><button className="primary" disabled={busy}>Inspect & review</button></div></form></Modal>}
    {module==='conversation'&&<Modal title={editing?'Rename conversation':'New conversation'} close={()=>setModule('')}><form className="form"
      onSubmit={(event:FormEvent)=>{event.preventDefault();operation(async()=>{
        const result=await api<Conversation>('/api/projects/'+projectId+'/conversations'+(editing?'/'+editing+'/title':''),{title})
        setThread(undefined);setConversationId(result.id);setReload(value=>value+1);setModule('')
      })}}><label>Title<input required maxLength={100} value={title} onChange={event=>setTitle(event.target.value)} placeholder="e.g. Improve the catalogue"/></label>
      {problem}<div className="modal-actions"><button className="primary" disabled={busy}>Save conversation</button></div></form></Modal>}
    {module==='project'&&project&&<Modal title={project.name} close={()=>setModule('')}><div className="form"><dl>
      <dt>Location</dt><dd>{project.location}</dd><dt>Worktree</dt><dd>{project.worktree??'Unavailable'}</dd>
      <dt>Stack</dt><dd>{project.stack.join(', ')||'Undeclared'}</dd><dt>Contract</dt><dd>{pretty(project.status)}</dd>
      <dt>Verification</dt><dd>{project.gates.map(gate=>gate.id).join(', ')||'No gates configured'}</dd>
      <dt>Reviewed skills</dt><dd>{project.skills.join(', ')||'None'}</dd></dl></div></Modal>}
    {module==='account'&&<Modal title="Account & provider" close={()=>setModule('')}><div className="form">
      <dl><dt>Blitz session</dt><dd>Unlocked for this browser tab</dd><dt>Provider</dt><dd>{provider?provider.provider+' '+provider.version:'Loading…'}</dd>
        <dt>Execution home</dt><dd>{provider?pretty(provider.executionHome):'Loading…'}</dd><dt>Provider sign-in</dt><dd>Use the dedicated Codex home and login status in your terminal</dd>
        <dt>Account allowance</dt><dd>Unavailable</dd><dt>Provider reset</dt><dd>Unavailable</dd></dl>
      <p className="quiet">Task token observations appear in the task inspector when the managed execution records them.</p>
      {problem}<div className="modal-actions"><button onClick={()=>operation(async()=>{await api('/api/session/lock',{});remember(undefined);setReady(false);setModule('')})}>Lock local workspace</button></div></div></Modal>}
    {proposal&&<Modal title={proposal.kind==='onboard'?'Approve project onboarding':'Approve execution scope'} close={()=>setProposal(undefined)}>
      <div className="form"><dl>
        <dt>{proposal.kind==='onboard'?'Folder':'Worktree'}</dt><dd>{proposal.value.location??proposal.value.workspace}</dd>
        <dt>Write scope</dt><dd>{proposal.value.writeDirectories.join(', ')}</dd>
        <dt>Quality gates</dt><dd>{proposal.value.gates.map(gate=>gate.id).join(', ')}</dd>
        <dt>Budget</dt><dd>{proposal.value.seconds??proposal.value.limits?.max_run_seconds}s · {proposal.value.repairs??proposal.value.limits?.max_repair_cycles} repairs</dd>
        <dt>Skills</dt><dd>{proposal.value.skills.join(', ')||'None'}</dd>
        {proposal.value.contractHash&&<><dt>Contract</dt><dd><code>{proposal.value.contractHash}</code></dd></>}
        {proposal.value.revision&&<><dt>Git revision</dt><dd><code>{proposal.value.revision}</code></dd></>}
        {proposal.value.delegation&&<><dt>Delegation</dt><dd>{pretty(proposal.value.delegation)}</dd></>}
      </dl>
      {proposal.value.request&&<blockquote>{proposal.value.request}</blockquote>}
      {Boolean(proposal.value.attachmentsExcluded)&&<p className="quiet">Stored attachments are excluded from this request.</p>}
      {proposal.value.provisioning&&<p className="quiet">Install {proposal.value.provisioning.packages} lockfile entries from the public npm registry with scripts disabled.</p>}
      {proposal.value.browser&&<p className="quiet">Supervised Edge renders verified static assets through the host loopback gate.</p>}
      {proposal.value.files&&<details><summary>Files included</summary><ul>{proposal.value.files.map(file=><li key={file}><code>{file}</code></li>)}</ul></details>}
      {proposal.value.checks!==undefined&&<details><summary>Browser acceptance checks</summary><pre>{JSON.stringify(proposal.value.checks,null,2)}</pre></details>}
      {proposal.kind==='task'&&<p className="quiet">Monetary usage is unavailable. Approving accepts the displayed time and repair limits.</p>}
      {problem}<div className="modal-actions">
        {proposal.kind==='task'&&<button disabled={busy} onClick={()=>submitProposal('queue')}>Approve & queue</button>}
        <button className="primary" disabled={busy} onClick={()=>submitProposal('run')}>{proposal.kind==='task'?'Approve & run':'Approve & register'}</button></div>
      </div>
    </Modal>}
    {action&&<Modal title={action.mode==='review'?(action.decision==='approve'?'Approve delivery':'Reject delivery'):pretty(action.mode)+' task'} close={()=>setAction(undefined)}>
      <div className="form"><p>Task <code>{last(action.task.id)}</code> · revision {action.task.revision}.</p>
        {['review','effects'].includes(action.mode)&&<label>{action.mode==='effects'?'Describe the termination and effects you independently reviewed':'Review note'}
          <textarea rows={3} maxLength={1000} value={note} onChange={event=>setNote(event.target.value)}/></label>}
        {problem}<div className="modal-actions"><button className="primary" disabled={busy||['review','effects'].includes(action.mode)&&!note.trim()} onClick={applyAction}>Confirm</button></div></div>
    </Modal>}
    {fileView&&<Modal title={fileView.path} close={()=>setFileView(undefined)}><div className="form"><pre>{fileView.text??'Removed from the verified worktree.'}</pre></div></Modal>}
  </div>

  function submitProposal(option:'queue'|'run') {
    if(!proposal)return
    operation(async()=>{
      const result=await api<{id?:string;taskId?:string}>('/api/approve',{id:proposal.value.id,approved:true,option})
      if(result.id) {
        setProjectId(result.id);setThreads([]);setThread(undefined);setConversationId('');setSelected('');setDelivery(undefined)
      }
      if(result.taskId) {setRequest('');selectTask(result.taskId)}
      setProposal(undefined);setReload(value=>value+1)
    })
  }
}

createRoot(document.getElementById('root')!).render(<App/>)

export type Project = {id:string;name:string;location:string;worktree?:string;status:string;stack:string[];
  delegation?:string;gates:{id:string;required:boolean}[];skills:string[]}
export type Conversation = {id:string;title:string;created:string}
export type Thread = Conversation & { requests:{id:string;text:string;created:string;status:string;issue?:string}[];
  attachments:{id:string;name:string;kind:string;status:string;processing:string;size:number}[] }
export type Task = {id:string;projectId:string;state:string;revision:number;contractHash:string;executionId?:string;runId?:string;
  phase?:string;ownershipHeld:boolean;createdAt:string;elapsedMs:number;repairs:number;approvedLimits?:{maxRunSeconds:number;maxRepairCycles:number};
  outcome?:string;review?:string;effectsUncertain?:boolean;specialistLimit?:number;delegated?:{spawned?:number;completed?:number;pending?:number};
  scheduling:{state:string;action?:string};lastScheduleIssue?:{code:string};
  usage:{observations:{phase:string;executionId:string;tokens:Record<string,number>}[]};quality:{gate:string;status:string}[]}
export type Snapshot = {tasks:Task[];scheduler:{state:string};operation?:string;operationIssue?:{taskId:string;code:string}}
export type Delivery = Task & {request:string;workspace?:string;preview?:unknown;investigation?:string;
  changedFiles:{path:string;operation:string}[];transitions:{from:string|null;to:string;at:string;reason:string}[];
  gates:{id:string;status:string;reason:string;screenshots:{index:number;width:number;height:number;sha256:string}[]}[]}
export type Provider = {provider:string;version:string;executionHome:string;signIn:string;accountAllowance:string;accountReset:string;appServer:string}
export type Proposal = {id:string;request?:string;location?:string;kind?:string;workspace?:string;stack?:string[];
  gates:{id:string}[];checks?:unknown;skills:string[];files?:string[];delegation?:string;writeDirectories:string[];
  seconds?:number;repairs?:number;provisioning?:{lockHash:string;packages:number};browser?:boolean;attachmentsExcluded?:number;
  revision?:string;contractHash?:string;limits?:{max_run_seconds:number;max_repair_cycles:number}}
type Session = {session:string;csrf:string}
let session:Session|undefined
export function remember(value:Session|undefined) {
  session=value
  if(value) sessionStorage.setItem('blitz.operator',JSON.stringify(value))
  else sessionStorage.removeItem('blitz.operator')
}
export function restore() {
  try {session=JSON.parse(sessionStorage.getItem('blitz.operator')??'null')??undefined} catch {remember(undefined)}
  return Boolean(session)
}
export async function api<T>(url:string,body?:unknown,signal?:AbortSignal):Promise<T> {
  const response=await authenticated(url,body,signal)
  return response.json() as Promise<T>
}
async function authenticated(url:string,body?:unknown,signal?:AbortSignal) {
  const headers:Record<string,string>={}
  if(session) {headers.Authorization='Bearer '+session.session;headers['X-Blitz-CSRF']=session.csrf}
  if(body!==undefined) headers['Content-Type']='application/json'
  const response=await fetch(url,{signal,headers,method:body===undefined?'GET':'POST',
    ...(body===undefined?{}:{body:JSON.stringify(body)})})
  if(!response.ok) {
    const detail=await response.json().catch(()=>({}))
    if(response.status===401 && url!=='/api/session') {
      remember(undefined)
      window.dispatchEvent(new Event('blitz-session-ended'))
    }
    throw new Error(detail.message??pretty(detail.error??'Request rejected'))
  }
  return response
}
export const screenshot = async (url:string,signal:AbortSignal) => (await authenticated(url,undefined,signal)).blob()
export const pretty = (name:string) => name.replaceAll(/[_-]/g,' ').toLowerCase().replace(/^./,letter=>letter.toUpperCase())
export async function snapshots(signal:AbortSignal, update:(snapshot:Snapshot)=>void, connection:(active:boolean)=>void) {
  let last=''
  while(!signal.aborted) {
    try {
      const response=await authenticated('/api/events',undefined,signal)
      if(!response.body) throw new Error('Live updates unavailable')
      connection(true)
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer=''
      try {
        for(;;) {
          const {done,value}=await reader.read()
          if(done) break
          buffer+=value
          let end=buffer.indexOf('\n\n')
          while(end>=0) {
            const block=buffer.slice(0,end)
            buffer=buffer.slice(end+2)
            const id=block.split('\n').find(line=>line.startsWith('id: '))?.slice(4)
            const data=block.split('\n').find(line=>line.startsWith('data: '))?.slice(6)
            if(id && data && id!==last) {last=id;update(JSON.parse(data))}
            end=buffer.indexOf('\n\n')
          }
          if(buffer.length>4*1024*1024) throw new Error('Event exceeds local limits')
        }
      } finally {await reader.cancel().catch(()=>{})}
    } catch { /* the new subscription begins with authoritative state */ }
    if(signal.aborted || !session) return
    connection(false)
    await new Promise(resolve=>setTimeout(resolve,1500))
  }
}

import type { Span, Context } from '@opentelemetry/api'
import type { SpanProcessor, ReadableSpan } from '@opentelemetry/sdk-trace-base'
import { ProtobufTraceSerializer } from '@opentelemetry/otlp-transformer'
import { telemetrySession, type TelemetrySession, type SessionSnapshot } from '../action_scope/session'
import { apiBaseUrl } from '../../config/runtime'
import { limits } from '../flow_contract/generated'
import { recordExportHealth } from './health'
import { actionKey, type ActionScope } from '../action_scope/scope'
const flushIntervalMs = 5000
const maxBatchesPerTick = 4
const quotaWindowMs = 60_000

export interface ExportStatus {queued:number;accepted:number;rejected:number;dropped:number;retried:number;lastAcceptedAt:number|null}
export class SessionProcessor implements SpanProcessor {
 readonly status:ExportStatus={queued:0,accepted:0,rejected:0,dropped:0,retried:0,lastAcceptedAt:null}
 private queue:ReadableSpan[]=[]
 private owners=new WeakMap<object,SessionSnapshot>()
 private busy:Promise<void>|null=null
 private stopped=false
 private active:AbortController|null=null
 private singleBatchUntil = 0
 private timer:ReturnType<typeof setInterval>
 private unsubscribe:()=>void
 constructor(private session:TelemetrySession=telemetrySession,private send:typeof fetch=globalThis.fetch.bind(globalThis)) {
  this.unsubscribe=session.onReset(()=>{this.active?.abort();this.status.dropped+=this.queue.length;this.queue=[];this.status.queued=0})
  this.timer=setInterval(()=>{recordExportHealth(this.session,this.status);void this.forceFlush()},flushIntervalMs)
 }
 onStart(span:Span,parent:Context):void {
  // Do not adopt children born inside an old account's async context.
  // Explicit new roots have no inherited action and remain independently valid.
  const action=parent.getValue(actionKey) as ActionScope|undefined
  if(action&&(action.complete||!this.session.current(action.snapshot)))return
  const owner=this.session.snapshot();this.owners.set(span,owner)
  if(owner.binding)span.setAttribute('session.id',owner.binding)
 }
 onEnd(span:ReadableSpan):void {
  const owner=this.owners.get(span)
  if(this.stopped||!owner?.binding||!this.session.current(owner)||this.queue.length>=128){this.status.dropped++;return}
  this.queue.push(span);this.status.queued=this.queue.length
 }
 forceFlush():Promise<void> {
  if(this.busy)return this.busy
  this.busy=this.flush().catch(()=>{}).finally(()=>{this.busy=null})
  return this.busy
 }
 private async flush(): Promise<void> {
  const owner = this.session.snapshot()
  // Keep the five-second idle cadence. Only drain full backlog batches after
  // a complete first-try receipt, within the current tick.
  const deadline = performance.now() + flushIntervalMs
  const batches = Math.min(maxBatchesPerTick, Math.max(1, Math.floor(this.queue.length / limits.batch)))
  for (let index = 0; index < batches; index++) {
   if (this.stopped || !this.session.current(owner)) return
   if (index > 0) {
    const now = performance.now()
    if (now < this.singleBatchUntil || now + limits.exportTimeoutMs > deadline) return
   }
   if (!await this.flushBatch(owner)) return
  }
 }
 private async flushBatch(owner: SessionSnapshot): Promise<boolean> {
  const origin=typeof window==='undefined'?'https://example.test':window.location.origin
  if(!owner.binding||this.stopped)return false
  const spans=this.queue.splice(0,limits.batch);this.status.queued=this.queue.length
  if(!spans.length)return false
  const body=ProtobufTraceSerializer.serializeRequest(spans)
  if(!body||body.length>262144){this.status.dropped+=spans.length;return false}
  for(let attempt=0;attempt<=2;attempt++) {
   if(!this.session.current(owner)||this.stopped){this.status.dropped+=spans.length;return false}
   let response:Response|undefined
   const active=new AbortController();this.active=active
   try {response=await this.send(origin+apiBaseUrl+'/telemetry/traces',{method:'POST',credentials:'same-origin',
    headers:{...(owner.installation?{'X-Installation-ID':owner.installation}:{}),'Content-Type':'application/x-protobuf','X-Client-Platform':'web','X-Telemetry-Session':owner.binding},
    body:body as BodyInit,signal:AbortSignal.any([active.signal,AbortSignal.timeout(limits.exportTimeoutMs)])})}catch{}
   finally{if(this.active===active)this.active=null}
   if(!this.session.current(owner)||this.stopped){this.status.dropped+=spans.length;return false}
   if(response?.status===202) {
    const count=(name:string,fallback:number)=>{const value=Number(response!.headers.get(name)??fallback);return Number.isInteger(value)&&value>=0&&value<=spans.length?value:0}
    const accepted=count('X-Telemetry-Accepted',spans.length),rejected=count('X-Telemetry-Rejected',0)
    this.status.accepted+=accepted;this.status.rejected+=rejected
    if(accepted>0)this.status.lastAcceptedAt=Date.now()
    return attempt === 0 && accepted === spans.length && rejected === 0
   }
   // The relay quota is shared by clients behind one IP. Keep the existing
   // bounded retry for this batch, then return to the idle cadence.
   if (response?.status === 429) this.singleBatchUntil = performance.now() + quotaWindowMs
   const retry=!response||response.status===429||response.status>=500
   if(!retry||attempt===2){this.status.dropped+=spans.length;return false}
   this.status.retried++
   const retryAfter=Number(response?.headers.get('Retry-After'))
   await new Promise<void>(resolve=>setTimeout(resolve,Math.min(2000,Math.max(100,Number.isFinite(retryAfter)?retryAfter*1000:250*(attempt+1)))+Math.floor(Math.random()*100)))
  }
  return false
 }
 async shutdown():Promise<void> {this.stopped=true;this.active?.abort();clearInterval(this.timer);this.unsubscribe();this.status.dropped+=this.queue.length;this.queue=[];this.status.queued=0}
}


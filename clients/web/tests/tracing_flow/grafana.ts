export const GRAFANA_DASHBOARD_UID='boohtacord-traces'
export const TEMPO_DATASOURCE_UID='boohtacord_tempo'
export const TEMPO_DATASOURCE_TYPE='tempo'
export const PRIVATE_MARKER='private-synthetic-message'
export const FLOW_FIELDS=['app.flow.id','app.flow.name','app.flow.record','app.flow.attempt','app.flow.outcome','app.visit.id']
const LOOPBACK=/^http:\/\/127\.0\.0\.1:(\d+)\/?$/
export type TraceVerdict={ok:boolean,reason:'ok'|'incomplete-record'|'privacy-leak'|'invalid-payload'|'no-match'|'multiple-matches'}
export function grafanaEndpoint(raw:string|undefined):string|null{
 if(raw===undefined||raw==='')return null
 const match=LOOPBACK.exec(raw)
 const port=match?Number(match[1]):0
 if(!match||port<1||port>65535)throw new Error('TRACE_QA_GRAFANA_URL must be a plain loopback HTTP endpoint with an explicit port')
 return raw.replace(/\/+$/,'')
}
export function dashboardOk(payload:unknown):boolean{
 const board=(payload as {dashboard?:{uid?:string,panels?:unknown[]}}|null)?.dashboard
 return board?.uid===GRAFANA_DASHBOARD_UID&&Array.isArray(board.panels)&&board.panels.length>0
}
export function datasourceOk(payload:unknown,uid:string,type:string):boolean{
 const source=payload as {uid?:string,type?:string}|null
 return source?.uid===uid&&source?.type===type
}
export function traceProxyUrl(base:string,traceId:string):string{
 if(!/^[0-9a-f]{32}$/.test(traceId))throw new Error('browser trace id is not a 32-character hex value')
 return `${base}/api/datasources/proxy/uid/${TEMPO_DATASOURCE_UID}/api/traces/${traceId}`
}
function collectSpans(node:unknown,spans:unknown[]):void{
 if(Array.isArray(node)){for(const item of node)collectSpans(item,spans);return}
 if(!node||typeof node!=='object')return
 const record=node as Record<string,unknown>
 if(Array.isArray(record.spans))for(const span of record.spans)spans.push(span)
 for(const key of ['batches','resourceSpans','scopeSpans','instrumentationLibrarySpans'])if(record[key]!==undefined)collectSpans(record[key],spans)
}
function spanAttributes(span:unknown):Record<string,string>{
 const attrs:Record<string,string>={}
 const node=(span??{}) as {attributes?:Array<{key?:unknown,value?:{stringValue?:unknown,intValue?:unknown}}>}
 for(const item of Array.isArray(node.attributes)?node.attributes:[]){
  if(typeof item.key!=='string')continue
  const value=item.value
  if(value&&typeof value.stringValue==='string')attrs[item.key]=value.stringValue
  else if(value&&value.intValue!==undefined&&value.intValue!==null)attrs[item.key]=String(value.intValue)
 }
 return attrs
}
export function inspectTrace(payload:unknown,raw:string,expected:Record<string,unknown>,forbidden:string[]):TraceVerdict{
 if(FLOW_FIELDS.some(field=>expected[field]===undefined||expected[field]===null))return{ok:false,reason:'incomplete-record'}
 if(forbidden.some(marker=>raw.includes(marker)))return{ok:false,reason:'privacy-leak'}
 if(payload===null||typeof payload!=='object')return{ok:false,reason:'invalid-payload'}
 const spans:unknown[]=[]
 collectSpans(payload,spans)
 let matches=0
 for(const span of spans){
  const attrs=spanAttributes(span)
  if(FLOW_FIELDS.every(field=>attrs[field]!==undefined&&attrs[field]===String(expected[field])))matches++
 }
 if(matches===0)return{ok:false,reason:'no-match'}
 if(matches>1)return{ok:false,reason:'multiple-matches'}
 return{ok:true,reason:'ok'}
}
type Response = { status(): number, json(): Promise<unknown>, dispose(): Promise<void> }
type Get = (url: string, options: { maxRedirects: number, failOnStatusCode: boolean, timeout: number }) => Promise<Response>

export function grafanaReader(endpoint: string, get: Get) {
  const base = grafanaEndpoint(endpoint)
  if (!base) throw new Error('Missing local Grafana endpoint')
  let checks = 0
  async function probe(url: string) {
    try {
      const response = await get(url, { maxRedirects: 0, failOnStatusCode: false, timeout: 5000 })
      try {
        if (response.status() !== 200) throw new Error()
        const data = await response.json()
        checks++
        return data
      } finally {
        await response.dispose()
      }
    } catch {
      throw new Error('Grafana QA request failed or returned invalid JSON')
    }
  }
  return {
    dashboard: () => probe(base + '/api/dashboards/uid/' + GRAFANA_DASHBOARD_UID),
    datasource: () => probe(base + '/api/datasources/uid/' + TEMPO_DATASOURCE_UID),
    trace: (id: string) => probe(traceProxyUrl(base, id)),
    get checks() { return checks },
  }
}

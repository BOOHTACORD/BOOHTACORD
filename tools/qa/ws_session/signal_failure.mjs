/** Only explicit handshake status text is metadata; never return its URL or body. */
export function socketHttpStatus(value){
 if(typeof value!=='string')return 0;
 const match=value.match(/(?:Unexpected response code|Unexpected server response):\s*(\d{3})\b/i);
 const status=Number(match?.[1]??0);
 return status>=100&&status<600?status:0;
}
export function signalHttpStatus(sdkStatus,socketStatus){
 const valid=value=>Number.isInteger(value)&&value>=100&&value<600;
 const first=valid(sdkStatus)?sdkStatus:0,second=valid(socketStatus)?socketStatus:0;
 if([401,403].includes(first))return first;
 if([401,403].includes(second))return second;
 return first&&second&&first!==second?0:first||second;
}

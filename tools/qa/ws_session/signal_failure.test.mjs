import {test} from 'node:test';
import assert from 'node:assert/strict';
import {socketHttpStatus,signalHttpStatus} from './signal_failure.mjs';

test('reads actual handshake response statuses, not arbitrary numbers',()=>{
 for(const code of [401,403,429,500,502,503,504]){
  assert.equal(socketHttpStatus(`Error during WebSocket handshake: Unexpected response code: ${code}`),code);
  assert.equal(socketHttpStatus(`Unexpected server response: ${code}`),code);
 }
 for(const value of ['token=500','error 503','Unexpected response code: 999',null,500,{}])assert.equal(socketHttpStatus(value),0);
});
test('never converts validation HTTP200 into a successful signal handshake',()=>{
 assert.equal(signalHttpStatus(undefined,500),500);
 assert.equal(signalHttpStatus(200,500),0);
 assert.equal(signalHttpStatus(null,0),0);
});
test('auth denial wins over conflicting transient metadata',()=>{
 assert.equal(signalHttpStatus(401,500),401);
 assert.equal(signalHttpStatus(500,403),403);
 assert.equal(signalHttpStatus(true,500),500);
 assert.equal(signalHttpStatus(502,500),0);
});

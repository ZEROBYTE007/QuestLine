// This test may operate only on the disposable local stack and Mailpit.
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { local, email, admission, readCode } from './aws-fixture.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const key = 'hpk_v1.local'
const client = createClient(local.endpoint, key)
const rpc = async (name, args = {}) => {
  const {data,error,status} = await client.rpc(name,args)
  if (error) throw Error(name + ': ' + status + ' ' + error.code + ' ' + error.message)
  return data
}
await assert.rejects(rpc('bootstrap'), /401|403/)
const sent = await client.auth.emailOtp.sendVerificationOtp({email})
if (sent.error) throw Error('Local OTP send: ' + sent.error.code + ' ' + sent.error.message)
const otp = await readCode()
assert.ok(otp, 'No local test email received')
const signIn = await client.auth.signIn.emailOtp({email,otp})
if (signIn.error) throw Error(signIn.error.code)
const actor = signIn.data.session.user.id
await assert.rejects(rpc('bootstrap'), /403/)
admission(true)
try {
  assert.equal((await rpc('bootstrap')).profile.user_id, actor)
  const map = randomUUID(), task = randomUUID()
  const graph = {id:map,title:'Practice',category:'Tech',nodes:[
    {id:task,kind:'Quest',title:'Practice',xp:40,position:{x:0,y:0},steps:[]}
  ],edges:[]}
  await rpc('create_map',{p_graph:graph,p_state:{},p_request_id:randomUUID()})
  const command = {p_map_id:map,p_task_id:task,p_expected_version:0,p_proof:null,p_request_id:randomUUID()}
  await rpc('complete_task',command)
  await rpc('complete_task',command)
  assert.equal((await rpc('bootstrap')).player.daily,40)
  assert.equal((await rpc('get_map',{p_map_id:map})).progress.nodes[0].done,true)
  await rpc('reopen_task',{p_map_id:map,p_task_id:task,p_expected_version:1,p_request_id:randomUUID()})
  assert.equal((await rpc('bootstrap')).player.daily,0)
} finally {
  admission(false)
}
await assert.rejects(rpc('bootstrap'), /403/)
await client.auth.signOut()
assert.ok(!(await client.auth.getSession()).data.session)
console.log('Local Amplify: OTP, admission, profile, map, completion, retry, undo, revocation and sign-out passed.')

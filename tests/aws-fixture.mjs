import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const { local } = JSON.parse(readFileSync('amplify.local.json','utf8'))
for (const endpoint of [local.endpoint, local.mail_url]) {
  assert.match(endpoint, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/)
}
const email = 'test-' + randomUUID() + '@example.com'
const admission = allowed => {
  const sql = `select private.set_beta_admission(id, ${allowed}, 'Local smoke test')
    from auth."user" where email = '${email}' and "emailVerified"`
  execFileSync('aws', ['amplifygen3','local','db','query',sql], {stdio:['ignore','pipe','pipe']})
}
const usedMessages = new Set()
async function readCode() {
  const mail = async path => (await fetch(local.mail_url + '/api/v1/' + path, {redirect:'error'})).json()
  for (let i = 0; i < 15; i++) {
    const { messages } = await mail('messages')
    const match = messages.find(m => !usedMessages.has(m.ID) && m.To.some(recipient => recipient.Address === email))
    if (match) {
      const msg = await mail('message/' + match.ID)
      usedMessages.add(match.ID)
      return (msg.Subject + ' ' + msg.Text).match(/\b\d{6}\b/)?.[0]
    }
    await delay(500)
  }
}

export { local, email, admission, readCode }

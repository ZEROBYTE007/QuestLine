import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { migratedDatabase, runTap } from './pglite.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const bundle = buildSync({
  stdin: {
    contents: "export * from './src/backend/cloud'; export * from './src/backend/session'",
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  write: false,
})
const compiled = { exports: {} }
new Function('module', 'require', bundle.outputFiles[0].text)(compiled, createRequire(import.meta.url))
const { CloudAdapter, configuration, authenticate, login, signOutHere, bindAccount } = compiled.exports
const actor = '51000000-0000-4000-8000-000000000001'
const mapId = '52000000-0000-4000-8000-000000000001'
const taskId = '53000000-0000-4000-8000-000000000001'
const key = 'sb_publishable_local_fixture'
const server = 'http://127.0.0.1:54321'
const page = 'http://localhost:3000/'

test('B05 database admission, profile, membership and retry checks', async (t) => {
  const db = await migratedDatabase()
  try {
    await runTap(db, './tests/database/b05.test.sql', t)
  } finally {
    await db.close()
  }
})

test('B05 two device adapters share one profile and retry a lost completion response exactly once', async () => {
  const db = await migratedDatabase()
  try {
    await db.exec(`
      insert into auth.users(id) values ('${actor}');
      select private.set_beta_admission('${actor}', true, 'Fixture');
      set role authenticated;
      set request.jwt.claim.sub = '${actor}';
    `)
    const graph = {
      id: mapId,
      title: 'Field notes',
      category: 'Tech',
      nodes: [
        {
          id: taskId,
          kind: 'Quest',
          title: 'Read',
          position: { x: 10, y: 10 },
          xp: 50,
          prompt: 'Read',
          steps: [],
        },
      ],
      edges: [],
    }
    await db.query("select public.create_map($1, '{}'::jsonb, gen_random_uuid())", [graph])
    const calls = []
    let drop = true
    const api = {
      async rpc(name, args) {
        const contracts = {
          bootstrap: [],
          purchase_item: ['p_item_id', 'p_request_id'],
          get_map: ['p_map_id'],
          save_profile: ['p_expected_handle', 'p_expected_name', 'p_handle', 'p_name', 'p_request_id'],
          complete_task: ['p_map_id', 'p_task_id', 'p_expected_version', 'p_proof', 'p_request_id'],
          reopen_task: ['p_map_id', 'p_task_id', 'p_expected_version', 'p_request_id'],
          save_graph: ['p_map_id', 'p_expected_revision', 'p_graph', 'p_request_id'],
        }
        const params = contracts[name]
        assert.deepEqual(Object.keys(args).sort(), [...params].sort())
        calls.push([name, args])
        const sql =
          'select public.' + name + '(' + params.map((k, i) => k + ' => $' + (i + 1)).join(',') + ') as result'
        const { rows } = await db.query(
          sql,
          params.map((k) => args[k]),
        )
        if (name === 'complete_task' && drop) {
          drop = false
          throw Error('NETWORK')
        }
        return rows[0].result
      },
      signOut: async () => {},
    }
    const a = new CloudAdapter(actor, api)
    const b = new CloudAdapter(actor, api)
    const first = await a.bootstrap()
    assert.deepEqual(first.profile, (await b.bootstrap()).profile)
    const equipped = await a.equipCompanion('Maple')
    assert.equal(equipped.player.coins, first.player.coins)
    assert.equal((await b.bootstrap()).profile.cat_style.coat, 'Maple')
    await assert.rejects(a.equipCompanion('Ginger'), /UNKNOWN_ITEM/)
    await a.saveProfile(first.profile, 'Riley', ' @Cloud_One ')
    assert.equal((await b.bootstrap()).profile.handle, 'cloud_one')
    await assert.rejects(b.saveProfile(first.profile, 'Old tab', 'old'), /STALE_VERSION/)
    const map = await a.fetchMap(mapId)
    const edited = await a.saveGraph({ ...map.graph, title: 'Edited' })
    assert.equal(edited.graph.revision, 2)
    const cmd = {
      mapId,
      taskId,
      revision: 2,
      expectedVersion: edited.progress.nodes[0].version,
      requestId: crypto.randomUUID(),
    }
    assert.equal(cmd.expectedVersion, 0)
    const done = await b.completeTask(cmd)
    assert.equal(done.progress.nodes[0].done, true)
    const requests = calls.filter(([k]) => k === 'complete_task')
    assert.equal(requests.length, 2)
    assert.equal(requests[0][1].p_request_id, requests[1][1].p_request_id)
    assert.equal((await a.loadSession()).lifetimeXp, 50)
    await assert.rejects(a.reopenTask({ ...cmd, requestId: crypto.randomUUID() }), /STALE_VERSION/)
    await a.reopenTask({
      ...cmd,
      expectedVersion: done.progress.nodes[0].version,
      requestId: crypto.randomUUID(),
    })
    assert.equal((await b.loadSession()).xp, 0)
    await a.signOut()
    await assert.rejects(a.bootstrap(), /SIGN_IN_REQUIRED/)
    assert.equal((await b.bootstrap()).profile.display_name, 'Riley')
  } finally {
    await db.close()
  }
})

test('B05 strict public config, PKCE callback, verified user and device sign-out', async () => {
  assert.deepEqual(configuration(server, key, page), { url: server, key })
  for (const bad of ['', 'sb_secret_fixture', 'service_role', 'eyJ.fake.jwt']) {
    assert.throws(() => configuration(server, bad, page), /CONFIG/)
  }
  assert.throws(() => configuration('http://example.com', key, page), /CONFIG/)
  assert.throws(() => configuration(server, key, 'file:///test'), /CONFIG/)
  const user = { id: actor }
  const events = []
  const client = {
    auth: {
      signInWithOAuth: async (opts) => {
        events.push(opts)
        return {}
      },
      exchangeCodeForSession: async (code) => {
        events.push(code)
        return {}
      },
      getSession: async () => ({ data: { session: { user } } }),
      getUser: async () => ({ data: { user } }),
      signOut: async (opts) => {
        events.push(opts)
        return {}
      },
    },
  }
  await login(client, new URL(page + '?online=1&next=external#/map'))
  assert.equal(await authenticate(client, 'sample-code'), actor)
  await signOutHere(client)
  assert.deepEqual(events, [
    { provider: 'google', options: { redirectTo: page + '?online=callback' } },
    'sample-code',
    { scope: 'local' },
  ])
  await assert.rejects(authenticate(client, ''), /CALLBACK/)
  client.auth.getUser = async () => ({ data: { user: { id: 'different' } } })
  await assert.rejects(authenticate(client, null), /SIGN_IN_REQUIRED/)
  client.auth.getSession = async () => ({ data: { session: null } })
  assert.equal(await authenticate(client, null), null)
})

test('B05 late reads are discarded on account changes and denial never downgrades to a local save', async () => {
  let finish
  const late = new CloudAdapter(actor, {
    rpc: () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  })
  const pending = late.bootstrap()
  late.close()
  finish({ profile: { user_id: actor } })
  await assert.rejects(pending, /SIGN_IN_REQUIRED/)
  const denied = new CloudAdapter(actor, {
    rpc: async () => {
      throw Error('FORBIDDEN')
    },
  })
  await assert.rejects(denied.bootstrap(), /FORBIDDEN/)
  const base = { profile: { user_id: actor }, preferences: {}, player: null, maps: [] }
  const early = new CloudAdapter(actor, {
    rpc: async () => {
      throw Error('PGRST202')
    },
    profileOnly: async () => base,
  })
  assert.deepEqual(await early.bootstrap(), base)
  const other = new CloudAdapter(actor, { rpc: async () => ({ ...base, profile: { user_id: 'other' } }) })
  await assert.rejects(other.bootstrap(), /FORBIDDEN/)
  const switched = bindAccount(
    { auth: { getSession: async () => ({ data: { session: { user: { id: 'other' } } } }) } },
    configuration(server, key, page),
    actor,
  )
  await assert.rejects(switched.bootstrap(), /SIGN_IN_REQUIRED|NETWORK/)
})

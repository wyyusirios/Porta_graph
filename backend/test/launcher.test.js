import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { chooseService, inspect, waitForService } from '../../scripts/start-local.mjs'

test('launcher reuses an existing API and website and avoids a foreign occupied port', async (t) => {
  const servers = []
  t.after(() => Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve)))))
  async function serve(body, type) {
    const server = createServer((request, response) => { response.setHeader('Content-Type', type); response.end(body) })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    servers.push(server); return server.address().port
  }
  const api = await serve('{"user":null}', 'application/json')
  const web = await serve('<html><title>PortaGraph</title></html>', 'text/html')
  const foreign = await serve('another application', 'text/plain')
  assert.deepEqual(await chooseService(api, 'api'), { port: api, reuse: true })
  assert.deepEqual(await chooseService(web, 'web'), { port: web, reuse: true })
  const fallback = await chooseService(foreign, 'api')
  assert.equal(fallback.reuse, false); assert.notEqual(fallback.port, foreign)
  assert.equal(await inspect(foreign, 'api'), false)
  await waitForService(api, 'api', 1000)
})

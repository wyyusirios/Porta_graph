import { createApp } from './src/app.js'
import { seedDemoAccounts } from './src/bootstrap/seed-demo.js'
import { serverConfig } from './src/config/server.config.js'

await seedDemoAccounts()

const { host, port } = serverConfig
const server = createApp()
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Run Start-PortaGraph.bat to reuse the existing server.` : error.message)
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.log(`PortaGraph API: http://${host}:${server.address().port}`)
})

import { createServer } from 'node:http'
import { attachRoom } from '../server/room.mjs'

const server = createServer((_request, response) => {
  response.writeHead(426, { Upgrade: 'websocket', 'Cache-Control': 'no-store' })
  response.end('WebSocket required')
})
attachRoom(server, '/api/room', true)
export default server

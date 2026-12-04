export const serverConfig = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT ?? 3001),
  requestBodyLimit: 8192,
}

export const sessionConfig = {
  cookieName: 'portagraph_session',
  maxAgeSeconds: 7 * 24 * 60 * 60,
}

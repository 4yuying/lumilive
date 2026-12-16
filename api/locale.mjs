export default function handler(req, res) {
  const country = req.headers['x-vercel-ip-country']
  const locale =
    country === 'JP' ? 'ja'
    : country === 'KR' ? 'ko'
    : ['TW', 'HK', 'MO'].includes(country) ? 'zh-Hant'
    : ['US', 'GB', 'IE', 'CA', 'AU', 'NZ'].includes(country) ? 'en'
    : null
  res.writeHead(req.method === 'GET' ? 200 : 405, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    Allow: 'GET',
  })
  res.end(JSON.stringify({ locale: req.method === 'GET' ? locale : null }))
}

const functions = new Set(['encryption', 'price-hub', 'yahoo-search', 'coingecko-proxy'])
const commonEnv = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'ALLOWED_ORIGIN']

Deno.serve(async (request) => {
  const name = new URL(request.url).pathname.slice(1)
  if (name === 'healthz') return new Response('ok')
  if (!functions.has(name)) return new Response('Not found', { status: 404 })

  const env = [...commonEnv]
  if (name === 'encryption') env.push('ENCRYPTION_MASTER_SECRET')
  if (name === 'price-hub') env.push('SUPABASE_SERVICE_ROLE_KEY', 'PRICE_HUB_CRON_SECRET', 'PRICE_HUB_PROVIDER_TIMESTAMPS')
  const envVars = env.map((key) => [key, Deno.env.get(key) ?? ''])

  // Each listed function validates the caller before handling the request.
  try {
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath: `/home/deno/functions/${name}`,
      memoryLimitMb: 128,
      workerTimeoutMs: 120000,
      noModuleCache: false,
      envVars,
    })
    return await worker.fetch(request)
  } catch (error) {
    console.error(`Finzen worker failed: ${name}`, error)
    return new Response('Finzen function unavailable', { status: 502 })
  }
})

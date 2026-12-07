import { vi, beforeEach } from 'vitest'

type SupabaseLike = {
  from: ReturnType<typeof createDefaultFrom>
  rpc: ReturnType<typeof vi.fn>
  auth: {
    getUser: ReturnType<typeof vi.fn>
    getSession: ReturnType<typeof vi.fn>
    signInWithPassword: ReturnType<typeof vi.fn>
    signUp: ReturnType<typeof vi.fn>
    signOut: ReturnType<typeof vi.fn>
    onAuthStateChange: ReturnType<typeof vi.fn>
  }
  functions: {
    invoke: ReturnType<typeof vi.fn>
  }
}

const createDefaultResponse = () => ({ data: [], error: null })

const createChain = () => {
  const chain: any = {}
  const returnChain = () => chain
  const returnPromise = () => Promise.resolve(createDefaultResponse())

  chain.select = vi.fn(returnChain)
  chain.eq = vi.fn(returnChain)
  chain.neq = vi.fn(returnChain)
  chain.in = vi.fn(returnChain)
  chain.not = vi.fn(returnChain)
  chain.lte = vi.fn(returnChain)
  chain.lt = vi.fn(returnChain)
  chain.gte = vi.fn(returnChain)
  chain.gt = vi.fn(returnChain)
  chain.order = vi.fn(returnPromise)
  chain.limit = vi.fn(returnPromise)
  chain.range = vi.fn(returnPromise)
  chain.insert = vi.fn(returnChain)
  chain.upsert = vi.fn(returnChain)
  chain.update = vi.fn(returnChain)
  chain.delete = vi.fn(returnPromise)
  chain.single = vi.fn(returnPromise)
  chain.maybeSingle = vi.fn(returnPromise)
  chain.rpc = vi.fn(returnChain)
  chain.then = (resolve: any, reject?: any) => {
    const res = createDefaultResponse()
    try {
      return Promise.resolve(resolve ? resolve(res) : res)
    } catch (err) {
      if (reject) return Promise.resolve(reject(err))
      throw err
    }
  }

  return chain
}

const createDefaultFrom = () => vi.fn(() => createChain())

export const createDefaultSupabaseClient = (): SupabaseLike => ({
  from: createDefaultFrom(),
  rpc: vi.fn(() => Promise.resolve(createDefaultResponse())),
  auth: {
    getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    signInWithPassword: vi.fn(async () => ({ error: null })),
    signUp: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => ({ error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } }, error: null })),
  },
  functions: {
    invoke: vi.fn(async () => ({ data: null, error: null })),
  },
})

const supabaseModule = {
  supabase: createDefaultSupabaseClient(),
}

export const getSupabaseClient = () => supabaseModule.supabase

export const setSupabaseClient = (client: SupabaseLike) => {
  supabaseModule.supabase = client
}

export const resetSupabaseClient = () => {
  supabaseModule.supabase = createDefaultSupabaseClient()
}

export { supabaseModule }

beforeEach(() => {
  resetSupabaseClient()
})

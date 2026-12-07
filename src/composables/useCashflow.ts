import { ref } from 'vue'
import { supabase } from '@/supabase/client'
import { supabaseRequest } from '@/supabase/request'
import { useAccounts } from '@/composables/useAccounts'
import { TIME } from '@/constants'
import { TRANSACTION_CASHFLOW_FIELDS } from '@/utils/transactionQueries'
import { encryption, type EncryptableField } from '@/utils/encryption'

export type CashflowRange = '1m' | '3m' | '1y' | 'max'

interface TxRow {
  id: string
  date: string
  budget_category_id: string | null
  transaction_type: 'inflow' | 'outflow' | 'transfer' | 'investment'
  amount: number | null
  fiat_amount: number | null
  from_account_id?: string | null
  to_account_id?: string | null
  from_account?: { account_type_id: string }
  to_account?: { account_type_id: string }
}

interface FifoLot {
  date: string // ISO date
  remaining: number
  initial: number
}

interface MonthlyOutflows {
  [monthKey: string]: {
    [categoryId: string]: number
  }
}

interface CashflowCheckpoint {
  checkpoint_at: string // ISO timestamp
  lots: FifoLot[]
  monthly_outflows: MonthlyOutflows
}

const dayDiff = (a: Date, b: Date) => {
  return Math.max(0, Math.floor((b.getTime() - a.getTime()) / TIME.DAY))
}

const toMonthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
const startOfMonthUTC = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
const addMonthsUTC = (d: Date, delta: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1))

// Module-level shared state for ALL instances
const sharedLoading = ref(false)
const sharedError = ref<string | null>(null)
const sharedMatchedAmount = ref(0)
const sharedTotalOutAmount = ref(0)
const sharedInflowLotsAvailable = ref(0)
const sharedInflowLotsUsed = ref(0)
const sharedMonthlyOutflows = ref<MonthlyOutflows>({})

export const useCashflow = () => {
  const { accountTypes, accounts } = useAccounts()

  // All instances share the same ref objects
  const loading = sharedLoading
  const error = sharedError
  const matchedAmount = sharedMatchedAmount
  const totalOutAmount = sharedTotalOutAmount
  const inflowLotsAvailable = sharedInflowLotsAvailable
  const inflowLotsUsed = sharedInflowLotsUsed
  const monthlyOutflows = sharedMonthlyOutflows

  const getRangeBounds = (range: CashflowRange) => {
    const now = new Date()
    const current = startOfMonthUTC(now)
    if (range === '1m') return { from: toMonthKey(current), toExclusive: toMonthKey(addMonthsUTC(current, 1)) }
    if (range === '3m') return { from: toMonthKey(addMonthsUTC(current, -2)), toExclusive: toMonthKey(addMonthsUTC(current, 1)) }
    if (range === '1y') return { from: toMonthKey(addMonthsUTC(current, -11)), toExclusive: toMonthKey(addMonthsUTC(current, 1)) }
    // max
    return { from: '1970-01-01', toExclusive: toMonthKey(addMonthsUTC(current, 1)) }
  }

  const isOnBudgetAccountType = (accountTypeId: string | undefined) => {
    if (!accountTypeId) return false
    const t = (accountTypes.value || []).find((tt: any) => tt.id === accountTypeId)
    return t?.category === 'on_budget'
  }

  // Ensure account types are available before filtering by on-budget status
  const waitForAccountTypes = async (timeoutMs = 2000): Promise<boolean> => {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      if ((accountTypes.value || []).length > 0) return true
      // eslint-disable-next-line no-await-in-loop
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    return (accountTypes.value || []).length > 0
  }

  const loadCheckpoint = async (userId: string): Promise<CashflowCheckpoint | null> => {
    const { data, error: err } = await supabase
      .from('cashflow_checkpoints')
      .select('checkpoint_at, lots_encrypted, monthly_outflows_encrypted')
      .eq('user_id', userId)
      .maybeSingle()

    if (err) {
      console.error('[Cashflow] Error loading checkpoint:', err)
      throw err
    }

    if (!data) {
      return null
    }

    // Decrypt if encrypted columns exist
    let lots: FifoLot[] = []
    let monthly_outflows: MonthlyOutflows = {}

    if (data.lots_encrypted) {
      try {
        const key = await encryption.getUserKey(userId)
        
        // Decrypt lots (base64 → decrypt → JSON.parse)
        const lotsStr = await encryption.decrypt(data.lots_encrypted, key)
        lots = JSON.parse(lotsStr)
        
        // Decrypt monthly_outflows
        if (data.monthly_outflows_encrypted) {
          const outflowsStr = await encryption.decrypt(data.monthly_outflows_encrypted, key)
          monthly_outflows = JSON.parse(outflowsStr)
        }
      } catch (decryptErr) {
        console.error('[Cashflow] Failed to decrypt checkpoint, falling back to empty defaults:', decryptErr)
        lots = []
        monthly_outflows = {}
      }
    }

    return {
      checkpoint_at: data.checkpoint_at,
      lots,
      monthly_outflows
    }
  }

  const saveCheckpoint = async (userId: string, checkpoint: CashflowCheckpoint): Promise<void> => {
    const payload: Record<string, unknown> = {
      user_id: userId,
      checkpoint_at: checkpoint.checkpoint_at
    }

    // Always encrypt - plaintext columns have been dropped from database
    try {
      const key = await encryption.getUserKey(userId)
      
      // Encrypt lots (JSON.stringify → encrypt → base64)
      payload.lots_encrypted = await encryption.encrypt(
        JSON.stringify(checkpoint.lots), 
        key
      )
      
      // Encrypt monthly_outflows
      payload.monthly_outflows_encrypted = await encryption.encrypt(
        JSON.stringify(checkpoint.monthly_outflows),
        key
      )
    } catch (encErr) {
      console.error('[Cashflow] Failed to encrypt checkpoint:', encErr)
      throw new Error('Encryption is required but failed')
    }

    const { error: err } = await supabase
      .from('cashflow_checkpoints')
      .upsert(payload, { onConflict: 'user_id' })

    if (err) {
      console.error('[Cashflow] Error saving checkpoint:', err)
      throw err
    }
  }

  const computeTia = async (range: CashflowRange): Promise<number> => {
    loading.value = true
    error.value = null
    try {
      // Ensure user is authenticated before computing
      const { useAuthStore } = await import('@/stores/auth')
      const auth = useAuthStore()
      if (!auth.user) {
        return 0
      }

      await waitForAccountTypes()
      const { from, toExclusive } = getRangeBounds(range)
      const userId = auth.user.id

      // Load checkpoint
      const checkpoint = await loadCheckpoint(userId)
      const checkpointDate = checkpoint ? new Date(checkpoint.checkpoint_at) : new Date('1970-01-01')

      // For TIA calculation, we need transactions within the range, not just since checkpoint
      // Use the earlier of checkpoint date or range start to ensure we capture all needed outflows
      const rangeStartDate = new Date(from)
      const fetchFromDate = checkpointDate < rangeStartDate ? checkpointDate : rangeStartDate
      const fetchFromStr = fetchFromDate.toISOString().split('T')[0]

      // Fetch transactions since min(checkpoint, range start)
      const { data, error: fetchError } = await supabase
        .from('transactions')
        .select(TRANSACTION_CASHFLOW_FIELDS)
        .eq('user_id', userId)
        .gte('date', fetchFromStr)
        .order('date', { ascending: true }) as any

      if (fetchError) throw fetchError

      let rows = (data || []) as TxRow[]

      // Decrypt results
      if (rows.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount']
          rows = await encryption.decryptBatch(
            rows as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            userId
          ) as unknown as TxRow[]
        } catch (e) {
          console.error('[Encryption] Failed to decrypt cashflow transactions, falling back to plaintext:', e)
        }
      }

      const isOnBudgetByAccountId = (id?: string | null): boolean => {
        if (!id) return false
        const acc = (accounts.value || []).find((a: any) => a.id === id)
        if (!acc) return false
        const t = (accountTypes.value || []).find((tt: any) => tt.id === acc.account_type_id)
        return t?.category === 'on_budget'
      }

      // Filter eligible inflows (money entering on-budget accounts)
      const eligibleInflows = rows.filter(r => {
        const intoOnBudget = isOnBudgetAccountType(r.to_account?.account_type_id) || isOnBudgetByAccountId(r.to_account_id)
        const fromOnBudget = isOnBudgetAccountType(r.from_account?.account_type_id) || isOnBudgetByAccountId(r.from_account_id)
        if (r.transaction_type === 'inflow') {
          return intoOnBudget || fromOnBudget
        }
        if ((r.transaction_type === 'transfer' || r.transaction_type === 'investment')) {
          return intoOnBudget && !fromOnBudget
        }
        return false
      })

      // Filter eligible outflows (spending from on-budget accounts with categories)
      const eligibleOutflowLike = rows.filter(r => {
        if (!['outflow','transfer','investment'].includes(r.transaction_type)) return false
        if (!r.budget_category_id) return false
        const fromIsOnBudget = isOnBudgetAccountType(r.from_account?.account_type_id) || isOnBudgetByAccountId(r.from_account_id)
        return fromIsOnBudget
      })

      // Initialize FIFO lots from checkpoint or empty
      const inflowLots: { date: Date; remaining: number; initial: number }[] =
        checkpoint ? checkpoint.lots.map(lot => ({
          date: new Date(lot.date),
          remaining: lot.remaining,
          initial: lot.initial
        })) : []

      // Add new inflows since checkpoint
      for (const r of eligibleInflows) {
        const amt = Number(r.fiat_amount ?? r.amount ?? 0)
        if (amt > 0) {
          inflowLots.push({ date: new Date(r.date), remaining: amt, initial: amt })
        }
      }

      // Ensure FIFO order
      inflowLots.sort((a, b) => a.date.getTime() - b.date.getTime())
      inflowLotsAvailable.value = inflowLots.length

      // Initialize monthly outflows from checkpoint or empty
      const monthlyOutflowsMap: MonthlyOutflows = checkpoint ? JSON.parse(JSON.stringify(checkpoint.monthly_outflows)) : {}

      // Process all outflows (to update both FIFO and monthly aggregates)
      // IMPORTANT: Only add transactions that occurred AFTER checkpoint to avoid double-counting
      const allOutflows = eligibleOutflowLike.slice().sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

      let newOutflowsCount = 0
      for (const o of allOutflows) {
        const amt = Math.max(0, Number(o.amount || 0))
        if (!amt) continue

        // Only add to monthly outflows if transaction is after checkpoint (to avoid double-counting)
        const outDate = new Date(o.date)
        if (checkpoint && outDate < checkpointDate) {
          continue // Skip transactions already in checkpoint
        }

        newOutflowsCount++
        const monthKey = toMonthKey(outDate)
        if (!monthlyOutflowsMap[monthKey]) monthlyOutflowsMap[monthKey] = {}
        const catId = o.budget_category_id || 'uncategorized'
        monthlyOutflowsMap[monthKey][catId] = (monthlyOutflowsMap[monthKey][catId] || 0) + amt
      }

      // Store monthly outflows in shared state
      sharedMonthlyOutflows.value = monthlyOutflowsMap

      // Constrain outflows to the selected range for TIA calculation
      const inRange = eligibleOutflowLike.filter(r => new Date(r.date) >= new Date(from) && new Date(r.date) < new Date(toExclusive))
      const outflowTypes: TxRow['transaction_type'][] = ['outflow', 'transfer', 'investment']

      // Compute TIA using FIFO
      let weightedDays = 0
      let totalConsumed = 0
      inflowLotsUsed.value = 0
      totalOutAmount.value = 0

      const outflows = inRange.filter(r => outflowTypes.includes(r.transaction_type))
      outflows.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

      // Make a working copy of lots for TIA calculation
      const workingLots = inflowLots.map(lot => ({ ...lot }))

      for (const o of outflows) {
        let need = Math.max(0, Number(o.amount || 0))
        totalOutAmount.value += need
        if (!need) continue
        const outDate = new Date(o.date)
        while (need > 0 && workingLots.length > 0) {
          const lot = workingLots[0]
          const take = Math.min(need, lot.remaining)
          if (take > 0) {
            weightedDays += take * dayDiff(lot.date, outDate)
            totalConsumed += take
            lot.remaining -= take
            need -= take
            if (lot.remaining < lot.initial) inflowLotsUsed.value += 1
          }
          if (lot.remaining <= 0.0000001) workingLots.shift()
        }
      }

      // Save checkpoint with current state (use original inflowLots, not working copy)
      const now = new Date()
      const newCheckpoint: CashflowCheckpoint = {
        checkpoint_at: now.toISOString(),
        lots: inflowLots.map(lot => ({
          date: lot.date.toISOString().split('T')[0],
          remaining: lot.remaining,
          initial: lot.initial
        })),
        monthly_outflows: monthlyOutflowsMap
      }

      // Opportunistically save checkpoint (don't fail if save fails)
      try {
        await saveCheckpoint(userId, newCheckpoint)
      } catch (saveErr) {
        console.warn('[Cashflow] Failed to save checkpoint (non-fatal):', saveErr)
      }

      if (inRange.length === 0) {
        return 0
      }
      if (totalConsumed <= 0) {
        return 0
      }
      matchedAmount.value = totalConsumed
      const tiaDays = weightedDays / totalConsumed
      return tiaDays
    } catch (e: unknown) {
      console.error('computeTia failed:', e)
      error.value = e instanceof Error ? e.message : 'Failed to compute TIA'
      return 0
    } finally {
      loading.value = false
    }
  }

  const reset = () => {
    sharedLoading.value = false
    sharedError.value = null
    sharedMatchedAmount.value = 0
    sharedTotalOutAmount.value = 0
    sharedInflowLotsAvailable.value = 0
    sharedInflowLotsUsed.value = 0
    sharedMonthlyOutflows.value = {}
  }

  return {
    loading,
    error,
    computeTia,
    monthlyOutflows,
    reset
  }
}

// Export reset function for logout
export const resetCashflow = () => {
  sharedLoading.value = false
  sharedError.value = null
  sharedMatchedAmount.value = 0
  sharedTotalOutAmount.value = 0
  sharedInflowLotsAvailable.value = 0
  sharedInflowLotsUsed.value = 0
  sharedMonthlyOutflows.value = {}
}

/**
 * CRITICAL: Clear module-level state before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  const clearOnUnload = () => {
    resetCashflow()
  }
  window.addEventListener('beforeunload', clearOnUnload)
  window.addEventListener('pagehide', clearOnUnload)
}

// Export invalidateCheckpoints for external use (e.g., from transaction store)
export const invalidateCashflowCheckpoints = async (): Promise<void> => {
  try {
    // Clear in-memory state
    sharedMonthlyOutflows.value = {}

    // Fetch current user
    const { data } = await supabaseRequest<{ user: any }>(
      client => client.auth.getUser(),
      { context: 'cashflow.invalidateCheckpoint.getUser', suppressAuthHandling: true, returnResponse: true }
    )
    const user = data?.user
    if (!user?.id) {
      console.warn('[Cashflow] Cannot invalidate checkpoints: user not authenticated')
      return
    }

    // Delete checkpoint for this user
    await supabaseRequest(
      client => client
        .from('cashflow_checkpoints')
        .delete()
        .eq('user_id', user.id),
      { context: 'cashflow.invalidateCheckpoint', retries: 1 }
    )
  } catch (e) {
    console.warn('[Cashflow] Failed to invalidate checkpoints:', e)
  }
}

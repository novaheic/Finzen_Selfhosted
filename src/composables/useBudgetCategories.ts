import { ref, computed } from 'vue'
import { supabaseRequest } from '@/supabase/request'
import type { BudgetCategory, CreateBudgetCategoryInput } from '@/types'
import { encryption, type EncryptableField } from '@/utils/encryption'
import { useDemoMode } from '@/composables/useDemoMode'

// Re-export for convenience
export type { BudgetCategory }

// Module-level shared state for ALL instances
const sharedCategories = ref<BudgetCategory[]>([])
const sharedLoading = ref(false)
const sharedError = ref<string | null>(null)
let inflightFetchPromise: Promise<void> | null = null

export const useBudgetCategories = () => {
  // All instances share the same ref objects
  const categories = sharedCategories
  const loading = sharedLoading
  const error = sharedError

  const fetchCategories = async () => {
    // If already fetching, await that promise
    if (inflightFetchPromise) {
      return inflightFetchPromise
    }

    const promise = (async () => {
      loading.value = true
      error.value = null
      
      try {
      // Check if user is authenticated; if auth still loading, wait briefly then recheck
      const { useAuthStore } = await import('@/stores/auth')
      const a = useAuthStore()
      await a.waitForAuth()
      const user = a.user
      if (!user) {
        // Gracefully skip fetch when unauthenticated; leave categories empty
        error.value = 'User not authenticated'
        return
      }

      // CRITICAL: Get current user ID and explicitly filter
      const userId = user.id

      let data = await supabaseRequest<any>(
        client => client
          .from('budget_categories')
          .select('id, user_id, parent_id, name_encrypted, name_hash, sort_order, is_active, archived_at, created_at')
          .eq('user_id', userId)  // EXPLICIT user filter
          .order('sort_order', { ascending: true }),
        { context: 'budget.fetchCategories', retries: 1 }
      ) as BudgetCategory[] | null

      // Decrypt category names
      if (data && data.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['category_name']
          data = await encryption.decryptBatch(data as unknown as Record<string, unknown>[], fieldsToDecrypt, userId) as unknown as BudgetCategory[]
        } catch (decryptErr) {
          console.error('[Encryption] Failed to decrypt category names:', decryptErr)
        }
      }

      categories.value = data || []
      
        // Ensure default categories exist (best-effort, ignore failures for UX)
        try { await ensureDefaultBalanceCategory() } catch {}
        try { await ensureInvestmentsSub() } catch {}
        try { await ensureSavingsSub() } catch {}
        try { await ensureDebtsSub() } catch {}
      } catch (e) {
        console.error('Failed to fetch categories:', e)
        error.value = e instanceof Error ? e.message : 'Failed to fetch categories'
      } finally {
        loading.value = false
        inflightFetchPromise = null
      }
    })()

    inflightFetchPromise = promise
    return promise
  }

  const ensureDefaultBalanceCategory = async () => {
    // Check if ANY master category without parent exists (could be "Other" or any other name)
    const masterCategories = categories.value.filter(c => !c.parent_id && c.is_active)
    
    // If at least one master exists, don't create "Other" automatically
    // (prevents duplicate creation if decryption hasn't completed yet)
    if (masterCategories.length > 0) {
      return
    }
    
    // Only create "Other" if NO masters exist at all
    const balanceCategory = categories.value.find(c => c.name?.toLowerCase() === 'other')
    if (!balanceCategory) {
      try {
        // Double-check authentication before insert
        const { useAuthStore: useAuthStore2 } = await import('@/stores/auth')
        const a2 = useAuthStore2()
        const user = a2.user
        
        if (!user?.id) {
          throw new Error('User not authenticated for category creation')
        }
        
        // Build payload with encryption (REQUIRED - plaintext columns have been dropped)
        const categoryPayload: Record<string, unknown> = {
          user_id: user.id,
          sort_order: 999,
          is_active: true
        }

        // Always encrypt - plaintext columns have been dropped from database
        try {
          const key = await encryption.getUserKey(user.id)
          categoryPayload.name_encrypted = await encryption.encrypt('Other', key)
          categoryPayload.name_hash = await encryption.computeNameHash('Other', user.id)
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt default category name:', encErr)
          throw new Error('Encryption is required but failed')
        }

        const data = await supabaseRequest<BudgetCategory | null>(
          client => client
            .from('budget_categories')
            .insert(categoryPayload)
            .select()
            .single(),
          { context: 'budget.ensureDefaultBalanceCategory', retries: 1 }
        )
        
        if (data) {
          categories.value.push(data)
        }
      } catch (e: any) {
        console.error('Failed to ensure Other category exists:', e)
        if (e?.code === '23505') {
          const { useAuthStore: useAuthStore3 } = await import('@/stores/auth')
          const authUserId = useAuthStore3().user?.id
          if (!authUserId) return
          
          const otherHash = await encryption.computeNameHash('Other', authUserId)
          const existingData = await supabaseRequest<BudgetCategory | null>(
            client => client
              .from('budget_categories')
              .select('id, user_id, parent_id, name_encrypted, name_hash, sort_order, is_active')
              .eq('name_hash', otherHash)
              .single(),
            { context: 'budget.ensureDefaultBalanceCategory.lookup', retries: 0 }
          )
          if (existingData) {
            categories.value.push(existingData)
          }
          return
        }
      }
    } else {

    }
  }

  const investmentsSub = computed(() => categories.value.find(c => c.parent_id && c.name?.toLowerCase() === 'investments'))
  const savingsSub = computed(() => categories.value.find(c => c.parent_id && c.name?.toLowerCase() === 'savings'))
  const debtsSub = computed(() => categories.value.find(c => c.parent_id && c.name?.toLowerCase() === 'debts'))

  const ensureInvestmentsSub = async () => {
    // Ensure master 'Other' exists first
    await ensureDefaultBalanceCategory()
    const master = balanceMaster.value
    if (!master) return
    if (!investmentsSub.value) {
      try {
        const { useAuthStore: useAuthStore3 } = await import('@/stores/auth')
        const a3 = useAuthStore3()
        const user = a3.user
        if (!user?.id) throw new Error('User not authenticated for category creation')
        const investmentPayload: Record<string, unknown> = { user_id: user.id, parent_id: master.id, sort_order: 2, is_active: true }
        // Always encrypt - plaintext columns have been dropped
        try {
          const key = await encryption.getUserKey(user.id)
          investmentPayload.name_encrypted = await encryption.encrypt('Investments', key)
          investmentPayload.name_hash = await encryption.computeNameHash('Investments', user.id)
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt category name:', encErr)
          throw new Error('Encryption is required but failed')
        }
        const data = await supabaseRequest<BudgetCategory | null>(
          client => client
            .from('budget_categories')
            .insert(investmentPayload)
            .select('*')
            .single(),
          { context: 'budget.ensureInvestmentsSub', retries: 1 }
        )
        if (data) categories.value.push(data as any)
      } catch (e) {
        console.error('Failed to ensure Investments sub-category exists:', e)
      }
    }
  }

  const ensureSavingsSub = async () => {
    // Ensure master 'Other' exists first
    await ensureDefaultBalanceCategory()
    const master = balanceMaster.value
    if (!master) return
    if (!savingsSub.value) {
      try {
        const { useAuthStore: useAuthStore3 } = await import('@/stores/auth')
        const a3 = useAuthStore3()
        const user = a3.user
        if (!user?.id) throw new Error('User not authenticated for category creation')
        const savingsPayload: Record<string, unknown> = { user_id: user.id, parent_id: master.id, sort_order: 3, is_active: true }
        // Always encrypt - plaintext columns have been dropped
        try {
          const key = await encryption.getUserKey(user.id)
          savingsPayload.name_encrypted = await encryption.encrypt('Savings', key)
          savingsPayload.name_hash = await encryption.computeNameHash('Savings', user.id)
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt category name:', encErr)
          throw new Error('Encryption is required but failed')
        }
        const data = await supabaseRequest<BudgetCategory | null>(
          client => client
            .from('budget_categories')
            .insert(savingsPayload)
            .select('id, user_id, parent_id, name_encrypted, name_hash, sort_order, is_active, created_at')
            .single(),
          { context: 'budget.ensureSavingsSub', retries: 1 }
        )
        if (data) categories.value.push(data as any)
      } catch (e) {
        console.error('Failed to ensure Savings sub-category exists:', e)
      }
    }
  }

  const ensureDebtsSub = async () => {
    // Ensure master 'Other' exists first
    await ensureDefaultBalanceCategory()
    const master = balanceMaster.value
    if (!master) return
    if (!debtsSub.value) {
      try {
        const { useAuthStore: useAuthStore3 } = await import('@/stores/auth')
        const a3 = useAuthStore3()
        const user = a3.user
        if (!user?.id) throw new Error('User not authenticated for category creation')
        const debtsPayload: Record<string, unknown> = { user_id: user.id, parent_id: master.id, sort_order: 4, is_active: true }
        // Always encrypt - plaintext columns have been dropped
        try {
          const key = await encryption.getUserKey(user.id)
          debtsPayload.name_encrypted = await encryption.encrypt('Debts', key)
          debtsPayload.name_hash = await encryption.computeNameHash('Debts', user.id)
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt category name:', encErr)
          throw new Error('Encryption is required but failed')
        }
        const data = await supabaseRequest<BudgetCategory | null>(
          client => client
            .from('budget_categories')
            .insert(debtsPayload)
            .select('*')
            .single(),
          { context: 'budget.ensureDebtsSub', retries: 1 }
        )
        if (data) categories.value.push(data as any)
      } catch (e) {
        console.error('Failed to ensure Debts sub-category exists:', e)
      }
    }
  }

  const addCategory = async (input: CreateBudgetCategoryInput) => {
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    try {
      // Build payload - plaintext columns have been dropped
      const payload: Record<string, unknown> = { ...input }

      // Always encrypt - plaintext columns have been dropped
      if (input.name) {
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const userId = useAuthStore().user?.id
          if (userId) {
            const key = await encryption.getUserKey(userId)
            payload.name_encrypted = await encryption.encrypt(input.name, key)
            payload.name_hash = await encryption.computeNameHash(input.name, userId)
            delete payload.name  // Remove plaintext
          }
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt category name:', encErr)
          throw new Error('Encryption is required but failed')
        }
      }

      const data = await supabaseRequest<BudgetCategory>(
        client => client
          .from('budget_categories')
          .insert(payload)
          .select()
          .single(),
        { context: 'budget.addCategory', retries: 1 }
      )

      if (!data) throw new Error('No data returned from insert')
      categories.value.push(data)
      return data
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to create category'
      throw e
    }
  }

  const updateCategory = async (id: string, updates: Partial<BudgetCategory>) => {
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    try {
      // Build payload - plaintext columns have been dropped
      const payload: Record<string, unknown> = { ...updates }

      // Always encrypt if name is being updated
      if (updates.name !== undefined) {
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const userId = useAuthStore().user?.id
          if (userId) {
            const key = await encryption.getUserKey(userId)
            payload.name_encrypted = await encryption.encrypt(updates.name, key)
            payload.name_hash = await encryption.computeNameHash(updates.name, userId)
            delete payload.name  // Remove plaintext - columns have been dropped
          }
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt category name on update:', encErr)
          throw new Error('Encryption is required but failed')
        }
      }

      const data = await supabaseRequest<BudgetCategory>(
        client => client
          .from('budget_categories')
          .update(payload)
          .eq('id', id)
          .select()
          .single(),
        { context: 'budget.updateCategory', retries: 1 }
      )

      if (!data) throw new Error('No data returned from update')
      const index = categories.value.findIndex(c => c.id === id)
      if (index !== -1) {
        categories.value[index] = data
      }

      return data
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update category'
      throw e
    }
  }

  const deleteCategory = async (id: string) => {
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    try {
      await supabaseRequest(
        client => client
          .from('budget_categories')
          .delete()
          .eq('id', id),
        { context: 'budget.deleteCategory', retries: 1 }
      )
      
      categories.value = categories.value.filter(c => c.id !== id)
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to delete category'
      throw e
    }
  }

  // Computed properties
  const activeCategories = computed(() => 
    categories.value.filter(c => c.is_active)
  )

  const balanceMaster = computed(() => categories.value.find(c => !c.parent_id && c.name?.toLowerCase() === 'other'))
  const uncategorizedSub = computed(() => categories.value.find(c => c.parent_id && c.name?.toLowerCase() === 'uncategorized'))

  const ensureUncategorizedSub = async () => {
    // Ensure master 'Other' exists first
    await ensureDefaultBalanceCategory()
    const master = balanceMaster.value
    if (!master) return
    if (!uncategorizedSub.value) {
      try {
        const { useAuthStore: useAuthStore4 } = await import('@/stores/auth')
        const a4 = useAuthStore4()
        const user = a4.user
        if (!user?.id) throw new Error('User not authenticated for category creation')
        const uncatPayload: Record<string, unknown> = { user_id: user.id, parent_id: master.id, sort_order: 1, is_active: true }
        // Always encrypt - plaintext columns have been dropped
        try {
          const key = await encryption.getUserKey(user.id)
          uncatPayload.name_encrypted = await encryption.encrypt('Uncategorized', key)
          uncatPayload.name_hash = await encryption.computeNameHash('Uncategorized', user.id)
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt category name:', encErr)
          throw new Error('Encryption is required but failed')
        }
        const data = await supabaseRequest<BudgetCategory | null>(
          client => client
            .from('budget_categories')
            .insert(uncatPayload)
            .select('id, user_id, parent_id, name_encrypted, name_hash, sort_order, is_active, created_at')
            .single(),
          { context: 'budget.ensureUncategorizedSub', retries: 1 }
        )
        if (data) categories.value.push(data as any)
      } catch (e) {
        console.error('Failed to ensure Uncategorized sub-category exists:', e)
      }
    }
  }

  const reset = () => {
    sharedCategories.value = []
    sharedLoading.value = false
    sharedError.value = null
    inflightFetchPromise = null
  }

  return {
    categories: computed(() => categories.value),
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    activeCategories,
    balanceCategory: balanceMaster,
    investmentsSub,
    savingsSub,
    debtsSub,
    ensureUncategorizedSub,
    ensureInvestmentsSub,
    ensureSavingsSub,
    ensureDebtsSub,
    fetchCategories,
    addCategory,
    updateCategory,
    deleteCategory,
    ensureDefaultBalanceCategory,
    reset
  }
}

// Export reset function for logout
export const resetBudgetCategories = () => {
  sharedCategories.value = []
  sharedLoading.value = false
  sharedError.value = null
  inflightFetchPromise = null
}

/**
 * CRITICAL: Clear module-level state before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  const clearOnUnload = () => {
    resetBudgetCategories()
  }
  window.addEventListener('beforeunload', clearOnUnload)
  window.addEventListener('pagehide', clearOnUnload)
}
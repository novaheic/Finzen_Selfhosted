import { ref, computed } from 'vue'
import { supabase } from '@/supabase/client'
import type { TransactionTag } from '@/types'
import { encryption, type EncryptableField } from '@/utils/encryption'

export const useTransactionTags = () => {
  const tags = ref<TransactionTag[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  // Cached usage counts per outflow category: { [categoryId]: { [tagNameHash]: count } }
  const categoryUsage = ref<Record<string, Record<string, number>>>({})

  // Get tags for a specific transaction type, sorted by usage
  const getTagsForType = (transactionType: 'inflow' | 'outflow') => {
    return computed(() => 
      tags.value
        .filter(tag => tag.transaction_type === transactionType && (tag.usage_count || 0) > 0)
        .sort((a, b) => {
          // Sort by usage_count descending, then by last_used descending
          if (b.usage_count !== a.usage_count) {
            return b.usage_count - a.usage_count
          }
          return new Date(b.last_used).getTime() - new Date(a.last_used).getTime()
        })
    )
  }

  // Get top 5 tags for a transaction type
  const getTopTagsForType = (transactionType: 'inflow' | 'outflow') => {
    return computed(() => getTagsForType(transactionType).value.slice(0, 5))
  }

  // Fetch per-category usage for outflow tags
  const fetchCategoryUsage = async (categoryId: string) => {
    if (!categoryId) return
    try {
      const { data, error: fetchErr } = await supabase
        .from('transaction_tag_category_usage')
        .select('tag_name_hash, usage_count')
        .eq('category_id', categoryId)

      if (fetchErr) throw fetchErr
      const counts: Record<string, number> = {}
      ;(data || []).forEach((r: any) => {
        const key = String(r.tag_name_hash || '')
        if (!key) return
        counts[key] = Number(r.usage_count || 0)
      })
      categoryUsage.value[categoryId] = counts
    } catch (e) {
      // Non-fatal; leave counts empty for this category
    }
  }

  // Filter and sort tags with optional category context
  const filterTags = (
    transactionType: 'inflow' | 'outflow',
    searchTerm: string,
    categoryId?: string,
    options?: { categoryOnlyWhenEmpty?: boolean }
  ) => {
    // Exclude internal/system tags like "Starting Balance"
    const base = getTagsForType(transactionType).value.filter(tag =>
      tag.tag_name.toLowerCase() !== 'starting balance'
    )
    const categoryOnlyWhenEmpty = options?.categoryOnlyWhenEmpty === true

    // Comparator: category usage desc (only for outflow with category), then global usage_count desc, then last_used desc
    const comparator = (a: TransactionTag, b: TransactionTag) => {
      if (transactionType === 'outflow' && categoryId) {
        const counts = categoryUsage.value[categoryId] || {}
        const ca = counts[a.tag_name_hash || ''] || 0
        const cb = counts[b.tag_name_hash || ''] || 0
        if (cb !== ca) return cb - ca
      }
      if (b.usage_count !== a.usage_count) return b.usage_count - a.usage_count
      return new Date(b.last_used).getTime() - new Date(a.last_used).getTime()
    }

    const dedupeByName = (list: TransactionTag[]) => (
      list.filter((tag, index, arr) => {
        const key = tag.tag_name.toLowerCase()
        return index === arr.findIndex(t => t.tag_name.toLowerCase() === key)
      })
    )

    if (!searchTerm.trim()) {
      // When category is selected, show only tags used with that category by default.
      const counts = (transactionType === 'outflow' && categoryId)
        ? (categoryUsage.value[categoryId] || {})
        : {}
      const categoryFiltered = (transactionType === 'outflow' && categoryId && categoryOnlyWhenEmpty)
        ? base.filter(tag => !!counts[tag.tag_name_hash || ''])
        : base
      const list = categoryFiltered.length > 0 ? categoryFiltered : base
      return dedupeByName([...list].sort(comparator)).slice(0, 10)
    }

    const lowered = searchTerm.toLowerCase()
    const filtered = base.filter(tag => tag.tag_name.toLowerCase().includes(lowered))
    return dedupeByName(filtered.sort(comparator)).slice(0, 10)
  }

  // Fetch all tags for the current user
  const fetchTags = async () => {
    try {
      loading.value = true
      error.value = null

      const { data, error: fetchError } = await supabase
        .from('transaction_tags')
        .select('id, user_id, tag_name_encrypted, tag_name_hash, transaction_type, usage_count, last_used, created_at')
        .order('usage_count', { ascending: false })
        .order('last_used', { ascending: false })

      if (fetchError) throw fetchError

      let tagData = (data || []) as TransactionTag[]

      // Decrypt tag names
      if (tagData.length > 0) {
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const userId = useAuthStore().user?.id
          if (userId) {
            const fieldsToDecrypt: EncryptableField[] = ['tag_name']
            tagData = await encryption.decryptBatch(tagData as unknown as Record<string, unknown>[], fieldsToDecrypt, userId) as unknown as TransactionTag[]
          }
        } catch (decryptErr) {
          console.error('[Encryption] Failed to decrypt tag names, falling back to plaintext:', decryptErr)
        }
      }

      tags.value = tagData
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to fetch tags'
    } finally {
      loading.value = false
    }
  }

  // Add or update a tag (increment usage if exists, create if new)
  // NOTE: This function queries the database directly to find existing tags,
  // rather than relying on local state (tags.value). This is important because
  // this function may be called from contexts where the composable is freshly
  // instantiated (e.g., from transactions store) and tags.value would be empty.
  const addOrUpdateTag = async (tagName: string, transactionType: 'inflow' | 'outflow') => {
    if (!tagName.trim()) return

    try {
      const { useAuthStore } = await import('@/stores/auth')
      const a = useAuthStore()
      const userId = a.user?.id
      if (!userId) throw new Error('User not authenticated')

      const trimmedName = tagName.trim()

      // Always compute the hash for lookup (used for deduplication)
      const tagNameHash = await encryption.computeNameHash(trimmedName, userId)

      // Query database directly to check if tag exists (don't rely on local state)
      const { data: existingData } = await supabase
        .from('transaction_tags')
        .select('id, usage_count')
        .eq('user_id', userId)
        .eq('tag_name_hash', tagNameHash)
        .eq('transaction_type', transactionType)
        .maybeSingle()

      if (existingData) {
        // Update existing tag - increment usage count
        const { data, error: updateError } = await supabase
          .from('transaction_tags')
          .update({
            usage_count: existingData.usage_count + 1,
            last_used: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .eq('id', existingData.id)
          .select()
          .single()

        if (updateError) throw updateError

        // Update local state if populated (for UI components)
        if (tags.value.length > 0) {
          const index = tags.value.findIndex(tag => tag.id === existingData.id)
          if (index !== -1 && data) {
            tags.value[index] = data as TransactionTag
          }
        }
      } else {
        // Create new tag - build payload with encryption
        const tagPayload: Record<string, unknown> = {
          user_id: userId,
          tag_name: trimmedName,
          tag_name_hash: tagNameHash,
          transaction_type: transactionType,
          usage_count: 1,
          last_used: new Date().toISOString()
        }

        // Always encrypt - plaintext columns have been dropped
        try {
          const key = await encryption.getUserKey(userId)
          tagPayload.tag_name_encrypted = await encryption.encrypt(trimmedName, key)
          delete tagPayload.tag_name  // Remove plaintext - column has been dropped
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt tag name:', encErr)
          throw new Error('Encryption is required but failed')
        }

        const { data, error: insertError } = await supabase
          .from('transaction_tags')
          .insert(tagPayload)
          .select()
          .single()

        if (insertError) throw insertError

        // Add to local state if populated (for UI components)
        if (data && tags.value.length > 0) {
          tags.value.push(data as TransactionTag)
        }
      }
    } catch (e) {
      console.error('Error adding/updating tag:', e)
      error.value = e instanceof Error ? e.message : 'Failed to save tag'
    }
  }

  // Delete a tag
  const deleteTag = async (tagId: string) => {
    try {
      const { error: deleteError } = await supabase
        .from('transaction_tags')
        .delete()
        .eq('id', tagId)

      if (deleteError) throw deleteError

      // Remove from local state
      tags.value = tags.value.filter(tag => tag.id !== tagId)
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to delete tag'
    }
  }

  return {
    // state
    tags,
    loading,
    error,
    categoryUsage,
    // computed
    getTagsForType,
    getTopTagsForType,
    // methods
    fetchTags,
    fetchCategoryUsage,
    filterTags,
    addOrUpdateTag,
    deleteTag
  }
}

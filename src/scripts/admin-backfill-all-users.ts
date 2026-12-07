/**
 * Admin Script: Backfill budget balances for ALL users
 *
 * This runs the balance backfill for every user in your database.
 * Run this ONCE as an admin after deploying the balance_encrypted migration.
 *
 * Usage (from browser console as admin):
 *   import('/src/scripts/admin-backfill-all-users').then(m => m.backfillAllUsers())
 */

import { supabase } from '@/supabase/client'
import { encryption } from '@/utils/encryption'
import type { EncryptableField } from '@/utils/encryption'

interface UserSummary {
  userId: string
  entriesProcessed: number
  balancesSaved: number
  error?: string
}

export async function backfillAllUsers() {
  console.log('🔄 Starting admin backfill for ALL users...')

  try {
    // Step 1: Get all unique user IDs from budget_entries
    console.log('📥 Fetching all users...')
    const { data: users, error: usersError } = await supabase
      .from('budget_entries')
      .select('user_id')

    if (usersError) throw usersError

    const uniqueUserIds = [...new Set(users?.map(u => u.user_id) || [])]
    console.log(`👥 Found ${uniqueUserIds.length} users with budget data`)

    if (uniqueUserIds.length === 0) {
      console.log('✅ No users to backfill')
      return { success: true, users: [] }
    }

    // Step 2: Process each user
    const results: UserSummary[] = []
    let successCount = 0
    let failCount = 0

    for (let i = 0; i < uniqueUserIds.length; i++) {
      const userId = uniqueUserIds[i]
      console.log(`\n🔄 [${i + 1}/${uniqueUserIds.length}] Processing user ${userId.substring(0, 8)}...`)

      try {
        const result = await backfillUserBalances(userId)
        results.push(result)
        successCount++
        console.log(`✅ User ${userId.substring(0, 8)}: ${result.balancesSaved} balances saved`)
      } catch (error) {
        failCount++
        const errorMsg = error instanceof Error ? error.message : String(error)
        console.error(`❌ User ${userId.substring(0, 8)} failed:`, errorMsg)
        results.push({
          userId,
          entriesProcessed: 0,
          balancesSaved: 0,
          error: errorMsg
        })
      }
    }

    console.log('\n' + '='.repeat(60))
    console.log('✅ Admin backfill complete!')
    console.log(`📊 Summary:`)
    console.log(`   - Total users: ${uniqueUserIds.length}`)
    console.log(`   - Successful: ${successCount}`)
    console.log(`   - Failed: ${failCount}`)
    console.log(`   - Total balances saved: ${results.reduce((sum, r) => sum + r.balancesSaved, 0)}`)
    console.log('='.repeat(60))

    return {
      success: true,
      totalUsers: uniqueUserIds.length,
      successCount,
      failCount,
      results
    }
  } catch (error) {
    console.error('❌ Admin backfill failed:', error)
    throw error
  }
}

// Backfill balances for a single user (similar to backfillBudgetBalances but takes userId)
async function backfillUserBalances(userId: string): Promise<UserSummary> {
  // Fetch all budget entries for this user
  const { data: entries, error: entriesError } = await supabase
    .from('budget_entries')
    .select('id, user_id, category_id, month, budgeted_amount_encrypted, balance_encrypted')
    .eq('user_id', userId)
    .order('month', { ascending: true })

  if (entriesError) throw entriesError
  if (!entries || entries.length === 0) {
    return { userId, entriesProcessed: 0, balancesSaved: 0 }
  }

  // Decrypt budgeted amounts
  const fieldsToDecrypt: EncryptableField[] = ['budgeted_amount']
  const decryptedEntries = await encryption.decryptBatch(
    entries as unknown as Record<string, unknown>[],
    fieldsToDecrypt,
    userId
  ) as any[]

  // Fetch on-budget accounts
  const { data: accounts } = await supabase
    .from('accounts')
    .select('id, account_types!inner(category)')
    .eq('user_id', userId)
    .eq('account_types.category', 'on_budget')

  const onBudgetAccountIds = new Set(accounts?.map(a => a.id) || [])

  // Fetch all transactions
  const { data: transactions } = await supabase
    .from('transactions')
    .select('date, amount_encrypted, budget_category_id, from_account_id, transaction_type')
    .eq('user_id', userId)
    .in('transaction_type', ['outflow', 'transfer', 'investment'])
    .not('budget_category_id', 'is', null)
    .order('date', { ascending: true })

  // Decrypt transaction amounts
  const txFieldsToDecrypt: EncryptableField[] = ['amount']
  const decryptedTransactions = (transactions && transactions.length > 0)
    ? await encryption.decryptBatch(
        transactions as unknown as Record<string, unknown>[],
        txFieldsToDecrypt,
        userId
      ) as any[]
    : []

  // Group entries by category
  const entriesByCategory = new Map<string, any[]>()
  for (const entry of decryptedEntries) {
    if (!entriesByCategory.has(entry.category_id)) {
      entriesByCategory.set(entry.category_id, [])
    }
    entriesByCategory.get(entry.category_id)!.push(entry)
  }

  // Calculate balances for each category
  const balancesToSave: Array<{ id: string; balance: number }> = []

  for (const [categoryId, categoryEntries] of entriesByCategory) {
    categoryEntries.sort((a, b) => a.month.localeCompare(b.month))

    let priorCarry = 0

    for (const entry of categoryEntries) {
      // Calculate spent for this month
      const monthStart = new Date(entry.month)
      const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0)

      const spent = decryptedTransactions
        .filter(tx => {
          if (tx.budget_category_id !== categoryId) return false
          if (!onBudgetAccountIds.has(tx.from_account_id)) return false

          const txDate = new Date(tx.date)
          return txDate >= monthStart && txDate <= monthEnd
        })
        .reduce((sum, tx) => sum + (tx.amount || 0), 0)

      // Calculate balance
      const budgeted = entry.budgeted_amount || 0
      const balance = budgeted + priorCarry - spent

      // Save for update
      balancesToSave.push({ id: entry.id, balance })

      // This balance becomes next month's carry
      priorCarry = balance
    }
  }

  // Encrypt and save balances in batches
  const BATCH_SIZE = 50
  let savedCount = 0

  for (let i = 0; i < balancesToSave.length; i += BATCH_SIZE) {
    const batch = balancesToSave.slice(i, i + BATCH_SIZE)

    // Encrypt balances
    const fieldsToEncrypt: EncryptableField[] = ['balance']
    const encryptedBatch = await Promise.all(
      batch.map(async ({ id, balance }) => {
        const encrypted = await encryption.encryptRecord(
          { balance },
          fieldsToEncrypt,
          userId
        )
        return {
          id,
          balance_encrypted: encrypted.balance_encrypted
        }
      })
    )

    // Update in database
    for (const { id, balance_encrypted } of encryptedBatch) {
      const { error: updateError } = await supabase
        .from('budget_entries')
        .update({ balance_encrypted })
        .eq('id', id)

      if (!updateError) {
        savedCount++
      }
    }
  }

  return {
    userId,
    entriesProcessed: entries.length,
    balancesSaved: savedCount
  }
}

// Make it available in browser console
if (typeof window !== 'undefined') {
  (window as any).backfillAllUsers = backfillAllUsers
}

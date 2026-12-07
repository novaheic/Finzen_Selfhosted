/**
 * Backfill Script: Calculate and save historical budget balances
 *
 * This script populates the balance_encrypted column for all existing budget entries.
 * It calculates: balance = budgeted + prior_carry - spent
 *
 * Run this once after deploying the balance_encrypted migration.
 *
 * Usage:
 *   npm run backfill:balances
 * Or from the browser console:
 *   import('/src/scripts/backfill-budget-balances').then(m => m.backfillBudgetBalances())
 */

import { supabase } from '@/supabase/client'
import { encryption } from '@/utils/encryption'
import type { EncryptableField } from '@/utils/encryption'

interface BudgetEntry {
  id: string
  user_id: string
  category_id: string
  month: string
  budgeted_amount_encrypted: string
  budgeted_amount?: number
  balance_encrypted?: string
  balance?: number
}

interface Transaction {
  date: string
  amount_encrypted: string
  amount?: number
  budget_category_id: string
  from_account_id: string
  transaction_type: string
}

export async function backfillBudgetBalances() {
  console.log('🔄 Starting budget balance backfill...')

  try {
    // Get current user
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      throw new Error('User not authenticated')
    }
    const userId = user.id
    console.log(`👤 User ID: ${userId}`)

    // Step 1: Fetch all budget entries for user, ordered by month
    console.log('📥 Fetching budget entries...')
    const { data: entries, error: entriesError } = await supabase
      .from('budget_entries')
      .select('id, user_id, category_id, month, budgeted_amount_encrypted, balance_encrypted')
      .eq('user_id', userId)
      .order('month', { ascending: true })

    if (entriesError) throw entriesError
    if (!entries || entries.length === 0) {
      console.log('✅ No budget entries found - nothing to backfill')
      return
    }

    console.log(`📊 Found ${entries.length} budget entries`)

    // Step 2: Decrypt budgeted amounts
    console.log('🔓 Decrypting budgeted amounts...')
    const fieldsToDecrypt: EncryptableField[] = ['budgeted_amount']
    const decryptedEntries = await encryption.decryptBatch(
      entries as unknown as Record<string, unknown>[],
      fieldsToDecrypt,
      userId
    ) as unknown as BudgetEntry[]

    // Step 3: Fetch all on-budget accounts (join with account_types to get category)
    console.log('🏦 Fetching on-budget accounts...')
    const { data: accounts, error: accountsError } = await supabase
      .from('accounts')
      .select('id, account_types!inner(category)')
      .eq('user_id', userId)
      .eq('account_types.category', 'on_budget')

    if (accountsError) {
      console.error('❌ Failed to fetch accounts:', accountsError)
      throw accountsError
    }

    const onBudgetAccountIds = new Set(accounts?.map(a => a.id) || [])
    console.log(`📋 Found ${onBudgetAccountIds.size} on-budget accounts`)

    // Step 4: Fetch all transactions
    console.log('📥 Fetching transactions...')
    const { data: transactions, error: txError } = await supabase
      .from('transactions')
      .select('date, amount_encrypted, budget_category_id, from_account_id, transaction_type')
      .eq('user_id', userId)
      .in('transaction_type', ['outflow', 'transfer', 'investment'])
      .not('budget_category_id', 'is', null)
      .order('date', { ascending: true })

    if (txError) throw txError

    // Decrypt transaction amounts
    console.log('🔓 Decrypting transaction amounts...')
    const txFieldsToDecrypt: EncryptableField[] = ['amount']
    const decryptedTransactions = (transactions && transactions.length > 0)
      ? await encryption.decryptBatch(
          transactions as unknown as Record<string, unknown>[],
          txFieldsToDecrypt,
          userId
        ) as unknown as Transaction[]
      : []

    console.log(`💸 Found ${decryptedTransactions.length} transactions`)

    // Step 5: Group entries by category
    const entriesByCategory = new Map<string, BudgetEntry[]>()
    for (const entry of decryptedEntries) {
      if (!entriesByCategory.has(entry.category_id)) {
        entriesByCategory.set(entry.category_id, [])
      }
      entriesByCategory.get(entry.category_id)!.push(entry)
    }

    console.log(`📁 Processing ${entriesByCategory.size} categories...`)

    // Step 6: Calculate balances for each category
    const balancesToSave: Array<{ id: string; balance: number }> = []
    let processedCategories = 0

    // Get category names for better logging
    const { data: categories } = await supabase
      .from('budget_categories')
      .select('id, name_encrypted')
      .eq('user_id', userId)

    const categoryNames = new Map<string, string>()
    if (categories) {
      const fieldsToDecrypt: EncryptableField[] = ['category_name']
      const decryptedCats = await encryption.decryptBatch(
        categories as unknown as Record<string, unknown>[],
        fieldsToDecrypt,
        userId
      )
      decryptedCats.forEach((cat: any) => categoryNames.set(cat.id, cat.name || 'Unknown'))
    }

    for (const [categoryId, categoryEntries] of entriesByCategory) {
      const categoryName = categoryNames.get(categoryId) || categoryId

      // Sort entries by month (should already be sorted, but double-check)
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

        // Verbose logging for debugging (first entry of each category)
        if (priorCarry === 0 && categoryEntries.indexOf(entry) === 0) {
          console.log(`  📝 ${categoryName} [${entry.month.substring(0, 7)}]: budgeted=${budgeted.toFixed(2)}, carry=${priorCarry.toFixed(2)}, spent=${spent.toFixed(2)}, balance=${balance.toFixed(2)}`)
        }

        // Save for update
        balancesToSave.push({ id: entry.id, balance })

        // This balance becomes next month's carry
        priorCarry = balance
      }

      processedCategories++
      if (processedCategories % 10 === 0) {
        console.log(`  ⏳ Processed ${processedCategories}/${entriesByCategory.size} categories...`)
      }
    }

    console.log(`✅ Calculated ${balancesToSave.length} balances`)

    // Step 7: Encrypt and save balances in batches
    console.log('🔐 Encrypting and saving balances...')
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

        if (updateError) {
          console.error(`❌ Failed to update entry ${id}:`, updateError)
        } else {
          savedCount++
        }
      }

      console.log(`  💾 Saved ${savedCount}/${balancesToSave.length} balances...`)
    }

    console.log('✅ Backfill complete!')
    console.log(`📊 Summary:`)
    console.log(`   - Total entries: ${entries.length}`)
    console.log(`   - Categories processed: ${entriesByCategory.size}`)
    console.log(`   - Balances saved: ${savedCount}`)

    return {
      success: true,
      totalEntries: entries.length,
      categoriesProcessed: entriesByCategory.size,
      balancesSaved: savedCount
    }
  } catch (error) {
    console.error('❌ Backfill failed:', error)
    throw error
  }
}

// Allow running from console
if (typeof window !== 'undefined') {
  (window as any).backfillBudgetBalances = backfillBudgetBalances
}

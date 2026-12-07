/**
 * Net Worth Checkpoints System
 * 
 * Stores encrypted snapshots of account balances to optimize historical chart calculations.
 * Checkpoints are generated every 50 transactions after the user has 500+ total transactions.
 */

import { supabase } from '@/supabase/client'
import { encryption, type EncryptableField } from '@/utils/encryption'

interface CheckpointData {
  checkpoint_date: string // YYYY-MM-DD
  account_balances: Record<string, number> // { account_id: balance }
  cash_balance: number
  investment_value: number
  net_worth: number
  transaction_count: number
}

interface EncryptedCheckpoint {
  checkpoint_date: string
  account_balances_encrypted: string
  cash_balance_encrypted: string
  investment_value_encrypted: string | null
  net_worth_encrypted: string
  transaction_count: number
}

/**
 * Check if user should have checkpoints generated
 * Only generate for users with 500+ transactions
 */
export async function shouldGenerateCheckpoints(userId: string): Promise<boolean> {
  const { count } = await supabase
    .from('transactions')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)

  return (count || 0) >= 500
}

/**
 * Get user's total transaction count
 */
export async function getTransactionCount(userId: string): Promise<number> {
  const { count } = await supabase
    .from('transactions')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)

  return count || 0
}

/**
 * Generate a checkpoint for the user's current state
 */
export async function generateCheckpoint(userId: string): Promise<void> {
  try {
    // Check if we should generate checkpoints
    const shouldGenerate = await shouldGenerateCheckpoints(userId)
    if (!shouldGenerate) {
      console.log('[Checkpoints] Skipping - user has <500 transactions')
      return
    }

    // Get current account balances
    const { data: accounts, error: accountsError } = await supabase
      .from('accounts')
      .select('id, current_balance_encrypted, account_type_id, account_type:account_types(category)')
      .eq('user_id', userId)

    if (accountsError) throw accountsError
    if (!accounts || accounts.length === 0) return

    // Decrypt balances
    let decryptedAccounts = accounts
    if (accounts.length > 0) {
      try {
        const fieldsToDecrypt: EncryptableField[] = ['current_balance']
        decryptedAccounts = await encryption.decryptBatch(
          accounts as unknown as Record<string, unknown>[],
          fieldsToDecrypt,
          userId
        ) as unknown as typeof accounts
      } catch (e) {
        console.error('[Checkpoints] Failed to decrypt account balances:', e)
        return
      }
    }

    // Build account balances map
    const accountBalances: Record<string, number> = {}
    let cashBalance = 0
    let investmentValue = 0
    let netWorth = 0

    const investmentCategories = new Set(['stocks', 'crypto', 'commodities', 'forex'])

    for (const account of decryptedAccounts) {
      const balance = Number((account as any).current_balance || 0)
      accountBalances[account.id] = balance
      netWorth += balance

      const category = (account.account_type as any)?.category
      if (category && investmentCategories.has(category)) {
        investmentValue += balance
      } else {
        cashBalance += balance
      }
    }

    // Get transaction count
    const transaction_count = await getTransactionCount(userId)

    // Prepare checkpoint data
    const checkpointData: CheckpointData = {
      checkpoint_date: new Date().toISOString().split('T')[0], // Today's date
      account_balances: accountBalances,
      cash_balance: cashBalance,
      investment_value: investmentValue,
      net_worth: netWorth,
      transaction_count
    }

    // Encrypt checkpoint data
    const key = await encryption.getUserKey(userId)
    const encrypted: EncryptedCheckpoint = {
      checkpoint_date: checkpointData.checkpoint_date,
      account_balances_encrypted: await encryption.encrypt(JSON.stringify(checkpointData.account_balances), key),
      cash_balance_encrypted: await encryption.encrypt(String(checkpointData.cash_balance), key),
      investment_value_encrypted: await encryption.encrypt(String(checkpointData.investment_value), key),
      net_worth_encrypted: await encryption.encrypt(String(checkpointData.net_worth), key),
      transaction_count: checkpointData.transaction_count
    }

    // Insert checkpoint (upsert to handle duplicates)
    const { error: insertError } = await supabase
      .from('net_worth_checkpoints')
      .upsert({
        user_id: userId,
        ...encrypted
      }, {
        onConflict: 'user_id,checkpoint_date'
      })

    if (insertError) throw insertError

    console.log(`[Checkpoints] Generated checkpoint for ${checkpointData.checkpoint_date}`)
  } catch (error) {
    console.error('[Checkpoints] Failed to generate checkpoint:', error)
  }
}

/**
 * Get the nearest checkpoint before a specific date
 */
export async function getCheckpointBefore(userId: string, date: Date): Promise<CheckpointData | null> {
  try {
    const dateStr = date.toISOString().split('T')[0]

    interface CheckpointRPC {
      checkpoint_date: string
      account_balances_encrypted: string
      cash_balance_encrypted: string
      investment_value_encrypted: string | null
      net_worth_encrypted: string
      transaction_count: number
      created_at: string
    }

    const { data, error } = await supabase
      .rpc('get_checkpoint_before', {
        p_user_id: userId,
        p_date: dateStr
      })
      .single<CheckpointRPC>()

    if (error || !data) return null

    // Decrypt checkpoint
    const key = await encryption.getUserKey(userId)
    
    const accountBalances = JSON.parse(
      await encryption.decrypt(data.account_balances_encrypted, key)
    )
    const cashBalance = parseFloat(
      await encryption.decrypt(data.cash_balance_encrypted, key)
    )
    const investmentValue = data.investment_value_encrypted
      ? parseFloat(await encryption.decrypt(data.investment_value_encrypted, key))
      : 0
    const netWorth = parseFloat(
      await encryption.decrypt(data.net_worth_encrypted, key)
    )

    return {
      checkpoint_date: data.checkpoint_date,
      account_balances: accountBalances,
      cash_balance: cashBalance,
      investment_value: investmentValue,
      net_worth: netWorth,
      transaction_count: data.transaction_count
    }
  } catch (error) {
    console.error('[Checkpoints] Failed to retrieve checkpoint:', error)
    return null
  }
}

/**
 * Invalidate all checkpoints on or after a specific date
 * Called when transactions are edited or deleted
 */
export async function invalidateCheckpointsAfter(userId: string, date: Date): Promise<void> {
  try {
    const dateStr = date.toISOString().split('T')[0]

    const { error } = await supabase
      .rpc('invalidate_checkpoints_after', {
        p_user_id: userId,
        p_date: dateStr
      })

    if (error) throw error

    console.log(`[Checkpoints] Invalidated checkpoints on or after ${dateStr}`)
  } catch (error) {
    console.error('[Checkpoints] Failed to invalidate checkpoints:', error)
  }
}

/**
 * Check if it's time to generate a new checkpoint
 * Generates every 50 transactions after user has 500+ total
 */
export async function checkAndGenerateCheckpoint(userId: string): Promise<void> {
  try {
    const count = await getTransactionCount(userId)
    
    // Only generate if user has 500+ transactions and count is multiple of 50
    if (count >= 500 && count % 50 === 0) {
      await generateCheckpoint(userId)
    }
  } catch (error) {
    console.error('[Checkpoints] Failed to check and generate:', error)
  }
}

/**
 * One-time script to restore missing current_balance_encrypted for investment accounts
 * Run this from the browser console after logging in:
 * - restoreAccountBalances() - auto-detects current user
 * - restoreAccountBalances(userId) - restore specific user
 */

import { supabase } from '@/supabase/client'
import { encryption } from '@/utils/encryption'
import type { EncryptableField } from '@/utils/encryption'

interface Account {
  id: string
  current_balance_fiat_encrypted: string | null
}

export async function restoreAccountBalances(userId?: string) {
  // Auto-detect userId from current session if not provided
  if (!userId) {
    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
      console.error('[Restore] No user logged in:', userError)
      return
    }
    userId = user.id
  }
  
  console.log('[Restore] Starting balance restoration for user:', userId)

  if (!userId) {
    console.error('[Restore] No userId available')
    return
  }

  // 1. Find accounts missing current_balance_encrypted
  const { data: accounts, error: accountsError } = await supabase
    .from('accounts')
    .select('id, current_balance_fiat_encrypted')
    .eq('user_id', userId)
    .is('current_balance_encrypted', null)
    .eq('is_active', true)

  if (accountsError) {
    console.error('[Restore] Failed to fetch accounts:', accountsError)
    return
  }

  if (!accounts || accounts.length === 0) {
    console.log('[Restore] No accounts need restoration')
    return
  }

  console.log(`[Restore] Found ${accounts.length} accounts to restore`)

  // 2. For each account, calculate balance from transactions
  for (const account of accounts as Account[]) {
    try {
      // Fetch all transactions involving this account (with encrypted asset_quantity)
      const { data: transactions, error: txError } = await supabase
        .from('transactions')
        .select('id, from_account_id, to_account_id, asset_quantity_encrypted')
        .or(`from_account_id.eq.${account.id},to_account_id.eq.${account.id}`)

      if (txError) {
        console.error(`[Restore] Failed to fetch transactions for account ${account.id}:`, txError)
        continue
      }

      // Decrypt transactions
      const decrypted = await encryption.decryptBatch(
        (transactions || []) as Record<string, unknown>[],
        ['asset_quantity'],
        userId
      )

      // Calculate net balance
      // For investment accounts, asset_quantity represents the change in asset holdings
      let balance = 0
      for (const tx of decrypted) {
        const quantity = Number(tx.asset_quantity || 0)
        if (tx.to_account_id === account.id) {
          // Inflow TO this account (buying assets)
          balance += quantity
        } else if (tx.from_account_id === account.id) {
          // Outflow FROM this account (selling assets)
          balance -= quantity
        }
      }
      
      // Negate the result (empirically determined - the sign convention is inverted)
      balance = -balance

      console.log(`[Restore] Account ${account.id} calculated balance: ${balance}`)

      // 3. Encrypt the balance
      const payload = {
        current_balance: balance
      }

      const fieldsToEncrypt: EncryptableField[] = ['current_balance']
      const encrypted = await encryption.encryptRecord(
        payload,
        fieldsToEncrypt,
        userId
      )

      // 4. Update the account
      const { error: updateError } = await supabase
        .from('accounts')
        .update({
          current_balance_encrypted: encrypted.current_balance_encrypted
        })
        .eq('id', account.id)

      if (updateError) {
        console.error(`[Restore] Failed to update account ${account.id}:`, updateError)
      } else {
        console.log(`[Restore] ✓ Restored balance for account ${account.id}`)
      }
    } catch (err) {
      console.error(`[Restore] Error processing account ${account.id}:`, err)
    }
  }

  console.log('[Restore] Balance restoration complete')
}

// Make it available in window for console access
if (typeof window !== 'undefined') {
  (window as any).restoreAccountBalances = restoreAccountBalances
}

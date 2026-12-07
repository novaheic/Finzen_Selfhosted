/**
 * Admin script to restore missing current_balance_encrypted for ALL users
 * Run this from the browser console after logging in as admin
 */

import { supabase } from '@/supabase/client'
import { encryption } from '@/utils/encryption'
import type { EncryptableField } from '@/utils/encryption'

interface Account {
  id: string
  user_id: string
  current_balance_fiat_encrypted: string | null
}

export async function restoreAllUsersBalances() {
  console.log('[RestoreAll] Starting balance restoration for ALL users')

  // 1. Find all accounts missing current_balance_encrypted
  const { data: accounts, error: accountsError } = await supabase
    .from('accounts')
    .select('id, user_id, current_balance_fiat_encrypted')
    .is('current_balance_encrypted', null)
    .eq('is_active', true)

  if (accountsError) {
    console.error('[RestoreAll] Failed to fetch accounts:', accountsError)
    return
  }

  if (!accounts || accounts.length === 0) {
    console.log('[RestoreAll] No accounts need restoration')
    return
  }

  // Group accounts by user
  const accountsByUser = new Map<string, Account[]>()
  for (const account of accounts as Account[]) {
    if (!accountsByUser.has(account.user_id)) {
      accountsByUser.set(account.user_id, [])
    }
    accountsByUser.get(account.user_id)!.push(account)
  }

  console.log(`[RestoreAll] Found ${accounts.length} accounts across ${accountsByUser.size} users`)

  let totalRestored = 0
  let totalFailed = 0

  // 2. Process each user's accounts
  for (const [userId, userAccounts] of accountsByUser.entries()) {
    console.log(`[RestoreAll] Processing ${userAccounts.length} accounts for user ${userId}`)

    for (const account of userAccounts) {
      try {
        // Fetch all transactions involving this account (with encrypted asset_quantity)
        const { data: transactions, error: txError } = await supabase
          .from('transactions')
          .select('id, from_account_id, to_account_id, asset_quantity_encrypted')
          .or(`from_account_id.eq.${account.id},to_account_id.eq.${account.id}`)

        if (txError) {
          console.error(`[RestoreAll] Failed to fetch transactions for account ${account.id}:`, txError)
          totalFailed++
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

        console.log(`[RestoreAll] Account ${account.id} (user ${userId}) calculated balance: ${balance}`)

        // 3. Encrypt the balance using the user's key
        const payload = {
          current_balance: balance
        }

        const fieldsToEncrypt: EncryptableField[] = ['current_balance']
        const encrypted = await encryption.encryptRecord(
          payload,
          fieldsToEncrypt,
          userId  // Each user has their own encryption key
        )

        // 4. Update the account
        const { error: updateError } = await supabase
          .from('accounts')
          .update({
            current_balance_encrypted: encrypted.current_balance_encrypted
          })
          .eq('id', account.id)

        if (updateError) {
          console.error(`[RestoreAll] Failed to update account ${account.id}:`, updateError)
          totalFailed++
        } else {
          console.log(`[RestoreAll] ✓ Restored balance for account ${account.id}`)
          totalRestored++
        }
      } catch (err) {
        console.error(`[RestoreAll] Error processing account ${account.id}:`, err)
        totalFailed++
      }
    }
  }

  console.log('[RestoreAll] Balance restoration complete')
  console.log(`[RestoreAll] Summary: ${totalRestored} restored, ${totalFailed} failed`)
}

// Make it available in window for console access
if (typeof window !== 'undefined') {
  (window as any).restoreAllUsersBalances = restoreAllUsersBalances
}
